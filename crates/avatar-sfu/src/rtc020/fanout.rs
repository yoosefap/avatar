use super::*;
use avatar_transport::rtc020::{Incoming, Peer, codecs};
use std::sync::atomic::AtomicUsize;
use tokio::task::JoinSet;

pub(super) struct View {
    ready: Arc<AtomicBool>,
    layer: AtomicUsize,
    changed: tokio::sync::Notify,
}
impl View {
    pub(super) fn active() -> Self {
        Self {
            ready: Arc::new(AtomicBool::new(true)),
            layer: AtomicUsize::new(1),
            changed: tokio::sync::Notify::new(),
        }
    }
    fn enabled(&self, index: usize) -> bool {
        self.ready.load(Acquire) && (index == 0 || self.layer.load(Acquire) == index)
    }
}

pub struct VideoGate {
    view: Arc<View>,
    feed: Arc<Feed>,
    dual: bool,
    last: Option<Instant>,
}
impl VideoGate {
    pub async fn refresh(&mut self) {
        if self
            .last
            .is_none_or(|t| t.elapsed() >= Duration::from_secs(2))
            && self.view.layer.load(Acquire) != 0
        {
            self.last = Some(Instant::now());
            self.feed.keyframe();
        }
    }
    pub async fn set(&mut self, on: bool, low: bool) -> anyhow::Result<bool> {
        let low = on && low && self.dual && self.feed.preview.load(Acquire);
        let layer = if !on {
            0
        } else if low {
            2
        } else {
            1
        };
        if self.view.layer.swap(layer, Release) != layer {
            self.view.changed.notify_waiters();
            if on {
                self.feed.keyframe()
            }
        }
        Ok(low)
    }
}

// Cache only packets actually forwarded to this subscriber, and only in
// their original publication epoch. Slots are indexed by RTP sequence.
struct Entry<T> {
    epoch: u64,
    sequence: u16,
    sent: Instant,
    packet: T,
    retries: u8,
}
struct History<T> {
    slots: Vec<Option<Entry<T>>>,
}
impl<T> History<T> {
    fn new() -> Self {
        Self { slots: Vec::new() }
    }
    fn remember(&mut self, epoch: u64, seq: u16, pkt: T) {
        if self.slots.is_empty() {
            self.slots.resize_with(128, || None);
        }
        self.slots[seq as usize % 128] = Some(Entry {
            epoch,
            sequence: seq,
            sent: Instant::now(),
            packet: pkt,
            retries: 0,
        });
    }
    fn repair(&mut self, epoch: u64, seq: u16) -> Option<&T> {
        let entry = self.slots.get_mut(seq as usize % 128)?.as_mut()?;
        if entry.epoch != epoch
            || epoch & 1 == 0
            || entry.sequence != seq
            || entry.retries >= 3
            || entry.sent.elapsed() > Duration::from_secs(2)
        {
            return None;
        }
        entry.retries += 1;
        Some(&entry.packet)
    }
}
async fn receive<T: Clone>(
    rx: &mut broadcast::Receiver<T>,
    stats: &Counters,
    video: bool,
) -> Result<Option<T>, Error> {
    match rx.recv().await {
        Ok(item) => Ok(Some(item)),
        Err(broadcast::error::RecvError::Lagged(n)) => {
            // Late audio is independently playable. Keep only the newest
            // three packets, bounding both catch-up and work under a live producer.
            // Video may have lost a frame fragment and needs a fresh keyframe.
            let mut skipped = n;
            if !video {
                for _ in 0..16 {
                    if rx.len() <= 3 {
                        break;
                    }
                    match rx.try_recv() {
                        Ok(_) => skipped += 1,
                        Err(broadcast::error::TryRecvError::Lagged(count)) => skipped += count,
                        Err(_) => break,
                    }
                }
            }
            if video || rx.len() > 3 {
                skipped += rx.len() as u64;
                *rx = rx.resubscribe();
            }
            stats.lagged.fetch_add(skipped, Relaxed);
            let counter = if video {
                &stats.video_backlog
            } else {
                &stats.audio_backlog
            };
            counter.fetch_add(skipped, Relaxed);
            Ok(None)
        }
        Err(_) => Err(Error::Closed),
    }
}

