# Browser ingress on webrtc 0.20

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

This covers ingress. It does not exercise forwarding, physical devices, TURN, group encryption or application integration. See the [migration plan](../../docs/roadmap/webrtc-020.md).
