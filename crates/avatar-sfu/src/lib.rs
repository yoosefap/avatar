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
    low_ssrc: AtomicU32,
    preview: Output,
    last: std::sync::Mutex<Option<Instant>>,
}
impl avatar_core::Publication for Feed {
    fn new(allowed: bool) -> Arc<Self> {
        Arc::new(Self {
            allowed: AtomicBool::new(allowed),
            tracks: transport::tracks(),
            source: OnceLock::new(),
            ssrc: 0.into(),
            low_ssrc: 0.into(),
            preview: transport::preview(),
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
                let low = video && track.rid() == "q";
                if video {
                    let source = if low { &feed.low_ssrc } else { &feed.ssrc };
                    source.store(track.ssrc(), Relaxed);
                }
                let out = if low {
                    &feed.preview
                } else {
                    &feed.tracks[usize::from(video)]
                };
                while let Ok((mut pkt, _)) = track.read_rtp().await {
                    if !feed.allowed.load(Relaxed) {
                        continue;
                    }
                    // Inbound extension IDs belong to the publisher's SDP only.
                    pkt.header.extension = false;
                    pkt.header.extensions.clear();
                    pkt.header.extensions_padding = 0;
                    pkt.header.extension_profile = 0;
                    pkt.header.csrc.clear();
                    stats.packets.fetch_add(1, Relaxed);
                    stats.bytes.fetch_add(pkt.payload.len() as u64, Relaxed);
                    if let Err(error) = out.write_rtp(&pkt).await
                        && stats.errors.fetch_add(1, Relaxed) < 8
                    {
                        // The library combines per-binding errors into text. Only emit
                        // known categories, never the message or connection details.
                        let detail = error.to_string().to_ascii_lowercase();
                        let category = [
                            "10054",
                            "10049",
                            "10051",
                            "10065",
                            "10040",
                            "10022",
                            "10038",
                            "10013",
                            "10057",
                            "10050",
                            "10055",
                            "10061",
                            "10004",
                            "os error",
                            "closed",
                            "pipe",
                            "short",
                            "extension",
                            "buffer",
                            "header",
                            "marshal",
                            "padding",
                            "sequence",
                            "srtp",
                            "candidate",
                            "route",
                            "length",
                            "size",
                            "stream",
                            "transport",
                            "channel",
                            "session",
                            "interceptor",
                            "track",
                            "rtp",
                            "ice",
                        ]
                        .into_iter()
                        .find(|code| detail.contains(code))
                        .unwrap_or("other");
                        eprintln!("RTP write category={category} video={video} low={low}");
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
        let sources = [self.ssrc.load(Relaxed), self.low_ssrc.load(Relaxed)];
        if sources == [0, 0] {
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
        for media_ssrc in sources.into_iter().filter(|v| *v != 0) {
            let _ = pc
                .write_rtcp(&[Box::new(Pli {
                    sender_ssrc: 0,
                    media_ssrc,
                })])
                .await;
        }
    }
    pub async fn subscribe(
        self: &Arc<Self>,
        pc: &Peer,
        video: bool,
        layered: bool,
    ) -> Result<Option<VideoGate>> {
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
                    low: false,
                    preview: None,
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
        if layered && let Some(gate) = &mut gate {
            // Independent receiver SSRCs preserve each layer's RTP history on switches.
            let sender = pc.add_track(transport::preview()).await?;
            gate.preview = Some(sender.clone());
            let feed = self.clone();
            tokio::spawn(async move {
                while let Ok((packets, _)) = sender.read_rtcp().await {
                    if packets.iter().any(|p| p.as_any().is::<Pli>()) {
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
    low: bool,
    preview: Option<Arc<webrtc::rtp_transceiver::rtp_sender::RTCRtpSender>>,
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
    pub async fn set(&mut self, on: bool, prefer_low: bool) -> Result<bool> {
        let low =
            on && prefer_low && self.preview.is_some() && self.feed.low_ssrc.load(Relaxed) != 0;
        if self.active == on && self.low == low {
            return Ok(low);
        }
        // Unbind the previous output before enabling another one. Audio stays bound.
        if self.active && !self.low {
            self.sender
                .replace_track(Some(transport::tracks()[1].clone()))
                .await?;
        }
        if self.low
            && let Some(sender) = &self.preview
        {
            sender.replace_track(Some(transport::preview())).await?;
        }
        self.active = false;
        self.low = false;
        if on {
            if low {
                if let Some(sender) = &self.preview {
                    sender
                        .replace_track(Some(self.feed.preview.clone()))
                        .await?;
                }
            } else {
                self.sender
                    .replace_track(Some(self.feed.tracks[1].clone()))
                    .await?;
            }
            self.active = true;
            self.low = low;
            self.feed.keyframe().await;
        }
        Ok(low)
    }
}
pub fn validate(sdp: &str, up: bool, video: bool) -> Result<()> {
    validate_layers(sdp, up, video, false).map(|_| ())
}
pub fn validate_layers(sdp: &str, up: bool, video: bool, enabled: bool) -> Result<bool> {
    let dual =
        enabled && !up && video && sdp.lines().filter(|l| l.starts_with("m=video ")).count() == 2;
    let media: Vec<_> = sdp.lines().filter(|l| l.starts_with("m=")).collect();
    ensure!(
        media.len() == 1 + usize::from(video) + usize::from(dual)
            && media[0].starts_with("m=audio ")
            && (!video || media[1].starts_with("m=video ")),
        "invalid media"
    );
    let expected = if up { "a=sendonly" } else { "a=recvonly" };
    let sections = sdp.split("\nm=").skip(1);
    let mut matched = 0;
    for section in sections {
        // Splitting on LF + m= leaves the preceding CR on a section's last line.
        let mut directions = section
            .strip_suffix('\r')
            .unwrap_or(section)
            .lines()
            .filter(|l| {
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
    ensure!(sdp.matches("a=ssrc:").count() <= 16, "too many sources");
    let layered = sdp.contains("a=simulcast") || sdp.contains("a=rid:");
    if layered {
        ensure!(enabled && up && video, "unsupported layers");
        let (_, v) = sdp
            .split_once("\nm=video ")
            .ok_or_else(|| anyhow::anyhow!("missing video"))?;
        let attrs = ["a=rid:q send", "a=rid:f send", "a=simulcast:send q;f"];
        ensure!(
            sdp.matches("a=rid:").count() == 2
                && sdp.matches("a=simulcast").count() == 1
                && attrs.iter().all(|a| v.lines().any(|l| l == *a)),
            "invalid layers"
        );
    }
    Ok(dual || layered)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_only_the_two_bounded_send_layers() {
        let offer = "v=0\r\nm=audio 9 RTP/SAVPF 111\r\na=sendonly\r\nm=video 9 RTP/SAVPF 96\r\na=sendonly\r\na=rid:q send\r\na=rid:f send\r\na=simulcast:send q;f\r\n";
        assert!(validate_layers(offer, true, true, true).unwrap());
        assert!(validate(offer, true, true).is_err());
        assert!(validate_layers(&format!("{offer}a=rid:h send\r\n"), true, true, true).is_err());
        assert!(validate_layers(&offer.replace("q;f", "f;q"), true, true, true).is_err());
    }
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
