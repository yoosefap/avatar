# WebRTC 0.20 migration plan

[Roadmap](roadmap.md) · [Architecture](../architecture/overview.md) · [Verification suite](../../README.md#develop-and-verify)

The default server now runs webrtc 0.20.0 through avatar-signaling, avatar-sfu and avatar-transport. See [ADR 0038](../adr/0038-default-transport.md) and the [browser probe](../../experiments/webrtc-020/README.md). The [upstream 0.20.0 documentation](https://docs.rs/crate/webrtc/0.20.0) describes a breaking rewrite around a Sans-I/O core, a runtime driver and event handler traits. The previous series receives bug fixes. Treat this as a transport port and keep the signaling contract stable.

## Build and roll back

Build the web client first. Use separate output directories to retain both binaries.

```powershell
npm ci --ignore-scripts
npm run build
cargo build --locked --release -p avatar-server
cargo build --locked --release -p avatar-server --no-default-features --features legacy --target-dir target/legacy
cargo tree --locked -p avatar-server --edges normal --prefix none
cargo tree --locked -p avatar-server --no-default-features --features legacy --edges normal --prefix none
```

The first dependency tree selects webrtc 0.20.0. The fallback selects 0.17.4. Disable defaults when selecting legacy. If both features are enabled, signaling uses rtc020. The TURN laboratory still uses turn 0.17.4 as a development dependency. For the historical echo example use `cargo build -p avatar-transport --no-default-features --features legacy --example echo --locked`.

Keep the previous released binary and settings for rollback. The optional build uses the current application and the older media engine. Drain active rooms, stop the current process and start the chosen binary with the same configuration. Verify a fresh classroom and TURN call after switching. There is no live conversion of in-memory sessions.

## 1. Capture the baseline

- Pin the source revision, Rust toolchain, browser builds, test settings and lockfile. Repeat direct, migration, TLS, TURN, controlled loss, simulcast and classroom checks on the same host. Record timing ranges, failures, peak memory, CPU, UDP sockets, task counts and teardown time.
- Map imports with `cargo tree -i webrtc` and `cargo tree -d`. Include the ICE dependency in avatar-network, its TURN fixture, avatar-transport, avatar-sfu and any peer ownership in avatar-signaling. Review the compatibility patch and license inventory.
- Track regressions by individual scenario. Define acceptable changes from repeated runs before comparing the candidate. Keep private reports out of git.

## 2. Isolate a transport experiment

The standalone workspace pins webrtc 0.20.0 with runtime-tokio and its own lockfile. The first Chrome attempt stalled in ICE checking until the browser harness explicitly allowed loopback. On Windows, Chrome and Edge each delivered 30 nonempty RTP packets to a single ICE-lite audio receiver and the peer closed. The harness also exercised malformed and oversized input. This covers one inbound track on a private host.

The second probe adds a VP8 track, renegotiates on the same connection, verifies a new browser ICE pair and requires incoming RTP on both original tracks after confirmation. Invalid restart and interrupted confirmation exercise cleanup. See the [harness](../../experiments/webrtc-020/README.md).

The [two-peer probe](../../experiments/webrtc-020/README.md#two-way-forwarding) now forwards Opus and VP8 in both directions, checks playback before and after a one-sided ICE restart and verifies UDP port reuse after shutdown. [ADR 0034](../adr/0034-two-peer-probe.md) records the scope.

The [network fixture](../../experiments/webrtc-020/README.md#network-and-feedback) covers bounded UDP binding, advertised IPv4 replacement, video NACK retransmission and RTCP reports. [ADR 0035](../adr/0035-udp-feedback.md) describes the transport constraints. Verify public reachability on a separate host before accepting deployment parity.

Next exercise cancellation during gathering and a failed answer. Compare resource use against the original adapter before a broad deployment.

Require parity for ICE-lite, configured interface, UDP port range, public address mapping, inbound connectivity checks and omission of remote candidate lines. Fail the experiment if a deployment constraint cannot be enforced. Document the missing API or upstream issue. Do not silently relax the network policy.

## 3. Port the adapter

The [transport](../../crates/avatar-transport/src/rtc020/mod.rs) and [SFU feed](../../crates/avatar-sfu/src/rtc020/fanout.rs) serve the normal WebSocket path and the [classroom and publisher-loss fixture](../../experiments/webrtc-020/README.md#publisher-loss-and-classroom-policy). Independent cursors and permission-scoped repair history are covered by unit and browser tests.

Keep peer construction, typed failures and shutdown in avatar-transport. Expose only the media and control operations needed by the SFU. Move concrete peer handles behind the adapter before migrating the feed. Keep room admission independent of either implementation.

Validate Opus, VP8, SSRC and payload binding, MID and RID negotiation, RTCP reports, NACK, coalesced PLI, pause and resumption. Compare one and two video layers with the same browser fixtures. Verify authorization before forwarding, including during removal and reconnect. Verify that losing a subscriber releases its resources without blocking other subscribers.

## 4. Qualify deployments

Run both builds through the same checks, including a real two-phone TURN call, network handover, long sessions, 32-, 40- and 48-seat classroom churn and full twelve-seat meetings. Require no media crossing room or permission boundaries, no resource growth after teardown and no unexplained regression against the baseline. Verify the cross-platform release matrix, dependency audit, license report and whether the compatibility patch is still required.

Repeat the [resource tests](../testing/soak.md) before retiring the [0.20 lifetime patch](../adr/0040-peer-lifetime.md).

Record field results before a wider rollout. Start on an isolated pilot host. Keep the previous binary, matching assets, lockfile and settings available. Drain the host before rollback because in-memory sessions cannot move between binaries. Re-run a fresh direct call, a classroom and a relayed call after rollback.
