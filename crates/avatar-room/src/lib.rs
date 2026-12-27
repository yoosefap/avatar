//! In-memory room policy independent of the WebRTC implementation.
use avatar_core::{Action, CAPACITY, CLASS_CAPACITY, Mode, Publication, ROOM_LINKS, id};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::{OwnedSemaphorePermit, Semaphore, TryAcquireError, mpsc};
#[derive(Serialize)]
#[serde(bound = "")]
pub struct Member<F> {
    pub name: String,
    pub host: bool,
    pub hand: bool,
    pub allowed: bool,
    pub recording: bool,
    pub consent: bool,
    pub sharing: bool,
    pub camera: Option<bool>,
    #[serde(skip)]
    pub feed: Arc<F>,
    #[serde(skip)]
    pub tx: mpsc::Sender<Value>,
}
mod topology;
pub struct Room<F> {
    pub mode: Mode,
    pub protected_audio: bool,
    pub route: topology::Route,
    pub owner: String,
    pub members: BTreeMap<String, Member<F>>,
    pub locked: bool,
    pub classroom: bool,
    slots: Arc<Semaphore>,
    empty_since: Instant,
    ended: bool,
}
impl<F: Publication> Room<F> {
    pub fn new(classroom: bool) -> Self {
        Self::with_mode(classroom, Mode::Sfu)
    }
    pub fn with_mode(classroom: bool, mode: Mode) -> Self {
        let mode = if classroom { Mode::Sfu } else { mode };
        Self {
            route: topology::Route::new(mode),
            mode,
            protected_audio: false,
            owner: id(),
            members: Default::default(),
            locked: false,
            classroom,
            slots: Arc::new(Semaphore::new(ROOM_LINKS)),
            empty_since: Instant::now(),
            ended: false,
        }
    }
    pub fn expired(&self) -> bool {
        self.ended
            || self.members.is_empty() && self.empty_since.elapsed() > Duration::from_secs(900)
    }
    /// Each granted speaker uses one uplink and up to seats - 1 subscriptions.
    fn publisher_limit(&self, seats: usize) -> usize {
        let limit = CAPACITY.min(ROOM_LINKS / seats.max(1));
        if self.classroom && seats > 30 {
            limit.min(3)
        } else {
            limit
        }
    }
    fn publishers(&self) -> usize {
        self.members.values().filter(|m| m.allowed).count()
    }
    /// Retained sessions and peers still closing also consume a slot.
    pub fn reserve_link(&self) -> Result<OwnedSemaphorePermit, TryAcquireError> {
        self.slots.clone().try_acquire_owned()
    }
    pub fn active_links(&self) -> usize {
        ROOM_LINKS - self.slots.available_permits()
    }
    pub fn join(
        &mut self,
        uid: &str,
        name: &str,
        owner: &str,
        tx: mpsc::Sender<Value>,
    ) -> Result<(), &'static str> {
        let host = owner == self.owner;
        if !owner.is_empty() && !host {
            return Err("denied");
        }
        if self.locked && !host {
            return Err("locked");
        }
        if self.route.pending().is_some() {
            return Err("switching");
        }
        let seats = self.members.len() + 1;
        let capacity = if self.classroom {
            CLASS_CAPACITY
        } else {
            CAPACITY
        };
        if seats > capacity
            || (self.mode == Mode::P2p && seats > 2)
            || (self.classroom
                && self.publishers() + usize::from(host) > self.publisher_limit(seats))
        {
            return Err("full");
        }
        if name.trim().is_empty() || name.chars().count() > 40 || name.chars().any(char::is_control)
        {
            return Err("name");
        }
        let allowed = host || !self.classroom;
        self.clear_recording();
        self.members.insert(
            uid.into(),
            Member {
                name: name.trim().into(),
                host,
                allowed,
                hand: false,
                recording: false,
                consent: false,
                sharing: false,
                camera: None,
                feed: F::new(allowed),
                tx,
            },
        );
        if self.route.is_direct() && self.members.len() == 3 {
            self.route = topology::Route::preparing(uid);
        }
        self.snapshot();
        Ok(())
    }
    pub fn remove(&mut self, uid: &str) {
        if let Some(m) = self.members.remove(uid) {
            self.clear_recording();
            m.feed.permit(false);
            if let Some(third) = self.route.pending() {
                if third == uid {
                    self.restore_pair()
                } else {
                    self.route = topology::Route::Sfu;
                }
            }
            if self.members.is_empty() {
                self.empty_since = Instant::now();
            }
            self.snapshot();
        }
    }
    fn clear_recording(&mut self) {
        for member in self.members.values_mut() {
            member.recording = false;
            member.consent = false;
        }
    }
    fn broadcast(&self, value: Value) {
        for m in self.members.values() {
            let _ = m.tx.try_send(value.clone());
        }
    }
    pub fn snapshot(&self) {
        self.broadcast(json!({"op":"state","mode":self.mode,"route":self.route.name(),"epoch":self.route.pending(),"members":self.members,"locked":self.locked,"classroom":self.classroom,"protectedAudio":self.protected_audio,"publisherLimit":self.publisher_limit(self.members.len())}));
    }
    pub fn apply(&mut self, uid: &str, action: Action) -> Result<(), &'static str> {
        if !self.members.contains_key(uid) {
            return Err("gone");
        }
        match &action {
            Action::Direct { target, kind, sdp } => return self.direct(uid, target, kind, sdp),
            Action::Reice { target } if self.route.is_direct() && target.as_str() < uid => {
                return self
                    .members
                    .get(target)
                    .ok_or("denied")?
                    .tx
                    .try_send(json!({"op":"reice","from":uid}))
                    .map_err(|_| "busy");
            }
            Action::ReceiveLimit { target, level }
                if self.route.is_direct() && target != uid && *level <= 3 =>
            {
                return self
                    .members
                    .get(target)
                    .ok_or("denied")?
                    .tx
                    .try_send(json!({"op":"receive_limit","from":uid,"level":level}))
                    .map_err(|_| "busy");
            }
            Action::Fallback { target }
                if self.mode == Mode::Auto
                    && self.route.is_direct()
                    && target != uid
                    && self.members.contains_key(target) =>
            {
                self.route = topology::Route::Sfu;
                self.snapshot();
                return Ok(());
            }
            Action::Ready { epoch } => return self.ready(uid, epoch),
            Action::Abort { epoch } => {
                self.abort(epoch);
                return Ok(());
            }
            _ => {}
        }
        let grants_full = self.publishers() >= self.publisher_limit(self.members.len());
        let requested = self.members.values().any(|m| m.recording);
        let me = self.members.get_mut(uid).ok_or("gone")?;
        match action {
            Action::Chat { text } if !text.trim().is_empty() && text.len() <= 2000 => {
                let msg = json!({"op":"chat","from":uid,"name":me.name,"text":text.trim()});
                self.broadcast(msg);
                return Ok(());
            }
            Action::Hand { on } => me.hand = on,
            Action::Record { on: true } if me.host && !requested => {
                me.recording = true;
                me.consent = true;
            }
            Action::Record { on: false } if me.recording => self.clear_recording(),
            Action::Consent { on: true } if requested => me.consent = true,
            Action::Consent { on: false } if requested => self.clear_recording(),
            Action::Share { on } if me.allowed => me.sharing = on,
            Action::Camera { on } if me.allowed => me.camera = Some(on),
            Action::Lock { on } if me.host => self.locked = on,
            Action::Permit { target, on } if me.host && self.route.is_sfu() => {
                let m = self
                    .members
                    .get_mut(&target)
                    .filter(|m| !m.host)
                    .ok_or("denied")?;
                if on && !m.allowed && grants_full {
                    return Err("publisher_limit");
                }
                m.allowed = on;
                m.feed.permit(on);
                if !on {
                    m.sharing = false;
                    m.camera = None;
                }
            }
            Action::Kick { target } if me.host => {
                if self.members.get(&target).is_none_or(|m| m.host) {
                    return Err("denied");
                }
                self.remove(&target);
                return Ok(());
            }
            Action::End if me.host => {
                for m in self.members.values() {
                    m.feed.permit(false);
                }
                self.members.clear();
                self.locked = true;
                self.owner = id();
                self.ended = true;
            }
            _ => return Err("denied"),
        }
        self.snapshot();
        Ok(())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
    struct TestFeed(AtomicBool);
    impl Publication for TestFeed {
        fn new(on: bool) -> Arc<Self> {
            Arc::new(Self(on.into()))
        }
        fn permit(self: &Arc<Self>, on: bool) {
            self.0.store(on, Relaxed);
        }
    }
    #[test]
    fn classroom_admission_reserves_space_for_speakers_and_listeners() {
        let mut r = Room::<TestFeed>::new(true);
        let owner = r.owner.clone();
        let join = |room: &mut Room<TestFeed>, n: usize, key: &str| {
            room.join(&n.to_string(), "seat", key, mpsc::channel(8).0)
        };
        join(&mut r, 0, &owner).unwrap();
        let permit = |n: usize, on| Action::Permit {
            target: n.to_string(),
            on,
        };
        for n in 1..CAPACITY {
            join(&mut r, n, "").unwrap();
            r.apply("0", permit(n, true)).unwrap();
        }
        assert_eq!(join(&mut r, CAPACITY, ""), Err("full"));
        for n in 3..CAPACITY {
            r.apply("0", permit(n, false)).unwrap();
        }
        for n in CAPACITY..CLASS_CAPACITY {
            join(&mut r, n, "").unwrap();
        }
        assert_eq!(join(&mut r, CLASS_CAPACITY, ""), Err("full"));
        assert_eq!(r.apply("0", permit(3, true)), Err("publisher_limit"));
        assert!(!r.members["3"].feed.0.load(Relaxed));
        r.apply("0", permit(1, true)).unwrap();
        r.apply("0", permit(1, false)).unwrap();
        r.apply("0", permit(3, true)).unwrap();
        assert_eq!(r.publishers(), 3);
        r.remove("15");
        assert_eq!(join(&mut r, 15, &owner), Err("full"));
        assert_eq!(r.publisher_limit(30), 4);
        assert_eq!(r.publisher_limit(31), 3);
        assert_eq!(
            r.publisher_limit(CLASS_CAPACITY) * CLASS_CAPACITY,
            ROOM_LINKS
        );
        for seats in 1..=CLASS_CAPACITY {
            let grants = seats.min(r.publisher_limit(seats));
            assert!(seats * grants <= ROOM_LINKS);
        }
    }
    #[test]
    fn reservations_do_not_overcommit_during_churn() {
        let r = Room::<TestFeed>::new(false);
        let leases: Vec<_> = (0..ROOM_LINKS).map(|_| r.reserve_link().unwrap()).collect();
        assert_eq!(r.active_links(), ROOM_LINKS);
        assert!(r.reserve_link().is_err());
        drop(leases);
        assert_eq!(r.active_links(), 0);
    }
    #[test]
    fn classroom_bounds() {
        let mut r = Room::<TestFeed>::new(true);
        let owner = r.owner.clone();
        let (tx, _rx) = mpsc::channel(64);
        assert!(r.join("x", "x", "wrong", tx.clone()).is_err());
        r.join("h", "t", &owner, tx.clone()).unwrap();
        r.join("g", "s", "", tx.clone()).unwrap();
        assert!(!r.members["g"].feed.0.load(Relaxed));
        assert!(r.apply("g", Action::Camera { on: true }).is_err());
        r.apply("h", Action::Camera { on: false }).unwrap();
        assert_eq!(r.members["h"].camera, Some(false));
        assert!(r.apply("g", Action::Record { on: true }).is_err());
        r.apply("h", Action::Record { on: true }).unwrap();
        assert!(r.members["h"].recording);
        assert!(!r.members["g"].consent);
        r.apply("g", Action::Consent { on: true }).unwrap();
        assert!(r.members.values().all(|m| m.consent));
        r.apply("g", Action::Consent { on: false }).unwrap();
        assert!(!r.members["h"].recording);
        r.apply("h", Action::Record { on: true }).unwrap();
        assert!(!r.members["g"].consent);
        r.apply("h", Action::Record { on: false }).unwrap();
        assert!(!r.members["h"].recording);
        assert!(r.apply("g", Action::Lock { on: true }).is_err());
        assert!(r.apply("g", Action::Kick { target: "h".into() }).is_err());
        r.apply("h", Action::Lock { on: true }).unwrap();
        assert_eq!(r.join("x", "x", "", tx), Err("locked"));
        r.apply("h", Action::Kick { target: "g".into() }).unwrap();
        assert!(!r.members.contains_key("g"));
        r.apply("h", Action::End).unwrap();
        assert!(r.expired());
    }
    fn pair(mode: Mode) -> Room<TestFeed> {
        let mut room = Room::with_mode(false, mode);
        for name in ["a", "b"] {
            room.join(name, name, "", mpsc::channel(16).0).unwrap();
        }
        room
    }
    #[test]
    fn direct_policy_and_signaling() {
        let mut r = pair(Mode::P2p);
        assert!(r.route.is_direct());
        assert_eq!(r.join("c", "C", "", mpsc::channel(8).0), Err("full"));
        assert!(Room::<TestFeed>::with_mode(true, Mode::Auto).route.is_sfu());
        let direct = |to: &str| Action::Direct {
            target: to.into(),
            kind: "offer".into(),
            sdp: "v=0".into(),
        };
        assert_eq!(r.apply("a", direct("outside")), Err("denied"));
        assert_eq!(r.apply("a", direct("a")), Err("denied"));
        assert_eq!(r.apply("b", direct("a")), Err("denied"));
        assert_eq!(
            r.apply("a", Action::Fallback { target: "b".into() }),
            Err("denied")
        );
        let mut auto = pair(Mode::Auto);
        auto.apply("a", Action::Fallback { target: "b".into() })
            .unwrap();
        assert!(auto.route.is_sfu());
        assert_eq!(auto.apply("a", direct("b")), Err("denied"));
    }
    #[test]
    fn abort_then_commit_only_after_three_distinct_acks() {
        let mut r = pair(Mode::Auto);
        r.join("c", "C", "", mpsc::channel(8).0).unwrap();
        assert_eq!(r.join("d", "D", "", mpsc::channel(8).0), Err("switching"));
        r.abort("c");
        assert!(r.route.is_direct());
        assert_eq!(r.members.len(), 2);
        r.join("d", "D", "", mpsc::channel(8).0).unwrap();
        r.abort("c");
        let ack = |s: &str| Action::Ready { epoch: s.into() };
        r.apply("d", ack("c")).unwrap();
        for uid in ["a", "a", "b"] {
            r.apply(uid, ack("d")).unwrap();
        }
        assert_eq!(r.route.pending(), Some("d"));
        r.apply("d", ack("d")).unwrap();
        r.remove("d");
        assert!(r.route.is_sfu());
    }
    #[test]
    fn direct_is_unicast_and_sender_is_authenticated() {
        let mut r = Room::<TestFeed>::with_mode(false, Mode::P2p);
        let (tx, mut a) = mpsc::channel(10);
        r.join("a", "A", "", tx).unwrap();
        let (tx, mut b) = mpsc::channel(10);
        r.join("b", "B", "", tx).unwrap();
        r.apply(
            "a",
            Action::Direct {
                target: "b".into(),
                kind: "offer".into(),
                sdp: "v=0".into(),
            },
        )
        .unwrap();
        assert_eq!(a.len(), 2);
        assert_eq!(a.try_recv().unwrap()["op"], "state");
        assert_eq!(b.try_recv().unwrap()["route"], "p2p");
        assert_eq!(b.try_recv().unwrap()["from"], "a");
        let limit = |target: &str, level| Action::ReceiveLimit {
            target: target.into(),
            level,
        };
        assert!(r.apply("a", limit("a", 2)).is_err());
        assert!(r.apply("a", limit("b", 4)).is_err());
        assert!(r.apply("c", limit("b", 2)).is_err());
        r.apply("b", limit("a", 3)).unwrap();
        a.try_recv().unwrap();
        assert_eq!(
            a.try_recv().unwrap(),
            json!({"op":"receive_limit","from":"b","level":3})
        );
        r.route = topology::Route::Sfu;
        assert!(r.apply("a", limit("b", 2)).is_err());
    }

    #[test]
    fn capacity() {
        let mut r = Room::<TestFeed>::new(false);
        for n in 0..=CAPACITY {
            assert_eq!(
                r.join(&n.to_string(), "guest", "", mpsc::channel(10).0)
                    .is_ok(),
                n < CAPACITY
            );
        }
    }
}
