# Avatar network lab · 2026-12-15

Run from the root with Chrome, Node 24, a private IPv4 interface and Rust. Ensure TCP 8095, local UDP 13478 and UDP 46100–46163 are free. Use AVATAR_TEST_IP to select a private interface on multi-homed hosts. Test only on an isolated development machine. The fixture accepts loopback-authenticated allocations for at most 180 seconds. The loss proxy binds one private host port and accepts packets only from that same IP. Neither is included in avatar-server.

```sh
npm ci --ignore-scripts
cargo build --locked --example relay
cargo build --locked --release
node --test tests/quality.mjs
node tests/turn.mjs --release
node scripts/run-test.mjs --release
```

[Measured output](../../experiments/results/avatar-turn.txt) from Windows x64, Chrome 158.0.8127.108, two independent contexts with synthetic devices. Relay-only policy, one publication and one subscription per participant. All four selected browser candidates were relay and the SFU ports were within the specified range. The proxy discarded every seventh downstream TURN ChannelData datagram for 14 seconds. Control-plane allocation messages were excluded. The initial counter was 203 and the impaired snapshot counter was 2406. 314 datagrams were discarded. RTP loss counters differ from TURN datagram counts.

Phase | Audio packets A / B | Video frames decoded A / B | Cumulative reported loss A / B
---|---|---|---
Initial | 33 / 34 | 12 / 13 | 0 / 0
After impairment | 628 / 633 | 92 / 105 | 106 / 101
29 seconds after removing loss | 2080 / 2084 | 511 / 511 | 106 / 101

Audio counters grew during the final three seconds of impairment with decoded frame counts unchanged. Both indicators reached audio first and returned to normal. This measures delivery and a recovery window, not subjective audio, uninterrupted sound, exact recovery latency or Internet capacity. The isolated relay uses turn 0.11 UDP. TCP, TLS relay, actual Coturn, cellular handoff, long sessions, NAT hairpinning, bandwidth shaping, controlled jitter, Firefox, Safari and mobile devices remain unverified. Multi-interface gathering also reported 701 on some unused routes in an exploratory run. The test gates on selected candidate pairs.

## Policy

Each link samples approximately every two seconds. Use the worst applicable row. RTT comes from the selected pair. Uplink uses remote inbound reports and positive available outgoing bitrate. Downlink uses per-stream packet deltas over at least 16 received plus lost packets, with negative loss corrections clamped to zero. Missing stats impose no limit. These are engineering thresholds subject to tuning.

Level | Loss at least | RTT at least | Jitter at least | Available below | Camera cap / fps | Screen cap / fps
---|---|---|---|---|---|---
Normal | — | — | — | — | 900 kbps / 24 | 1800 kbps / 15
Reduced | 2% | 260 ms | 50 ms | 550 kbps | 420 / 18 | 620 / 9
Low data | 4.5% | 480 ms | 90 ms | 280 kbps | 165 / 10 | 225 / 5
Audio first | 9% | 850 ms | 150 ms | 115 kbps | suspend | suspend

Two consecutive worse windows trigger degradation. Four better windows restore one step. The manual selector sets a minimum restriction. Low data suppresses secondary video in group subscriptions, retaining the chosen remote participant and shared displays. Audio first suppresses affected video. Audio keeps its original sender. Automatic adaptation is per route. A critical downlink need not suspend a healthy uplink. The label shows the worst level and maximum observed loss/RTT across links.

[Chrome](../../experiments/results/avatar-chrome.txt) and [Edge](../../experiments/results/avatar-edge.txt) runs exercise two and three users, real video sender limits, manual audio priority, moderation, chat, capture replacement and forced signaling disconnect. A synthetic failed state exercises a real browser ICE restart. The test requires changed ICE credentials, a stable answer and rising counters on the original PCs. It does not reproduce an OS network switch.

For Avatar 0.3 use the [sender recovery policy](../adr/0016-video-recovery.md). The current relay fixture uses turn 0.17.4 and polls for recovery for up to 50 seconds. The table above is a historical run.
