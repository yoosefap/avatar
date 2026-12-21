# 0022 · Quality during ICE path changes

Accepted. Extends [0021](0021-local-turn-udp.md) and [0017](0017-field-quality.md).

## Decision

Process an alive response immediately on the current socket. Keep SDP and room events ordered. A five-second wait for candidates can otherwise outlast the three-second signaling probe. Discard superseded local offers on rollback. During a STUN-only restart allow 400 ms after a server-reflexive candidate for adjacent interfaces to respond. Keep normal completion and timeout rules for the initial offer and for mixed STUN and TURN.

Track the selected pair in memory for each bundled peer and direction. Reset interval baselines, congestion streaks and bandwidth probes on a pair change. For two monitoring windows cap the camera at 420 kbps and the display at 620 kbps, retaining any stricter manual or congestion limit. Continue to evaluate new congestion. Count identical RTCP timestamps once. The receiver can still request audio priority.

## Limits

Pair identifiers can change during an ICE restart on the same network. They cannot establish whether the user switched interfaces. A late server-reflexive candidate may be missed on a slow interface. The temporary cap can also reduce detail on a healthy new path. Keep the existing guarded recovery and test with physical devices. No diagnostic upload is part of the application.
