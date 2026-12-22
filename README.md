# Avatar

Avatar is a self-hosted Rust video conferencing engine for two-person calls, group meetings and live classes. A single executable serves the Persian and English Vue client, room controls and WebRTC media. It needs no database, Node runtime or hosted conferencing service at run time.

**Version 0.11.0 is a controlled pilot.** Direct calls can use redundant Opus to recover speech after packet loss. Compatible receivers request less buffering under loss. The [lab report](docs/roadmap/handoff.md) compares concealment, offered traffic and jitter buffer time. Physical handover and listening tests remain open.

[Engineering guide](docs/index.md) · [LAN](docs/deployment/lan.md) · [Internet and TURN](docs/deployment/internet.md) · [Device tests](docs/testing/field.md) · [Security boundaries](docs/security/threats.md)

## Download

[Get the latest release](https://github.com/yoosefap/avatar/releases/latest) for Windows, Linux or macOS on x64 or ARM64. Verify the archive against SHA256SUMS, extract it, start `avatar-server` and open http://localhost:8080 on the host. The server embeds the client. The separate web ZIP is for same-origin hosting.

Phones and tablets join over HTTPS in a WebRTC browser. Add the lobby to the home screen where supported. See the [package and device guide](docs/deployment/release.md) for platform limitations and the [release process](docs/adr/0028-release-packaging.md) for tagged builds.

## Start a local call

Build from the repository root with stable Rust, a system linker, Node.js 24 and npm. On Windows install the MSVC build tools and Windows SDK. The Rust binary embeds the Vite output. Rebuild the client before recompiling Rust whenever web sources change.

```powershell
npm ci --ignore-scripts
npm run build
cargo run --release --locked --bin avatar-server
```

Leave the console open for the duration of the call.

1. Open [localhost:8080](http://localhost:8080) in Chrome or Edge. Check the preview and enter a display name. You can listen without granting device access.
2. Select **Meeting** and **Automatic**. Use **Invite** and open the link in a private window on the same computer. Use a separate profile for a third participant. Wear headphones or mute extra microphones.
3. Speak in both directions and check for moving video. A working chat only confirms signaling. If playback is blocked, use the audio playback control. A waiting tile stays visible until a frame is available.
4. Choose **Leave** to exit or end the room as host to invalidate its invite. Stop the server with Ctrl+C. Rooms, chat and sessions do not survive a restart.

A localhost link only works on that computer. An active private IPv4 interface may be needed even locally. For another device, use [trusted LAN HTTPS](docs/deployment/lan.md) or the [controlled Internet setup](docs/deployment/internet.md). Keep invites private. Display names are self-reported. Lock the room before removing a guest to prevent a fresh join with the same invite.

## Choose a route

| Mode | Admission | How media travels |
| --- | --- | --- |
| Direct | Two people | One browser peer connection, potentially via TURN. A third join is denied. |
| Automatic | Up to eight | Starts with P2P. The third join stages SFU connections while the original call stays open. |
| Server (SFU) | Up to eight | Each participant publishes once and subscribes to other participants via the Rust selective forwarding unit. |
| Classroom | Up to sixteen | Always SFU. Only permitted publishers appear on stage. At sixteen seats, at most three people including the teacher can publish at once. |

Automatic mode commits the switch after all three browsers acknowledge readiness. On migration failure the newcomer leaves and the original pair stays on its direct path. Once committed, the room remains on the SFU when someone leaves. Direct mode can reveal network addresses to the other person. Use `RTC_ALLOW_P2P=false` to enforce server routing. The SFU terminates media encryption. These limits govern admission and do not guarantee capacity.

In class a student raises a hand and the teacher grants publication. The student starts their own microphone or camera. Revocation stops both from reaching others. If the class cannot admit another member, reduce the number of active publishers. The [admission policy](docs/adr/0024-selective-subscriptions.md) explains the 64-peer budget.

## During a call

- **Layout and devices** — Switch camera or microphone, change theme, open chat or the participant panel, and use fullscreen where supported. Select a tile to prioritize it. Automatic SFU selection keeps up to three remote videos after selection settles, prioritizing the chosen speaker, shared screens and sustained speech. A per-person audio-only control suppresses just that video.
- **Frequent packet loss** — For a direct call with spare bandwidth, select **Protect direct audio from packet loss** before creating an automatic or two-person meeting. Supported peers prefer redundant Opus. Leave this off when capacity is scarce. It uses more data and has no effect on the SFU path.
- **Weak networks** — Save data reduces camera bitrate and keeps up to one remote SFU video. Prioritize audio pauses video without releasing the camera. Return to automatic for gradual recovery. A direct receiver can ask its peer for a stricter budget. Audio caps start at 48, 40, 24 and 16 kbit/s across the four levels. A direct sender can temporarily allow 24 kbit/s in audio priority if fresh receiver reports show sustained loss and the browser estimates spare capacity. Extra buffering can trade conversational latency for fewer late discards. See the [playout policy](docs/adr/0027-direct-redundancy.md) and [direct call thresholds](docs/adr/0026-direct-audio-repair.md).
- **Reconnect** — The server holds a resumable seat for 25 seconds after it detects transport loss. The browser probes signaling, restarts ICE when needed and rebases quality measurements on the new candidate pair. Keep the tab visible. Use the media recovery control if playback stalls. On mobile, open call settings for diagnostic controls.
- **Screen sharing** — In a supported secure browser, share a display in place of the camera. System audio is excluded. Stop sharing to restore the camera.
- **Local recording** — The host requests consent from everyone. The request expires after 60 seconds. Any participant can revoke consent. Membership changes and loss of host signaling stop recording. The host browser captures meeting audio, its own camera or shared screen, and the remote video it receives. Unavailable cameras have a name tile. Check the WebM or MP4 download before closing the page. The stop targets are 15 minutes or 240 MiB. The host manages the local file and its deletion. Avatar does not upload the recording.

## Run a private Coturn trial

With Docker running and a release build available, use `npm run coturn:serve`. After the relay and recovery checks pass, open [the local trial](http://127.0.0.1:18785) in two browsers on this computer and choose Direct. Stop with Ctrl+C or `docker stop` followed by the printed container name. For unattended runs use `npm run coturn` and `npm run coturn:tcp` separately.

The script uses a temporary secret, time-limited credentials and a restricted relay destination. Docker publishes port 13479 on loopback. For UDP a bounded forwarder accepts only this host's private IPv4 source on an ephemeral port. Set `AVATAR_TEST_IP` to select the interface. The UDP test clears forwarding mappings and interrupts signaling. Both browser tests check resumption, audio packets, jitter buffer output and decoded video. A phone on a different network cannot reach this local fixture. Follow the [handover procedure](docs/testing/handover.md) for a routable, authenticated relay.

## Develop and verify

The [workspace map](docs/architecture/overview.md) separates the Axum room API and WebSocket lifecycle from UDP forwarding. See the [signaling protocol](docs/protocols/signaling.md), [decision records](docs/adr/README.md) and [dependency notices](THIRD_PARTY_NOTICES.md). For Vue development, run the default server and `npm run dev` in separate terminals and open [127.0.0.1:5173](http://127.0.0.1:5173).

Run from a fresh PowerShell 7 session after building the web client. The browser suite uses installed Chrome and synthetic media. Run media probes sequentially. The 16-seat test is a separate local check.

```powershell
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
cargo test --locked --example compare
cargo doc --workspace --no-deps --locked
cargo build --locked
./tests/tls.ps1
cargo build --release --locked
node --test tests/quality.mjs tests/field.mjs tests/continuity.mjs tests/local-udp.mjs
cargo build --locked --example relay --example compare
node tests/turn.mjs --release
cargo run --locked --example compare -- .lab/turn-side-0.json .lab/turn-side-1.json
node tests/turn.mjs --release --audio
node tests/turn.mjs --release --audio --severe
node scripts/run-test.mjs --release
node scripts/run-test.mjs --release --hybrid
node scripts/run-test.mjs --release --scale
node scripts/run-test.mjs --release --scale --seats=16
$env:BROWSER='msedge'
node scripts/run-test.mjs --release
Remove-Item Env:BROWSER
npm run coturn
npm run coturn:tcp
```

On Windows with an installed speech voice, run `./tests/audio-speech.ps1` for the additional offline speech fixture or `./tests/audio-speech.ps1 -Severe` for protected calls under 12.5% and 25% loss. Use the [network lab](docs/testing/network.md) to reproduce impairment phases and the [field guide](docs/testing/field.md) to compare two local JSON reports. Browser tests on one machine cannot confirm phone audio quality, a carrier change or public TURN reachability.
