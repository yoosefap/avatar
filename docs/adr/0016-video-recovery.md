# 0016 · Recovery from a capped video sender

Accepted for controlled trials. Extends [0015](0015-low-bandwidth-strategy.md).

On Windows runner 49625682666 both streams resumed after loss, but one stayed in Low data after 50 seconds despite zero measured loss and 1 ms RTT. The log did not isolate the cause. A synthetic low estimate demonstrates a feedback loop where the bitrate cap can prevent a better sample.

Ignore the outgoing bitrate estimate when video is paused or the encoder reports no constraint or CPU limitation. With an unchanged bandwidth restriction and four otherwise healthy windows, relax one level. Allow two samples for the browser to probe. Continue checking RTT, loss and jitter, and preserve manual restrictions. Transport congestion control remains enabled. A persistent bottleneck can cause repeated probes. Profile these and monitor audio on real constrained networks. Revert the probe if it increases audio gaps.

Validate with the quality unit suite and TURN loss proxy. Keep the existing 50-second deadline and require full recovery on both browsers.
