# Avatar 0.3.0 · Hybrid calls · 2026-12-15

[Previous report](phase3.md) · [Decision and limitations](../adr/0006-hybrid-p2p-sfu.md) · [Wire format](../protocols/signaling.md)

Room owns routing, admission and rollback. Signaling owns the deadline and cleans up provisional WebRTC peers. The web client owns direct negotiation, playback and readiness. Classroom and legacy API rooms keep their SFU behavior. Test the hybrid flow alongside the existing SFU, TLS and impaired TURN checks in the Check workflow.

## Dependency follow-up
Run 49622072497 flagged RUSTSEC-2026-0387 and RUSTSEC-2026-0620. The workspace now uses webrtc 0.17.4 and crypto-bigint 0.7.12. Its dtls dependency still requests x25519-dalek 2. A local unpublished patch under compat adapts only the calls dtls needs to x25519-dalek 3 and curve25519-dalek 5.1.0. Dalek generates the secret with the OS RNG and performs key agreement. The bridge implements no cryptographic primitives. Remove it once dtls supports the newer API. Review this patch before production.

## Next verification
Measure audio gaps and peak upload on separate devices with TURN-only ICE and transient loss at admission. Exercise tab suspension and congestion during screen sharing. Verify trusted HTTPS, external Coturn TCP/TLS and physical device capture before expanding beyond controlled tests.

## Validation and failures
Windows x64, synthetic devices on one machine. Chrome and Edge exercised direct media without SFU ingress, rejected third negotiation with rollback, three-party SFU delivery in six directions, screen sharing and simulated direct failure. The first loaded Chrome regression run stalled on video after a departure. The sequential rerun passed. The server policy probe checked five creation cases each with P2P enabled and disabled.

[Run 49625682666](https://github.com/yoosefap/avatar/actions/runs/49625682666) passed dependency checks and failed to restore both TURN quality indicators within 50 seconds. See [0016](../adr/0016-video-recovery.md). After the change, nine Rust tests, five quality tests and TLS checks passed locally. Chrome 159 passed the hybrid suite. With 316 downstream datagrams dropped, audio continued in both contexts and both returned to Normal with increasing video and audio counters 25.2 seconds after loss ended. This single recovery sample does not establish a bound. Keep the TURN check blocking and execute both call suites even if that check fails.
