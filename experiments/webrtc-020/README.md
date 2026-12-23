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

The harness first checks that malformed and oversized inputs exit after shutdown without returning an answer. The valid case passes one audio offer without remote candidate lines. The responder binds to IPv4 loopback, uses ICE-lite and waits for a local candidate. The browser checks that all advertised candidates are loopback. Success requires 30 nonempty RTP packets at the Rust receiver and a successful close. The probe bounds the track queue to one, limits the exchange to 15 seconds and gives close three seconds. The parent enforces a process deadline.

This verifies a single inbound track. There is no forwarding, real microphone, TURN path, encrypted group mode or application integration. See the [migration plan](../../docs/roadmap/webrtc-020.md) for the next gates.
