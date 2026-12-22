# Avatar 0.10.0 · Audio under constrained bandwidth

[Previous report](phase10.md) · [Decision](../adr/0025-audio-playout.md) · [Reproduction](../testing/network.md) · [Synthetic measurements](../../experiments/results/audio-0.10.json)

## Scope

The browser requests 24 kbit/s in Save data and 16 kbit/s in Prioritize audio. Normal and reduced budgets remain 48 and 40 kbit/s. Speech capture requests one channel and optional browser processing. Each inbound audio receiver can request a temporary 60 or 100 ms playout target. A changed ICE pair clears the target. Three healthy audio windows restore the browser default. No SFU transcoding, new signaling fields or server-side recording were introduced.

## Matched audio trials

Windows x64, Chrome 159.0.8154.110, Node 24.11.0, synthetic microphone, two contexts on one machine. Used the same new audio harness against the retained 0.9.0 release and the 0.10.0 release. Each topology uses forced local TURN and manual audio priority. Each row represents a 12-second intervention after seven clean seconds. The browser counters include a further 150 ms to drain pending packets.

The initial 50 kbit/s pilot produced no congestion drops on 0.9.0. We then used 40 kbit/s per direction for both releases. The proxy charges audio ChannelData, UDP and IPv4. Neither video nor unrelated traffic competes for this budget.

| 40 kbit/s path | 0.9.0 proxy drops | 0.10.0 proxy drops | Concealed samples on A / B, 0.9.0 | Concealed samples on A / B, 0.10.0 |
| --- | ---: | ---: | ---: | ---: |
| P2P | 155 / 1,200 | 0 / 1,200 | 12.16% / 12.44% | 0% / 0% |
| SFU | 21 / 1,200 | 0 / 1,200 | 1.42% / 1.68% | 0% / 0% |

With every fifth audio datagram delayed by 75 ms, all four paths delivered every packet to the browser. The receivers discarded fewer packets in the new run. Their average buffer residence time increased on three of four endpoints.

| Delayed path | Discards across both receivers, 0.9.0 to 0.10.0 | Concealed A / B, 0.9.0 | Concealed A / B, 0.10.0 | Mean buffer ms A / B, 0.9.0 to 0.10.0 |
| --- | ---: | ---: | ---: | ---: |
| P2P | 76 to 40 | 7.76% / 4.89% | 3.85% / 2.66% | 62 / 72 to 75 / 68 |
| SFU | 91 to 36 | 7.62% / 7.45% | 3.11% / 3.00% | 58 / 60 to 76 / 77 |

With every eighth audio packet deliberately removed, both releases lost 150 of 1,200 per topology. P2P concealment changed from 11.04% / 9.88% to 10.31% / 10.57%. The second receiver got worse. SFU concealment changed from 11.75% / 10.83% to 9.99% / 9.92%. Mean buffer time rose from 14–20 ms to 40–42 ms. A buffer cannot recover packets that never arrive. The evidence for a P2P benefit under this fixed loss pattern is weak.

These are individual local trials. Exact encoded payloads, scheduling and prior phase history can differ. The experiments do not isolate the effect of each change. They cannot establish speech intelligibility, user-perceived delay, mobile quality or a minimum Internet bitrate.

## Combined voice and picture

The separate automatic SFU trial dropped 343 downstream channel datagrams during periodic loss and 395 during burst loss. The first successful polls for new audio output, decoded frames and presented video on both browsers came 2.565 s and 2.815 s after the respective phases. The Normal indicator returned after 18.645 s in the periodic trial. The delay phase held 1,539 datagrams for 70–90 ms. After a separate 2.5 s interruption, both sides had new packets and decoded video at the 509 ms poll.

The comparator paired 37 SFU windows. Both sides had audio and decoded video in 17. Audio output advanced in 37 and 36 windows, respectively. Across the mixed phases the receivers reported audio RTP loss of 8.33% / 8.34%, concealment of 12.00% / 11.36% and average buffer time of 44.39 / 47.60 ms. These are separate from the audio-only rows.

The P2P burst phase discarded 397 channel datagrams. Both endpoints advanced audio output and presented new video at the 2.824 s poll after impairment. Two signaling interruptions and ICE restarts retained the original session and peer. These are poll times, including sampling overhead.

## Verification and failures

Locked debug and release builds embedded the current Vite assets. Formatting, strict workspace Clippy, workspace tests, the comparator test, Rust documentation, HTTPS checks and 24 JavaScript tests passed. A first Rust test run tried to relink the active relay executable on Windows and failed with LNK1104. Repeating after the relay exited passed.

The first three-party browser trial failed an audio-only check. The tile can hide before the server confirms the video gate, while queued frames can still decode. The revised test waits for the targeted acknowledgement and a bounded drain period. It then verifies continued audio on that subscription, stationary video for 1.2 seconds, a moving third participant and confirmed restoration on the same connection.

The revised Chrome and Edge runs passed, including recording, screen sharing, classroom permissions, ICE recovery and cleanup. The hybrid trial passed direct media, rollback, migration and fallback. The five-party meeting reached 25 SFU peers with 20 progressing audio paths and 15 progressing video paths. The 16-seat classroom reached 31, 46 and 61 peers with one, two and three publishers. Grant and revocation tests passed. These short probes do not establish sustainable load.

The local Docker Coturn trials verified the original session, peer connection and fresh ICE credentials. Both browsers advanced received packets, audio output and decoded video. The first successful recovery checks were at 2.702 s over UDP and 2.323 s over TCP. UDP also lost its local forwarding mappings. Neither trial switched a physical network.

## Next gate

A phone was unavailable for this release. No public tunnel or external relay was opened. The [0.8 physical observations](phase9.md) do not validate this build. Repeat the [phone and computer trial](../testing/handover.md), including actual speech and motion in both directions. Compare reports for Wi-Fi, cellular and the return to Wi-Fi. Test an authenticated routable TURN host separately. Repeat with speech, noise and competing traffic before generalizing the congestion result. Revisit the extra buffering cost for isolated loss.
