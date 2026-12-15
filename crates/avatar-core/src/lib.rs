//! Shared signaling types and the media capability boundary.
use serde::Deserialize;
use std::sync::Arc;
pub const CAPACITY: usize = 8;
pub trait Publication: Send + Sync + 'static {
    fn new(allowed: bool) -> Arc<Self>;
    fn permit(self: &Arc<Self>, on: bool);
}
pub fn id() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Join {
    pub room: String,
    pub name: String,
    #[serde(default)]
    pub owner: String,
    pub v: u8,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
pub enum Action {
    Chat {
        text: String,
    },
    Hand {
        on: bool,
    },
    Lock {
        on: bool,
    },
    Share {
        on: bool,
    },
    Permit {
        target: String,
        on: bool,
    },
    Kick {
        target: String,
    },
    End,
    Offer {
        target: String,
        sdp: String,
        video: bool,
        request: u32,
    },
    Video {
        target: String,
        on: bool,
    },
    Restart {
        target: String,
        sdp: String,
        request: u32,
    },
    Drop {
        target: String,
    },
    Pong,
    Leave,
}
