# 0039 · Classroom connections and room capacity

Accepted for experimental use. Supersedes the admission and persistent classroom uplink rules of [0024](0024-selective-subscriptions.md). Keeps its video selection, recovery and packet authorization rules. Extends [0038](0038-default-transport.md).

## Decision

A classroom listener needs one receive connection per permitted speaker. Create an upstream connection only while the user has permission to publish. Verify the source in the room before reserving either kind of peer. On revocation, invalidate the publication epoch immediately and prune both ends when processing the roster. A later grant starts a fresh upstream negotiation. The recording consent policy still counts listeners.

With N participants and P grants, including hosts, each publisher has one uplink and N − 1 subscribers. Charge N × P connections. Limit a room to 100 connections and a session to ten. Keep the semaphore on pending, retained and established peers through close. Refuse an admission or grant that would exceed min(10, floor(100 / N)) speakers. Direct calls retain their two-seat limit.

| Seats | Maximum simultaneous speakers | Links at that limit |
| ---: | ---: | ---: |
| 10 | 10 | 100 |
| 16 | 6 | 96 |
| 25 | 4 | 100 |
| 32 | 3 | 96 |

With only a teacher publishing, a 16-seat classroom now needs 16 connections instead of 31. This trades an additional negotiation on promotion for fewer idle connections. Rapid changes can still exhaust slots while old peers close. Drain rooms and replace server and client together when upgrading or rolling back.

## Resource policy

Keep independent queues and bounded replay on 0.20. Allocate replay storage on the first successful video send. A parked layer releases its receiver and history, drains feedback and subscribes at the live edge on resume. Audio continues independently. Build a fresh downstream RTP header from the permitted fields and share the encoded payload.

Above 16 classroom seats cap the combined camera encodings at 540 kbit/s and 15 fps. Retain stricter network adaptation, original screen sharing settings and the option to pause remote video per viewer. Restore the normal camera budget when the class shrinks.

Use up to four Tokio workers by default to limit scheduler and stack overhead on many-core machines. Operators can tune `RTC_WORKERS` from 1 through 64 after measuring their own load. The [resource and capacity checks](../testing/soak.md) bound the evidence. Full meetings still have quadratic audio fan-out. A room ceiling does not reserve CPU, memory, TURN allocations or UDP ports.
