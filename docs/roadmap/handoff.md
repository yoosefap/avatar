# Avatar · ICE recovery and transport migration

## Avatar 0.13.0 · Two simultaneous 40-seat classrooms

See [ADR 0042](../adr/0042-classroom-pressure.md) and [full classroom checks](../testing/soak.md#full-classrooms). The new ceilings are 12 meeting seats, 48 class seats and 144 connections per room. Default global and per-IP limits are unchanged. The 0.20 scheduler yields sooner on bursts and keeps up to three recent speech packets on a lagged receiver. Camera caps follow the roster. Healthy audio and active incoming video packets can trigger earlier decoder refresh.

A two-hour trial with six full UI publishers and 74 independent lightweight Chrome listeners completed on a single Windows host. It **failed** seven of 480 strict media checks. All 112,320 audio observations advanced, while 16 video observations did not. The server saw 14,855 audio backlog drops, zero video backlog drops and zero RTP write errors during playback. Mean server CPU was 1.221 cores. Peak private memory was 147.50 MiB, falling to 7.93 after all links closed. Chrome reported 3,813 freezes and 0.642% concealed audio samples overall. Continuous playout remains unproven.

A second run stopped around minute 65 after a sustained ingress interruption. The full clients resumed, the original lightweight listeners did not. Added bounded ICE restarts and pause diagnostics to the fixture. The first 30-second restart test missed its count, then the 45-second per-path test passed across 12 restarted subscriptions. Separate 12-seat meeting, 48-seat class and revised 32-seat grant/revoke checks passed. The first 32-seat test had three missing videos immediately after pauses cleared. Local Rust checks, Chrome, Edge, hybrid, simulcast, isolated and impaired TURN, and local UDP and TCP Coturn checks passed.

[Forced restart checks](../testing/soak.md#forced-ice-restart-under-load) on 32aa285 covered 102 and 222 lightweight paths. The two 20-seat rooms passed. The ten-minute 40-seat trial applied all restart answers but failed one of 40 sample windows with three missing videos. All subsequent windows passed. The [four CI jobs](https://github.com/yoosefap/avatar/actions/runs/52176568326) passed on the same revision. CI uses a smaller workload.

The next gate is to repeat the full trial with the restart-capable fixture across independent client hosts, including controlled outages. Require all paths to return, measure recovery gaps per receiver and investigate audio queue loss before raising any default. Keep the 15-second media gate strict even when pauses are intentional.

## Earlier simultaneous rooms and classroom promotion

See [ADR 0041](../adr/0041-classroom-join-waves.md) and [the measurement procedure](../testing/soak.md#simultaneous-rooms). A single 0.20 server ran three simultaneous three-person SFU rooms for 7,200 active seconds. All 480 browser checks passed. The mean server CPU load was 0.2065 cores. Peak private memory reached 22.32 MiB and fell to 5.39 MiB after leaving. There were 5,248,043 ingress packets, zero local drops, zero write errors and no remaining members or links.

The old 32-seat workload failed with 1,674 audio backlog drops and 21 unexplained video observations. Three reruns with staggered subscriptions, smaller camera encodings and shorter audio batches passed with zero local drops and no observed shortfalls. A separate 40-person class reached 120 links and returned to full video after one viewer paused one source. An eleven-person meeting reached 121 links. Chrome and Edge checks passed, including relay isolation with 436 induced drops for one viewer while two healthy viewers advanced. The local Coturn fixture initially failed because Docker Desktop was stopped. After starting Docker, both UDP and TCP relay-only trials retained the session and resumed audio and video after ICE restart.

The large rooms were short separate runs. The next gate is a sustained test of multiple full classrooms with separate client hosts, controlled bandwidth and real mobile handovers. Track presentation gaps, speech quality and transport changes per path. Keep the 32-session per-IP production default unless a deployment needs more shared-address seats.

## Earlier resource lifetime and larger rooms

Read [the measurements and commands](../testing/soak.md), [admission changes](../adr/0039-classroom-capacity.md) and [the peer lifetime decision](../adr/0040-peer-lifetime.md). A new weak-reference test failed on the published webrtc 0.20.0 after close. The local compatibility patch now passes explicit close and owner cancellation. In three five-minute six-seat meetings on one process per build, sampled peak private memory was 50.24 MiB on 494219f and 25.81 MiB on the candidate. A separate six-cycle test using the same browser build for both runs ended at 66.07 and 5.26 MiB respectively. CPU results varied by run length.

The ten-seat meeting reached 100 connections with 90 advancing remote audio paths and 30 decoded video paths. A 32-seat classroom reached 32, 64 and 96 connections as two guests joined the teacher on stage. The fourth grant was rejected. Revoking permission closed the sender and subscriptions. Replay of both old offers failed as intended and fresh permission restored playback. Chrome tested hybrid migration, layered video, recording and ICE recovery. A synthetic leave initially caused a browser to attempt a reconnect during cleanup. The capacity probe now uses the UI leave action.

One early full-class run ended with 223 subscriber lag drops. Pressure varied across runs. Another reached 4,452 drops and 12 video shortfalls that did not match pause counts. A two-worker trial accumulated 1,240 drops while promoting the third speaker. Separate audio backlog, video backlog and write timeout counters now complement the aggregate. The ingest loop yields on fast bursts of eight packets. Two strict video checks later failed. An instrumented repeat found seven missing-video observations matching acknowledged adaptive pause counts, with audio moving and full video back in the last three windows. The first post-yield repeat passed all six playback checks with zero lag drops through teardown. See the [capacity notes](../testing/soak.md#room-limits-and-video-policy) for the camera budget and limitations.

Next run a multi-hour multi-room trial on a dedicated host with separate load generators and fixed power settings. Measure packet pressure during mass roster changes, verify authorized external TURN and real two-phone handover, and repeat the lifetime regression tests on an upstream update before removing the local patch.

## Default 0.20 engine after 0.12.0

See [ADR 0038](../adr/0038-default-transport.md) and [fallback build](webrtc-020.md#build-and-roll-back). The normal server tree selects only webrtc 0.20.0. The optional legacy tree selects 0.17.4. Signaling now uses the 0.20 transport for classroom, meeting and hybrid SFU legs. Audio, full and preview video each have independent subscriber cursors.

During Windows Chrome development a TURN isolation run dropped 398 packets for one viewer. Two other viewers advanced decoded video and audio playout throughout four successive 900 ms windows. All three progressed after restoration. Simulcast switched between 320 and 640 pixel widths with zero cumulative write errors after restart. A test initially selected a hidden topology control after choosing classroom mode. Selecting only the classroom control fixed setup.

The first replacement for automatic downstream NACK handling missed receiver requests in the local track callback. The new bounded RTCP interceptor routes each report by SSRC. The network fixture then repaired both directions and verified playback after ICE restart. The blocked-reader test covers 256 sends, two healthy cursors and a lagged receiver returning to live delivery. Next measure prolonged churn, real two-phone handover and external TURN on the new binary. Synthetic loss cannot establish Internet performance.

## Earlier pilot evidence

The [0.20 classroom fixture](../../experiments/webrtc-020/README.md#publisher-loss-and-classroom-policy) ran through the experimental transport and SFU modules with avatar-room permissions. A Windows Chrome run dropped one publisher VP8 packet, observed one new publisher NACK, the matching retransmission and zero new viewer NACKs. The SFU filled a gap and both browsers played media after ICE restart. Tests cover wraparound, duplicates, buffer overflow, late packets and permission changes. The first feature Clippy run rejected test placement. Moving tests after implementation fixed it.

The same publisher-loss check passed with Chrome to Edge and Edge to Edge. GitHub's newer Rust toolchain rejected deprecated atomic fetch_update under strict Clippy. The permission epoch now uses compare_exchange_weak and repeated grants preserve the current epoch.

The first integrated audit reported RUSTSEC-2026-0387 through rtc-dtls and rtc-shared. [ADR 0037](../adr/0037-rtc-compat.md) records the temporary RustCrypto compatibility packages. Both local API round trips passed. Both lockfiles now use crypto-bigint 0.7.12 and CI checks both.

The fixture has one subscriber per feed. Next check fan-out with a slow viewer, cached retransmissions across permission changes and cancellation while gathering. External routing and production signaling remain separate gates. See [ADR 0036](../adr/0036-publisher-recovery.md).

The standalone [0.20 network probe](../../experiments/webrtc-020/README.md#network-and-feedback) passed on Windows with synthetic Chrome media. Both peers skipped the reserved port and advertised the test IPv4 address. The second browser sent a video NACK after one deliberate drop. The relay observed the matching retransmission and Chrome reported both remote RTCP report types. Playback resumed after ICE restart and both ports were reusable. Five Rust tests include complete port exhaustion and SSRC filtering.

One early run stopped at the answer stage without enough evidence to identify the cause. The fixture now checks three adjacent ports before reserving the first. Public routing remains untested. See [ADR 0035](../adr/0035-udp-feedback.md).

The [recovery changes](../adr/0033-recovery-timing.md) apply to source builds after tag v0.12.0. On Windows with synthetic Chrome 159 media and private Coturn UDP, each cell below shows the larger of the two endpoints' longest observed gaps in milliseconds. Three runs used the released binary followed by three runs with the rebuilt server and client.

| Counter | 0.12.0 runs | Updated runs | Median before → after |
| --- | --- | --- | --- |
| Audio packets received | 1112, 1384, 1308 | 713, 647, 553 | 1308 → 647 |
| Audio jitter buffer output | 1153, 1377, 1304 | 663, 647, 640 | 1304 → 647 |
| Video frames decoded | 1153, 1521, 1304 | 757, 739, 610 | 1304 → 739 |

These are local direct-call counter gaps with deliberate UDP mapping loss. Polling, scheduling and browser buffering affect the readings. They cannot establish audible silence, displayed freezes, SFU speedup or mobile handover performance. The separate simulcast test reported zero RTP write failures and 15 skipped sends through recovery. The 19 Rust tests, 31 Node tests, TLS, Chrome and Edge calls, migration, classroom scale, loss and private UDP and TCP relay checks passed locally.

The [0.20 probe](../../experiments/webrtc-020/README.md#two-way-forwarding) passed two-way synthetic Opus and VP8 on Windows with Chrome to Chrome and Chrome to Edge. Each browser identified the other tone and color with advancing audio output, decoded and displayed frames before and after one forced ICE restart. Rust rebound both UDP ports simultaneously after close. Invalid restart and cancellation before confirmation passed in the ingress harness.

Early runs received audio packets without playout until the harness attached a playback element. After restart, video packet counts could rise while decoded frames stalled. Bounded keyframe requests to both senders after path confirmation restored playback in the tested cases. See [ADR 0034](../adr/0034-two-peer-probe.md). At this stage the server used 0.17.4. Physical handover and external TURN remain unverified on 0.20.

## Avatar 0.12.0 · Classroom admission and adaptive SFU video

[Previous report](phase13.md) · [License](../adr/0029-project-license.md) · [Admission](../adr/0030-signaling-admission.md) · [Simulcast](../adr/0031-two-video-layers.md) · [Reproduction](../../README.md#develop-and-verify)

## Scope

This source build targets lightweight Persian classes and meetings on variable connections. The published 0.11.0 archives predate these changes. The Apache license covers original Avatar code. Both locally staged Windows x64 and web ZIPs contain LICENSE and web license notices.

The [operator settings](../deployment/internet.md#admission-limits) separate pending WebSockets from admitted and resumable sessions. Defaults are 64 rooms, 256 sessions and 64 pending connections. A single address can hold six pending sockets and 32 sessions with 48 accepted upgrades per ten-second window. A proxy or school NAT shares an address. Multiple sources can still exhaust global limits. No change to per-room limits or measured host capacity is implied.

## Local evidence

The Windows build used synthetic media and separate browser contexts. Release binaries were built locally. The Rust workspace and comparison example passed 19 tests in total. Formatting, Clippy with warnings denied, API docs, web build and 30 Node tests passed.

| Exercise | Observation |
| --- | --- |
| Signaling | Four unit tests cover quotas, transfer on resume, window cleanup and settings. The TLS fixture accepted a first upgrade, refused a second with forwarded headers at a one-slot per-IP limit and accepted the next after release. Creation number five returned 429 with a four-room limit. |
| Three Chrome contexts with simulcast enabled | A teacher sent two VP8 layers. Displayed widths went from 640 and 640 to 320 and 640 with Save data on the first viewer, then back to 640 and 640. Audio playout counters progressed on both paths. No SFU write errors were reported. |
| Classroom with default settings | The 16-seat test reached 46 links with two publishers and 61 with three. Promotion and revocation passed. These checks used one host. |
| Browser UI | The 1280 × 720 host panel kept Audio only, Block and Remove on one visible row. Device handling, lobby, diagnostics, recording controls, participants and SFU negotiation now live in separate modules. |
| Local forced relay | The comparator aligned 38 windows. Both sides reported relay paths in all 38. Both reported audio output in 37 windows individually. Only 16 windows had bidirectional audio and decoded video during the full run including deliberate loss, video suppression and interruption. There were freezes. No carrier switch can be inferred. |
| Private Coturn | Both clients selected the required relay transport. The same session delivered media again after ICE restart on UDP and TCP. The synthetic checks verified recovery after 2349 ms and 2362 ms respectively. These include the observation interval. |
| Protected P2P audio | Each direction dropped 313 of 1250 packets in a paired burst phase. Reported concealment reached 8.49% and 8.31% with mean jitter buffers of 46 and 45 ms. This was synthetic capture. It does not measure comprehension or mouth-to-ear delay. |

Chrome and Edge passed the default call, local recording, screen sharing and restart checks. The hybrid test covered direct calls, migration and rollback. The layered test also resumed the low viewer after signaling loss, paused its video with audio still playing and restored both quality levels while the other viewer continued receiving the full stream.

## Failures and remaining work

The [first hosted run](https://github.com/yoosefap/avatar/actions/runs/51124815700) passed the video widths and audio checks but ended with five cumulative RTP write errors. A single final counter could not locate them. Five local repeats with staged sampling showed zero at all checkpoints. The [second run](https://github.com/yoosefap/avatar/actions/runs/51128153831) localized all five writes to the interval between a stable signaling state and the first check of restarted media. The [diagnostic run](https://github.com/yoosefap/avatar/actions/runs/51135655617) reproduced three failures during this test and identified Windows network unreachable errors (10051). The count varies with timing. See [RTP routing during restart](../adr/0032-ice-route.md).

The test now requires zero through the first layer switch, observes the counter at signaling recovery and requires incoming bytes on a newly selected ICE pair. Recovery ends only after both receivers play audio and decode the correct layers. The release check requires zero cumulative write errors including the interruption, three stable playback windows, pause, resumption and return to full video. The per-peer transport now defers forwarding until ICE selects a pair. It discards stale packets, tracks them separately in `rtc_rtp_waiting_for_pair_total` and propagates real write failures. The first local run with this guard recorded 59 skipped sends across setup and recovery with zero write errors. A gap in playback is still possible.

The first private Coturn check encountered a pre-existing container using UDP port 13479. The fixture now asks Docker to reserve a loopback port and verifies the returned mapping. Both transports passed with the original container still running.

An early layered build negotiated audio but failed to deliver video. Restricting MID and RID registration to layered ingress and clearing forwarded extension metadata resolved this in the three-browser trial. A parser test caught a trailing carriage return on a section ending in a direction attribute. A sender test initially omitted the live track state and skipped the bitrate logic. Both tests now exercise the intended code paths.

The SFU terminates media encryption. The lobby now discloses this trust boundary. The [capability probe](../../experiments/browser-interoperability/sframe.mjs) found no native SFrame interfaces in secure pages or workers on local Chrome 159.0.8154.110 and Edge 159.0.4402.72. The page exposed RTCRtpScriptTransform. [End-to-end group media](../security/threats.md#end-to-end-media-roadmap) remains planned. The [webrtc 0.20 port](webrtc-020.md) started with a separate [loopback probe](../../experiments/webrtc-020/README.md). Chrome and Edge each delivered 30 synthetic audio packets and the Rust peer closed successfully. Both invalid input cases exited after cleanup. The probe has separate dependency and CI checks. The corresponding release used 0.17.4.

## Next gate

Run the [two-phone trial in Iran](../testing/handover.md#two-phone-trial-in-iran) with independent Internet connections and an authorized public TURN service when available. Compare the opt-in flag on and off, measure real speech, video gaps, data use, heat and battery, then test mixed mobile browsers, long sessions, screen sharing and handover under load. Keep simulcast disabled by default until those results are available. No physical devices or public relay were available for this build.
