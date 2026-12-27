# 0042 · Keep live audio during classroom pressure

Accepted for experimental use. Supersedes the numeric limits and burst policy in [0041](0041-classroom-join-waves.md). Keep its publication gates, stage layout, listener waves and keyframe coalescing.

## Context

Two classes with 40 seats and three publishers each create 240 SFU connections. Shared-host trials showed both queue overruns during admission and video freezes during steady playback. A short successful sample can hide later overload. An overrun used to discard all remaining speech in that receiver's ring.

## Decision

- Give the scheduler an opportunity to run receiver tasks after bursts of two audio packets or four video packets in five milliseconds. Borrow the packet during each send. Keep independent cursors, the 250 ms send deadline and the existing 16/64 packet rings.
- After audio lag skip to the last three available packets in at most 16 nonblocking reads. Under continuing overload drop the remaining backlog. Three packets represent 60 ms only at 20 ms packetization. Recheck publication epoch and readiness before each write. Video fragments may depend on missing data, so clear the active replay history and request a fresh keyframe on overrun.
- At 17–30 class seats keep the camera ceiling of 540 kbit/s and 15 fps. At 31–36 seats use 360 kbit/s and 12 fps. Above 36 seats use 280 kbit/s and 8 fps. For a single encoding, request minimum downscaling factors of 1.5, 2 and 2 respectively. This trades motion detail for less fan-out and decoding work. Keep screen sharing independent, split the cap across simulcast layers, respect tighter network limits and restore the previous tier when seats leave.
- If both audio and video packets advance but decoded video stalls, let the first normal two-second browser poll request a keyframe after 1.8 s. Keep the 2.5 s grace for a quiet camera and at most one retry after five seconds. Exclude intentionally paused subscriptions.
- Permit twelve meeting seats or 48 classroom seats, with at most twelve live links per session and 144 per room. With N members admit up to min(12, floor(144 / N)) speakers, including the host. Further limit classes above 30 seats to three publishers. Leave global and per-IP protection defaults intact. The final group of four listeners can now start 1.65 seconds after promotion.

## Verification and rollback

Use the [full classroom trial](../testing/soak.md#full-classrooms). Report startup separately from active media. Validate server resources, browser freezes and concealment alongside path counts. Repeat across separate client hosts before sizing a deployment. To roll back, drain rooms first and restore the previous binary with its matching client.
