# Avatar roadmap

The [handoff](handoff.md) identifies the current build and its measured limits. The [original design](../../writing-block.md) covers a larger product scope.

## Next verification gates

The target is a small Persian-language class or meeting where speech needs to survive a weak connection. Prioritize intelligibility, fast re-entry, low data use and moderation on compact screens. Measure both English and Persian controls on supported devices.

1. **Physical speech and handover.** Run the [two-phone trial in Iran](../testing/handover.md#two-phone-trial-in-iran) with authorized Internet TURN. Compare the same build with and without [simulcast](../adr/0031-two-video-layers.md). Record battery, temperature warnings, uplink bytes and each viewer's speech and motion.
2. **Loss and delay.** Repeat the [network lab](../testing/network.md) with varied speech signals, asymmetric uplinks, burst loss and competing traffic. Compare received packets, playout, discards, concealment, delay and rendered frames over matched phases. Test automatic policy transitions separately from manual audio priority.
3. **Sustained scale.** Profile CPU, memory, port demand, packet gaps and admission under churn for full meetings and one-to-many classrooms. Test slow subscribers and long-lived TURN renewal. Keep current limits until the cost of each path is measured.

## Following milestones

- Follow the [webrtc 0.20 migration plan](webrtc-020.md) and [media privacy gates](../security/threats.md#end-to-end-media-roadmap). Evaluate downstream multiplexing after profiling. Use a separate decision and load test for horizontal scaling.
- Verify host-secret behavior in duplicate tabs, complete device and browser coverage, and review dependencies and license changes. Add production identity, expiring invitations, edge controls and audit policy before public deployment.
- Keep recording consent, file retention and education features separate from RTP forwarding. Stabilize API contracts and SDKs after room lifecycle and WAN migration failure modes have coverage.
