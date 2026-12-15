# 0006 · Hybrid meetings
Accepted for controlled trials, 2026-12-15. Extends [0004](0004-sfu-architecture.md).

## Decision
Use a single bidirectional WebRTC connection for two trusted participants. A mesh would multiply uplink cost. Always using the SFU remains appropriate for classes and server-enforced publication controls. Keep the existing API default of sfu. Web meetings request auto. Explicit p2p caps admission at two. The server can disable direct rooms with RTC_ALLOW_P2P=false. Restart with that setting to roll back.

The server authorizes peer signaling within the pair. Browser ICE uses the configured TURN policy. P2P describes the media endpoints and can include a TURN relay. It can expose network addresses to the peer. Neither media moderation nor SFU packet metrics cover direct tracks. Clients need to trust the signaling service. This does not add end-to-end encryption across an SFU.

## Handover
1. The third admission starts a generation identified by that member's random ID. Further joins must retry. Existing peers retain the direct player. All participants publish and subscribe to the SFU in parallel. The admitted third member can receive media during preparation.
2. Each browser waits for connected transports and checks for incoming packets on replacements of active direct tracks. The server counts distinct acknowledgements for this generation. On commit browsers bind SFU streams to the tiles and close direct peers. Transient double upload and brief playback gaps are possible.
3. An abort, third departure or 18-second deadline removes the third member, revokes staged publications and restores the original pair. If an original member leaves, the remaining members continue over SFU. A direct transport failure in auto mode can also trigger SFU with two members. After commit keep SFU until the room ends to avoid repeated transitions.

## Evidence and limits
Run node scripts/run-test.mjs --release --hybrid after building. Check both directions before migration, no ingress increase, screen sharing, a failed third negotiation, recovery, six directed SFU flows and a simulated direct failure. Follow up with physical WAN, restrictive NAT and repeated joins under packet loss. No gap bound is claimed.
