# 0024 · Bounded subscriptions and recovery

Accepted for experimental use, 2026-12-21. Extends [0004](0004-sfu-architecture.md) and [0023](0023-audio-recovery.md). Supersedes [0015](0015-low-bandwidth-strategy.md) for per-person audio-only and the severe-loss response.

## Admission

In the original five-person class one teacher and four listeners occupied 25 peer connections. Keep one upstream per seat so an instructor can grant and revoke publication without recreating that participant's sender. Require permission on the source of each classroom subscription. Remove the subscription on revocation. Keep enforcing the per-packet authorization gate even for a client that continues to send. Classroom listeners stay in the roster and keep their recording consent rights.

With N seats and P permitted publishers the target is N + (N − 1) × P peers. Keep the existing maximum of 64 peers per room and eight per session. A room semaphore charges pending and retained peers as well as established ones. It is acquired before opening a peer and released when the link is dropped. A saturated room can reject negotiation while old links close. A grant or admission that would exceed the target fails without evicting anyone. Count each authenticated host as a publisher. Ordinary meetings still admit eight. Classes can admit sixteen with at most three publishers at that size.

The browser selects up to three remote videos in automatic mode, one in low data and none in manual audio priority. Prefer an explicit selection, screen shares and a sustained speaker. Filter opt-outs, unavailable cameras and links in audio priority. Keep audio while swapping video bindings. The selection is a client policy, not an authorization boundary. A recording captures the host's available media. Clients can briefly receive extra video while subscriptions are being established or switched.

## Recovery

Advertise Opus in-band FEC on SFU audio. Negotiation does not establish how many samples the encoder protects. On a window of at least 32 audio packets including losses, 18% loss or 20% concealment prompts low data and a one-second recheck. Confirm continuing critical impairment before pausing video. Do not count an empty jitter buffer window and the ensuing packet gap as two separate confirmations. Rebase video loss after an intentional gate pause without discarding audio history. Monitor once a second in automatic audio priority. Recover low video after two healthy fresh audio reports, retaining the four-window fallback and gradual later steps.

For SFU video with advancing audio but stalled decoding, request a keyframe after 2.5 seconds and retry once after five more seconds. The server requires an active video gate, limits requests per gate and retains publication-wide PLI suppression. This does not restart healthy audio. ICE recovery remains available for transport stalls.

## Validation and rollback

Use the [network lab](../testing/network.md) and [handoff](../roadmap/handoff.md). This admission review covers peer count only. CPU, memory, bandwidth, UDP port availability and long-lived churn still constrain deployment. Full meetings still have quadratic audio fan-out. Multiplexing and simulcast would require new media negotiation and separate verification. To roll back, drain rooms and restore the 0.8.0 server and bundled client together.
