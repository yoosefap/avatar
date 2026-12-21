use anyhow::{Result, ensure};
use avatar_transport::{self as transport, Output, Peer};
use std::sync::{
    Arc, OnceLock, Weak,
    atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering::Relaxed},
};
use tokio::time::{Duration, Instant};
use webrtc::{
    peer_connection::peer_connection_state::RTCPeerConnectionState,
    rtcp::payload_feedbacks::picture_loss_indication::PictureLossIndication as Pli,
    rtp_transceiver::rtp_codec::RTPCodecType, track::track_local::TrackLocalWriter,
};
#[derive(Default)]
pub struct Counters {
    pub packets: AtomicU64,
    pub bytes: AtomicU64,
    pub errors: AtomicU64,
}
pub struct Feed {
    pub allowed: AtomicBool,
    tracks: [Output; 2],
    source: OnceLock<Weak<webrtc::peer_connection::RTCPeerConnection>>,
    ssrc: AtomicU32,
    last: std::sync::Mutex<Option<Instant>>,
}
impl avatar_core::Publication for Feed {
    fn new(allowed: bool) -> Arc<Self> {
        Arc::new(Self {
            allowed: AtomicBool::new(allowed),
            tracks: transport::tracks(),
            source: OnceLock::new(),
            ssrc: 0.into(),
            last: Default::default(),
        })
    }
    fn permit(self: &Arc<Self>, on: bool) {
        self.allowed.store(on, Relaxed);
        if on {
            let feed = self.clone();
            tokio::spawn(async move {
                feed.keyframe().await;
            });
        }
    }
}
impl Feed {
    pub fn publish(self: &Arc<Self>, pc: &Peer, stats: Arc<Counters>) -> Result<()> {
        ensure!(
            self.source.set(Arc::downgrade(pc)).is_ok(),
            "already publishing"
        );
        let feed = self.clone();
        pc.on_track(Box::new(move |track, _, _| {
            let feed = feed.clone();
            let stats = stats.clone();
            tokio::spawn(async move {
                let video = track.kind() == RTPCodecType::Video;
                if video {
                    feed.ssrc.store(track.ssrc(), Relaxed);
                }
                let out = &feed.tracks[usize::from(video)];
                while let Ok((mut pkt, _)) = track.read_rtp().await {
                    if !feed.allowed.load(Relaxed) {
                        continue;
                    }
                    // Inbound extension IDs belong to the publisher's SDP only.
                    pkt.header.extension = false;
                    pkt.header.extensions.clear();
                    pkt.header.csrc.clear();
                    stats.packets.fetch_add(1, Relaxed);
                    stats.bytes.fetch_add(pkt.payload.len() as u64, Relaxed);
                    if out.write_rtp(&pkt).await.is_err() {
                        stats.errors.fetch_add(1, Relaxed);
                    }
                }
            });
            Box::pin(async {})
        }));
        Ok(())
    }
    pub async fn keyframe(&self) {
        let Some(pc) = self.source.get().and_then(Weak::upgrade) else {
            return;
        };
        let media_ssrc = self.ssrc.load(Relaxed);
        if media_ssrc == 0 {
            return;
        }
        {
            let Ok(mut last) = self.last.lock() else {
                return;
            };
            if last.is_some_and(|t| t.elapsed() < Duration::from_millis(300)) {
                return;
            }
            *last = Some(Instant::now());
        }
        let _ = pc
            .write_rtcp(&[Box::new(Pli {
                sender_ssrc: 0,
                media_ssrc,
            })])
            .await;
    }
    pub async fn subscribe(self: &Arc<Self>, pc: &Peer, video: bool) -> Result<Option<VideoGate>> {
        let mut gate = None;
        for (i, t) in self.tracks.iter().enumerate() {
            if i == 1 && !video {
                break;
            }
            let sender = pc.add_track(t.clone()).await?;
            if i == 1 {
                gate = Some(VideoGate {
                    sender: sender.clone(),
                    feed: self.clone(),
                    active: true,
                    last_refresh: None,
                });
            }
            let feed = self.clone();
            tokio::spawn(async move {
                while let Ok((packets, _)) = sender.read_rtcp().await {
                    if i == 1 && packets.iter().any(|p| p.as_any().is::<Pli>()) {
                        feed.keyframe().await;
                    }
                }
            });
        }
        let feed = self.clone();
        pc.on_peer_connection_state_change(Box::new(move |state| {
            let feed = feed.clone();
            Box::pin(async move {
                if video && state == RTCPeerConnectionState::Connected {
                    feed.keyframe().await;
                }
            })
        }));
        Ok(gate)
    }
}
/// Pauses a subscriber without replacing their audio sender or ICE transport.
pub struct VideoGate {
    sender: Arc<webrtc::rtp_transceiver::rtp_sender::RTCRtpSender>,
    feed: Arc<Feed>,
    active: bool,
    last_refresh: Option<Instant>,
}
impl VideoGate {
    /// Only a live subscription can ask for a refresh. The publication also
    /// coalesces these with downstream RTCP feedback from other subscribers.
    pub async fn refresh(&mut self) {
        if !self.active
            || !self.feed.allowed.load(Relaxed)
            || self
                .last_refresh
                .is_some_and(|t| t.elapsed() < Duration::from_secs(2))
        {
            return;
        }
        self.last_refresh = Some(Instant::now());
        self.feed.keyframe().await;
    }
    pub async fn set(&mut self, on: bool) -> Result<()> {
        if on == self.active {
            return Ok(());
        }
        // An idle VP8 track keeps the negotiated encoder binding alive for resumption.
        let output = if on {
            self.feed.tracks[1].clone()
        } else {
            transport::tracks()[1].clone()
        };
        self.sender.replace_track(Some(output)).await?;
        self.active = on;
        if on {
            self.feed.keyframe().await;
        }
        Ok(())
    }
}
pub fn validate(sdp: &str, up: bool, video: bool) -> Result<()> {
    let media: Vec<_> = sdp.lines().filter(|l| l.starts_with("m=")).collect();
    ensure!(
        media.len() == 1 + usize::from(video)
            && media[0].starts_with("m=audio ")
            && (!video || media[1].starts_with("m=video ")),
        "invalid media"
    );
    let expected = if up { "a=sendonly" } else { "a=recvonly" };
    let sections = sdp.split("\nm=").skip(1);
    let mut matched = 0;
    for section in sections {
        let mut directions = section.lines().filter(|l| {
            matches!(
                *l,
                "a=sendonly" | "a=recvonly" | "a=inactive" | "a=sendrecv"
            )
        });
        ensure!(
            directions.next() == Some(expected) && directions.next().is_none(),
            "invalid direction"
        );
        matched += 1;
    }
    ensure!(matched == media.len(), "invalid session");
    ensure!(
        !sdp.contains("a=simulcast")
            && !sdp.contains("a=rid:")
            && sdp.matches("a=ssrc:").count() <= 16,
        "unsupported layers"
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_direction_confusion_and_extra_sections() {
        let recv = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=recvonly\r\n";
        assert!(validate(recv, false, false).is_ok());
        assert!(validate(recv, true, false).is_err());
        assert!(validate(&format!("{recv}{recv}"), false, true).is_err());
        assert!(validate(&format!("{recv}a=sendrecv\r\n"), false, false).is_err());
        assert!(validate(&format!("{recv}a=rid:1 recv\r\n"), false, false).is_err());
    }
}
