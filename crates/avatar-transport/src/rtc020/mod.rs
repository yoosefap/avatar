//! Opt-in Tokio adapter. Concrete peer and track handles stay inside the transport.
mod network;
pub use network::{ConfigError, Network};
use rtc::interceptor::{NackGeneratorBuilder, NackResponderBuilder};
use std::sync::atomic::{AtomicBool, Ordering};
use std::{sync::Arc, time::Duration};
use tokio::{sync::mpsc, time::timeout};
use webrtc::peer_connection::{Registry, configure_rtcp_reports};
use webrtc::{
    media_stream::track_remote::{TrackRemote, TrackRemoteEvent},
    peer_connection::{
        MediaEngine, PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler,
        SettingEngine,
    },
    runtime::TokioRuntime,
};
use webrtc020 as webrtc;
pub use webrtc020::peer_connection::RTCSessionDescription;

use rtc::{
    rtcp::payload_feedbacks::picture_loss_indication::PictureLossIndication,
    rtp_transceiver::rtp_sender::{
        RTCPFeedback, RTCRtpCodec, RTCRtpCodingParameters, RTCRtpEncodingParameters, RtpCodecKind,
    },
};
use webrtc::media_stream::{
    MediaStreamTrack,
    track_local::{TrackLocal, static_rtp::TrackLocalStaticRTP},
};

type Input = Arc<dyn TrackRemote>;
pub struct Output {
    track: Arc<dyn TrackLocal>,
    ssrc: u32,
    payload: u8,
}

async fn output(pc: &dyn PeerConnection, kind: RtpCodecKind, ssrc: u32) -> Option<Output> {
    let (mime_type, clock_rate, channels) = match kind {
        RtpCodecKind::Audio => ("audio/opus", 48000, 2),
        RtpCodecKind::Video => ("video/VP8", 90000, 0),
        _ => return None,
    };
    let coding = RTCRtpEncodingParameters {
        active: true,
        rtp_coding_parameters: RTCRtpCodingParameters {
            ssrc: Some(ssrc),
            ..Default::default()
        },
        codec: RTCRtpCodec {
            mime_type: mime_type.into(),
            clock_rate,
            channels,
            ..Default::default()
        },
        ..Default::default()
    };
    let track = Arc::new(TrackLocalStaticRTP::new(MediaStreamTrack::new(
        "remote".into(),
        kind.to_string(),
        kind.to_string(),
        kind,
        vec![coding],
    )));
    pc.add_track(track.clone()).await.ok()?;
    Some(Output {
        track,
        ssrc,
        payload: 0,
    })
}

