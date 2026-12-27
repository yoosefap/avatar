#[cfg(feature = "legacy")]
pub mod legacy;
#[cfg(feature = "rtc020")]
pub mod rtc020;

use anyhow::{Result, ensure};
use std::sync::{Arc, atomic::AtomicU64};
#[derive(Default)]
pub struct Counters {
    pub packets: AtomicU64,
    pub bytes: AtomicU64,
    pub errors: AtomicU64,
    pub lagged: AtomicU64,
    pub audio_backlog: AtomicU64,
    pub video_backlog: AtomicU64,
    pub send_timeouts: AtomicU64,
    pub skipped: Arc<AtomicU64>,
}
pub fn validate(sdp: &str, up: bool, video: bool) -> Result<()> {
    validate_layers(sdp, up, video, false).map(|_| ())
}
pub fn validate_layers(sdp: &str, up: bool, video: bool, enabled: bool) -> Result<bool> {
    let dual =
        enabled && !up && video && sdp.lines().filter(|l| l.starts_with("m=video ")).count() == 2;
    let media: Vec<_> = sdp.lines().filter(|l| l.starts_with("m=")).collect();
    ensure!(
        media.len() == 1 + usize::from(video) + usize::from(dual)
            && media[0].starts_with("m=audio ")
            && (!video || media[1].starts_with("m=video ")),
        "invalid media"
    );
    let expected = if up { "a=sendonly" } else { "a=recvonly" };
    let sections = sdp.split("\nm=").skip(1);
    let mut matched = 0;
    for section in sections {
        // Splitting on LF + m= leaves the preceding CR on a section's last line.
        let mut directions = section
            .strip_suffix('\r')
            .unwrap_or(section)
            .lines()
            .filter(|l| {
                matches!(
                    *l,
                    "a=sendonly" | "a=recvonly" | "a=inactive" | "a=sendrecv"
                )
            });
        ensure!(
            directions.next() == Some(expected) && directions.next().is_none(),
            "invalid direction"
        );
        matched += 1;
    }
    ensure!(matched == media.len(), "invalid session");
    ensure!(sdp.matches("a=ssrc:").count() <= 16, "too many sources");
    let layered = sdp.contains("a=simulcast") || sdp.contains("a=rid:");
    if layered {
        ensure!(enabled && up && video, "unsupported layers");
        let (_, v) = sdp
            .split_once("\nm=video ")
            .ok_or_else(|| anyhow::anyhow!("missing video"))?;
        let attrs = ["a=rid:q send", "a=rid:f send", "a=simulcast:send q;f"];
        ensure!(
            sdp.matches("a=rid:").count() == 2
                && sdp.matches("a=simulcast").count() == 1
                && attrs.iter().all(|a| v.lines().any(|l| l == *a)),
            "invalid layers"
        );
    }
    Ok(dual || layered)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_only_the_two_bounded_send_layers() {
        let offer = "v=0\r\nm=audio 9 RTP/SAVPF 111\r\na=sendonly\r\nm=video 9 RTP/SAVPF 96\r\na=sendonly\r\na=rid:q send\r\na=rid:f send\r\na=simulcast:send q;f\r\n";
        assert!(validate_layers(offer, true, true, true).unwrap());
        assert!(validate(offer, true, true).is_err());
        assert!(validate_layers(&format!("{offer}a=rid:h send\r\n"), true, true, true).is_err());
        assert!(validate_layers(&offer.replace("q;f", "f;q"), true, true, true).is_err());
    }
    #[test]
    fn rejects_direction_confusion_and_extra_sections() {
        let recv = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=recvonly\r\n";
        assert!(validate(recv, false, false).is_ok());
        assert!(validate(recv, true, false).is_err());
        assert!(validate(&format!("{recv}{recv}"), false, true).is_err());
        assert!(validate(&format!("{recv}a=sendrecv\r\n"), false, false).is_err());
        assert!(validate(&format!("{recv}a=rid:1 recv\r\n"), false, false).is_err());
    }
}
