# Browser ingress and forwarding on webrtc 0.20

This standalone Tokio harness uses the default `rtc020` feature in [avatar-transport](../../crates/avatar-transport/src/rtc020/mod.rs) and [avatar-sfu](../../crates/avatar-sfu/src/rtc020.rs). It uses the project room policy and its own lockfile. The main server selects 0.20 by default. See the [rollback instructions](../../docs/roadmap/webrtc-020.md#build-and-roll-back).

From the project root on a computer with Chrome, Rust and Node installed, run the following commands.

```powershell
npm ci --ignore-scripts
cargo test --locked -p avatar-transport -p avatar-sfu --features rtc020
cargo clippy --locked -p avatar-transport -p avatar-sfu --features rtc020 --all-targets -- -D warnings
cargo build --manifest-path experiments/webrtc-020/Cargo.toml --locked
cargo clippy --manifest-path experiments/webrtc-020/Cargo.toml --locked --all-targets -- -D warnings
node experiments/webrtc-020/browser.mjs
```

For Edge set `$env:BROWSER='msedge'` in that shell before running the browser script. The isolated browser uses synthetic capture, a locally fulfilled page and the Chromium loopback test flag. No public ICE services are configured. Run the harness only. The binary uses stdin and stdout as a private signaling channel. Do not pipe its output into logs.

The harness first checks malformed and oversized inputs. It then uses three isolated browser sessions with bundled audio and VP8 video. Each responder binds to IPv4 loopback, uses ICE-lite and rejects remote candidate lines. The browser verifies the answer advertises only loopback candidates.

1. Establish media and send an invalid restart request. Expect a clean rejection.
2. Restart ICE and close the input before confirming the new path. Require a successful peer close in both negative tests.
3. Keep the same peer and both remote tracks. Require changed browser ICE credentials and a different successful candidate pair with outbound bytes. Rust drains the tracks while awaiting confirmation. Both before and after restart, require at least 30 nonempty packets with advancing timestamps per track over at least 150 ms.

The private pipe accepts two newline-delimited JSON offers under 48,000 bytes each and a one-byte confirmation. The queue holds two track handles. The exchange has a 24-second deadline, close has three seconds and the parent enforces a 32-second process limit.

## Two-way forwarding

After building the probe above, run these checks from the repository root.

```powershell
cargo test --locked --manifest-path experiments/webrtc-020/Cargo.toml
node experiments/webrtc-020/pair.mjs
```

By default both processes use Chrome. To test Chrome with Edge in PowerShell, set `$env:SECOND_BROWSER='msedge'`, run the pair script again and then run `Remove-Item Env:SECOND_BROWSER`. Set `BROWSER` to change the default for both processes.

1. The first browser sends a red animation and a 440 Hz tone. The second sends blue and 880 Hz. The Rust process answers two bundled sendrecv offers and forwards encoded Opus and VP8 between its peers.
2. Both receivers must show the other color and detect the other tone within 40 Hz. Audio jitter buffer output, decoded frames and presented frames must advance for three consecutive sampling intervals of about 400 ms. The harness silences local speaker output.
3. The first browser restarts ICE. It must select a different successful pair with outbound bytes. The bridge requests fresh keyframes from both publishers. Both receivers must pass the same playback checks again.
4. Both peers must close and Rust must bind both advertised UDP ports again at the same time before exiting.

The pair exchange allows 30 seconds for forwarding, one second for reading local descriptions, three seconds for close and up to 50 bind attempts spaced 20 ms apart. The parent limits the child to 46 seconds. A failure reports the stage and may print numeric samples. Increasing packet counts with stalled decoded frames indicate a receiver that has yet to resume decoding.

This is a synthetic loopback check. Physical devices, TURN, group encryption and production signaling need separate tests. See [ADR 0034](../../docs/adr/0034-two-peer-probe.md) and the [migration plan](../../docs/roadmap/webrtc-020.md).

## Network and feedback

Build the probe as above. Run the following from the repository root.

```powershell
node experiments/webrtc-020/pair.mjs --network
```

The fixture reserves the first port of an eight-port range. Both peers must select different remaining ports. Each answer must advertise the documentation address 192.0.2.24 with the expected port. The harness translates that address back to loopback before passing the answer to the browser. The restarting peer must keep its port.

A local UDP relay drops one outgoing VP8 packet on the second leg. Within eight seconds the browser must report a new NACK, the relay must see the same payload type, sequence number, timestamp and SSRC again, and browser statistics must show remote sender and receiver reports for video. Look for `UDP range, mapped ICE, NACK repair and RTCP reports OK` followed by the normal playback and port reuse result.

The standalone Rust child reads these settings once. The browser scripts override them for isolation. The production server has its own configuration.

| Variable | Meaning | Default |
| --- | --- | --- |
| `PROBE_BIND` | One assigned unicast IPv4 address | 127.0.0.1 |
| `PROBE_PORTS` | Inclusive range such as `42000-42015`, from 1024 to 65535, at most 256 ports | OS-selected |
| `PROBE_PUBLIC` | Advertised IPv4 address for port-preserving NAT. Requires an explicit range | Bind address |

Use an address assigned to the host or its NAT gateway. An advertised address alone cannot establish inbound reachability. If all ports are busy, peer construction fails. The pair requires at least two free ports. Keep signaling on private pipes. See [ADR 0035](../../docs/adr/0035-udp-feedback.md).

## Publisher loss and classroom policy

Run the same `node experiments/webrtc-020/pair.mjs --network` command after the build above. The relay first tests loss from the SFU to a viewer. It then discards one VP8 packet from the second browser to the SFU. The publisher must receive a NACK and send the same RTP sequence number, timestamp and SSRC again. The SFU must fill a sequence gap, both browsers must resume playback and the first browser's video NACK counter must stay unchanged during the upload test. Look for `Publisher retransmitted VP8 without viewer NACK` and the final two-way success message.

Both pair modes create a classroom with two reserved links. A student cannot authorize themselves. Incoming packets must be skipped before the teacher grants permission. The fixture revokes permission during the teacher's ICE restart, checks that the student's forwarding counter stops, grants permission again and requires progress. It finally removes the student and requires blocked traffic before shutdown.

The harness uses one subscriber per feed and private signaling. Use `node tests/turn.mjs --release --isolation` for the multi-viewer server fixture. See [ADR 0036](../../docs/adr/0036-publisher-recovery.md) for buffering limits and the remaining production gates.
