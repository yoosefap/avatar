//! Outgoing RTP must not use an unverified checklist entry during ICE restart.
use super::Peer;
use std::sync::{
    Arc, OnceLock, Weak,
    atomic::{AtomicU64, Ordering},
};
use tokio::sync::{RwLock, RwLockReadGuard, RwLockWriteGuard};
use webrtc::{
    interceptor::{
        Attributes, Error, Interceptor, InterceptorBuilder, RTCPReader, RTCPWriter, RTPReader,
        RTPWriter, stream_info::StreamInfo,
    },
    peer_connection::RTCPeerConnection,
    rtp::packet::Packet,
};

type Writer = Arc<dyn RTPWriter + Send + Sync>;
type Reader = Arc<dyn RTPReader + Send + Sync>;
type ControlIn = Arc<dyn RTCPReader + Send + Sync>;
type ControlOut = Arc<dyn RTCPWriter + Send + Sync>;

#[derive(Clone, Default)]
pub struct Route {
    peer: Arc<OnceLock<Weak<RTCPeerConnection>>>,
    ready: Arc<RwLock<bool>>,
    skipped: Arc<AtomicU64>,
}
impl Route {
    pub fn new(skipped: Arc<AtomicU64>) -> Self {
        Self {
            skipped,
            ..Self::default()
        }
    }
    pub(super) fn attach(&self, pc: &Peer) {
        let _ = self.peer.set(Arc::downgrade(pc));
    }
    pub async fn restart(&self, pc: &Peer, sdp: String) -> anyhow::Result<String> {
        // Drain in-flight writes before the agent discards its pair. New RTP
        // never waits on renegotiation, including on a shared static track.
        let mut ready = self.ready.write().await;
        *ready = false;
        super::answer(pc, sdp).await
    }
    async fn permit(&self) -> Option<RwLockReadGuard<'_, bool>> {
        let current = self.ready.try_read().ok()?;
        if *current {
            return Some(current);
        }
        drop(current);
        let mut ready = self.ready.try_write().ok()?;
        if !*ready && let Some(pc) = self.peer.get().and_then(Weak::upgrade) {
            *ready = pc
                .dtls_transport()
                .ice_transport()
                .get_selected_candidate_pair()
                .await
                .is_some();
        }
        (*ready).then(|| RwLockWriteGuard::downgrade(ready))
    }
}

struct RoutedWriter(Route, Writer);
#[async_trait::async_trait]
impl RTPWriter for RoutedWriter {
    async fn write(&self, p: &Packet, a: &Attributes) -> Result<usize, Error> {
        // Fast path after nomination. Keep the read permit through the UDP write.
        if let Some(_permit) = self.0.permit().await {
            return self.1.write(p, a).await;
        }
        self.0.skipped.fetch_add(1, Ordering::Relaxed);
        Ok(0)
    }
}
impl InterceptorBuilder for Route {
    fn build(&self, _: &str) -> Result<Arc<dyn Interceptor + Send + Sync>, Error> {
        Ok(Arc::new(self.clone()))
    }
}
#[async_trait::async_trait]
impl Interceptor for Route {
    async fn bind_local_stream(&self, _: &StreamInfo, writer: Writer) -> Writer {
        Arc::new(RoutedWriter(self.clone(), writer))
    }
    async fn bind_rtcp_reader(&self, r: ControlIn) -> ControlIn {
        r
    }
    async fn bind_rtcp_writer(&self, w: ControlOut) -> ControlOut {
        w
    }
    async fn bind_remote_stream(&self, _: &StreamInfo, r: Reader) -> Reader {
        r
    }
    async fn unbind_local_stream(&self, _: &StreamInfo) {}
    async fn unbind_remote_stream(&self, _: &StreamInfo) {}
    async fn close(&self) -> Result<(), Error> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use webrtc::interceptor::RTPWriterFn;

    #[tokio::test]
    async fn restart_skips_only_the_unavailable_subscriber() {
        let blocked = Route::default();
        let live = Route::default();
        *live.ready.write().await = true;
        let sink: Writer = Arc::new(RTPWriterFn(Box::new(|_, _| Box::pin(async { Ok(37) }))));
        let a = RoutedWriter(blocked.clone(), sink.clone());
        let b = RoutedWriter(live.clone(), sink);
        let packet = Packet::default();
        let attrs = Attributes::default();
        assert_eq!(a.write(&packet, &attrs).await.unwrap(), 0);
        let mut changing = blocked.ready.write().await;
        assert_eq!(a.write(&packet, &attrs).await.unwrap(), 0);
        assert_eq!(b.write(&packet, &attrs).await.unwrap(), 37);
        *changing = true;
        drop(changing);
        assert_eq!(a.write(&packet, &attrs).await.unwrap(), 37);
        assert_eq!(blocked.skipped.load(Ordering::Relaxed), 2);
        assert_eq!(live.skipped.load(Ordering::Relaxed), 0);
        let _in_flight = blocked.permit().await.unwrap();
        assert!(blocked.ready.try_write().is_err());
    }
}
