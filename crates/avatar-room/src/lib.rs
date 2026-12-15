//! In-memory room policy independent of the WebRTC implementation.
use avatar_core::{Action, CAPACITY, Publication, id};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::mpsc;
#[derive(Serialize)]
#[serde(bound = "")]
pub struct Member<F> {
    pub name: String,
    pub host: bool,
    pub hand: bool,
    pub allowed: bool,
    pub sharing: bool,
    #[serde(skip)]
    pub feed: Arc<F>,
    #[serde(skip)]
    pub tx: mpsc::Sender<Value>,
}
pub struct Room<F> {
    pub owner: String,
    pub members: BTreeMap<String, Member<F>>,
    pub locked: bool,
    pub classroom: bool,
    empty_since: Instant,
    ended: bool,
}
impl<F: Publication> Room<F> {
    pub fn new(classroom: bool) -> Self {
        Self {
            owner: id(),
            members: Default::default(),
            locked: false,
            classroom,
            empty_since: Instant::now(),
            ended: false,
        }
    }
    pub fn expired(&self) -> bool {
        self.ended
            || self.members.is_empty() && self.empty_since.elapsed() > Duration::from_secs(900)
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
        if self.members.len() >= CAPACITY {
            return Err("full");
        }
        if name.trim().is_empty() || name.chars().count() > 40 || name.chars().any(char::is_control)
        {
            return Err("name");
        }
        let allowed = host || !self.classroom;
        self.members.insert(
            uid.into(),
            Member {
                name: name.trim().into(),
                host,
                allowed,
                hand: false,
                sharing: false,
                feed: F::new(allowed),
                tx,
            },
        );
        self.snapshot();
        Ok(())
    }
    pub fn remove(&mut self, uid: &str) {
        if let Some(m) = self.members.remove(uid) {
            m.feed.permit(false);
            if self.members.is_empty() {
                self.empty_since = Instant::now();
            }
            self.snapshot();
        }
    }
    fn broadcast(&self, value: Value) {
        for m in self.members.values() {
            let _ = m.tx.try_send(value.clone());
        }
    }
    pub fn snapshot(&self) {
        self.broadcast(json!({"op":"state","members":self.members,"locked":self.locked,"classroom":self.classroom}));
    }
    pub fn apply(&mut self, uid: &str, action: Action) -> Result<(), &'static str> {
        let me = self.members.get_mut(uid).ok_or("gone")?;
        match action {
            Action::Chat { text } if !text.trim().is_empty() && text.len() <= 2000 => {
                let msg = json!({"op":"chat","from":uid,"name":me.name,"text":text.trim()});
                self.broadcast(msg);
                return Ok(());
            }
            Action::Hand { on } => me.hand = on,
            Action::Share { on } if me.allowed => me.sharing = on,
            Action::Lock { on } if me.host => self.locked = on,
            Action::Permit { target, on } if me.host => {
                let m = self
                    .members
                    .get_mut(&target)
                    .filter(|m| !m.host)
                    .ok_or("denied")?;
                m.allowed = on;
                m.feed.permit(on);
                if !on {
                    m.sharing = false;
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
    fn classroom_bounds() {
        let mut r = Room::<TestFeed>::new(true);
        let owner = r.owner.clone();
        let (tx, _rx) = mpsc::channel(64);
        assert!(r.join("x", "x", "wrong", tx.clone()).is_err());
        r.join("h", "t", &owner, tx.clone()).unwrap();
        r.join("g", "s", "", tx.clone()).unwrap();
        assert!(!r.members["g"].feed.0.load(Relaxed));
        assert!(r.apply("g", Action::Lock { on: true }).is_err());
        assert!(r.apply("g", Action::Kick { target: "h".into() }).is_err());
        r.apply("h", Action::Lock { on: true }).unwrap();
        assert_eq!(r.join("x", "x", "", tx), Err("locked"));
        r.apply("h", Action::Kick { target: "g".into() }).unwrap();
        assert!(!r.members.contains_key("g"));
        r.apply("h", Action::End).unwrap();
        assert!(r.expired());
    }
    #[test]
    fn capacity() {
        let mut r = Room::<TestFeed>::new(false);
        for n in 0..9 {
            assert_eq!(
                r.join(&n.to_string(), "guest", "", mpsc::channel(10).0)
                    .is_ok(),
                n < 8
            );
        }
    }
}
