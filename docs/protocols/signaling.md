# Local protocol v1
Send POST /api/v1/rooms with matching Origin, application/json body `{"classroom":true}` and, when configured, Authorization Bearer creation key. Reply contains room (invite capability) and owner (privileged secret). Never distribute owner. Browser keeps the latter in sessionStorage. Room IDs travel in the URL fragment. Empty rooms expire after 15 minutes, with a minute sweep. End invalidates immediately.

Optional creation field mode accepts sfu (API default), auto (web meeting default) or p2p (two seats only). The creation response reports effective mode. State includes mode, route and epoch. See [policy](../adr/0006-hybrid-p2p-sfu.md).

For route p2p the smaller member ID sends direct(target,kind=offer,sdp), the other sends kind=answer. The server replaces target with the authenticated sender ID in from. Use sendrecv audio and video and gathered candidates. A failed auto pair can request fallback(target) to SFU.

During switching, negotiate SFU as below while retaining the direct connection. Send ready(epoch) once connected, or abort(epoch) on failure. Only state with route sfu commits the handover. On return to p2p discard staged connections. Epoch is the third participant ID. Stale acknowledgements have no effect.

### SFU exchange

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

Offers must order audio before optional video. Only sendonly for self and recvonly for others. ICE-lite responds to browser checks. Server removes remote candidate lines and gathers host candidates before answering. No trickle. The joined frame includes browser RTCConfiguration in ice. An ice event refreshes TURN credentials every 30 minutes. Do not persist these values. The client uses restart(target,request,sdp) to renegotiate ICE with unchanged media direction and slots after four seconds disconnected or immediate failure. The server replies with answer. The browser allows 12 seconds before reconnecting. The video(target,on) operation switches an existing downstream video binding without changing the audio route. The server echoes the operation when applied. The sender and membership policy cannot be changed through this command. A reachable private IPv4 interface is typically needed even when serving localhost.

[Client schema](client.schema.json). First text frame within eight seconds. Other messages use op. Bool setters hand and share update the sender, lock controls future guests, permit changes target forwarding. Only hosts can lock, permit, kick or end. Chat text is limited to 2000 UTF-8 bytes and delivered with from and name. State replaces the full roster. Drop before changing a subscription. One pending offer per target, request echoes on answer. No replay log or event IDs. Setters can repeat, creating rooms and posting chat have no deduplication. No delivery guarantees across reconnects. Unsupported versions close. Codes include invalid, denied, locked, full, expired, name, negotiation. A removed event ends the session. Reconnect creates a new participant and loses previous grants. The browser retries three times with increasing delay per outage.

Limits are 64 KiB per frame/message, SDP below 48000 bytes, 40 messages per second per connection, 64 queued events per member, 64 WebSockets, 32 rooms, eight participants per room. Ping every 10 seconds, pong or other traffic needed within 45 seconds. Health, ready and version are lightweight HTTP endpoints. Metrics require the creation bearer key when configured. Metrics expose room and member counts, permitted ingress RTP payload bytes, packets and write errors. Readiness does not probe UDP.

### Direct receiver limits

With exactly two members on route p2p, send receive_limit(target,level) to the current peer. Level is an integer from 0 (release) to 3 (audio first). The server validates current membership and delivers receive_limit(from,level) to that peer only. Refresh active limits after six seconds. Receivers expire them after fifteen seconds. Never echo the remote limit as a local request. Combine outbound restrictions using the strictest applicable level. Discard limits with the direct connection.
