//! Server-owned mode changes. The third member's unique ID identifies one transition.
use super::{Mode, Publication, Room, json};
use std::collections::BTreeSet;

pub enum Route {
    Direct,
    Preparing {
        third: String,
        ready: BTreeSet<String>,
    },
    Sfu,
}
impl Route {
    pub fn new(mode: Mode) -> Self {
        if mode == Mode::Sfu {
            Self::Sfu
        } else {
            Self::Direct
        }
    }
    pub fn preparing(uid: &str) -> Self {
        Self::Preparing {
            third: uid.into(),
            ready: BTreeSet::new(),
        }
    }
    pub fn is_direct(&self) -> bool {
        matches!(self, Self::Direct)
    }
    pub fn is_sfu(&self) -> bool {
        matches!(self, Self::Sfu)
    }
    pub fn pending(&self) -> Option<&str> {
        match self {
            Self::Preparing { third, .. } => Some(third),
            _ => None,
        }
    }
    pub fn name(&self) -> &'static str {
        match self {
            Self::Direct => "p2p",
            Self::Preparing { .. } => "switching",
            Self::Sfu => "sfu",
        }
    }
}
impl<F: Publication> Room<F> {
    pub(super) fn direct(
        &self,
        uid: &str,
        target: &str,
        kind: &str,
        sdp: &str,
    ) -> Result<(), &'static str> {
        if !self.route.is_direct()
            || self.members.len() != 2
            || uid == target
            || sdp.len() >= 48000
            || !sdp.starts_with("v=0")
            || kind != if uid < target { "offer" } else { "answer" }
        {
            return Err("denied");
        }
        let recipient = self.members.get(target).ok_or("denied")?;
        recipient
            .tx
            .try_send(json!({"op":"direct","from":uid,"kind":kind,"sdp":sdp}))
            .map_err(|_| "busy")
    }
    pub(super) fn ready(&mut self, uid: &str, epoch: &str) -> Result<(), &'static str> {
        if let Route::Preparing { third, ready } = &mut self.route
            && third == epoch
        {
            ready.insert(uid.into());
            if ready.len() == self.members.len() {
                self.route = Route::Sfu;
                self.snapshot();
            }
        }
        Ok(())
    }
    pub(super) fn restore_pair(&mut self) {
        self.route = Route::Direct;
        for m in self.members.values_mut() {
            m.feed.permit(false);
            m.feed = F::new(m.allowed);
        }
    }
    pub fn abort(&mut self, epoch: &str) {
        if self.route.pending() == Some(epoch) {
            self.remove(epoch)
        }
    }
}
