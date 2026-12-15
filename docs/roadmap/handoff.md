# Phase 3 report · Avatar 0.2.0 · 2026-12-15

Branch main, source commits 7050e28 (local baseline), a545593 (workspace), 1660288 (network) and 15ef48d (quality). See [phase 0–2 history](local-baseline.md). Rust 1.98 MSVC Windows x64, Node 24.11.0, Chrome 158 and Edge 159.

## Implemented and verified
The six library packages and two apps are described in [architecture](../architecture/overview.md). WebRTC transport, SFU and room policy have separate test boundaries. The room crate uses the core Publication trait. Server settings add one-to-one IPv4 candidate mapping, an explicit UDP range and external browser TURN/STUN. Credential distribution follows room admission. Manual and automatic bandwidth policy, transient video gates, ICE restart, reconnect and selected relay indicators ship in the embedded client. See [decisions](../adr/README.md).

Release and debug builds, fmt, Clippy with warnings denied, cargo doc, six Rust tests, three Node tests, HTTPS origin/key checks and both browser runs passed. The transport integration test inspects mapped SDP using a documentation address. It makes no WAN claim. [Network procedure and results](../testing/network.md) cover real UDP relay traffic and controlled packet loss. A loopback-only browser TURN address failed to produce a route here. The test uses a self-addressed private IPv4 proxy. Overlapping browser suites initially collided on a fixed test port. The direct suite now selects a free port, verifies readiness and passed on rerun. No throughput benchmark. Use [README](../../README.md) to reproduce.

## Partial acceptance and risks
Controlled loss experiment complete. Physical WAN, actual Coturn TCP/TLS, cross-platform builds, soak and impairment matrix remain open. No P2P or topology migration. TURN is external. No provisioned domain, cloud host or production keys. Control messages and media use different network paths. A valid invitation is reusable. See [threat model](../security/threats.md). Dependency review remains incomplete. cargo-audit and cargo-deny are CI tasks and were unavailable locally. The credential signer now directly uses ring and base64 already present in the lockfile. No new distribution license decision.

## Next validation
Run [the WAN checklist](../deployment/internet.md) from independent access networks. Verify TCP/TLS fallback, credential renewal across one hour and loss under upstream bandwidth shaping. Measure freeze and audio concealment intervals before changing thresholds. Continue the [roadmap](roadmap.md) with churn and relay abuse protection.
