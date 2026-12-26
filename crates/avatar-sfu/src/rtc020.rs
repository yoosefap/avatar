//! Single-layer 0.20 publication. The room owns admission and the caller owns task lifetime.
use super::Counters;
use avatar_transport::rtc020::{Error, Output, Outputs, Packet, Source};
use std::sync::{
    Arc,
    atomic::{
        AtomicBool, AtomicU64,
        Ordering::{Acquire, Relaxed, Release},
    },
};
use tokio::time::{Duration, Instant, timeout_at};

const WINDOW: u16 = 32;
const WAIT: Duration = Duration::from_millis(140);

/// Hold only video behind an actual gap. Sequence ordering uses the RTP half range.
struct Reorder<T> {
    next: Option<u16>,
    pending: Vec<(u16, T)>,
    deadline: Option<Instant>,
}
impl<T> Reorder<T> {
    fn new() -> Self {
        Self {
            next: None,
            pending: Vec::new(),
            deadline: None,
        }
    }
    fn flush(&mut self) -> Vec<T> {
        self.deadline = None;
        let next = self.next.unwrap_or_default();
        self.pending
            .sort_unstable_by_key(|(seq, _)| seq.wrapping_sub(next));
        if let Some((seq, _)) = self.pending.last() {
            self.next = Some(seq.wrapping_add(1))
        }
        self.pending.drain(..).map(|(_, pkt)| pkt).collect()
    }
    fn push(&mut self, seq: u16, pkt: T) -> (Vec<T>, bool) {
        let distance = seq.wrapping_sub(self.next.unwrap_or(seq));
        if distance >= 32768 || self.pending.iter().any(|(s, _)| *s == seq) {
            return (vec![], false);
        }
        if distance > WINDOW {
            let mut ready = self.flush();
            ready.push(pkt);
            self.next = Some(seq.wrapping_add(1));
            return (ready, false);
        }
        if distance > 0 {
            self.pending.push((seq, pkt));
            self.deadline.get_or_insert_with(|| Instant::now() + WAIT);
            return (vec![], false);
        }
        let filled = !self.pending.is_empty();
        let mut ready = vec![pkt];
        let mut next = seq.wrapping_add(1);
        while let Some(i) = self.pending.iter().position(|(s, _)| *s == next) {
            ready.push(self.pending.swap_remove(i).1);
            next = next.wrapping_add(1);
        }
        self.next = Some(next);
        if self.pending.is_empty() {
            self.deadline = None
        }
        (ready, filled)
    }
}

pub struct Feed {
    // Odd epochs permit media. Any transition invalidates queued packets.
    epoch: AtomicU64,
    refresh: AtomicBool,
    pub counters: Counters,
    pub filled: AtomicU64,
}
impl avatar_core::Publication for Feed {
    fn new(allowed: bool) -> Arc<Self> {
        Arc::new(Self {
            epoch: AtomicU64::new(allowed.into()),
            refresh: AtomicBool::new(true),
            counters: Default::default(),
            filled: AtomicU64::new(0),
        })
    }
    fn permit(self: &Arc<Self>, on: bool) {
        let mut current = self.epoch.load(Relaxed);
        while current & 1 != u64::from(on) {
            // Every transition flips parity and invalidates queued media.
            match self.epoch.compare_exchange_weak(
                current,
                current.wrapping_add(1),
                Release,
                Relaxed,
            ) {
                Ok(_) => break,
                Err(actual) => current = actual,
            }
        }
        if on {
            self.keyframe()
        }
    }
}
impl Feed {
    pub fn keyframe(&self) {
        self.refresh.store(true, Release)
    }
    pub async fn forward(
        &self,
        [audio, video]: [Source; 2],
        out: Outputs,
        pt: [u8; 2],
    ) -> Result<(), Error> {
        tokio::select! {
            r=self.pump(audio,&out.0,pt[0],false)=>r,
            r=self.pump(video,&out.1,pt[1],true)=>r,
            r=out.0.reports(None)=>r,
            r=out.1.reports(Some(&self.refresh))=>r,
        }
    }

    async fn pump(
        &self,
        source: Source,
        dest: &Output,
        expected: u8,
        video: bool,
    ) -> Result<(), Error> {
        let mut queue = Reorder::<Packet>::new();
        let mut epoch = self.epoch.load(Acquire);
        let mut ssrc = None;
        loop {
            let incoming = match queue.deadline {
                Some(deadline) if Instant::now() >= deadline => None,
                Some(deadline) => timeout_at(deadline, source.read()).await.ok(),
                None => Some(source.read().await),
            };
            let current = self.epoch.load(Acquire);
            if current != epoch {
                queue = Reorder::new();
                epoch = current
            }
            let ready = if let Some(result) = incoming {
                let pkt = result?;
                if pkt.payload_type() != expected || *ssrc.get_or_insert(pkt.ssrc()) != pkt.ssrc() {
                    return Err(Error::Payload);
                }
                if epoch & 1 == 0 {
                    self.counters.skipped.fetch_add(1, Relaxed);
                    continue;
                }
                if video {
                    if self.refresh.swap(false, Acquire) {
                        source.refresh(pkt.ssrc()).await?
                    }
                    let (ready, filled) = queue.push(pkt.sequence(), pkt);
                    if filled {
                        self.filled.fetch_add(1, Relaxed);
                    }
                    ready
                } else {
                    vec![pkt]
                }
            } else {
                self.keyframe();
                queue.flush()
            };
            for pkt in ready {
                if self.epoch.load(Acquire) != epoch {
                    break;
                }
                let size = pkt.size();
                if let Err(e) = dest.send(pkt).await {
                    self.counters.errors.fetch_add(1, Relaxed);
                    return Err(e);
                }
                self.counters.packets.fetch_add(1, Relaxed);
                self.counters.bytes.fetch_add(size as u64, Relaxed);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use avatar_core::Publication;
    #[test]
    fn reorder_wrap_and_ignore_duplicates() {
        let mut q = Reorder::new();
        assert_eq!(q.push(65534, 1).0, [1]);
        assert!(q.push(0, 3).0.is_empty());
        assert!(q.push(0, 4).0.is_empty());
        assert_eq!(q.push(65535, 2), (vec![2, 3], true));
        assert!(q.deadline.is_none());
        assert!(q.push(65535, 2).0.is_empty());
    }
    #[test]
    fn bounded_loss_window() {
        let mut q = Reorder::new();
        q.push(0, 0);
        for n in 2..=33 {
            q.push(n, n);
        }
        assert_eq!(q.pending.len(), 32);
        assert_eq!(q.push(34, 34).0, (2..=34).collect::<Vec<_>>());
        assert!(q.push(1, 1).0.is_empty());
        q.push(37, 37);
        q.push(36, 36);
        assert_eq!(q.flush(), [36, 37]);
        assert!(q.push(35, 35).0.is_empty());
    }
    #[test]
    fn revocation_invalidates_pending_epoch() {
        let feed = Feed::new(true);
        let original = feed.epoch.load(Acquire);
        feed.permit(true);
        assert_eq!(feed.epoch.load(Acquire), original);
        feed.permit(false);
        assert_eq!(feed.epoch.load(Acquire) & 1, 0);
        feed.permit(true);
        assert_ne!(feed.epoch.load(Acquire), original);
    }
}
