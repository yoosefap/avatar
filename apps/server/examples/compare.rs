//! Offline comparison of two Avatar field reports. No network access.
use anyhow::{Result, ensure};
use serde::Deserialize;
use std::{env, fs::File, io::Read, path::Path};

#[derive(Deserialize, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Network {
    Wifi,
    Mobile,
    Wired,
    Lab,
}

#[derive(Deserialize)]
struct Report {
    version: u8,
    network: Network,
    rows: Vec<Window>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Window {
    at: u64,
    #[serde(rename = "self")]
    member: String,
    peer: Option<String>,
    route: Route,
    baseline: bool,
    paths: u8,
    relay: u8,
    audio: u32,
    audio_lost: Option<i64>,
    discarded: Option<u32>,
    emitted: Option<u32>,
    buffer_delay_ms: Option<u64>,
    path_changes: Option<u16>,
    video: u32,
    up_kbps: u32,
    rtt_ms: u32,
    loss_pct: f64,
    jitter_ms: u32,
    concealed: Option<u32>,
    samples: Option<u32>,
    freeze_ms: Option<u32>,
}

#[derive(Deserialize, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Route {
    P2p,
    Sfu,
    Switching,
}

fn read(p: &Path) -> Result<Report> {
    let mut bytes = Vec::new();
    File::open(p)?.take(512001).read_to_end(&mut bytes)?;
    ensure!(bytes.len() <= 512000, "report too large");
    let r: Report =
        serde_json::from_slice(&bytes).map_err(|_| anyhow::anyhow!("invalid report format"))?;
    ensure!(
        r.version == 1 && (1..=450).contains(&r.rows.len()),
        "invalid version or sample count"
    );
    ensure!(
        r.rows.windows(2).all(|w| w[0].at < w[1].at),
        "non-monotonic clock"
    );
    let valid = |id: &str| id.len() == 32 && id.bytes().all(|c| c.is_ascii_hexdigit());
    for w in &r.rows {
        ensure!(
            valid(&w.member)
                && w.peer.as_ref().is_none_or(|p| valid(p) && p != &w.member)
                && w.paths <= 9
                && w.relay <= w.paths
                && (0.0..=100.0).contains(&w.loss_pct),
            "invalid sample"
        );
    }
    Ok(r)
}

fn paired(a: &Window, b: &Window) -> bool {
    a.at.abs_diff(b.at) <= 1500
        && a.peer.as_ref() == Some(&b.member)
        && b.peer.as_ref() == Some(&a.member)
        && a.route == b.route
        && a.route != Route::Switching
}

#[derive(Default)]
struct Audio {
    received: u64,
    lost: i128,
    discarded: Option<u64>,
    emitted: u64,
    delay: u128,
    changes: Option<u64>,
}

impl Audio {
    fn add(&mut self, w: &Window) {
        if let Some(lost) = w.audio_lost {
            self.received += u64::from(w.audio);
            self.lost += i128::from(lost);
        }
        if let Some(count) = w.discarded {
            *self.discarded.get_or_insert(0) += u64::from(count);
        }
        if let (Some(delay), Some(samples)) = (w.buffer_delay_ms, w.emitted) {
            self.delay += u128::from(delay);
            self.emitted += u64::from(samples);
        }
        if let Some(changes) = w.path_changes {
            *self.changes.get_or_insert(0) += u64::from(changes);
        }
    }

    fn loss_pct(&self) -> Option<f64> {
        let lost = self.lost.max(0) as f64;
        let total = self.received as f64 + lost;
        (total > 0.0).then(|| 100.0 * lost / total)
    }

    fn buffer_ms(&self) -> Option<f64> {
        (self.emitted > 0).then(|| self.delay as f64 / self.emitted as f64)
    }
}

fn number(value: Option<impl std::fmt::Display>) -> String {
    value.map_or_else(|| "n/a".into(), |v| v.to_string())
}

fn decimal(value: Option<f64>) -> String {
    number(value.map(|v| format!("{v:.2}")))
}

