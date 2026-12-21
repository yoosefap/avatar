# Avatar roadmap

The [handoff](handoff.md) identifies the current build and its measured limits. The [original design](../../writing-block.md) covers a larger product scope.

## Next verification gates

1. **Physical speech and handover.** Use a phone and computer on independent networks. Run the [two-device test](../testing/field.md) and [Wi-Fi and cellular procedure](../testing/handover.md) on the same release. Record both directions, actual playback, observed interruptions and missing windows. Repeat with authenticated Internet TURN when reachable.
2. **Loss and delay.** Repeat the [network lab](../testing/network.md) with varied speech signals, asymmetric uplinks, burst loss and competing traffic. Compare received packets, playout, discards, concealment, delay and rendered frames over matched phases. Test automatic policy transitions separately from manual audio priority.
3. **Sustained scale.** Profile CPU, memory, port demand, packet gaps and admission under churn for full meetings and one-to-many classrooms. Test slow subscribers and long-lived TURN renewal. Keep current limits until the cost of each path is measured.

## Following milestones

- Compare transport alternatives, including the outstanding str0m experiment. Evaluate downstream multiplexing and simulcast after profiling. Use a separate decision and load test for horizontal scaling.
- Verify host-secret behavior in duplicate tabs, complete device and browser coverage, and review dependencies and license changes. Add production identity, expiring invitations, edge controls and audit policy before public deployment.
- Keep recording consent, file retention and education features separate from RTP forwarding. Stabilize API contracts and SDKs after room lifecycle and WAN migration failure modes have coverage.