fn payload(sdp: &str, codec: &str) -> Option<u8> {
    sdp.lines().find_map(|line| {
        let (pt, name) = line.strip_prefix("a=rtpmap:")?.split_once(' ')?;
        if name.eq_ignore_ascii_case(codec) {
            pt.parse().ok()
        } else {
            None
        }
    })
}

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    Timeout,
    PortsBusy,
    Build,
    Negotiation,
    Candidate,
    Closed,
    Track,
    Write,
    Payload,
}
pub struct Peer {
    inner: Box<dyn PeerConnection>,
    net: Network,
}
pub struct Incoming(mpsc::Receiver<Input>);
pub struct Source(Input);
pub struct Packet(rtc::rtp::Packet);
pub struct Outputs(pub Output, pub Output);
impl Outputs {
    pub fn bind(&mut self, answer: &str) -> Result<(), Error> {
        let a = payload(answer, "opus/48000/2").ok_or(Error::Payload)?;
        let v = payload(answer, "VP8/90000").ok_or(Error::Payload)?;
        if a == 0 || v == 0 || a == v {
            return Err(Error::Payload);
        }
        self.0.payload = a;
        self.1.payload = v;
        Ok(())
    }
    pub fn payloads(&self) -> [u8; 2] {
        [self.0.payload, self.1.payload]
    }
}
pub fn matches_payloads(answer: &str, expected: [u8; 2]) -> bool {
    payload(answer, "opus/48000/2") == Some(expected[0])
        && payload(answer, "VP8/90000") == Some(expected[1])
}
impl Peer {
    pub async fn outputs(&self, base: u32) -> Result<Outputs, Error> {
        if base == 0 || base == u32::MAX {
            return Err(Error::Track);
        }
        Ok(Outputs(
            output(self.inner.as_ref(), RtpCodecKind::Audio, base)
                .await
                .ok_or(Error::Track)?,
            output(self.inner.as_ref(), RtpCodecKind::Video, base + 1)
                .await
                .ok_or(Error::Track)?,
        ))
    }
    pub async fn close(&self) -> Result<(), Error> {
        timeout(Duration::from_secs(3), self.inner.close())
            .await
            .map_err(|_| Error::Timeout)?
            .map_err(|_| Error::Closed)
    }
    pub async fn socket(&self) -> Option<std::net::SocketAddrV4> {
        let port = local_port(&self.inner.local_description().await?.sdp, self.net.bind)?;
        Some(std::net::SocketAddrV4::new(self.net.bind, port))
    }
    pub async fn answer(
        &self,
        offer: RTCSessionDescription,
    ) -> Result<RTCSessionDescription, Error> {
        timeout(Duration::from_secs(5), self.negotiate(offer))
            .await
            .map_err(|_| Error::Timeout)?
            .ok_or(Error::Negotiation)
    }
    async fn negotiate(&self, offer: RTCSessionDescription) -> Option<RTCSessionDescription> {
        if offer.sdp.len() >= 48000 {
            return None;
        }
        let pc = &self.inner;
        let mut media = offer.sdp.lines().filter(|l| l.starts_with("m="));
        if !media.next()?.starts_with("m=audio ")
            || !media.next()?.starts_with("m=video ")
            || media.next().is_some()
            || offer.sdp.contains("a=candidate:")
        {
            return None;
        }
        pc.set_remote_description(offer).await.ok()?;
        let answer = pc.create_answer(None).await.ok()?;
        pc.set_local_description(answer).await.ok()?;
        let mut local = loop {
            let desc = pc.local_description().await?;
            if desc.sdp.contains("a=candidate:") {
                break desc;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        };
        local.sdp = self.net.advertise(&local.sdp).ok()?;

        Some(local)
    }
}
impl Incoming {
    pub async fn tracks(mut self) -> Result<[Source; 2], Error> {
        let a = self.0.recv().await.ok_or(Error::Track)?;
        let b = self.0.recv().await.ok_or(Error::Track)?;
        match (a.kind().await, b.kind().await) {
            (RtpCodecKind::Audio, RtpCodecKind::Video) => Ok([Source(a), Source(b)]),
            (RtpCodecKind::Video, RtpCodecKind::Audio) => Ok([Source(b), Source(a)]),
            _ => Err(Error::Track),
        }
    }
}
impl Packet {
    pub fn sequence(&self) -> u16 {
        self.0.header.sequence_number
    }
    pub fn timestamp(&self) -> u32 {
        self.0.header.timestamp
    }
    pub fn payload_type(&self) -> u8 {
        self.0.header.payload_type
    }
    pub fn size(&self) -> usize {
        self.0.payload.len()
    }
    pub fn ssrc(&self) -> u32 {
        self.0.header.ssrc
    }
}
impl Source {
    pub async fn read(&self) -> Result<Packet, Error> {
        while let Some(event) = self.0.poll().await {
            if let TrackRemoteEvent::OnRtpPacket(pkt) = event
                && !pkt.payload.is_empty()
            {
                return Ok(Packet(pkt));
            }
        }
        Err(Error::Closed)
    }
    pub async fn refresh(&self, media_ssrc: u32) -> Result<(), Error> {
        self.0
            .write_rtcp(vec![Box::new(PictureLossIndication {
                sender_ssrc: 0,
                media_ssrc,
            })])
            .await
            .map_err(|_| Error::Write)
    }
}
impl Output {
    pub async fn send(&self, packet: Packet) -> Result<(), Error> {
        if self.payload == 0 {
            return Err(Error::Payload);
        }
        let mut pkt = packet.0;
        // Only sequence, timestamp and marker belong to the same encoded stream.
        pkt.header = rtc::rtp::Header {
            version: 2,
            ssrc: self.ssrc,
            payload_type: self.payload,
            marker: pkt.header.marker,
            sequence_number: pkt.header.sequence_number,
            timestamp: pkt.header.timestamp,
            ..Default::default()
        };

        self.track.write_rtp(pkt).await.map_err(|_| Error::Write)
    }
    pub async fn reports(&self, refresh: Option<&AtomicBool>) -> Result<(), Error> {
        feedback(self.track.clone(), self.ssrc, refresh)
            .await
            .ok_or(Error::Closed)
    }
}
fn requests_keyframe(packet: &dyn rtc::rtcp::Packet, ssrc: u32) -> bool {
    use rtc::rtcp::payload_feedbacks::full_intra_request::FullIntraRequest;
    let item = packet.as_any();
    item.downcast_ref::<PictureLossIndication>()
        .is_some_and(|pli| pli.media_ssrc == ssrc)
        || item
            .downcast_ref::<FullIntraRequest>()
            .is_some_and(|fir| fir.fir.iter().any(|entry| entry.ssrc == ssrc))
}

async fn feedback(
    track: Arc<dyn TrackLocal>,
    ssrc: u32,
    refresh: Option<&AtomicBool>,
) -> Option<()> {
    use webrtc::media_stream::track_local::TrackLocalEvent;
    let mut last = None;
    while let Some(TrackLocalEvent::OnRtcpPacket(batch)) = track.poll().await {
        let Some(flag) = refresh else { continue };
        if batch.iter().any(|p| requests_keyframe(p.as_ref(), ssrc))
            && last.is_none_or(|t: std::time::Instant| t.elapsed() >= Duration::from_millis(300))
        {
            flag.store(true, Ordering::Release);
            last = Some(std::time::Instant::now());
        }
    }
    None
}

fn local_port(sdp: &str, bind: std::net::Ipv4Addr) -> Option<u16> {
    sdp.lines().find_map(|line| {
        let mut fields = line.strip_prefix("a=candidate:")?.split_whitespace();
        if !fields.nth(2)?.eq_ignore_ascii_case("udp")
            || fields.nth(1)?.parse::<std::net::Ipv4Addr>().ok()? != bind
        {
            return None;
        }
        fields.next()?.parse().ok().filter(|port| *port != 0)
    })
}

struct Handler(mpsc::Sender<Arc<dyn TrackRemote>>);
#[async_trait::async_trait]
impl PeerConnectionEventHandler for Handler {
    async fn on_track(&self, track: Arc<dyn TrackRemote>) {
        let _ = self.0.try_send(track);
    }
}

pub async fn open(net: &Network) -> Result<(Peer, Incoming), Error> {
    timeout(Duration::from_secs(5), async {
        for port in net.ports.clone() {
            let (tx, rx) = mpsc::channel(2);
            let mut settings = SettingEngine::default();
            settings.set_lite(true);
            settings.set_include_loopback_candidate(true);
            let mut media = MediaEngine::default();
            media.register_default_codecs().map_err(|_| Error::Build)?;
            let registry = configure_rtcp_reports({
                for parameter in ["", "pli"] {
                    media.register_feedback(
                        RTCPFeedback {
                            typ: "nack".into(),
                            parameter: parameter.into(),
                        },
                        RtpCodecKind::Video,
                    );
                }
                Registry::new()
                    .with(
                        NackGeneratorBuilder::new()
                            .with_size(128)
                            .with_interval(Duration::from_millis(40))
                            .with_max_nacks_per_packet(3)
                            .build(),
                    )
                    .with(NackResponderBuilder::new().build())
            });
            let builder = PeerConnectionBuilder::new()
                .with_media_engine(media)
                .with_interceptor_registry(registry)
                .with_setting_engine(settings)
                .with_runtime(Arc::new(TokioRuntime))
                .with_handler(Arc::new(Handler(tx)))
                .with_udp_addrs(vec![std::net::SocketAddrV4::new(net.bind, port)]);
            match builder.build().await {
                Ok(pc) => {
                    return Ok((
                        Peer {
                            inner: Box::new(pc),
                            net: net.clone(),
                        },
                        Incoming(rx),
                    ));
                }
                Err(webrtc::error::Error::Io(e)) if e.0.kind() == std::io::ErrorKind::AddrInUse => {
                    continue;
                }
                Err(_) => return Err(Error::Build),
            }
        }
        Err(Error::PortsBusy)
    })
    .await
    .map_err(|_| Error::Timeout)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn refresh_only_the_requested_sender() {
        use rtc::rtcp::payload_feedbacks::full_intra_request::{FirEntry, FullIntraRequest};
        let pli = PictureLossIndication {
            sender_ssrc: 2,
            media_ssrc: 3,
        };
        let fir = FullIntraRequest {
            sender_ssrc: 2,
            media_ssrc: 0,
            fir: vec![FirEntry {
                ssrc: 3,
                ..Default::default()
            }],
        };
        for packet in [&pli as &dyn rtc::rtcp::Packet, &fir] {
            assert!(requests_keyframe(packet, 3));
            assert!(!requests_keyframe(packet, 2));
        }
    }

    #[test]
    fn maps_negotiated_codecs_and_local_udp() {
        let mapping = "a=rtpmap:109 OPUS/48000/2\r\na=rtpmap:120 vp8/90000\r\n";
        assert_eq!(payload(mapping, "opus/48000/2"), Some(109));
        assert_eq!(payload(mapping, "VP8/90000"), Some(120));
        assert_eq!(payload(mapping, "VP9/90000"), None);
        let loopback_port = |s: &str| local_port(s, std::net::Ipv4Addr::LOCALHOST);
        let candidate = "a=candidate:1 1 UDP 42 127.0.0.1 42001 typ host";
        assert_eq!(loopback_port(candidate), Some(42001));
        assert_eq!(loopback_port(&candidate.replace("UDP", "tcp")), None);
        assert_eq!(
            loopback_port(&candidate.replace("127.0.0.1", "192.0.2.1")),
            None
        );
    }
}