struct Layer {
    ssrc: Option<u32>,
    queue: Reorder<Packet>,
    last: Option<Instant>,
}
impl Layer {
    fn new() -> Self {
        Self {
            ssrc: None,
            queue: Reorder::new(),
            last: None,
        }
    }
}
impl Feed {
    fn stats(&self) -> &Counters {
        self.global.get().map_or(&self.counters, Arc::as_ref)
    }
    fn dispatch(&self, epoch: u64, index: usize, pkt: Packet) {
        if self.epoch.load(Acquire) != epoch || epoch & 1 == 0 {
            return;
        }
        let stats = self.stats();
        stats.packets.fetch_add(1, Relaxed);
        stats.bytes.fetch_add(pkt.size() as u64, Relaxed);
        let _ = self.streams[index].send((epoch, Arc::new(pkt)));
    }

    pub(super) async fn ingest(
        &self,
        source: Source,
        pt: u8,
        video: bool,
        rid: Option<u8>,
    ) -> Result<(), Error> {
        let mut layers = [Layer::new(), Layer::new()];
        let mut epoch = self.epoch.load(Acquire);
        let batch_limit = if video { 4 } else { 2 };
        let mut batch = 0;
        let mut start = Instant::now();
        loop {
            // A delayed socket can deliver a burst to many subscribers in one
            // scheduler turn. Give their independent pumps a chance to drain
            // before a single source can fill even the smaller audio ring.
            // Two audio packets can already represent 40 ms. A scheduler
            // yield lets ready receivers drain without waiting for slow ones.
            if batch == batch_limit {
                if start.elapsed() < Duration::from_millis(5) {
                    tokio::task::yield_now().await;
                }
                batch = 0;
                start = Instant::now();
            }
            let deadline = layers.iter().filter_map(|l| l.queue.deadline).min();
            let incoming = match deadline {
                Some(t) if Instant::now() >= t => None,
                Some(t) => timeout_at(t, source.read()).await.ok(),
                None => Some(source.read().await),
            };
            let current = self.epoch.load(Acquire);
            if current != epoch {
                for layer in &mut layers {
                    layer.queue = Reorder::new();
                }
                epoch = current;
            }
            let Some(result) = incoming else {
                for (i, l) in layers.iter_mut().enumerate() {
                    if l.queue.deadline.is_some_and(|t| Instant::now() >= t) {
                        self.refresh[i].store(true, Release);
                        for pkt in l.queue.flush() {
                            self.dispatch(epoch, i + 1, pkt)
                        }
                    }
                }
                continue;
            };
            let pkt = result?;
            batch += 1;
            if pkt.payload_type() != pt {
                return Err(Error::Payload);
            }
            let id = pkt.ssrc();
            let i = if let Some(ext) = rid {
                if let Some(i) = layers.iter().position(|l| l.ssrc == Some(id)) {
                    i
                } else if let Some(low) = pkt.rid(ext) {
                    usize::from(low)
                } else {
                    continue;
                }
            } else {
                0
            };
            let layer = &mut layers[i];
            if *layer.ssrc.get_or_insert(id) != id {
                continue;
            }
            if i == 1 {
                self.preview.store(true, Release)
            }
            if epoch & 1 == 0 {
                self.stats().skipped.fetch_add(1, Relaxed);
                continue;
            }
            if !video {
                self.dispatch(epoch, 0, pkt);
                continue;
            }
            if layer
                .last
                .is_none_or(|t| t.elapsed() >= Duration::from_millis(300))
                && self.refresh[i].swap(false, Acquire)
            {
                layer.last = Some(Instant::now());
                source.refresh(id).await?;
            }
            // The common in-order case does not need a temporary packet vector.
            if layer.queue.next == Some(pkt.sequence()) && layer.queue.pending.is_empty() {
                layer.queue.next = Some(pkt.sequence().wrapping_add(1));
                self.dispatch(epoch, i + 1, pkt);
                continue;
            }
            let (ready, filled) = layer.queue.push(pkt.sequence(), pkt);
            if filled {
                self.filled.fetch_add(1, Relaxed);
            }
            for pkt in ready {
                self.dispatch(epoch, i + 1, pkt)
            }
        }
    }

