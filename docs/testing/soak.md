# CPU, memory and capacity checks

Use a Windows x64 test host with PowerShell 7, Chrome, Rust and the [web dependencies](../../README.md#develop-and-verify). The sampler reads only the server process it launches. It uses no microphone or camera hardware. Run each trial alone and keep the browser, host power settings and load comparable. Never point it at a live server.

## Reproduce

```powershell
npm ci --ignore-scripts
npm run build
cargo build --locked --release
node scripts/run-test.mjs --release --soak --label=current
node scripts/run-test.mjs --release --soak --label=churn --cycles=6 --seconds=15
node scripts/soak-report.mjs .lab/soak-current.json .lab/soak-churn.json
node scripts/run-test.mjs --release --scale --seats=11
node scripts/run-test.mjs --release --scale --seats=32
node scripts/run-test.mjs --release --scale --seats=40
```

For comparison, build the earlier revision with its own matching web assets in a separate worktree. Set `$env:AVATAR_TEST_SERVER` to the absolute path of that trusted executable, run the current soak harness with a distinct label and clear the override with `Remove-Item Env:AVATAR_TEST_SERVER`. The harness selects a free loopback signaling port and clears inherited RTC settings. Pass `--workers=8` to test an explicit pool size. Use a unique label per trial. Each completed cycle replaces the local JSON with all completed cycles so far. The reporting command rejects partial trials.

## Simultaneous rooms

```powershell
node scripts/run-test.mjs --release --soak --rooms=3 --seats=3 --cycles=1 --seconds=7200 --label=rooms2h
node scripts/soak-report.mjs .lab/soak-rooms2h.json
```

Each run starts one server and creates a new set of SFU rooms per cycle. Use one to eight rooms and keep the total at or below 32 contexts. The per-room seat count is independent of the number of rooms. For the command above expect nine participants, 27 connections, 18 incoming audio paths and 18 decoded remote video paths. Each room uses its own invitation. At each media check compare every browser roster with the expected members of that room in memory. Persist only numbers, flags and browser version. Each room's `paths` array contains connected links, advancing audio paths and advancing decoded video paths in that order. A roster check cannot detect every possible media routing bug. The harness writes a partial report each minute. A missing media or roster check fails the overall trial after collecting the remaining observations. The default is three 300-second active windows with six Chrome contexts and synthetic media. Adjust `--seats` from 2 to 11, `--seconds` from 15 to 14400 and `--cycles` from 1 to 12. A longer unattended run can use six one-hour windows. CI uses a short check with two simultaneous three-person rooms.

- Wait for connected peer states and moving audio packet and decoded video counters. Require audio from every other seat and at least three advancing video paths per seat when available. Repeat every 15 seconds and at the end. Short stalls between samples can be missed.
- Every five seconds check R × N members, R × N² links for R rooms of N seats and zero cumulative write errors. Record the server process CPU time, working set, private bytes, handles and threads alongside SFU counters. After leaving and closing the pages wait ten seconds. Require zero members, links and write errors. Empty invitations can persist until their normal expiry.
- Divide summed CPU time by summed elapsed active time. A value of 1.0 uses one logical CPU on average. P95 uses nearest rank on interval averages. Memory peaks are sampled maxima during active windows. Working set includes shared resident pages. Private bytes measure private committed memory. Neither is a live object count. Browser and relay processes are excluded from these counters but compete for the same host resources.
- The scale checks count changing media streams and connected peers, exercise grant and revoke, and check cleanup. At both 32 and 40 seats the fourth publisher must be rejected. Consult the [room budget](../adr/0041-classroom-join-waves.md) and [deployment limits](../deployment/internet.md#admission-limits) before sizing a deployment.

## Two-hour result with simultaneous rooms

One Windows x64 release server running the default 0.20 engine with four Tokio workers shared its host with nine Chrome 159.0.8154.113 contexts. Three separate SFU rooms each had three synthetic camera and microphone sources. This run used the two-hour command above. All 1,441 readings had three rooms, nine participants, 27 connections and 187 server process handles. The longest sample interval was 5.045 seconds. All 480 roster and media checks passed. Each room reported nine connections, six advancing remote audio paths and six advancing decoded video paths at each check.

| End minute | Mean logical cores in interval | Private MiB at end | Ingress packets in interval |
| ---: | ---: | ---: | ---: |
| 15 | 0.2197 | 22.20 | 655,375 |
| 30 | 0.2163 | 22.27 | 655,764 |
| 45 | 0.2063 | 22.27 | 655,750 |
| 60 | 0.2296 | 22.27 | 656,223 |
| 75 | 0.1994 | 22.30 | 656,127 |
| 90 | 0.1949 | 22.30 | 656,212 |
| 105 | 0.1918 | 22.30 | 656,286 |
| 120 | 0.1938 | 22.32 | 656,306 |

Across 7,200 active seconds the server averaged 0.2065 logical cores with a five-second P95 of 0.2964. The sampled working set peaked at 30.86 MiB. Private memory started at 21.04 MiB and peaked at 22.32 MiB. There were 5,248,043 ingress packets during the active window. Write errors, subscriber backlog drops and send timeouts stayed at zero. After exit the process held 5.39 MiB private and 105 handles. All members and links were gone. Three empty room invitations remained within their normal lifetime.

## Capacity checks on the same host

These shorter checks ran separately from the soak. A full meeting reached 121 connections with 110 advancing audio paths and 33 advancing videos. In a 40-seat class, the server reached 40, 80 and 120 links as the teacher promoted two guests. One viewer had a confirmed pause on one source during three checks. Full playback returned. The fourth grant was rejected and revocation and cleanup succeeded. The fixture increased its own loopback session quota to 40.

The previous e9e95db server registered 1,674 audio backlog drops as the third publisher joined the 32-seat class. Its aggregate pause-count check failed on 21 viewer observations. Three 32-seat runs after [staggering subscription starts](../adr/0041-classroom-join-waves.md) reached 96 connections with zero local drops or observed shortfalls across six playback checks per run. The updated probe matches each browser connection to the source of its offer locally and only attributes a missing video to a pause when the same path was paused at both sample boundaries. No SDP is logged.

These are synthetic same-host measurements. They cannot establish uninterrupted presentation between samples, speech intelligibility, video quality over public TURN or two-hour endurance of multiple full classrooms. Reproduce with separate load generators and representative networks before sizing deployment.

## Historical Windows lab results before classroom join waves

A single Windows x64 host with 20 logical processors ran both the release server and local Chrome clients. Both builds used webrtc 0.20.0. The comparison build was [494219f](https://github.com/yoosefap/avatar/commit/494219fa075d1b631a6d815950510808882b96e3). These comparisons preceded the final scheduler burst yield and the camera cap for classes above 16 seats. The candidate used the [lifetime patch](../adr/0040-peer-lifetime.md), the new packet path and four Tokio workers. All four runs used six SFU participants, 36 connections, 30 remote audio paths and a target of 18 advancing video paths. Values exclude negotiation and teardown from active CPU and packet counts.

| Measurement | Baseline, 3 × 300 s | Candidate, 3 × 300 s | Baseline, 6 × 15 s | Candidate, 6 × 15 s |
| --- | ---: | ---: | ---: | ---: |
| Chrome 159.0.8154 patch | 110 | 113 | 113 | 113 |
| Mean CPU cores | 0.2758 | 0.2600 | 0.2216 | 0.2724 |
| P95 CPU cores per interval | 0.4539 | 0.3844 | 0.3905 | 0.3970 |
| Peak private MiB | 50.24 | 25.81 | 73.55 | 25.83 |
| Peak working set MiB | 51.42 | 34.86 | 81.09 | 34.36 |
| Final private MiB after leaving | 40.93 | 5.13 | 66.07 | 5.26 |
| Active ingress packets | 437,466 | 437,186 | 43,453 | 43,412 |
| Local subscriber drops including churn | 0 | 0 | 0 | 0 |

Private MiB after each five-minute cycle were 18.54, 30.46, 40.93 before and 6.01, 5.82, 5.13 after. With the same browser patch for both short runs, the six readings were 16.61, 28.65, 35.93, 44.40, 54.92, 66.07 before and 4.11, 3.67, 6.57, 4.97, 6.05, 5.26 after. The candidate ended each long cycle with 111 handles and each short cycle with 105 handles. Every teardown returned zero members and links. Write errors stayed at zero.

The memory results agree with the track lifetime regression test. CPU moved in opposite directions between the two comparisons. Browser updates, host contention, power state, scheduling and different observation windows limit attribution. These runs cannot establish a CPU speedup, absence of other leaks, day-long stability, public TURN capacity or throughput across simultaneous rooms.

## Worker pool sensitivity

Three additional single-cycle 45-second runs of the candidate used the same six-seat workload and Chrome patch 113. Set `--cycles=1 --seconds=45 --workers=2` and repeat with 4 and 8. The respective means were 0.1489, 0.1878 and 0.2069 cores. Peak private memory was 24.37, 25.48 and 27.18 MiB. All three saw zero subscriber lag drops and about 21,800 ingress packets. These short sequential samples are sensitive to host state. Compare the same range under the expected number of concurrent rooms before changing the default.

## Room limits and video policy

Chrome 159.0.8154.113 on the same host reached 100 connected peers for ten participants, with 90 remote audio paths and 30 advancing video paths. Changing focus kept the three-video budget. A ten-person class started at ten connections and rose to 20 after the first grant. The 32-person class started with 31 listeners receiving the teacher and 32 total connections. Adding two guests raised this to 64 and 96. A fourth grant was denied. Revocation and leaving released the peers.

The first 32-seat run registered 223 local subscriber drops by teardown. Stage counters were added afterward. Two subsequent checks that expected every video to advance in every 750 ms sample failed, including one after imposing a large-class camera budget. One viewer had three audio paths, three connections and two advancing videos. In a separate instrumented repeat, seven viewer samples across the first three windows each had one missing video and one server-confirmed video pause. All audio paths advanced. All videos advanced in the final three windows. That run had zero lag drops and zero write errors. Another pressured repeat recorded 4,452 drops and 12 samples where the video shortfall differed from the pause count. A two-worker repeat recorded 1,240 drops during the third grant and none during its six steady playback samples. The original aggregate could not distinguish audio backlog, video backlog and send timeout. A pause count alone cannot identify a specific stalled track.

The test now reports shortfalls, requires advancing audio on every expected path, checks missing video counts against acknowledged pauses and requires full video progression to return. Those conditions do not establish uninterrupted video. A classroom above 16 seats asks browser camera senders for at most 540 kbit/s across encodings and 15 fps, while preserving tighter congestion controls. The ceiling bounds requested fan-out bandwidth. It cannot guarantee delivery or eliminate adaptive pauses. Screen sharing keeps its existing budget.

The last scheduling change yields to other tasks after eight packets processed within five milliseconds. The first subsequent 32-seat default-pool trial passed all six playback windows with no missing-video observations, no subscriber drops and no write errors through promotion, revocation and exit. The run is a point observation. Reproduce under separate load generators before attributing the difference to scheduling.
