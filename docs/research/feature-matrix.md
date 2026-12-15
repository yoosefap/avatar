# Source snapshot · 2026-12-15

Project | HEAD | GitHub license detection | Latest release observed | Test paths¹ | Routing / lesson and cost
---|---|---|---|---|---
[huddle](projects/huddle.md) | 5bed91ba9 | Apache-2.0 | v1.1.5 | 31 | Rust room owns media address, simulcast settings and recorder sink. Separate recording hooks from packet handling. Requires validating disk backpressure.
[webrtc](projects/webrtc.md) | cb0c6dcf3 | Apache-2.0 | v0.21.4 | 57 | HEAD wraps a Sans-I/O RTC core with async adapters. Evaluate the older Tokio API separately because callbacks and transport ownership differ. Avoid assuming upgrade compatibility.
[sfu](projects/sfu.md) | 818836863 | Apache-2.0 | v0.5.0 | 9 | SSRC bindings and per-key subscribers in Rust. Adapt route isolation tests. Reusing the router would compromise independent design.
[str0m](projects/str0m.md) | ad51d55da | MIT | unknown | 128 | Rust WebRTC with caller-driven inputs and deadlines. Attractive for shared UDP and deterministic testing. The application must schedule timers and bound socket work.
[apprtc](projects/apprtc.md) | f2ddece38 | Apache-2.0 | v0.5.0 | 24 | Rust async gRPC adapter drives a Sans-I/O SFU. Study command dispatch. Separate RPC infrastructure adds deployment work.
[videocall-rs](projects/videocall-rs.md) | 336ebf024 | Apache-2.0 | videocall-cli-v6.0.0 | 148 | Cargo workspace splits Dioxus UI, client, mic encoder and transport. Isolate UI from transport. Browser codec and WASM build burden need separate tests.
[atm0s-media-server](projects/atm0s-media-server.md) | 0507f5edd | MIT | v0.2.0-alpha.9 | 0 | Cluster room composes metadata and publisher/subscriber channels. Defer distributed membership until measured single-node limits.
[alviorelay](projects/alviorelay.md) | 865cf7b7f | NOASSERTION | v0.1.0 | 19 | Rust SFU separates feedback, NACK and bandwidth estimation modules. Study impairment cases before implementing custom control loops.
[livekit](projects/livekit.md) | b138beac4 | Apache-2.0 | v1.14.0 | 225 | Go forwarder models pause reasons and video allocation transitions. Useful policy reference. A second runtime is outside the core.
[jitsi-videobridge](projects/jitsi-videobridge.md) | 884c3d594 | Apache-2.0 | stable/jitsi-meet_11509 | 331 | Java conference coordinates event export and synthetic sources. Borrow test concepts. JVM deployment is outside scope.
[Signal-Calling-Service](projects/Signal-Calling-Service.md) | 15d8538c8 | AGPL-3.0 | unknown | 6 | Rust shared SFU state indexes call and demultiplexing identifiers. Study bounded lifetimes independently. Strong copyleft requires legal review.
[coturn](projects/coturn.md) | 8001b327c | NOASSERTION | docker/4.19.2-r0 | 76 | C allocation implementation exposes relay session failures. Test as an optional external ICE relay. Allocation abuse requires quotas and authentication.

¹ Tree names containing test, including directories. Zero may indicate missing metadata. Unknown release includes API failures. NOASSERTION requires manual review.
