use super::*;
use rtc::{
    rtcp::payload_feedbacks::picture_loss_indication::PictureLossIndication,
    rtp_transceiver::rtp_sender::{
        RTCRtpCodec, RTCRtpCodingParameters, RTCRtpEncodingParameters, RtpCodecKind,
    },
};
use std::{
    process::ExitCode,
    sync::atomic::{AtomicBool, Ordering},
};
use webrtc::media_stream::{
    MediaStreamTrack,
    track_local::{TrackLocal, static_rtp::TrackLocalStaticRTP},
};

type Input = Arc<dyn TrackRemote>;
struct Output {
    track: Arc<dyn TrackLocal>,
    ssrc: u32,
    payload: u8,
}

async fn output(pc: &impl PeerConnection, kind: RtpCodecKind, ssrc: u32) -> Option<Output> {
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

async fn prepare(
    pc: &impl PeerConnection,
    input: &mut BufReader<Stdin>,
    base: u32,
) -> Option<[Output; 2]> {
    let mut audio = output(pc, RtpCodecKind::Audio, base).await?;
    let mut video = output(pc, RtpCodecKind::Video, base + 1).await?;
    let answer = negotiate(pc, input).await?;
    audio.payload = payload(&answer, "opus/48000/2")?;
    video.payload = payload(&answer, "VP8/90000")?;
    Some([audio, video])
}

async fn tracks(mut rx: mpsc::Receiver<Input>) -> Option<[Input; 2]> {
    let a = rx.recv().await?;
    let b = rx.recv().await?;
    match (a.kind().await, b.kind().await) {
        (RtpCodecKind::Audio, RtpCodecKind::Video) => Some([a, b]),
        (RtpCodecKind::Video, RtpCodecKind::Audio) => Some([b, a]),
        _ => None,
    }
}

async fn forward(
    source: Input,
    dest: Output,
    expected: u8,
    refresh: Option<&AtomicBool>,
    paused: &AtomicBool,
) -> Option<()> {
    while let Some(event) = source.poll().await {
        if let TrackRemoteEvent::OnRtpPacket(mut pkt) = event {
            if pkt.payload.is_empty() {
                continue;
            }
            if pkt.header.payload_type != expected {
                return None;
            }
            if paused.load(Ordering::Acquire) {
                continue;
            }
            if refresh.is_some_and(|flag| flag.swap(false, Ordering::AcqRel)) {
                source
                    .write_rtcp(vec![Box::new(PictureLossIndication {
                        sender_ssrc: 0,
                        media_ssrc: pkt.header.ssrc,
                    })])
                    .await
                    .ok()?;
            }
            // Only sequence, timestamp and marker belong to the same encoded stream.
            pkt.header = rtc::rtp::Header {
                version: 2,
                ssrc: dest.ssrc,
                payload_type: dest.payload,
                marker: pkt.header.marker,
                sequence_number: pkt.header.sequence_number,
                timestamp: pkt.header.timestamp,
                ..Default::default()
            };
            dest.track.write_rtp(pkt).await.ok()?;
        }
    }
    None
}

async fn bridge(
    dst: &impl PeerConnection,
    rx: mpsc::Receiver<Input>,
    input: &mut BufReader<Stdin>,
    other: &impl PeerConnection,
    other_rx: mpsc::Receiver<Input>,
) -> Option<()> {
    let [a1, v1] = prepare(dst, input, 101).await?;
    let [a2, v2] = prepare(other, input, 201).await?;
    let (one, two) = tokio::join!(tracks(rx), tracks(other_rx));
    let [m1, c1] = one?;
    let [m2, c2] = two?;
    let (ap1, vp1, ap2, vp2) = (a1.payload, v1.payload, a2.payload, v2.payload);
    let uninterrupted = AtomicBool::new(false);
    let restarting = AtomicBool::new(false);
    let first = AtomicBool::new(true);
    let second = AtomicBool::new(true);
    let control = async {
        // Only endpoint one restarts. Keep draining both inputs during negotiation.
        if input.read_u8().await.ok()? != b'R' {
            return None;
        }
        restarting.store(true, Ordering::Release);
        let answer = negotiate(dst, input).await?;
        if payload(&answer, "opus/48000/2")? != ap1 || payload(&answer, "VP8/90000")? != vp1 {
            return None;
        }
        if input.read_u8().await.ok()? != b'C' {
            return None;
        }
        restarting.store(false, Ordering::Release);
        // A PLI at nomination alone can be lost. Coalesce each bounded
        // retry until the next incoming video packet supplies the source SSRC.
        for delay in [80, 400] {
            tokio::time::sleep(Duration::from_millis(delay)).await;
            first.store(true, Ordering::Release);
            second.store(true, Ordering::Release);
        }
        (input.read_u8().await.ok()? == b'1').then_some(())
    };
    tokio::select! {
        result = forward(m1,a2,ap1,None,&uninterrupted) => result,
        result = forward(c1,v2,vp1,Some(&first),&uninterrupted) => result,
        result = forward(m2,a1,ap2,None,&restarting) => result,
        result = forward(c2,v1,vp2,Some(&second),&restarting) => result,
        result = control => result,
    }
}

fn loopback_port(sdp: &str) -> Option<u16> {
    sdp.lines().find_map(|line| {
        let mut fields = line.strip_prefix("a=candidate:")?.split_whitespace();
        if !fields.nth(2)?.eq_ignore_ascii_case("udp") || fields.nth(1)? != "127.0.0.1" {
            return None;
        }
        fields.next()?.parse().ok().filter(|port| *port != 0)
    })
}

async fn released(ports: [u16; 2]) -> bool {
    if ports[0] == ports[1] {
        return false;
    }
    for _ in 0..50 {
        let sockets =
            ports.map(|port| std::net::UdpSocket::bind((std::net::Ipv4Addr::LOCALHOST, port)));
        if sockets.iter().all(Result::is_ok) {
            return true;
        }
        drop(sockets);
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    false
}

pub(super) async fn run() -> ExitCode {
    let Some((a, rx)) = open().await else {
        return ExitCode::FAILURE;
    };
    let Some((b, other)) = open().await else {
        let _ = timeout(Duration::from_secs(3), a.close()).await;
        return ExitCode::FAILURE;
    };
    let result = timeout(
        Duration::from_secs(30),
        bridge(&a, rx, &mut BufReader::new(tokio::io::stdin()), &b, other),
    )
    .await;
    let ports = timeout(Duration::from_secs(1), async {
        Some([
            loopback_port(&a.local_description().await?.sdp)?,
            loopback_port(&b.local_description().await?.sdp)?,
        ])
    })
    .await;
    let closed = timeout(Duration::from_secs(3), async {
        tokio::join!(a.close(), b.close())
    })
    .await;
    drop((a, b));
    if matches!(result, Ok(Some(())))
        && matches!(closed, Ok((Ok(()), Ok(()))))
        && let Ok(Some(ports)) = ports
        && released(ports).await
    {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn maps_negotiated_codecs_and_only_local_udp() {
        let mapping = "a=rtpmap:109 OPUS/48000/2\r\na=rtpmap:120 vp8/90000\r\n";
        assert_eq!(payload(mapping, "opus/48000/2"), Some(109));
        assert_eq!(payload(mapping, "VP8/90000"), Some(120));
        assert_eq!(payload(mapping, "VP9/90000"), None);
        let candidate = "a=candidate:1 1 UDP 42 127.0.0.1 42001 typ host";
        assert_eq!(loopback_port(candidate), Some(42001));
        assert_eq!(loopback_port(&candidate.replace("UDP", "tcp")), None);
        assert_eq!(
            loopback_port(&candidate.replace("127.0.0.1", "192.0.2.1")),
            None
        );
    }
}
