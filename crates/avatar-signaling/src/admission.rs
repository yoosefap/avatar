//! Bound unauthenticated WebSockets separately from room sessions.
use std::{
    collections::BTreeMap,
    net::IpAddr,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

const MAX_SOURCES: usize = 8192;
const WINDOW: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub rooms: usize,
    sessions: usize,
    per_ip: usize,
    pending: usize,
    pending_ip: usize,
    attempts: usize,
}
impl Default for Limits {
    fn default() -> Self {
        Self {
            rooms: 64,
            sessions: 256,
            per_ip: 32,
            pending: 64,
            pending_ip: 6,
            attempts: 48,
        }
    }
}
#[derive(Debug)]
pub struct InvalidLimit(&'static str);
impl std::fmt::Display for InvalidLimit {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Invalid {}", self.0)
    }
}
impl std::error::Error for InvalidLimit {}
impl Limits {
    pub fn load(get: impl Fn(&str) -> Option<String>) -> Result<Self, InvalidLimit> {
        let mut limits = Self::default();
        for (key, value, max) in [
            ("RTC_MAX_ROOMS", &mut limits.rooms, 1024),
            ("RTC_MAX_SESSIONS", &mut limits.sessions, 4096),
            ("RTC_SESSIONS_PER_IP", &mut limits.per_ip, 4096),
            ("RTC_MAX_PENDING", &mut limits.pending, 1024),
            ("RTC_PENDING_PER_IP", &mut limits.pending_ip, 1024),
            ("RTC_WS_ATTEMPTS_PER_IP", &mut limits.attempts, 4096),
        ] {
            if let Some(raw) = get(key) {
                *value = raw
                    .parse::<usize>()
                    .ok()
                    .filter(|n| (1..=max).contains(n))
                    .ok_or(InvalidLimit(key))?;
            }
        }
        Ok(limits)
    }
}
#[derive(Default)]
struct Usage {
    sessions: usize,
    pending: usize,
    attempts: usize,
}
struct State {
    total: Usage,
    sources: BTreeMap<IpAddr, Usage>,
    epoch: Instant,
}
#[derive(Clone)]
pub struct Admission {
    pub limits: Limits,
    state: Arc<Mutex<State>>,
}
impl Default for Admission {
    fn default() -> Self {
        Self::new(Limits::default())
    }
}
#[derive(Debug, PartialEq, Eq)]
pub enum Refusal {
    Source,
    Capacity,
}
pub struct Pending {
    pool: Admission,
    ip: IpAddr,
}
pub(crate) struct Seat {
    pool: Admission,
    ip: IpAddr,
}
impl Admission {
    pub fn new(limits: Limits) -> Self {
        Self {
            limits,
            state: Arc::new(Mutex::new(State {
                total: Usage::default(),
                sources: BTreeMap::new(),
                epoch: Instant::now(),
            })),
        }
    }
    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }
    pub fn pending(&self) -> usize {
        self.lock().total.pending
    }
    pub fn begin(&self, ip: IpAddr) -> Result<Pending, Refusal> {
        self.begin_at(ip, Instant::now())
    }
    fn begin_at(&self, ip: IpAddr, now: Instant) -> Result<Pending, Refusal> {
        let mut s = self.lock();
        if now.duration_since(s.epoch) >= WINDOW {
            s.epoch = now;
            s.sources.retain(|_, u| {
                u.attempts = 0;
                u.pending + u.sessions > 0
            });
        }
        if s.total.pending >= self.limits.pending
            || (s.sources.len() >= MAX_SOURCES && !s.sources.contains_key(&ip))
        {
            return Err(Refusal::Capacity);
        }
        let u = s.sources.entry(ip).or_default();
        if u.attempts >= self.limits.attempts || u.pending >= self.limits.pending_ip {
            return Err(Refusal::Source);
        }
        u.attempts += 1;
        u.pending += 1;
        s.total.pending += 1;
        Ok(Pending {
            pool: self.clone(),
            ip,
        })
    }
}
impl Pending {
    pub(crate) fn admit(self) -> Result<Seat, Refusal> {
        let mut s = self.pool.lock();
        if s.total.sessions >= self.pool.limits.sessions {
            return Err(Refusal::Capacity);
        }
        let u = s.sources.get_mut(&self.ip).ok_or(Refusal::Capacity)?;
        if u.sessions >= self.pool.limits.per_ip {
            return Err(Refusal::Source);
        }
        u.sessions += 1;
        s.total.sessions += 1;
        Ok(Seat {
            pool: self.pool.clone(),
            ip: self.ip,
        })
    }
}
impl Seat {
    // A resumed socket carries the real transport IP, even after a network change.
    pub(crate) fn move_to(&mut self, new: Pending) -> Result<(), Refusal> {
        if self.ip == new.ip {
            return Ok(());
        }
        let mut s = self.pool.lock();
        let next = s.sources.get_mut(&new.ip).ok_or(Refusal::Capacity)?;
        if next.sessions >= self.pool.limits.per_ip {
            return Err(Refusal::Source);
        }
        next.sessions += 1;
        if let Some(old) = s.sources.get_mut(&self.ip) {
            old.sessions -= 1
        }
        self.ip = new.ip;
        Ok(())
    }
}
impl Drop for Pending {
    fn drop(&mut self) {
        let mut s = self.pool.lock();
        s.total.pending -= 1;
        if let Some(u) = s.sources.get_mut(&self.ip) {
            u.pending -= 1
        }
    }
}
impl Drop for Seat {
    fn drop(&mut self) {
        let mut s = self.pool.lock();
        s.total.sessions -= 1;
        if let Some(u) = s.sources.get_mut(&self.ip) {
            u.sessions -= 1
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    const A: IpAddr = IpAddr::V4(std::net::Ipv4Addr::LOCALHOST);
    const B: IpAddr = IpAddr::V4(std::net::Ipv4Addr::new(192, 0, 2, 1));
    #[test]
    fn separate_budgets_and_raii_cleanup() {
        let p = Admission::new(Limits {
            pending_ip: 1,
            pending: 2,
            sessions: 1,
            ..Limits::default()
        });
        let first = p.begin(A).unwrap();
        assert!(matches!(p.begin(A), Err(Refusal::Source)));
        let other = p.begin(B).unwrap();
        assert!(matches!(p.begin(B), Err(Refusal::Capacity)));
        let active = other.admit().unwrap();
        assert_eq!(p.pending(), 1);
        assert!(matches!(first.admit(), Err(Refusal::Capacity)));
        drop(active);
        assert_eq!(p.pending(), 0);
        assert!(p.begin(A).unwrap().admit().is_ok());
    }
    #[test]
    fn change_path_at_capacity() {
        let p = Admission::new(Limits {
            per_ip: 1,
            sessions: 2,
            ..Limits::default()
        });
        let mut a = p.begin(A).unwrap().admit().unwrap();
        let b = p.begin(B).unwrap().admit().unwrap();
        a.move_to(p.begin(A).unwrap()).unwrap();
        assert_eq!(a.move_to(p.begin(B).unwrap()), Err(Refusal::Source));
        drop(b);
        a.move_to(p.begin(B).unwrap()).unwrap();
        assert!(matches!(p.begin(B).unwrap().admit(), Err(Refusal::Source)));
        assert!(p.begin(A).unwrap().admit().is_ok());
    }
    #[test]
    fn short_lived_attempts_still_count() {
        let p = Admission::new(Limits {
            attempts: 1,
            ..Limits::default()
        });
        let t = Instant::now();
        drop(p.begin_at(A, t).unwrap());
        assert!(matches!(p.begin_at(A, t), Err(Refusal::Source)));
        drop(p.begin_at(B, t + WINDOW).unwrap());
        assert!(!p.lock().sources.contains_key(&A));
    }
    #[test]
    fn bounded_settings() {
        for bad in ["0", "-1", "no", "4097"] {
            assert!(Limits::load(|k| (k == "RTC_MAX_SESSIONS").then(|| bad.to_owned())).is_err())
        }
        assert_eq!(Limits::load(|_| Some("7".into())).unwrap().rooms, 7);
    }
}
