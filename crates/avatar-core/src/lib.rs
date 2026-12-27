//! Shared signaling types and the media capability boundary.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Sfu,
    P2p,
    Auto,
}

use std::sync::Arc;
pub const CAPACITY: usize = 11;
pub const CLASS_CAPACITY: usize = 40;
pub const ROOM_LINKS: usize = CAPACITY * CAPACITY;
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
    #[serde(default)]
    pub resumable: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Resume {
    pub v: u8,
    pub room: String,
    pub resume: String,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
pub enum Action {
    Probe,
    Reice {
        target: String,
    },
    ReceiveLimit {
        target: String,
        level: u8,
    },
    Direct {
        target: String,
        kind: String,
        sdp: String,
    },
    Fallback {
        target: String,
    },
    Ready {
        epoch: String,
    },
    Abort {
        epoch: String,
    },
    Chat {
        text: String,
    },
    Hand {
        on: bool,
    },
    Lock {
        on: bool,
    },
    Record {
        on: bool,
    },
    Consent {
        on: bool,
    },
    Share {
        on: bool,
    },
    Camera {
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
        #[serde(default)]
        low: bool,
    },
    Keyframe {
        target: String,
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
