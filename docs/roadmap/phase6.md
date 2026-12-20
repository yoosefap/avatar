# Avatar 0.5.0 ? Recovery and TURN field trials

[Previous report](phase5.md) ? [Decision](../adr/0018-network-handover.md) ? [Procedure](../testing/handover.md)

## Two physical devices

During the strict TURN/TCP pilot the operator could exchange chat but saw no video. The server recorded two signaling resumes and later zero members. No paired device traces were available. Count this as a failed video trial. Neither audio nor a successful physical handover was established. The earlier direct STUN call is separate evidence.

## External relay

Two isolated Chrome pages on one Windows host used synthetic media and a temporary rstream evaluation relay over TCP. Both selected relay/relay pairs and received audio and decoded video. Multiple URL attempts had previously returned 486. Even with a single TCP URL the strict restart check timed out. A diagnostic run found a pending local offer after the signaling resume, allocation error 486 and continuing media over the old pair. This does not establish why the phone had no video.

After adding rollback for a candidate-less restart offer, the single-URL probe again observed 486. Both peers returned to stable signaling with selected relay pairs. Audio packet counts increased from 24/40 to 827/844 and decoded frames from 8/9 to 175/170 across the forced WebSocket interruption. This only demonstrates retention of a working path. The external test requiring fresh ICE credentials is still open. No real device capture, invitation, address or credential is included.

## Local checks and next gate

Windows release tests exercised P2P, classroom and SFU recovery, automatic switching and fallback. The local UDP relay fixture verified fresh ICE credentials with increasing audio and video on both peers. A separate impairment run dropped 321 downstream datagrams, recovered Normal after 23.15 seconds and observed media 509 ms after lifting a 2.5 second outage. These are individual synthetic observations.

Repeat the strict test on an authorized relay with sufficient simultaneous allocations for overlapping generations. Require selected relay paths, two-way media before the switch, same identity and advancing media after Wi-Fi to cellular and back, with both redacted field reports. Keep relay-only mode throughout. Do not equate signaling resume with media recovery.
