use super::Counters;
use anyhow::{Result, ensure};
use avatar_transport::{self as transport, Output, Peer};
use std::sync::{
    Arc, Mutex, Weak,
    atomic::{AtomicBool, AtomicU32, Ordering::Relaxed},
};
use tokio::time::{Duration, Instant};
use webrtc::{
    peer_connection::peer_connection_state::RTCPeerConnectionState,
    rtcp::payload_feedbacks::picture_loss_indication::PictureLossIndication as Pli,
    rtp_transceiver::rtp_codec::RTPCodecType, track::track_local::TrackLocalWriter,
};
pub struct Feed {
    pub allowed: AtomicBool,
    tracks: [Output; 2],
    source: Mutex<Weak<webrtc::peer_connection::RTCPeerConnection>>,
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
            source: Mutex::new(Weak::new()),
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
        {
            let mut slot = self
                .source
                .lock()
                .map_err(|_| anyhow::anyhow!("publisher lock"))?;
            ensure!(
                slot.upgrade()
                    .is_none_or(|old| old.connection_state() == RTCPeerConnectionState::Closed),
                "already publishing"
            );
            self.ssrc.store(0, Relaxed);
            self.low_ssrc.store(0, Relaxed);
            *slot = Arc::downgrade(pc);
        }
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
        let Some(pc) = self.source.lock().ok().and_then(|s| s.upgrade()) else {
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
        if video {
            // A restart may replace the nominated pair while the peer still
            // reports Connected. Refresh once the new route can carry RTP.
            let feed = self.clone();
            let mut initial = true;
            pc.dtls_transport()
                .ice_transport()
                .on_selected_candidate_pair_change(Box::new(move |_| {
                    if std::mem::take(&mut initial) {
                        return Box::pin(async {});
                    }
                    let feed = feed.clone();
                    Box::pin(async move { feed.keyframe().await })
                }));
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
