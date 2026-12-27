//! Tokio adapter. Concrete peer and track handles stay inside the transport.
mod feedback;
mod network;
pub use network::{ConfigError, Network};
use rtc::interceptor::NackGeneratorBuilder;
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
        RTCPFeedback, RTCRtpCodec, RTCRtpCodecParameters, RTCRtpCodingParameters,
        RTCRtpEncodingParameters, RtpCodecKind,
    },
};
use webrtc::media_stream::{
    MediaStreamTrack,
    track_local::{TrackLocal, static_rtp::TrackLocalStaticRTP},
};

type Input = Arc<dyn TrackRemote>;
pub struct Output {
    reports: tokio::sync::Mutex<mpsc::Receiver<Feedback>>,
    track: Arc<dyn TrackLocal>,
    ssrc: u32,
    payload: u8,
}

async fn output(pc: &Peer, kind: RtpCodecKind, ssrc: u32) -> Option<Output> {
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
        format!("{kind}-{ssrc}"),
        kind.to_string(),
        kind,
        vec![coding],
    )));
    pc.inner.add_track(track.clone()).await.ok()?;
    Some(Output {
        reports: tokio::sync::Mutex::new(pc.routes.register(ssrc)?),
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
    routes: feedback::Routes,
    inner: Box<dyn PeerConnection>,
    net: Network,
    ready: Arc<AtomicBool>,
}
pub struct Incoming(mpsc::Receiver<Input>);
pub struct Source(Input);
#[derive(Clone)]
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
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "media transport {self:?}")
    }
}
impl std::error::Error for Error {}
pub fn codecs(sdp: &str) -> Result<Vec<u8>, Error> {
    sdp.split("\nm=")
        .skip(1)
        .map(|section| {
            let name = if section.starts_with("audio ") {
                "opus/48000/2"
            } else {
                "VP8/90000"
            };
            payload(section.trim_end_matches('\r'), name).ok_or(Error::Payload)
        })
        .collect()
}
impl Peer {
    pub fn readiness(&self) -> Arc<AtomicBool> {
        self.ready.clone()
    }
    pub async fn subscribe(&self, count: usize) -> Result<Vec<Output>, Error> {
        if !(1..=3).contains(&count) {
            return Err(Error::Track);
        }
        let mut tracks = Vec::new();
        for i in 0..count {
            let kind = if i == 0 {
                RtpCodecKind::Audio
            } else {
                RtpCodecKind::Video
            };
            tracks.push(
                output(self, kind, 1001 + i as u32)
                    .await
                    .ok_or(Error::Track)?,
            );
        }
        Ok(tracks)
    }
    pub async fn answer_sdp(&self, sdp: &str) -> Result<String, Error> {
        if sdp.len() >= 48000 {
            return Err(Error::Negotiation);
        }
        let filtered = sdp
            .lines()
            .filter(|l| !l.starts_with("a=candidate:"))
            .map(|l| format!("{l}\r\n"))
            .collect();
        let offer = RTCSessionDescription::offer(filtered).map_err(|_| Error::Negotiation)?;
        Ok(self.answer(offer).await?.sdp)
    }
    pub async fn outputs(&self, base: u32) -> Result<Outputs, Error> {
        if base == 0 || base == u32::MAX {
            return Err(Error::Track);
        }
        Ok(Outputs(
            output(self, RtpCodecKind::Audio, base)
                .await
                .ok_or(Error::Track)?,
            output(self, RtpCodecKind::Video, base + 1)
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
            || media.clone().count() > 2
            || media.any(|m| !m.starts_with("m=video "))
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
    pub async fn next_source(&mut self) -> Option<(bool, Source)> {
        let track = self.0.recv().await?;
        Some((track.kind().await == RtpCodecKind::Video, Source(track)))
    }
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
    pub fn rid(&self, id: u8) -> Option<bool> {
        match self.0.header.get_extension(id)?.as_ref() {
            b"q" => Some(true),
            b"f" => Some(false),
            _ => None,
        }
    }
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
    pub fn bind(&mut self, pt: u8) {
        self.payload = pt
    }
    pub async fn send(&self, packet: &Packet) -> Result<(), Error> {
        if self.payload == 0 {
            return Err(Error::Payload);
        }
        let incoming = &packet.0;
        // Only sequence, timestamp and marker belong to the same encoded stream.
        let pkt = rtc::rtp::Packet {
            payload: incoming.payload.clone(),
            header: rtc::rtp::Header {
                version: 2,
                ssrc: self.ssrc,
                payload_type: self.payload,
                marker: incoming.header.marker,
                sequence_number: incoming.header.sequence_number,
                timestamp: incoming.header.timestamp,
                ..Default::default()
            },
        };

        self.track.write_rtp(pkt).await.map_err(|_| Error::Write)
    }
    pub async fn feedback(&self) -> Result<Feedback, Error> {
        let mut rx = self.reports.lock().await;
        loop {
            tokio::select! {
                item=rx.recv()=>return item.ok_or(Error::Closed),
                report=self.track.poll()=>{report.ok_or(Error::Closed)?;}
            }
        }
    }
}
#[derive(Default)]
pub struct Feedback {
    pub refresh: bool,
    pub missing: Vec<u16>,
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

struct Handler(mpsc::Sender<Arc<dyn TrackRemote>>, Arc<AtomicBool>);
#[async_trait::async_trait]
impl PeerConnectionEventHandler for Handler {
    async fn on_ice_connection_state_change(
        &self,
        state: webrtc::peer_connection::RTCIceConnectionState,
    ) {
        use webrtc::peer_connection::RTCIceConnectionState as Ice;
        self.1.store(
            matches!(state, Ice::Connected | Ice::Completed),
            Ordering::Release,
        );
    }
    async fn on_track(&self, track: Arc<dyn TrackRemote>) {
        let _ = self.0.try_send(track);
    }
}

pub async fn open(net: &Network) -> Result<(Peer, Incoming), Error> {
    timeout(Duration::from_secs(5), async {
        // Rotate the first attempt so adjacent subscribers avoid the same busy prefix.
        static CURSOR: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let count = net.ports.clone().count();
        let start = CURSOR.fetch_add(1, Ordering::Relaxed) % count;
        for port in net.ports.clone().cycle().skip(start).take(count) {
            let (tx, rx) = mpsc::channel(2);
            let mut settings = SettingEngine::default();
            settings.set_lite(true);
            settings.set_include_loopback_candidate(true);
            let mut media = MediaEngine::default();
            let ready = Arc::new(AtomicBool::new(false));
            for (kind, mime, rate, channels, pt, fmtp) in [
                (
                    RtpCodecKind::Audio,
                    "audio/opus",
                    48000,
                    2,
                    111,
                    "minptime=10;useinbandfec=1",
                ),
                (RtpCodecKind::Video, "video/VP8", 90000, 0, 96, ""),
            ] {
                media
                    .register_codec(
                        RTCRtpCodecParameters {
                            payload_type: pt,
                            rtp_codec: RTCRtpCodec {
                                mime_type: mime.into(),
                                clock_rate: rate,
                                channels,
                                sdp_fmtp_line: fmtp.into(),
                                ..Default::default()
                            },
                        },
                        kind,
                    )
                    .map_err(|_| Error::Build)?;
            }
            webrtc::peer_connection::configure_simulcast_extension_headers(&mut media)
                .map_err(|_| Error::Build)?;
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
                Registry::new().with(
                    NackGeneratorBuilder::new()
                        .with_size(128)
                        .with_interval(Duration::from_millis(40))
                        .with_max_nacks_per_packet(3)
                        .build(),
                )
            });
            let routes = feedback::Routes::default();
            let tap = routes.clone();
            let registry = registry.with(move |inner| feedback::Tap { inner, routes: tap });
            let builder = PeerConnectionBuilder::new()
                .with_media_engine(media)
                .with_interceptor_registry(registry)
                .with_setting_engine(settings)
                .with_runtime(Arc::new(TokioRuntime))
                .with_handler(Arc::new(Handler(tx, ready.clone())))
                .with_udp_addrs(vec![std::net::SocketAddrV4::new(net.bind, port)]);
            match builder.build().await {
                Ok(pc) => {
                    return Ok((
                        Peer {
                            inner: Box::new(pc),
                            net: net.clone(),
                            ready,
                            routes,
                        },
                        Incoming(rx),
                    ));
                }
                Err(webrtc::error::Error::Io(e)) if e.0.kind() == std::io::ErrorKind::AddrInUse => {
                    tokio::task::yield_now().await;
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
    #[tokio::test]
    async fn closing_peer_releases_transceiver_tracks() {
        assert_track_released(true).await;
    }

    #[tokio::test]
    async fn cancelling_peer_releases_transceiver_tracks() {
        assert_track_released(false).await;
    }

    async fn assert_track_released(explicit_close: bool) {
        let net = Network::parse("127.0.0.1", None, None).unwrap();
        let track = {
            let (peer, _rx) = open(&net).await.unwrap();
            let outputs = peer.subscribe(2).await.unwrap();
            let track = Arc::downgrade(&outputs[1].track);
            drop(outputs);
            assert!(track.upgrade().is_some());
            if explicit_close {
                peer.close().await.unwrap();
            }
            track
        };
        for _ in 0..20 {
            if track.upgrade().is_none() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("closed peer retained its video track");
    }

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