    pub(super) async fn deliver(
        &self,
        out: &Output,
        index: usize,
        view: &View,
        mut rx: broadcast::Receiver<(u64, Arc<Packet>)>,
    ) -> Result<(), Error> {
        let flag = index.checked_sub(1).map(|i| &self.refresh[i]);
        let stats = self.stats();
        let mut history = History::new();
        let mut active = false;
        let send = async |pkt: &Packet| -> Result<bool, Error> {
            match tokio::time::timeout(Duration::from_millis(250), out.send(pkt)).await {
                Ok(Ok(())) => Ok(true),
                Ok(Err(e)) => {
                    stats.errors.fetch_add(1, Relaxed);
                    Err(e)
                }
                Err(_) => {
                    stats.lagged.fetch_add(1, Relaxed);
                    stats.send_timeouts.fetch_add(1, Relaxed);
                    Ok(false)
                }
            }
        };
        loop {
            if index != 0 && view.layer.load(Acquire) != index {
                // A paused layer must neither retain packets nor wake on every frame.
                drop(rx);
                history = History::new();
                active = false;
                loop {
                    let changed = view.changed.notified();
                    if view.layer.load(Acquire) == index {
                        break;
                    }
                    tokio::select! {
                        _ = changed => {},
                        report = out.feedback() => { report?; }
                    }
                }
                rx = self.streams[index].subscribe();
                continue;
            }
            tokio::select! {
                item=receive(&mut rx,stats,index != 0)=>{
                    let Some((epoch,pkt))=item? else{
                        active=false;
                        if let Some(f)=flag && view.enabled(index) {
                            f.store(true,Release);
                            history=History::new();
                        }
                        continue
                    };
                    if !view.enabled(index) || self.epoch.load(Acquire)!=epoch{
                        if !view.ready.load(Acquire){stats.skipped.fetch_add(1,Relaxed);}
                        active=false;
                        continue
                    }
                    if !active && let Some(f)=flag {f.store(true,Release)}
                    active=send(&pkt).await?;
                    if index!=0 && active {history.remember(epoch,pkt.sequence(),pkt)}
                }
                report=out.feedback()=>{
                    let feedback=report?;
                    let Some(f)=flag else{continue};
                    if !view.enabled(index){continue}
                    if feedback.refresh{f.store(true,Release)}
                    for seq in feedback.missing{
                        if !view.enabled(index){break}
                        if let Some(pkt)=history.repair(self.epoch.load(Acquire),seq)
                            && !send(pkt).await? {active=false;break}
                    }
                }
            }
        }
    }
}

