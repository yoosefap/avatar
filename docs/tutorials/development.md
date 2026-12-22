# Build, edit and test Avatar

[README](../../README.md) · [Documentation](../index.md) · [Room API lesson](room-api.md)

This exercise follows a change from the Vue lobby to the embedded release and shows how to test the Rust room policy independently of media forwarding. Run commands from the repository root in a clean shell without deployment settings.

## Build the first instance

Install stable Rust with Cargo, rustfmt and Clippy, a system linker, Node.js 24 and npm. On Windows use the MSVC build tools and Windows SDK. The browser exercises use installed Chrome with synthetic devices. Docker is needed only for the separate Coturn exercises.

```sh
npm ci --ignore-scripts
npm run build
cargo build --locked
cargo run --locked --bin avatar-server
```

Open [the embedded client](http://127.0.0.1:8080). Visit [the version endpoint](http://127.0.0.1:8080/version) and check it against the workspace version in [Cargo.toml](../../Cargo.toml). The first web build creates `apps/web/dist`. The [Rust server](../../apps/server/src/main.rs) reads these files at compile time. Missing asset errors during compilation usually mean the Vite build has yet to run.

## Follow one change

1. Leave the Rust server running. In another terminal, run `npm run dev` and open [127.0.0.1:5173](http://127.0.0.1:5173). Use this exact address. The [Vite proxy](../../apps/web/vite.config.js) checks the local origin and forwards API and WebSocket traffic to port 8080.
2. Select **EN**. Open [Lobby.vue](../../apps/web/Lobby.vue) and find the English string `Ready to meet?`. Change just that string to `Ready for today's lesson?` and save. Check the lobby without an invitation fragment. The invite view uses a different heading.
3. Refresh port 8080. It still serves the embedded version. In the Vite page, create a meeting and confirm the server still accepts room creation through the proxy.
4. End the test room. Stop the debug server, run `npm run build`, then `cargo run --locked --bin avatar-server`. The edited heading should now appear on port 8080.
5. Undo only your temporary text edit. Stop both processes and rebuild the web client and server before running the browser suite. For any lasting change keep both interface languages and directions usable.

## Find the right module

| If you need to change | Start here | Focused check |
| --- | --- | --- |
| Lobby, meeting controls and local recording | [Vue views](../../apps/web), [session code](../../apps/web/app.js), [recorder](../../apps/web/recorder.js) | `node scripts/run-test.mjs --release` |
| Audio budgets, playout and direct negotiation | [quality.js](../../apps/web/quality.js), [direct.js](../../apps/web/direct.js) | `node --test tests/quality.mjs` |
| Room admission, grants and migration | [core types](../../crates/avatar-core/src/lib.rs), [room policy](../../crates/avatar-room/src/lib.rs) | `cargo test --locked -p avatar-room` |
| HTTPS, signaling and session continuity | [server](../../apps/server), [signaling](../../crates/avatar-signaling) | [TLS check](../../tests/tls.ps1) and hybrid browser test |
| ICE configuration, TURN and media transport | [network](../../crates/avatar-network), [transport](../../crates/avatar-transport) | `cargo test --locked -p avatar-network` and the relay fixture |
| Packet forwarding and subscription gates | [SFU](../../crates/avatar-sfu), [browser subscriptions](../../apps/web/subscriptions.js) | Scale and impairment tests |

Keep room policy separate from the UDP packet path. A host action such as **Block** changes permission in the room. The publication capability carries that decision to media forwarding. See the [workspace map](../architecture/overview.md) and [decision log](../adr/README.md).

## Inspect quality policy without a live call

Run this one-line Node experiment. Values for `loss` are fractions between 0 and 1.

```sh
node --input-type=module -e "import { classify } from './apps/web/quality.js'; console.log([0, .02, .045, .09].map(loss => classify({loss})))"
```

Expect `[ 0, 1, 2, 3 ]` on 0.11.0. Each step represents a stricter requested level. Try a loss of 0.01 with a jitter value of 0.15 seconds. The classifier selects level 3 because one severe input is sufficient. The live controller also considers prior windows, manual choices and path changes. A classifier test cannot measure speech quality.

## Run a focused verification

```sh
npm run build
cargo build --locked --release
cargo test --locked -p avatar-room
node --test tests/quality.mjs
node scripts/run-test.mjs --release --hybrid
```

The hybrid exercise should report a successful rollback, migration and direct failure fallback. For a change to audio protection, also build the test relay and run the [severe loss exercise](../testing/network.md#severe-direct-loss).

```sh
cargo build --locked --example relay
node tests/turn.mjs --release --audio --severe
```

Run browser probes sequentially. The relay needs an active private IPv4 interface. Keep synthetic lab output in the ignored `.lab` directory. Before submitting work, run the [complete checks](../../README.md#develop-and-verify). Document measured limits in the [handoff](../roadmap/handoff.md). If a design decision changes, use the [ADR template](../adr/template.md) to add a successor.
