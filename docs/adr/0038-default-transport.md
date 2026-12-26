# 0038 · Default transport and independent subscribers

Accepted for source builds. Supersedes the pilot-only placement in [0036](0036-publisher-recovery.md), the downstream responder in [0035](0035-udp-feedback.md) and shared writer behavior in [0032](0032-ice-route.md) for the default engine. Keep the 0.17 fallback available at build time.

## Context

A publisher waiting on a shared track write can delay unrelated viewers. A subscriber must also lose access to queued packets and repair history when the room withdraws publication permission.

## Decision

Use the 0.20 Tokio adapter for normal server builds. One inbound reader handles each source. A bounded broadcast ring holds 16 audio packets and a separate ring holds 64 packets per video layer. Publishing never awaits an output. Each receiver has its own cursor, peer, feedback queue and tasks. A lagged reader discards its backlog and rejoins live traffic. The enqueue deadline is 250 ms. Audio continues independently of video reordering. The room lock is absent from the packet path.

Send Opus and VP8 with destination payload types and SSRCs. Select q or f independently per subscriber using negotiated RID and source SSRC. ICE readiness gates writes. Coalesce keyframe requests per source layer. Route compound RTCP feedback by destination SSRC before endpoint demultiplexing. Each output admits 16 pending reports with up to 32 NACK sequence numbers each. Retain up to 128 sent packets per video output for two seconds and allow at most three retries per packet. Check publication epoch and layer selection before retransmitting. Packets already accepted by the transport cannot be recalled.

## Verification and limits

The cursor test stalls one reader for 256 sends. The [TURN isolation test](../../tests/turn.mjs) interrupts the last classroom viewer's media while two others must advance audio playout and video decoding in four consecutive windows. All three must progress after restoration. Simulcast tests exercise different layers, pause and ICE restart. CI checks the normal server dependency tree and builds the fallback separately.

This isolates per-viewer waiting and retransmission. All viewers still share publisher quality, host CPU and uplink capacity. Full meetings still have quadratic link counts. Public NAT traversal, two physical phones, prolonged churn and resource comparisons remain deployment checks. Drain rooms before changing binaries. Follow the [rollback instructions](../roadmap/webrtc-020.md).
