# 0018 · Session recovery during network changes

Accepted for controlled trials. Extends [0011](0011-nat-traversal.md) and [0006](0006-hybrid-p2p-sfu.md).

## Problem

The old browser removed every transport on WebSocket loss. Rejoining could lose a classroom grant, fail in a locked room or take a third seat in an automatic meeting. A new network can invalidate an ICE path without immediately closing TCP.

## Decision

An opting-in browser receives a random resume capability in the joined frame. It keeps it only in memory. Server-side signaling maps (room, capability) to a one-slot replacement socket queue for that session. The old session still owns admission, permissions and media. Replacements can displace an unresponsive socket. After observed socket loss the server waits up to 25 seconds. Explicit leave ends the session. Membership is checked again on replacement. A server restart, removal or expiry invalidates the capability. No chat replay is promised.

A browser probes signaling on network hints, foreground return and missing server traffic. An unanswered probe triggers reconnection. Resume refreshes ICE configuration. For direct calls the lower ID controls offers. The other end can request an ICE restart through reice. Reuse the transceivers and wait for candidates in the new description. Share one bundled transport for audio and video. SFU peers retain their direction and use the restart exchange. When a session has expired, admission starts over and all current policy applies.

Temporary TURN accounts are for isolated, trusted trials. One short-lived browser credential can be presented to both endpoints. It is not a TURN REST signing secret. Server configuration requires an absolute expiry within one hour. Never issue stale credentials or silently relax relay-only mode. Use per-participant TURN REST for shared deployments.

## Risks and verification

Treat the resume capability like an owner credential. A stolen capability can replace the active connection. The grace interval retains resources and a seat even after an abrupt exit. Ordinary connection limits still apply. An unsupported browser, unavailable new allocation, prolonged outage, suspended tab or blocked signaling can still interrupt calls. Network events by themselves do not establish that the physical interface changed.

Run the room, hybrid and TURN suites. Confirm the same member, original peer objects, changed local ICE credentials and increasing audio/video after signaling loss. Check the actual selected candidates on both ends. See [field procedure](../testing/handover.md). Roll back by disabling resumable joins in the client and reverting to the previous client and signaling contract together.
