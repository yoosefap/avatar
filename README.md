# Avatar

**Lightweight Persian-first classes and meetings for unreliable connections, built with Rust and WebRTC.**

[Download Avatar](https://github.com/yoosefap/avatar/releases/latest) · [First call](docs/tutorials/first-call.md) · [Host a class](docs/tutorials/classroom.md) · [Documentation](docs/index.md) · [Troubleshooting](docs/tutorials/troubleshooting.md)

One server executable includes the English and Persian Vue client, room controls and a selective forwarding unit (SFU). Two people can talk directly. In an automatic meeting, a third participant triggers a move to the SFU. Guests join in a browser. The running server needs no database, Node runtime or hosted conferencing engine.

**Avatar 0.13.0 is a controlled pilot.** Use Avatar with trusted participants. Rooms are temporary, names are self-reported and an invitation grants access. The SFU can access media. Review the [security boundaries](docs/security/threats.md) before opening access beyond your computer.

For a class on a constrained link, start with the [teacher walkthrough](docs/tutorials/classroom.md). Keep most participants listening, grant the floor as needed and try **Save data** before turning off video. Operators can tune [pending sockets and sessions per IP](docs/deployment/internet.md#admission-limits) and opt into [two-layer VP8 simulcast](docs/adr/0031-two-video-layers.md) with `RTC_SIMULCAST=true`. Leave it off until you have tested the extra encoding load on your presenters' devices.

![English Avatar lobby with the meeting mode selector, optional audio protection and local preview](docs/images/lobby.png)

## Start a local call

1. Download the [release archive](https://github.com/yoosefap/avatar/releases/latest) for the **server computer** and verify it against `SHA256SUMS`. Extract the folder and run the command below from inside it. Keep the terminal open.
2. Open [localhost:8080](http://localhost:8080) in Chrome or Edge. Select **EN** if needed, enter a name and choose **Check camera and mic**.
3. Choose **Meeting** → **Automatic** → **Create room**. Select **Invite**, then paste the link in a private window on the same computer. Use a second name and choose **Join room**.
4. Look for the **P2P** indicator and moving remote video. Use headphones and mute one microphone to avoid feedback. Try a third browser profile and watch the route change to **SFU**.
5. Choose **End for all** as the host. Stop the server with Ctrl+C. A restart discards rooms and sessions.

| Server host | Release suffix after the version | Start in the extracted folder |
| --- | --- | --- |
| Windows | `windows-x64.zip` or `windows-arm64.zip` | `.\avatar-server.exe` in PowerShell |
| Linux | `linux-x64.tar.gz` or `linux-arm64.tar.gz` | `./avatar-server` |
| macOS | `macos-x64.tar.gz` for Intel or `macos-arm64.tar.gz` for Apple silicon | `./avatar-server` |

The [release guide](docs/deployment/release.md) covers checksums, unsigned binaries, Linux compatibility and the optional web ZIP. **A localhost invite stays on one computer.** Phones, tablets and other computers need a reachable HTTPS origin. Start with the [LAN instructions](docs/deployment/lan.md) or plan an [Internet deployment with TURN](docs/deployment/internet.md). Mobile users can add the lobby to their home screen in supporting browsers.

## Learn by doing

| Goal | Exercise | What to check |
| --- | --- | --- |
| Make a first call | [Create, invite and switch routes](docs/tutorials/first-call.md) | Two-way media, then a third guest on the SFU |
| Teach or present | [Run a classroom](docs/tutorials/classroom.md) | Grant and revoke a student's microphone, then present a window |
| Save a session | [Record with consent](docs/tutorials/classroom.md#record-a-short-session) | Consent from everyone and a playable local file |
| Handle a weak connection | [Tune audio and diagnose a call](docs/tutorials/troubleshooting.md) | Distinguish loss, capacity, blocked playback and connection failure |
| Connect a phone | [Run a two-device test](docs/testing/field.md) and [change networks](docs/testing/handover.md) | Compare reports and listening observations from both ends |
| Operate an instance | [Verify a deployment](docs/tutorials/operations.md) | Test HTTP, room access, media and relay paths separately |
| Change the application | [Build, edit and test](docs/tutorials/development.md) | See Vue updates in development and in the embedded client |
| Write a client | [Walk through the room API](docs/tutorials/room-api.md) | Create, join, lock and end an isolated room |

## Choose a route

| Mode | Admission | How media travels |
| --- | --- | --- |
| Direct | Two people | One browser peer connection, potentially via TURN. A third join is denied. |
| Automatic | Up to twelve | Starts with P2P. The third join stages SFU connections while the original call stays open. |
| Server (SFU) | Up to twelve | Each participant publishes once and subscribes to other participants via the Rust selective forwarding unit. |
| Classroom | Up to 48 | Always SFU. Only permitted publishers appear on stage. At 31–48 seats, at most three people including the teacher can publish at once. |

```mermaid
flowchart LR
  A[Browser A] <-->|Room control| S[Avatar HTTP and WebSocket]
  B[Browser B] <-->|Room control| S
  A <-->|Direct media| B
  A <-->|Forwarded media| F[Rust SFU]
  B <-->|Forwarded media| F
  C[Browser C] <-->|Forwarded media| F
  C <-->|Room control| S
```

The diagram shows alternative media paths. TURN can relay a connection in either topology. A newcomer may receive staged media before rollback. See [architecture](docs/architecture/overview.md) and [signaling v1](docs/protocols/signaling.md).

Automatic mode commits the switch after all three browsers acknowledge readiness. On migration failure the newcomer leaves and the original pair stays on its direct path. Once committed, the room remains on the SFU when someone leaves. Direct mode can reveal network addresses to the other person. Use `RTC_ALLOW_P2P=false` to enforce server routing. The SFU terminates media encryption. These limits govern admission and do not guarantee capacity.

In class a student raises a hand and the teacher grants publication. The student starts their own microphone or camera. Revocation stops both from reaching others. If the class cannot admit another member, reduce the number of active publishers. Listeners open an uplink only on promotion. The [admission policy](docs/adr/0042-classroom-pressure.md) explains the 144-link room budget. These are admission ceilings. Use the [resource probe](docs/testing/soak.md) to size your host.

## During a call

- **Devices and layout.** Switch microphones or cameras, focus a tile, open chat or use fullscreen where available. In SFU meetings automatic selection normally keeps up to three remote videos after settling. **Audio only** hides one participant's video locally.
- **Weak connections.** Try **Save data** first. **Prioritize audio** pauses video and can leave the camera open. Return to **Automatic** for gradual recovery. Before creating a direct or automatic room with spare bandwidth, choose **Protect direct audio from packet loss** to prefer redundant Opus. Extra copies use more data. See [measured trade-offs](docs/roadmap/phase13.md#paired-speech-trial).
- **Recovery.** Keep the tab visible. The server holds a resumable seat for 25 seconds after detecting transport loss. Use **Reconnect media** if playback stalls. On a small screen, look under **Call settings**.
- **Presenting and recording.** Share a window in place of the camera. System audio is excluded. The host can request local recording with everyone's consent. The client targets 15 minutes or 240 MiB per recording. [Practice the workflow](docs/tutorials/classroom.md#record-a-short-session).
- **Moderation.** Use **Lock room** before **Remove** to prevent a fresh join with the same link. **Leave** exits your session. **End for all** invalidates the invite.

## Build from source

Build from the repository root with stable Rust, a system linker, Node.js 24 and npm. On Windows install the MSVC build tools and Windows SDK. The Rust binary embeds the Vite output. Rebuild the client before recompiling Rust whenever web sources change.

```powershell
npm ci --ignore-scripts
npm run build
cargo run --release --locked --bin avatar-server
```

## Run a private Coturn trial

With Docker running and a release build available, use `npm run coturn:serve`. After the relay and recovery checks pass, open [the local trial](http://127.0.0.1:18785) in two browsers on this computer and choose Direct. Stop with Ctrl+C or `docker stop` followed by the printed container name. For unattended runs use `npm run coturn` and `npm run coturn:tcp` separately.

The script uses a temporary secret, time-limited credentials and a restricted relay destination. Docker allocates a free loopback port per run. The browser trial uses local HTTP port 18785. For UDP a bounded forwarder accepts only this host's private IPv4 source on an ephemeral port. Set `AVATAR_TEST_IP` to select the interface. The UDP test clears forwarding mappings and interrupts signaling. Both browser tests check resumption, audio packets, jitter buffer output and decoded video. A phone on a different network cannot reach this local fixture. Follow the [handover procedure](docs/testing/handover.md) for a routable, authenticated relay.

## Develop and verify

Avatar 0.13.0 uses **webrtc 0.20.0** by default. Each subscriber has independent audio and video delivery. See [subscriber isolation and recovery](docs/adr/0038-default-transport.md) for queue bounds, loss handling and limitations. The [migration guide](docs/roadmap/webrtc-020.md) explains how to build the optional 0.17.4 fallback. Existing release binaries retain their original engine.

The [workspace map](docs/architecture/overview.md) separates the Axum room API and WebSocket lifecycle from UDP forwarding. See the [signaling protocol](docs/protocols/signaling.md), [decision records](docs/adr/README.md) and [dependency notices](THIRD_PARTY_NOTICES.md). For Vue development, run the default server and `npm run dev` in separate terminals and open [127.0.0.1:5173](http://127.0.0.1:5173).

Run from a fresh PowerShell 7 session after building the web client. The browser suite uses installed Chrome and synthetic media. Run media probes sequentially. Run the larger capacity and resource checks on an isolated local host.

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
node tests/turn.mjs --release --isolation
cargo run --locked --example compare -- .lab/turn-side-0.json .lab/turn-side-1.json
node tests/turn.mjs --release --audio
node tests/turn.mjs --release --audio --severe
node scripts/run-test.mjs --release
node scripts/run-test.mjs --release --hybrid
node scripts/run-test.mjs --release --simulcast
node scripts/run-test.mjs --release --scale
node scripts/run-test.mjs --release --scale --seats=12
node scripts/run-test.mjs --release --scale --seats=32
node scripts/run-test.mjs --release --scale --seats=40
node scripts/run-test.mjs --release --soak
node scripts/soak-report.mjs .lab/soak-local.json
$env:BROWSER='msedge'
node scripts/run-test.mjs --release
Remove-Item Env:BROWSER
npm run coturn
npm run coturn:tcp
```

See [two simultaneous 40-seat classes](docs/testing/soak.md#full-classrooms) for a two-hour test with 240 SFU connections. For more than 32 participants sharing one address, review the [per-IP limits](docs/deployment/internet.md#admission-limits). The test overrides only its own server settings.

On Windows with an installed speech voice, run `./tests/audio-speech.ps1` for the additional offline speech fixture or `./tests/audio-speech.ps1 -Severe` for protected calls under 12.5% and 25% loss. Use the [network lab](docs/testing/network.md) to reproduce impairment phases and the [field guide](docs/testing/field.md) to compare two local JSON reports. Browser tests on one machine cannot confirm phone audio quality, a carrier change or public TURN reachability.

## Documentation and project status

- [Two-phone field test](docs/testing/handover.md#two-phone-trial-in-iran) · [0.11 speech measurements](docs/roadmap/phase13.md#paired-speech-trial) · [WebRTC migration plan](docs/roadmap/webrtc-020.md) · [Run the isolated 0.20 probe](experiments/webrtc-020/README.md)
- [Verify two-way Opus and VP8 across an ICE restart on webrtc 0.20](experiments/webrtc-020/README.md#two-way-forwarding)
- [Test UDP port limits, public IPv4 mapping and NACK recovery](experiments/webrtc-020/README.md#network-and-feedback)
- [Verify publisher loss recovery through avatar-transport, avatar-sfu and classroom permissions](experiments/webrtc-020/README.md#publisher-loss-and-classroom-policy)

- [Documentation index](docs/index.md) · [Configuration reference](docs/deployment/internet.md#start-the-server) · [Client message schema](docs/protocols/client.schema.json) · [Security boundaries](docs/security/threats.md)
- [Latest experiments and limitations](docs/roadmap/handoff.md) · [Roadmap](docs/roadmap/roadmap.md) · [Design decisions](docs/adr/README.md) · [Research](docs/research/README.md)
- [Release process](docs/adr/0028-release-packaging.md) · [Checks](https://github.com/yoosefap/avatar/actions/workflows/check.yml) · [Release builds](https://github.com/yoosefap/avatar/actions/workflows/release.yml)

Avatar is licensed under the [Apache License 2.0](LICENSE). [Dependency notices](THIRD_PARTY_NOTICES.md) and [web licenses](docs/web-licenses.txt) cover third-party components. Review them before redistribution.
