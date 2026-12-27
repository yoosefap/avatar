# 0041 · Stagger classroom subscriptions and bound fan-out

Accepted for experimental use. Supersedes the ceilings and single-camera policy in [0039](0039-classroom-capacity.md). Retain its server-side permission checks, immediate packet gate, grant calculation and lifetime permits.

## Problem

The previous 32-seat client started 31 ICE and DTLS negotiations together on a grant. Under pressure in one local run, the subscriber audio queues skipped 1,674 packets during the third publication. The video backlog and send timeout counters stayed at zero. Some receivers deliberately paused video to prioritize audio. Other samples had incomplete video without matching pauses. Browser contention and scheduling on this shared host prevent attribution to a single cause.

## Decision

When an existing classroom viewer sees a listener promoted above 16 seats, sort the recipient IDs, omit the publisher and start groups of four 150 ms apart. A new viewer joins immediately. Keep one pending timer per source and cancel on removal, revocation, signaling loss or reset. Recheck the roster at dispatch. Never delay revocation or the publisher's own connection. The maximum added start delay is 1.35 seconds at 40 seats.

Keep the roster and recording consent for every seat. Only mount video tiles for permitted speakers while the class has a presenter. Apply the classroom single-camera limits at negotiation and during adaptation. Request a resolution scale factor of at least 1.5 on that camera. Preserve screen sharing and the two-layer simulcast budgets. Allow tighter quality adaptation. Limit scheduler bursts to four audio packets or eight video packets in five milliseconds. On subscriber video overrun discard stale replay state and signal a coalesced refresh for the active layer.

| Room | Seats | Max speakers at that size | SFU links |
| --- | ---: | ---: | ---: |
| Meeting | 11 | 11 | 121 |
| Class | 32 | 3 | 96 |
| Class | 40 | 3 | 120 |

N seats with P speakers still require N × P connections. Refuse publication or a new seat above 121 room links or eleven links per session. A pending or closing link can temporarily consume the remaining budget. Preserve per-IP protections. Only the local scale fixture overrides the default 32 sessions per IP for the larger single-address test.

## Verification and rollback

Use the [multi-room and scale checks](../testing/soak.md). Repeat with independent client machines and constrained network paths before planning a production rollout. For rollback drain rooms, then restore the preceding server with its bundled client.