/// A signaling link owns all of its pumps. Dropping one link aborts only its tasks.
pub struct Session {
    pc: Peer,
    tasks: JoinSet<()>,
    feed: Arc<Feed>,
    pt: Vec<u8>,
    rid: Option<u8>,
}
fn rid_id(sdp: &str) -> Option<u8> {
    sdp.lines().find_map(|l| {
        let (id, uri) = l.strip_prefix("a=extmap:")?.split_once(' ')?;
        (uri == "urn:ietf:params:rtp-hdrext:sdes:rtp-stream-id")
            .then(|| id.parse().ok())
            .flatten()
    })
}
impl Session {
    pub fn new(pc: Peer, feed: Arc<Feed>) -> Self {
        Self {
            pc,
            feed,
            tasks: JoinSet::new(),
            pt: Vec::new(),
            rid: None,
        }
    }
    pub async fn start(
        &mut self,
        mut rx: Incoming,
        sdp: String,
        up: bool,
        stats: Arc<Counters>,
    ) -> anyhow::Result<(String, Option<VideoGate>)> {
        let count = sdp.lines().filter(|l| l.starts_with("m=")).count();
        let mut outputs = if up {
            vec![]
        } else {
            self.pc.subscribe(count).await?
        };
        let answer = self.pc.answer_sdp(&sdp).await?;
        self.pt = codecs(&answer)?;
        anyhow::ensure!(self.pt.len() == count, "missing codecs");
        let feed = self.feed.clone();
        let _ = feed.global.set(stats);
        if up {
            self.rid = if sdp.contains("a=simulcast:") {
                Some(rid_id(&sdp).ok_or(Error::Track)?)
            } else {
                None
            };
            let rid = self.rid;
            let pt = self.pt.clone();
            self.tasks.spawn(async move {
                let mut pumps = JoinSet::new();
                let mut seen = [false; 2];
                while let Some((video, source)) = rx.next_source().await {
                    let i = usize::from(video);
                    if std::mem::replace(&mut seen[i], true) {
                        continue;
                    }
                    let f = feed.clone();
                    let payload = pt[i];
                    pumps.spawn(async move {
                        let _ = f
                            .ingest(source, payload, video, if video { rid } else { None })
                            .await;
                    });
                    if seen == [true, true] {
                        break;
                    }
                }
                while pumps.join_next().await.is_some() {}
            });
            Ok((answer, None))
        } else {
            let view = Arc::new(View {
                ready: self.pc.readiness(),
                ..View::active()
            });
            for (i, mut output) in outputs.drain(..).enumerate() {
                output.bind(self.pt[i]);
                let f = feed.clone();
                let v = view.clone();
                let queue = f.streams[i].subscribe();
                self.tasks.spawn(async move {
                    let _ = f.deliver(&output, i, &v, queue).await;
                });
            }
            Ok((
                answer,
                (count > 1).then_some(VideoGate {
                    view,
                    feed,
                    dual: count == 3,
                    last: None,
                }),
            ))
        }
    }
    pub async fn restart(&self, sdp: String) -> anyhow::Result<String> {
        if self.rid.is_some() {
            anyhow::ensure!(rid_id(&sdp) == self.rid, "changed RID mapping")
        }
        let answer = self.pc.answer_sdp(&sdp).await?;
        anyhow::ensure!(codecs(&answer)? == self.pt, "changed payload mapping");
        self.feed.keyframe();
        Ok(answer)
    }
    pub async fn close(mut self) -> Result<(), Error> {
        self.tasks.shutdown().await;
        self.pc.close().await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn replay_is_bounded_and_revocation_invalidates_it() {
        let mut cache = History::new();
        assert_eq!(cache.repair(1, 65535), None);
        assert_eq!(cache.slots.capacity(), 0);
        cache.remember(1, 65535, 42);
        assert_eq!(cache.repair(1, 65535), Some(&42));
        assert_eq!(cache.repair(2, 65535), None);
        assert_eq!(cache.repair(3, 65535), None);
        cache.remember(3, 127, 99);
        assert_eq!(cache.repair(1, 65535), None);
        for _ in 0..3 {
            assert_eq!(cache.repair(3, 127), Some(&99))
        }
        assert_eq!(cache.repair(3, 127), None);
    }
    #[tokio::test]
    async fn video_overrun_discards_the_incomplete_frame() {
        let (tx, mut rx) = broadcast::channel(64);
        let stats = Counters::default();
        for n in 0..65 {
            tx.send(n).unwrap();
        }
        assert_eq!(receive(&mut rx, &stats, true).await.unwrap(), None);
        assert!(rx.is_empty());
        assert_eq!(stats.video_backlog.load(Relaxed), 65);
        assert_eq!(stats.audio_backlog.load(Relaxed), 0);
    }
    #[tokio::test]
    async fn stalled_cursor_skips_backlog_without_blocking_healthy_cursors() {
        let (tx, mut slow) = broadcast::channel(16);
        let mut healthy = [tx.subscribe(), tx.subscribe()];
        let stats = Counters::default();
        for n in 0..256 {
            tx.send(n).unwrap();
            for viewer in &mut healthy {
                assert_eq!(receive(viewer, &stats, false).await.unwrap(), Some(n));
            }
        }
        assert_eq!(receive(&mut slow, &stats, false).await.unwrap(), None);
        assert_eq!(stats.lagged.load(Relaxed), 253);
        assert_eq!(stats.audio_backlog.load(Relaxed), 253);
        assert_eq!(stats.video_backlog.load(Relaxed), 0);
        for n in 253..256 {
            assert_eq!(receive(&mut slow, &stats, false).await.unwrap(), Some(n));
        }
        tx.send(256).unwrap();
        assert_eq!(receive(&mut slow, &stats, false).await.unwrap(), Some(256));
        drop(slow);
        assert_eq!(tx.receiver_count(), 2);
    }
}
