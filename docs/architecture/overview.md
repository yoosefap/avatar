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
apps/web | Native browser client and independent quality controller | embedded by server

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

The inverse path is independent. A send-only browser PC reserves an audio and a video slot. Each subscription uses a new receive-only PC targeting a server-generated participant ID in the same room. Screen replaces camera via replaceTrack. Manual per-person audio-only closes and reoffers that subscription, which can briefly interrupt audio. Automatic suspension instead leaves audio bound. No mesh negotiation, mixer, recording, transcoding, or simulcast.

Each WebSocket owns its PCs. Control changes serialize under the room directory mutex. No packet path takes that lock. The atomic publication gate is checked on each packet. Readers clear publisher header extensions and CSRCs. TrackLocalStaticRTP rebinds payload type and SSRC, preserving the sequence and timestamp for each unchanged source. Library interceptors handle reports and negotiated NACK. New video receivers and downstream PLI request an upstream keyframe with 300 ms suppression. Codec adaptation, sender restarts and long gaps need impairment tests.

A Tokio task reads each incoming track and each outgoing RTCP stream. A slow binding can affect others in the same static track. Bounded control queues can drop events under load. A dropped state may require reconnect. Peer count grows quadratically with full subscriptions. The eight-seat ceiling is admission policy only. Versioned REST and signaling are isolated from the Rust packet functions. Ephemeral membership and chat require no storage. A restart invalidates all links.
