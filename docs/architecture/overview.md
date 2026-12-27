# Avatar media routes

The Cargo workspace uses shared versions and path dependencies. Build or test each package with cargo test -p followed by its name.

Package | Owns | Project dependencies
---|---|---
avatar-core | IDs, capacity, typed client commands, publication capability | none
avatar-room | Policy, admission, bounded member notifications | core
avatar-network | ICE configuration, TURN credentials and mapping options | none
avatar-transport | WebRTC peer setup, SDP and UDP | network
avatar-sfu | RTP forwarding, PLI and subscriber video gating | core, transport
avatar-signaling | Peer ownership, room registry and WebSocket lifecycle | core, network, room, transport, sfu
apps/server (avatar-server) | HTTP, TLS, creation and metrics | core, network, signaling
apps/web | Vue views, browser WebRTC and independent quality controller | built by Vite and embedded by server

Automatic rooms start with one browser-to-browser connection per pair. See [migration rules](../adr/0006-hybrid-p2p-sfu.md). The following transport details describe the SFU.

TURN can relay the browser leg of each transport. A host address with private-to-public mapping requires matching port forwarding. See [network design](../adr/0011-nat-traversal.md).

```mermaid
flowchart LR
 A[Browser A] -->|HTTP or HTTPS + WS| S[Axum]
 B[Browser B] -->|HTTP or HTTPS + WS| S
 S --> R[Temporary room directory]
 R -->|grant or revoke| F[Publisher feed]
 A -->|ICE / DTLS-SRTP| U[Ingress]
 U -->|Opus and VP8 RTP| F
 F -->|per subscriber SSRC and PT| D[Egress]
 D -->|DTLS-SRTP| B
 B -->|RTCP PLI| D
 D -->|coalesced PLI| U
```

The inverse path is independent. A send-only browser PC reserves an audio and a video slot. Each subscription uses a new receive-only PC targeting a server-generated participant ID in the same room. Screen replaces camera via replaceTrack. Manual and automatic video suspension leave audio bound. Classroom listeners receive permitted sources only. Mixing and recording are local to the consenting host's browser.

Each resumable session owns its peer connections. A replacement WebSocket can take over the same session during the [recovery window](../adr/0018-network-handover.md). Control changes serialize under the room directory mutex. No packet path takes that lock. The atomic publication gate is checked on each packet. Readers clear publisher header extensions and CSRCs. The transport adapter rebinds payload type and SSRC, preserving the sequence and timestamp for each unchanged source. The RTC library generates sender and receiver reports and upstream NACKs. Each subscriber has a private retransmission history tied to publication permission. New video receivers and downstream PLI request an upstream keyframe with 300 ms suppression.

## Browser modules

The entry point coordinates feature modules. `lobby.js` handles room setup, `devices.js` manages device selection, `participants.js` renders moderation controls and `diagnostics.js` presents network information. `recording-session.js` coordinates capture with consent. `sfu.js` negotiates the SFU connections and switches the selected receiver track for [simulcast](../adr/0031-two-video-layers.md).

The Vue lobby and meeting views use `app.js` for the session lifecycle. `direct.js` handles direct negotiation, `continuity.js` detects stalled media and `frames.js` waits for presentation. `subscriptions.js` selects remote video. `quality.js` handles direction-specific budgets and [audio playout hints](../adr/0027-direct-redundancy.md). `field.js` stores optional local measurements. `recorder.js` mixes selected media locally after consent. Build these assets before Rust compilation.

## Resource boundaries

A Tokio task reads each incoming track and each outgoing RTCP stream. The [0.20 path](../adr/0038-default-transport.md) publishes into bounded audio and video rings with independent cursors. After an overrun the receiver keeps up to three recent audio packets or skips the damaged video backlog and requests a keyframe. The optional legacy engine uses shared static tracks. Bounded control queues can drop events under load. A dropped state may require reconnect. Peer count grows quadratically with full subscriptions. [Room admission](../adr/0042-classroom-pressure.md) limits each room to 144 SFU peers. A listener in a class opens a sender only after a grant. Versioned REST and signaling are isolated from the Rust packet functions. Ephemeral membership and chat require no storage. A restart invalidates all links.
