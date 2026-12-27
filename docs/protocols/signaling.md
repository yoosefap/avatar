# Avatar signaling protocol v1

For a working example, follow the [room control tutorial](../tutorials/room-api.md). It exercises creation, host admission, locking and closure without media negotiation.

The Rust server owns membership and validates every privileged operation. The browser sends JSON text over a WebSocket. Media flows over separate WebRTC connections. See the [client frame schema](client.schema.json) and [architecture](../architecture/overview.md). Never log or persist raw signaling frames.

## HTTP endpoints

| Method and path | Behavior |
| --- | --- |
| POST /api/v1/rooms | Create a room with a matching Origin, JSON content type and creation bearer key when configured. |
| GET /ws/v1/signaling | Upgrade with the matching Origin. Send the first JSON text frame within eight seconds. |
| GET /health and GET /ready | Verify the HTTP service. Neither endpoint probes UDP. |
| GET /version | Return the embedded package version. |
| GET /metrics | Return [aggregate counters](../deployment/internet.md#monitor-and-restrict-access). Requires the creation bearer key when configured. |

A meeting creation body can be `{"classroom":false,"mode":"auto"}`. Use `{"classroom":true}` for a classroom. Mode accepts `sfu` (API default), `auto` (web meeting default) or `p2p` (two seats). Classrooms use the SFU. If direct routing is disabled, explicit P2P creation fails with `direct_disabled` and automatic rooms use the server.

Set the optional boolean `protectedAudio` to true to request the browser's RED preference for direct connections. It defaults to false. The server forces false for SFU-only rooms and classrooms. The creation response contains `room`, `owner`, effective `mode` and `protectedAudio`. The room state also carries the preference. It does not indicate the codec in use. Older peers can ignore it. Share the guest URL containing the room capability in the fragment. Keep the privileged owner value private. The stock client uses session storage. Empty rooms expire after 15 minutes with a one-minute sweep. Ending a room invalidates the invite immediately.

## Join and control

Send `v` equal to 1, `room` and `name` in the first frame. Include `owner` only for a host and opt into recovery with `resumable`. A name must contain a visible non-whitespace character, have at most 40 characters and exclude control characters. Unsupported versions close the connection.

A successful join returns `joined` with an ID, version and browser ICE configuration. The following `state` replaces the roster and carries the current room policy, route and migration epoch. Subsequent client messages use `op`. A new join creates a new identity without previous grants.

| Operation | Meaning |
| --- | --- |
| `hand`, `share`, `camera` | Update the caller's own raised hand, screen or camera state subject to permissions. Camera availability can be unknown. Sharing takes display priority. A received frame still gates presentation. |
| `chat` | Send nonempty text up to 2,000 UTF-8 bytes. The server supplies sender ID and name. |
| `lock`, `permit`, `kick`, `end` | Hosts control future guest admission, publication grants, removal and room closure. |
| `leave` | End the current admission. A server `removed` event ends the client session. |
| `ping`, `pong` | The server sends a ping every ten seconds. Reply with pong or other valid text traffic within 45 seconds. |
| `probe`, `alive` | The browser tests signaling after a network hint or return to the foreground. An unacknowledged probe triggers socket replacement. |

Boolean setters can repeat. Room creation and chat have no deduplication or replay log. Failures include `invalid`, `denied`, `locked`, `full`, `expired`, `name` and `negotiation`. Controls and offers in flight can be lost when a socket closes.

## Direct calls and migration

The smaller member ID sends `direct(target,kind=offer,sdp)` and the other sends an answer. Signaling supplies the authenticated sender as `from`. Both sides use gathered candidates and sendrecv audio and video. With a single explicit relay-only UDP URL, a bundled peer can send its description 250 ms after obtaining the first relay candidate on setup or 100 ms on restart. Multiple TURN URLs and TCP retain the full gathering window.

An automatic pair can request `fallback(target)` to the SFU. When a third person joins, keep the direct connection during `switching`. Negotiate SFU peers, then send `ready(epoch)` when connected or `abort(epoch)` on failure. The epoch is the third participant ID. Stale acknowledgements have no effect. Only a state with route `sfu` commits the migration. On rollback to `p2p`, discard staged peers. See [migration policy](../adr/0006-hybrid-p2p-sfu.md).

With exactly two members on the P2P route, send `receive_limit(target,level)` to the current peer. Level is an integer from 0 (release) to 3 (audio first). The server checks membership and delivers `receive_limit(from,level)` only to that peer. Refresh active requests after six seconds and expire them after fifteen. Apply the strictest local, measured uplink and peer budget. Serialize encoder changes and keep only the latest pending budget. Never echo a remote limit as a local request. Discard limits with the connection. [Audio playout hints](../adr/0027-direct-redundancy.md) stay entirely local.

## SFU exchange

```mermaid
sequenceDiagram
 participant B as Browser
 participant R as Rust
 B->>R: WS /ws/v1/signaling
 B->>R: {v:1,room,name,owner?}
 R->>B: joined(id,v,ice), state(members,locked,classroom)
 B->>R: offer(request,target=self,video=true,sdp)
 R->>B: answer(request,target,sdp)
 B->>R: ICE checks using server candidates
 B<<->>R: DTLS and SRTP
 B->>R: offer(request,target=member ID,video,sdp)
 R->>B: answer(request,target,sdp)
 R->>B: subscribed media
```

Offer audio before optional video. Use sendonly for the self target and recvonly for other participants. Allow one pending offer per target. The answer echoes the request identifier. The ICE-lite responder removes remote candidate lines and gathers host candidates before answering. There is no trickle exchange.

When `joined.simulcast` is true, the publisher can offer two VP8 encodings on one video section with ordered send RIDs `q` and `f`. A subscriber can add a second receive-only video section after the main one for the small picture. Use a single video slot when the flag is absent or false. See the [negotiation decision](../adr/0031-two-video-layers.md).

- Use `video(target,on,low?)` to change a downstream video binding while retaining audio. The optional boolean `low` requests the smaller stream and defaults to false. Read the effective `low` in the reply before switching tracks. A single-layer sender can keep the subscriber on the main stream. This cannot change publication or membership. Drop the subscription before replacing its negotiated media slots.
- Use `keyframe(target)` on an active video subscription to request a refresh. No reply is required. The server limits requests to one every two seconds per subscription and coalesces them with RTCP feedback for the publication.
- The browser sends `restart(target,request,sdp)` after 1.5 seconds disconnected or immediate failure. Keep the same media slots and directions. The server replies with an answer. The browser allows 12 seconds before reconnecting.

## Session continuity and credentials

An opted-in browser receives an in-memory bearer capability in `joined.resume`. Send only `v` equal to 1, `room` and `resume` in a replacement socket's first frame. On success the server returns `resumed(id,ice)` and a fresh roster. The new socket supersedes the old one. A missing retained session returns `resume_expired`. The client retries up to eight times with backoff.

The server holds admission for 25 seconds after detected transport loss. Leave and removal end admission immediately. Never store the resume capability with an invitation. The higher ID in a direct pair sends `reice(target)` to ask the lower ID to restart ICE without replacing transceivers. SFU peers use the restart operation above.

An `ice` event refreshes TURN REST credentials every 30 minutes. Temporary evaluation credentials cannot be renewed. Keep the RTC configuration in memory only.

## Recording consent

A host sends `record(on=true)` to open one request. The requesting host consents implicitly and appears as recording in the roster. Others send `consent(on=true)`. The client can begin only after every member consents. Revocation, a host stop, admission or removal clears the request and all consents. The stock client cancels unanswered requests after 60 seconds and stops recording on loss of signaling. No recording bytes flow over signaling.

## Limits

Frames and messages are bounded at 64 KiB, with SDP below 48,000 bytes. A connection accepts up to 40 messages per second. Each member has a 64-event queue. The default [admission limits](../deployment/internet.md#admission-limits) allow 64 pending upgrades, 256 sessions and 64 rooms with separate per-IP quotas. Meetings admit eleven, direct rooms two and classes up to 40. State includes `publisherLimit` for the current roster, including hosts. In a classroom, wait for your own `allowed` flag before offering `self`. A listener can subscribe to speakers. An offer to publish as a listener or subscribe to one returns `negotiation`. Revocation closes both the sender and its downstream peers. On a new grant create a fresh sender. A grant over budget returns `publisher_limit`. An additional seat exceeding the [room budget](../adr/0041-classroom-join-waves.md) returns `full`.