fn summary(net: &Network, rows: &[&Window]) {
    let count = |f: fn(&Window) -> bool| rows.iter().filter(|w| f(w)).count();
    let max = |f: fn(&Window) -> u32| rows.iter().map(|w| f(w)).max().unwrap_or_default();
    let mut rtt: Vec<_> = rows
        .iter()
        .filter(|w| w.rtt_ms > 0)
        .map(|w| w.rtt_ms)
        .collect();
    rtt.sort_unstable();
    let mut samples = 0_u64;
    let mut concealed = 0_u64;
    let mut freeze = None;
    let mut peak_loss = 0.0_f64;
    let mut audio = Audio::default();
    for w in rows {
        audio.add(w);
        if let (Some(s), Some(c)) = (w.samples, w.concealed) {
            samples += u64::from(s);
            concealed += u64::from(c);
        }
        if let Some(ms) = w.freeze_ms {
            *freeze.get_or_insert(0_u64) += u64::from(ms);
        }
        peak_loss = peak_loss.max(w.loss_pct);
    }
    println!(
        "{net:?} | audio windows {}, decoded video windows {}, no connected path {}, all paths relayed {}",
        count(|w| w.audio > 0),
        count(|w| w.video > 0),
        count(|w| w.paths == 0),
        count(|w| w.paths > 0 && w.relay == w.paths)
    );
    println!(
        "  RTT p95 (ms) {}, max audio jitter (ms) {}, peak loss {peak_loss:.2}%, peak RTP payload (kbps) {}, concealed (%) {}, reported freezes (ms) {}",
        number(rtt.get((rtt.len() * 95).div_ceil(100).saturating_sub(1))),
        max(|w| w.jitter_ms),
        max(|w| w.up_kbps),
        decimal((samples > 0).then(|| 100.0 * concealed as f64 / samples as f64)),
        number(freeze)
    );
    println!(
        "  Audio RTP loss (%) {}, discarded packets {}, mean audio buffer (ms) {}, audio output windows {}, observed ICE pair changes {}",
        decimal(audio.loss_pct()),
        number(audio.discarded),
        decimal(audio.buffer_ms()),
        number(
            rows.iter()
                .any(|w| w.emitted.is_some())
                .then(|| count(|w| w.emitted.is_some_and(|samples| samples > 0)))
        ),
        number(audio.changes)
    );
}

fn main() -> Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    ensure!(args.len() == 2, "usage: compare first.json second.json");
    let a = read(Path::new(&args[0]))?;
    let b = read(Path::new(&args[1]))?;
    let mut start = 0;
    let (mut left, mut right) = (Vec::new(), Vec::new());
    for x in &a.rows {
        if x.baseline {
            continue;
        }
        if let Some((offset, y)) = b.rows[start..]
            .iter()
            .enumerate()
            .filter(|(_, y)| !y.baseline && paired(x, y))
            .min_by_key(|(_, y)| y.at.abs_diff(x.at))
        {
            left.push(x);
            right.push(y);
            start += offset + 1;
        }
    }
    ensure!(
        !left.is_empty(),
        "no matching two-person windows (check clocks and session)"
    );
    let both = left
        .iter()
        .zip(&right)
        .filter(|(x, y)| x.audio > 0 && y.audio > 0 && x.video > 0 && y.video > 0)
        .count();
    println!(
        "Aligned windows {}, bidirectional audio + video {}, P2P {}. Network labels are self-reported.",
        left.len(),
        both,
        left.iter().filter(|w| w.route == Route::P2p).count()
    );
    summary(&a.network, &left);
    summary(&b.network, &right);
    ensure!(both >= 3, "insufficient bidirectional media evidence");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signed_corrections_and_weighted_delay_preserve_legacy_reports() {
        let mut audio = Audio::default();
        let mut row: Window = serde_json::from_value(serde_json::json!({
            "at":1, "self":"a", "peer":"b", "route":"p2p", "baseline":false,
            "paths":1, "relay":0, "audio":99, "video":1, "upKbps":24,
            "rttMs":10, "lossPct":1.0, "jitterMs":10
        }))
        .unwrap();
        audio.add(&row);
        assert_eq!(audio.loss_pct(), None);
        assert_eq!(audio.buffer_ms(), None);
        row.audio_lost = Some(3);
        row.buffer_delay_ms = Some(2000);
        row.emitted = Some(100);
        audio.add(&row);
        row.audio_lost = Some(-1);
        row.buffer_delay_ms = Some(18000);
        row.emitted = Some(300);
        audio.add(&row);
        assert_eq!(audio.loss_pct(), Some(1.0));
        assert_eq!(audio.buffer_ms(), Some(50.0));
    }
}
