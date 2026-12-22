# Avatar 0.10.1 · Protecting speech under loss

[0.10.0 report](phase11.md) · [Decision](../adr/0026-direct-audio-repair.md) · [Reproduction](../testing/network.md) · [Synthetic observations](../../experiments/results/audio-0.10.1.json)

## Scope

The 0.10.0 change helped a bandwidth-limited audio stream but had a cost during deliberate packet removal with synthetic speech. The 0.10.1 direct sender can temporarily allow 24 kbit/s after measured loss at 16 kbit/s when the selected path has low RTT, low jitter and a sufficiently high bandwidth estimate. Only fresh remote audio feedback can open or renew this allowance. The receiver, SFU and recording paths are unchanged from 0.10.0.

## Speech trial

Windows x64, Chrome 159.0.8154.110, Node 24.11.0, local UDP relay, two synthetic browser contexts per topology. Both browsers select Prioritize audio. A local Windows voice reads a short English passage in a 48 kHz mono WAV loop. The comparison uses the same passage and phases with the 0.9.0, 0.10.0 and 0.10.1 executables. Earlier runs supplied the WAV through a local harness override. The new [PowerShell wrapper](../../tests/audio-speech.ps1) automates generation and cleanup.

After seven clean seconds, each impairment runs for 12 seconds. Counters include a 150 ms drain period. Values separated by a slash in the receiver columns correspond to the two browsers. Proxy drops are totals across directions.

| P2P release | Drops at 40 kbit/s | Concealed at 40 kbit/s | Concealed with every eighth packet removed | FEC counter increase during removal | Discarded with 75 ms delay on every fifth packet |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.9.0 | 165 of 1,201 | 9.03% / 5.64% | 2.81% / 4.80% | 371 / 276 | 109 |
| 0.10.0 | 50 of 1,200 | 4.06% / 4.21% | 11.22% / 10.93% | 0 / 0 | 36 |
| 0.10.1 | 56 of 1,200 | 4.09% / 5.13% | 10.95% / 8.88% | 0 / 91 | 30 |

The 0.10.1 P2P trial had 56 congestion drops compared with 165 on 0.9.0. It also had six more drops than the 0.10.0 run. With periodic removal, 150 of 1,201 datagrams were deliberately removed on 0.10.1. Only one receiver recorded an increase in the FEC counter. Concealment remained higher than on 0.9.0. The reported mean buffer delay during that phase was 51 / 48 ms on 0.10.1 versus 34 / 35 ms on 0.9.0.

The SFU speech trial at 40 kbit/s dropped 60 of 1,200 datagrams on 0.9.0 and zero on both later versions. With one in eight removed, concealment on 0.10.1 was 11.22% / 10.93%. With a 75 ms delay on one in five, the browsers discarded 29 packets in total on 0.10.1 versus 92 on 0.9.0. Mean buffer time rose from 62 / 63 ms to 88 / 79 ms. The direct bitrate allowance is deliberately excluded from the SFU.

## Sustained direct speech

The separate 45-second phases use the same local speech source, a seven-second clean interval before each impairment and the same drain. Each phase offered 4,500 datagrams across both directions. The proxy removed exactly 562 in each periodic-loss trial. Run `./tests/audio-speech.ps1 -Sustained` with the release server or explicitly select an older executable with `AVATAR_TEST_SERVER`.

| Release | Drops at 40 kbit/s | Concealed at 40 kbit/s | Concealed with every eighth packet removed | FEC counter increase during removal | Buffer ms during removal |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.9.0 | 570 | 3.76% / 1.65% | 3.35% / 3.06% | 1,306 / 1,300 | 30 / 33 |
| 0.10.0 | 211 | 4.54% / 4.70% | 11.29% / 11.07% | 0 / 0 | 54 / 55 |
| 0.10.1 | 211 | 4.45% / 4.71% | 4.25% / 4.71% | 1,109 / 1,035 | 53 / 53 |

The two 0.10 builds had the same number of bottleneck drops. Under periodic loss the new run had less concealment on both receivers than the 0.10.0 run. It still had more concealment and higher buffer delay than 0.9.0. In particular, the lower bottleneck drop count versus 0.9.0 did not translate to less concealment in the longer speech test. Evaluate both delivery and playback before changing rate limits again.

## Failures and tradeoffs

- With a fixed 16 kbit/s direct cap, the speech trial reported no FEC packets during deliberate removal. The default synthetic input had obscured this regression.
- An exploratory 18 kbit/s direct cap reduced concealment under periodic loss but raised bottleneck drops to 80 out of 1,200. A first dynamic prototype waited for a pair of RTCP reports within 4.5 seconds and missed the impairment. Consecutive statistics snapshots often shared a single underlying report.
- The current estimate can still lag an actual bottleneck. A temporary increase may add congestion. The 8.5-second expiry, cooldown and loss, jitter and capacity checks bound the response. A browser controls actual encoding, repair and playout.
- These are individual observations on one machine. Packet timing, prior impairment, synthetic speech alignment and voice selection can change the result. A FEC counter increase cannot establish how many audio samples were recovered. There was no listening panel or physical radio change.

## Verification

Both locked builds embed the new client. Rust formatting, strict Clippy, workspace tests, documentation, the comparator test, HTTPS and origin checks and 27 JavaScript tests passed. The previous 0.10.0 commit passed [both CI jobs](https://github.com/yoosefap/avatar/actions/runs/50925312087).

In the combined automatic TURN test, the first two-sided audio output and video presentation polls were at 2.612 seconds after periodic SFU loss, 3.120 seconds after SFU burst loss and 3.056 seconds after P2P burst loss. The separate 2.5-second outage had incoming audio packets and decoded video on both ends at the 512 ms poll. These numbers include polling and exclude the imposed interruption itself.

The offline comparator matched 37 SFU windows across the mixed impairment phases. Both browsers received audio packets and decoded video in 16 of those windows. Audio output progressed in 36 windows per browser. Reported audio RTP loss was 9.23% / 7.72% and concealment was 12.16% / 10.94%. This run includes pauses and a blackout. Its percentages are separate from the audio-only trials.

Chrome and Edge passed the calls with camera state, recording, audio-only gating, screen share and cleanup. The direct and hybrid checks passed session resumption, rollback, migration and fallback. The five-party meeting reached 25 SFU peers. The 16-seat classroom reached 31, 46 and 61 peers with one, two and three publishers. This was a short single-host probe. Local Docker Coturn verified renewed ICE credentials, preserved identity, audio output and decoded video. The first successful recovery checks were at 2.374 seconds on UDP after removing forwarding mappings and 2.177 seconds on TCP.

## Next gate

A phone was unavailable. No public tunnel or external TURN service was used. Run the [physical handover test](../testing/handover.md) on the same release with separate networks, watch and listen in both directions, and compare the two local reports. Repeat on a routable, authenticated relay. Test longer speech traces, unequal uplinks, background noise and sustained congestion before tuning further.
