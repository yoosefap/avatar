# 0025 · Audio bitrate and receiver playout

Accepted for controlled trials, 2026-12-22. Supersedes the audio ceilings in [0017](0017-field-quality.md). Extends [0022](0022-path-quality.md) and [0024](0024-selective-subscriptions.md). No signaling or RTP format change.

## Context and options

Congestion can discard packets in transit. Packets that reach the browser can still arrive too late for playout. A single loss percentage obscures this difference. The 0.9 lab showed concealment even after video was paused. A 50 kbit/s audio-only pilot passed without drops, so the follow-up applies a tighter 40 kbit/s budget to the same artificial source.

Considered keeping the existing sender cap, adding redundant audio to every direct call, or using lower constrained rates with local receiver hints. Extra copies consume capacity at the bottleneck. A new SFU codec would also require compatible negotiation for every recipient. Keep the existing browser codecs and server forwarding contract.

## Decision

Request a mono microphone with echo cancellation, noise suppression and automatic gain control as optional preferences. Keep audio on its original transceiver. Request high encoding priority and Opus ceilings of 48, 40, 24 and 16 kbit/s at levels 0 through 3. These limits apply to encoded audio. Headers, transport protection and relay framing still cost bandwidth. The server continues to forward the publisher's stream without transcoding.

On each receive connection, use deltas from at least 16 newly received audio packets. A supported audio receiver can set a local `jitterBufferTarget` hint in milliseconds.

| Condition, in order | Action |
| --- | --- |
| ICE pair changed | Release the hint and rebase interval counters. |
| Starved audio or insufficient new packets | Reset the recovery streak. Leave the current target alone. |
| Discarded packets at least 2% of those received, or audio jitter at least 30 ms | Request 100 ms. |
| Audio packet loss at least 4.5% or concealment at least 5% | Request at least 60 ms. Preserve an existing 100 ms request. |
| Audio jitter at least 20 ms or loss at least 2% | Keep the current hint and clear the recovery streak. |
| Three consecutive fresh intervals below these thresholds | Restore the browser default with null. |

Use separate state on each direct connection or SFU subscription. Do not copy video jitter or loss to the audio buffer. Unsupported setters cannot interrupt media control. Keep the existing severe-loss response, P2P receive limits, video gates and gradual recovery. A poorly connected SFU subscriber cannot lower the audio bitrate for the entire room.

## Verification and impact

Measure packet drops in a bounded downstream proxy and inspect browser discards, audio output, delay and concealment independently. The [lab procedure](../testing/network.md) uses equal-duration phases on both topologies. The [handoff](../roadmap/handoff.md) records results and limitations. The [field format](../testing/field.md) adds optional numeric counters. The browser never uploads a report automatically.

Smaller budgets can reduce speech fidelity. More buffering can delay turn-taking. Requested targets do not guarantee actual delay. A fixed periodic discard still removes the same number of packets. Test human speech, background noise and handovers before extending this policy. For rollback, disable receiver hints separately from restoring the 48/40/32/24 kbit/s caps. No room or stored-data migration is required.
