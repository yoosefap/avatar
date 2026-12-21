# Avatar 0.9.0 · Loss recovery and classroom scaling

[Previous report](phase9.md) · [Decision](../adr/0024-selective-subscriptions.md) · [Reproduction](../testing/network.md)

## Room and subscription checks

Windows x64, Chrome contexts with synthetic devices on one computer. One upstream per participant. The harness counted connected peers and increasing inbound audio packet and video decode counters during a common sample. It did not benchmark maximum sustained load.

| Trial | SFU peers | Audio paths progressing | Video paths progressing |
|---|---:|---:|---:|
| 0.8 meeting, five publishers | 25 | 20 | 20 |
| 0.9 meeting, five publishers | 25 | 20 | 15 |
| 0.8 class, one teacher plus four listeners | 25 | 4 | 4 |
| 0.9 class, one teacher plus four listeners | 9 | 4 | 4 |
| 0.9 class, one teacher plus fifteen listeners | 31 | 15 | 15 |
| 0.9 class, two publishers among sixteen | 46 | 30 | 30 |
| 0.9 class, three publishers among sixteen | 61 | 45 | 45 |

A fourth simultaneous publisher in the full class was refused. Revocation released subscriptions. Replaying a classroom offer after revocation failed. Manual audio-only and pinning changed video on the original peer. Full meetings still open one subscription per other participant. The video budget limits fan-out after selection settles. It does not shrink the audio mesh of subscriptions.

A debug five-party run timed out during concurrent compilation. The cause was not isolated. Repeated release checks passed. Do not extrapolate link counts to WAN throughput or claim support for sixteen simultaneous publishers.

## Impairment trials

Single-host Chrome runs through the local UDP relay and SFU. Each recovery figure includes the poll interval. For the two loss phases require increasing audio jitter-buffer output, decoded video and presented video on both browsers after loss is lifted.

| Observation | 0.8.0 baseline | 0.9.0 |
|---|---:|---:|
| Every seventh downstream datagram dropped for 14 s | 5.159 s | 2.849 s |
| Three consecutive drops per twelve for 10 s | 5.750 s | 2.829 s |
| Normal indicator after periodic loss | 21.274 s | 18.981 s |
| Packet and decode check after a 2.5 s outage | 0.508 s | 0.512 s |

The two runs discarded 321 and 323 channel datagrams in the first phase and 415 and 393 in the second. Both receivers advanced audio while video was held. Checks include variable delay of 70–90 ms and negotiation of Opus in-band FEC on the new server. There is no claim of audible quality improvement from FEC. An intermediate build took 2.54 seconds after the complete outage. We found that silence concealment followed by reported loss could double-count the interruption. The final controller separates those samples and rebases video after an intentional pause.

The P2P relay trial lost 408 channel datagrams during a 10.5-second burst phase. Both browsers stayed on a single peer and audio counters progressed. Both presented new video with advancing audio at 2.577 seconds after loss ended. A trial before applying receiver limits on receipt measured 4.603 seconds. The browser now serializes parameter updates with only the latest budget pending. These single observations cannot establish a typical latency or isolate a causal effect.

The SFU comparator reported 17 aligned intervals with two-way audio and video in both runs. The baseline had 30 aligned intervals and the new trial had 39 because sampling accelerates during impairment. The new trial reported more concealed audio (12.09% and 12.76% versus 9.67% and 9.37%) and longer total reported freezes (6.781 and 3.679 seconds versus 1.085 and 1.470). The trials differ in duration, delivered packet patterns, timestamps and sample weighting. Faster post-loss presentation alone does not establish better overall quality.

## Verification and next gate

Rust formatting, locked builds, Clippy, workspace tests, documentation, TLS, 21 JS checks, Chrome and Edge calls, local TURN impairment, resumable P2P and SFU migration checks passed. Independent local Coturn trials verified media on UDP and TCP after signaling recovery. The UDP trial also removed the forwarding mappings. The first successful recovery checks were at 3.107 and 2.319 seconds respectively. The local room probes use synthetic media. No new physical Wi-Fi handover or public TURN trial was performed.

Repeat with matched-duration, per-phase packet traces, audio playout and freeze measurements. Profile sustained CPU, memory, port consumption and participant churn before raising admission again. Test physical devices on two networks and a routable authenticated TURN relay when available.
