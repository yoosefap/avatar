# Avatar network lab

## Severe direct loss

Build the current web client, release server and debug relay as in the README. Run the default fixture with `node tests/turn.mjs --release --audio --severe`. On Windows use `./tests/audio-speech.ps1 -Severe` for offline synthesized speech. The protected room has two direct peers on a forced local TURN path with video paused. The test compares the first observed audio payload type in each direction with the RED mapping returned by both browsers. A receiver can still name Opus as its primary codec.

Each 25-second impairment follows seven clean seconds. Wait another 150 ms for counters. Drop one of every eight audio packets, then one of every four, then adjacent pairs at positions eight and one across eight-packet windows. Counters restart for each phase. Record offered bytes including IPv4 and UDP, exact drops, emitted samples, loss, concealment, discards and mean jitter buffer residence. RED can increase both offered traffic and the discard counter even when audio is recovered. Keep the receiver's discarded packet count separate from proxy drops.

To compare a trusted older executable or run with the preference off, set `AVATAR_TEST_SERVER` to the executable and run `node tests/turn.mjs --release --audio --severe --baseline` with the same `AVATAR_TEST_WAV`. This disables the checkbox and RED checks. Clear both variables before the standard suite. See the [decision](../adr/0027-direct-redundancy.md) and [0.11 results](../roadmap/phase13.md#paired-speech-trial).

## Ordinary audio regression

Use the [README build](../../README.md#develop-and-verify) with Chrome, Node 24, a private IPv4 interface and the relay example. Reserve TCP 8095, loopback UDP 13478 and UDP 46100–46163 on an isolated test computer. Set `AVATAR_TEST_IP` if several private adapters exist. Run one media probe at a time. The fixture has a 180-second lifetime per invocation.

```powershell
node tests/turn.mjs --release --audio
```

The harness starts two fresh synthetic browsers per topology, first Direct and then SFU. Both select Prioritize audio for the entire test. The Direct pair uses a relay on both ends. Each SFU browser has separate upstream and downstream connections with a local relay candidate. The proxy uses the negotiated audio payload types and clear RTP headers inside downstream TURN ChannelData. It excludes RTCP, allocation traffic and video from impairment.

Each phase has seven seconds of unshaped traffic before a 12-second impairment. Collect the last counters after 150 ms for pending packets. Proxy counts cover the impairment only. Browser deltas include the drain interval. Directions have independent packet sequences and budgets.

| Phase | Intervention | Readout |
| --- | --- | --- |
| limited | A 750-byte token bucket refills at five bytes per millisecond, equivalent to 40 kbit/s per direction. Charge each audio ChannelData datagram plus 28 bytes for IPv4 and UDP. | Offered bytes and drops, RTP loss, emitted samples and concealment. |
| isolated | Drop every eighth audio datagram independently per receiving path. | Compare concealment and buffer delay at the same induced drop rate. |
| late | Hold every fifth audio datagram for 75 ms and then deliver it. | Compare browser discards with network loss and measure the delay tradeoff. |

Every phase checks two paths carrying over 250 audio datagrams each, received packets and jitter buffer output. On the current release, the limited test requires fewer than 8% proxy drops on each path. The isolated test also requires reported loss and an active 32 or 80 ms playout request for ordinary audio. This is a regression threshold for a particular artificial signal. No video, background traffic, control traffic or OS-wide bandwidth shaping is charged to that budget.

To compare an older build, keep its executable outside the release target and set `AVATAR_TEST_SERVER` to that trusted executable for one run. This skips the two new policy assertions while retaining route, impairment and counter checks. Clear it before running the release suite. The [paired observations](../../experiments/results/audio-0.10.json) and [0.10.0 report](../roadmap/phase11.md) distinguish raw loss, browser discard and reconstructed samples.

## Synthetic speech on Windows

The default Chromium source can conceal a regression that only appears with speech-like input. On Windows with PowerShell 7, System.Speech and an installed voice, run the same phases with a locally generated speech loop. The script generates a temporary 48 kHz mono PCM WAV in `.lab`, passes the path to the fake capture device and cleans up the file on exit. No microphone or external speech service is involved.

```powershell
./tests/audio-speech.ps1
```

Use `./tests/audio-speech.ps1 -Sustained` to observe more RTCP report cycles. This runs P2P only, first with a 40 kbit/s budget and then with every eighth packet removed. Both interventions last 45 seconds. Warm-up and drain are unchanged. Compare runs of the same duration. The shorter trial includes proportionally more time waiting for the first useful feedback report.

For a different synthetic signal, set `AVATAR_TEST_WAV` to an absolute path to a compatible WAV and run `node tests/turn.mjs --release --audio`. Remove the variable afterwards. Use non-sensitive synthetic material. Both browser contexts use this input. The voice, timing, browser and preceding packet history can change encoder behavior. Record those conditions with the results. The 8% congestion threshold was chosen for the standard fixture and can fail with a different source.

The browser's FEC counter describes packets reported as carrying protection. It cannot tell how many words listeners understood or how many audio samples were recovered. An unavailable FEC counter also appears as zero in the fixture. Compare concealment with the receiver's discarded packet count, buffer delay and the proxy's independent drop totals. See the [latest handoff](../roadmap/handoff.md) and [direct bitrate policy](../adr/0026-direct-audio-repair.md).

The remaining sections describe the combined audio/video test and historical measurements. See [0027](../adr/0027-direct-redundancy.md) for the current playout thresholds.

## 0.9 regression checks

Build the embedded client before compiling either server. Run the following from the repository root with the release executable and test examples built as described in the README.

```sh
node tests/turn.mjs --release
cargo run --locked --example compare -- .lab/turn-side-0.json .lab/turn-side-1.json
node scripts/run-test.mjs --release --scale
node scripts/run-test.mjs --release --scale --seats=12
node scripts/run-test.mjs --release --scale --seats=32
node scripts/run-test.mjs --release --scale --seats=40
```

In the TURN fixture the first phase drops every seventh downstream channel datagram for 14 seconds. After full recovery a second phase drops three consecutive datagrams out of every twelve for ten seconds. Require audio packet and jitter buffer output growth while decoded video is held during the last three seconds. Following removal of each impairment, poll at 250 ms intervals for both sides to advance audio jitter buffer output, decoded frames and video presentation callbacks. Report the first such poll separately from recovery of the Normal indicator. These are aggregate downstream datagrams, so neither the impairment ratio nor a playout counter directly measures intelligibility. The final 2.5-second outage is checked separately using packet and decoded frame deltas.

The same proxy then checks a fresh two-party P2P room with relay-only ICE. Both browsers must select a relay on each side of their single peer connection. Drop three consecutive channel datagrams per twelve for 10.5 seconds after signaling resumption. Verify audio progression in the last 2.5 seconds and media presentation after the impairment ends. This path bypasses SFU forwarding.

The default scale probe runs a five-party meeting and a class on the same machine. The twelve-seat variant fills a meeting. The 32-, 40- and 48-seat variants exercise a class only. See the [soak test](soak.md) for CPU and memory measurements. It checks rising packet and decoded frame counters, aggregate server link counts, granting, revocation, rejection of a fourth publisher and cleanup. The browser contexts share the host CPU and use synthetic devices. Avoid concurrent compilers for these trials. To reproduce the five-seat baseline use the new harness with a 0.8.0 server binary and add --baseline. The 0.8.0 relay baseline predates the explicit FEC negotiation check. See the [handoff](../roadmap/handoff.md) for measurements and limitations.

See [0024](../adr/0024-selective-subscriptions.md) for the current thresholds and admission policy. Earlier trial results below describe their original releases.

Run from the root with Chrome, Node 24, a private IPv4 interface and Rust. Ensure TCP 8095, local UDP 13478 and UDP 46100–46163 are free. Use AVATAR_TEST_IP to select a private interface on multi-homed hosts. Test only on an isolated development machine. The fixture accepts loopback-authenticated allocations for at most 180 seconds. The loss proxy binds one private host port and accepts packets only from that same IP. Neither is included in avatar-server.

```sh
npm ci --ignore-scripts
npm run build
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

## Original video thresholds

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

## 0.4 release · local impairment run

Chrome 159.0.8154.110 on Windows x64, two synthetic contexts through the UDP test relay and SFU. The proxy dropped 316 downstream channel datagrams (every seventh for 14 seconds). Audio packets rose from 40/39 to 644/642 while both receivers entered audio first. Both returned to Normal with increasing video and audio at the 25.173-second poll after restoring delivery. Next the proxy delayed 1,648 downstream packets by 70–90 ms over eight seconds. Video frames increased from 438/439 to 597/598. A separate 2.5-second downstream outage stopped audio packet delivery. Both directions had new audio packets and video frames at the first successful poll 516 ms after reopening the path. This sampling interval is not exact latency.

The comparator matched 25 two-sided intervals, all with TURN on both connections. Seventeen had bidirectional audio and decoded video. Reported p95 RTT was 96/86 ms, peak audio jitter 12/10 ms, concealed samples 8.66/8.92%, and summed reported video freeze durations 2483/2675 ms. The windows span all impairment phases. A window with audio packets can still contain a long gap. No physical-device statistics are inferred from this run.

Reproduce with the README commands. The relay test writes both lab reports under .lab. Its checks require audio progression while video is paused under loss, both paths returning to Normal, media under delay, an observed audio interruption and subsequent two-way audio and video. The offline comparator requires at least three simultaneous two-way media intervals.
