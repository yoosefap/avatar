//! Capture compound reports before the endpoint tries to map their first SSRC
//! to a remote track. Each local sender has its own bounded control queue.
use super::{Feedback, requests_keyframe};
use rtc::rtcp::transport_feedbacks::transport_layer_nack::TransportLayerNack;
use rtc::{
    interceptor::{Interceptor, Packet, StreamInfo, TaggedPacket, interceptor},
    sansio,
    shared::error::Error,
};
use std::sync::{Arc, Mutex};
use tokio::sync::mpsc;

type Sink = (u32, mpsc::Sender<Feedback>);
#[derive(Default, Clone)]
pub(super) struct Routes(Arc<Mutex<Vec<Sink>>>);
impl Routes {
    pub fn register(&self, ssrc: u32) -> Option<mpsc::Receiver<Feedback>> {
        let mut sinks = self.0.lock().ok()?;
        if sinks.len() >= 3 || sinks.iter().any(|(s, _)| *s == ssrc) {
            return None;
        }
        let (tx, rx) = mpsc::channel(16);
        sinks.push((ssrc, tx));
        Some(rx)
    }
    fn route(&self, batch: &[Box<dyn rtc::rtcp::Packet>]) {
        let Ok(sinks) = self.0.lock() else { return };
        for (ssrc, sink) in sinks.iter() {
            let mut result = Feedback::default();
            for packet in batch {
                result.refresh |= requests_keyframe(packet.as_ref(), *ssrc);
                if let Some(nack) = packet.as_any().downcast_ref::<TransportLayerNack>()
                    && nack.media_ssrc == *ssrc
                {
                    result.missing.extend(
                        nack.nacks
                            .iter()
                            .copied()
                            .flatten()
                            .take(32 - result.missing.len()),
                    );
                }
            }
            if result.refresh || !result.missing.is_empty() {
                let _ = sink.try_send(result);
            }
        }
    }
}

#[derive(Interceptor)]
pub(super) struct Tap<P: Interceptor> {
    #[next]
    pub inner: P,
    pub routes: Routes,
}
#[interceptor]
impl<P: Interceptor> Tap<P> {
    #[overrides]
    fn handle_read(&mut self, msg: TaggedPacket) -> Result<(), Self::Error> {
        if let Packet::Rtcp(batch) = &msg.message {
            self.routes.route(batch);
        }
        self.inner.handle_read(msg)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rtc::rtcp::{
        payload_feedbacks::picture_loss_indication::PictureLossIndication,
        transport_feedbacks::transport_layer_nack::NackPair,
    };
    #[test]
    fn compound_feedback_routes_only_to_matching_ssrc_and_bounds_nacks() {
        let routes = Routes::default();
        let mut a = routes.register(1).unwrap();
        let mut b = routes.register(2).unwrap();
        let mut idle = routes.register(3).unwrap();
        assert!(routes.register(4).is_none());
        routes.route(&[
            Box::new(PictureLossIndication {
                sender_ssrc: 4,
                media_ssrc: 2,
            }),
            Box::new(TransportLayerNack {
                sender_ssrc: 4,
                media_ssrc: 1,
                nacks: (0..64).map(NackPair::new).collect(),
            }),
        ]);
        let first = a.try_recv().unwrap();
        assert!(!first.refresh);
        assert_eq!(first.missing, (0..32).collect::<Vec<_>>());
        let second = b.try_recv().unwrap();
        assert!(second.refresh && second.missing.is_empty());
        assert!(idle.try_recv().is_err());
    }
}
