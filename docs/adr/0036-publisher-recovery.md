# 0036 · Opt-in 0.20 transport and publisher recovery

Accepted for the migration pilot. Supersedes the placement of peer construction and forwarding in [0034](0034-two-peer-probe.md) and [0035](0035-udp-feedback.md).

## Context

The original browser probe used a private bridge. A viewer could request a lost downstream packet from the sender cache. A gap before the SFU needs a separate request to the publisher. Forwarding later packets immediately can also trigger a second request from the viewer.

## Decision

Enable the `rtc020` feature on the transport and SFU crates from the standalone fixture. Keep the concrete Tokio peer, socket policy, RTCP processing, payload bindings and shutdown in avatar-transport. Use the existing avatar-core publication trait, avatar-room classroom policy and SFU counters. Keep test signaling and deliberate loss outside the libraries.

Use the library video NACK generator with 128 sequence positions, a 40 ms interval and three requests per missing packet. Keep the downstream responder. Buffer at most 32 video packets behind a gap with a 140 ms deadline from the first blocked packet. Drain contiguous packets in order, ignore duplicates and stale packets, and flush on overflow or expiry. Schedule a keyframe on expiry. Audio runs independently. Invalidate pending video on each permission transition and check permission again before each write.

## Consequences

The [browser test](../../experiments/webrtc-020/README.md#publisher-loss-and-classroom-policy) uses one subscriber per publication and synthetic VP8 without RTX. It verifies a repaired upload without requiring a second request from the viewer. The timings are experimental. The default binary keeps 0.17.4. Before integration with production signaling, qualify multi-subscriber fan-out, cache lifetime across permission changes, cancellation, layer selection and resource use.
