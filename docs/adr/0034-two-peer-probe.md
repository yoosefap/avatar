# 0034 · Two-peer forwarding probe

Accepted for the isolated migration experiment.

## Context

Ingress counters can advance while a receiver displays a frozen image. A forwarding gate needs to identify the other participant and verify playback in both directions across a path change.

## Decision

Use two independent browser processes and two ICE-lite peers in the standalone Tokio workspace. Pin the existing transitive rtc 0.20.5 dependency directly for encoding parameters, RTP headers and picture loss indications. Keep signaling on private pipes and media on loopback UDP.

Forward one Opus and one VP8 stream each way with four scoped futures and no application packet queues. Preserve sequence numbers, timestamps and frame markers. Bind payload types and SSRCs to the destination and strip source-specific header extensions. Require stable codec mappings on restart. Drain both sources while suppressing writes to the restarting destination until the browser confirms a new path.

Request a keyframe on startup and schedule refreshes for both publishers 80 and 480 ms after confirmation. A pending request waits for the next video packet and coalesces with any outstanding request. These are bounded test settings.

## Consequences

The [test](../../experiments/webrtc-020/README.md#two-way-forwarding) requires distinct decoded tones, displayed colors, advancing playback and simultaneous reuse of both local ports. Its fixed SSRCs and codec assumptions apply only to this fixture. Room permissions, public address mapping, congestion control, RTCP feedback routing and simulcast remain production migration gates. The shipping server stays on 0.17.4.
