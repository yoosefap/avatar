# Avatar 0.8.0 · Media recovery across network paths

[Previous report](phase8.md) · [Decision](../adr/0022-path-quality.md)

## Local verification on Windows

Built the embedded web client, debug and release server and both test examples. Formatting, Clippy, workspace tests, documentation, TLS, 14 JS tests, Chrome and Edge calls and Chrome hybrid checks passed. The new tests cover cross-path loss, repeated RTCP reports, rollback during gathering and preserving TURN fallback time.

The impairment fixture dropped 324 datagrams. Both receivers advanced audio in all 23 aligned windows and decoded video in 15. The sender sacrificed video during sustained loss. Normal returned after 23.19 seconds. Both media counters advanced at the first check 504 ms after a 2.5 second interruption ended.

Local Docker Coturn passed UDP and TCP separately. After UDP mapping removal and signaling recovery the audio packet counters rose from 40/40 to 83/84 and decoded video from 15/14 to 59/62. Verification took 2.40 seconds for UDP and 2.27 seconds for TCP. These include sampling delay and do not measure perceived playback gaps.

## Physical trial

Used a strict two-party room on the new debug binary with the same embedded assets as release, public STUN and a temporary HTTPS signaling tunnel. No online TURN was available. With consent, a temporary test page sampled numeric counters every 750 ms on the two devices. It buffered up to 36 samples during loss. The production client does not send these reports.

First call, 103 PC and 88 phone samples. The phone reported cellular, then an unclassified connection, then cellular. The two sides received 1850 audio packets each and decoded 568 and 697 frames respectively before the gap. The phone resumed once with its original participant identity and both sides kept the same peer connections. After the gap the PC reached 1999 packets and 639 frames and the phone reached 2047 and 730. Intervals between advancing samples were about 17.2 seconds for audio and 18.0 to 18.7 seconds for video. On the phone, audio advanced 3.0 seconds and decoded frames 4.5 seconds after the first sample reporting cellular again. This is a counter-based observation, not exact playout timing. Only a few seconds of resumed media were observed before exit. The first call does not establish a Wi-Fi leg.

## Second physical call on f56dc89

The phone now reported Wi-Fi, cellular, then Wi-Fi, with unclassified periods of about 20 and 7.5 seconds between interfaces. The server recorded two more resumes. Across 197 PC and 198 phone samples each side joined once, retained one peer connection and reported no participant identity change. Both directions received audio and decoded video again after each switch. The tester reported that both calls worked. The temporary tunnel was closed after exit.

| Transition | PC audio | Phone audio | PC video | Phone video |
|---|---:|---:|---:|---:|
| Wi-Fi to cellular | 24.8 s | 24.7 s | 33.0 s | 37.5 s |
| Cellular to Wi-Fi | 22.5 s | 21.8 s | 31.5 s | 43.5 s |

These intervals between counter increases include network unavailability. Some video counters reset. The first subsequent increase counts even when the new value is below the old baseline. Audio packet arrival and frame decoding do not prove uninterrupted playback. The largest sample spacing on either device was under one second. The observations cannot isolate radio, signaling, ICE and encoder delays.

After these calls we shortened the first video recovery step when two fresh audio reports show mild or no impairment. See [0023](../adr/0023-audio-recovery.md). This adjustment has separate automated coverage and was not in the physical trial.

The follow-up passed 15 JS tests. In a separate release run with 320 dropped datagrams, Normal returned after 21.15 seconds. The first check 504 ms after a controlled 2.5 second interruption showed bidirectional media. These trials differ in loss and timing and cannot isolate the effect of this change.

## Next gate

Repeat the two transitions with the shorter recovery step and measure rendered frames and audio playout alongside counters. Repeat with authenticated Internet TURN once a routable endpoint is available. The local Docker service on port 18785 cannot relay an external phone.
