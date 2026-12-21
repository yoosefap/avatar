# Avatar 0.8.0 · Media recovery across network paths

[Previous report](phase8.md) · [Decision](../adr/0022-path-quality.md)

## Local verification on Windows

Built the embedded web client, debug and release server and both test examples. Formatting, Clippy, workspace tests, documentation, TLS, 14 JS tests, Chrome and Edge calls and Chrome hybrid checks passed. The new tests cover cross-path loss, repeated RTCP reports, rollback during gathering and preserving TURN fallback time.

The impairment fixture dropped 324 datagrams. Both receivers advanced audio in all 23 aligned windows and decoded video in 15. The sender sacrificed video during sustained loss. Normal returned after 23.19 seconds. Both media counters advanced at the first check 504 ms after a 2.5 second interruption ended.

Local Docker Coturn passed UDP and TCP separately. After UDP mapping removal and signaling recovery the audio packet counters rose from 40/40 to 83/84 and decoded video from 15/14 to 59/62. Verification took 2.40 seconds for UDP and 2.27 seconds for TCP. These include sampling delay and do not measure perceived playback gaps.

## Physical trial

Used a strict two-party room on the new debug binary with the same embedded assets as release, public STUN and a temporary HTTPS signaling tunnel. No online TURN was available. With consent, a temporary test page sampled numeric counters every 750 ms on the two devices. It buffered up to 36 samples during loss. The production client does not send these reports.

First call, 103 PC and 88 phone samples. The phone reported cellular, then an unclassified connection, then cellular. The two sides received 1850 audio packets each and decoded 568 and 697 frames respectively before the gap. The phone resumed once with its original participant identity and both sides kept the same peer connections. After the gap the PC reached 1999 packets and 639 frames and the phone reached 2047 and 730. Intervals between advancing samples were about 17.2 seconds for audio and 18.0 to 18.7 seconds for video. On the phone, audio advanced 3.0 seconds and decoded frames 4.5 seconds after the first sample reporting cellular again. This is a counter-based observation, not exact playout timing. Only a few seconds of resumed media were observed before exit. The first call does not establish a Wi-Fi leg.

## Next gate

Repeat with independently confirmed Wi-Fi and cellular connectivity. Keep both tabs foregrounded and observe sustained media after each change. Repeat with authenticated Internet TURN once a routable endpoint is available. The local Docker service on port 18785 cannot relay an external phone.
