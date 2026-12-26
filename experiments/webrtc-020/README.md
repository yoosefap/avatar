# Browser ingress and forwarding on webrtc 0.20

This standalone Tokio probe exercises the new PeerConnectionBuilder, event handler and TrackRemote polling API. It pins webrtc 0.20.0 in a separate workspace. The production server continues to use 0.17.4.

From the project root on a computer with Chrome, Rust and Node installed, run the following commands.

```powershell
npm ci --ignore-scripts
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

This is a synthetic loopback check. Physical devices, TURN, group encryption and application integration need separate tests. See [ADR 0034](../../docs/adr/0034-two-peer-probe.md) and the [migration plan](../../docs/roadmap/webrtc-020.md).
