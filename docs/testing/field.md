# Compare two devices on different networks

If you are diagnosing a call for the first time, start with the [audio and video checklist](../tutorials/troubleshooting.md).

The browser stores optional call diagnostics locally. Use two physical devices for field evidence and the [network lab](network.md) for controlled impairments. Obtain permission from participants before collecting or transferring reports.

## Collect a pair of reports

1. Set up [HTTPS and media routing](../deployment/internet.md). Synchronize the clocks. Use headphones. Connect the computer to one Internet service and the phone to cellular data with Wi-Fi off.
2. Create a private Direct call. Check intelligible speech and moving video in both directions. If one direction fails at startup, record the failure separately.
3. In both browsers open **Test call**, select the starting network and choose **Start test**. Keep the tabs visible. Speak and move for at least 60 seconds. Note any silence, distorted speech, frozen picture or manual intervention. Use the [handover checklist](handover.md) for a network change.
4. Choose **Save JSON** on both devices before leaving. Transfer the files privately into the local, ignored `.lab` directory. Repeat in a fresh Server (SFU) room or with a relay-only policy to compare paths. Label each pair by build and scenario outside the JSON.

```powershell
cargo run --locked --example compare -- .lab/pc.json .lab/phone.json
```

A packaged Windows comparator can also run as `.\compare.exe pc.json phone.json`. It reads files offline. Keep the reports private and delete them according to your retention policy.

## What a report contains

Version 1 accepts up to 450 samples per report and files of at most 512,000 bytes. Sampling usually occurs every two seconds and can accelerate to one second during impairment. Reports contain timestamps, temporary member IDs, a self-reported starting network, route and aggregate metrics. No audio, video, message text, SDP, IP addresses, candidate IDs, invite links or credentials are exported.

The comparator matches two-person windows one-to-one with reciprocal member IDs, the same route and timestamps within 1.5 seconds. It skips baseline and switching windows. A minimum pass requires three matched windows with incoming audio packets and decoded video on both devices. An audio-only test cannot meet that video requirement. Reconnection, background tabs and clock changes can leave gaps. A pass cannot establish uninterrupted playback.

| Signal | Interpretation |
| --- | --- |
| `audio`, `video` | Incoming audio packets and decoded frames during the interval. Check actual playback separately. |
| `lossPct`, `jitterMs` | Worst applicable loss across media and maximum sampled inbound audio jitter. |
| `audioLost` | Signed change in cumulative audio RTP loss. Late arrivals can reduce this counter. The comparator sums corrections before clamping the total loss at zero and divides by received plus lost packets in measured windows. |
| `discarded` | Received audio packets the browser discarded. Do not add these to RTP loss. |
| `emitted`, `bufferDelayMs` | Emitted audio samples and cumulative delay delta in milliseconds. Divide summed delay by summed emitted samples for a weighted mean. This excludes other parts of mouth-to-ear latency. |
| `concealed`, `samples` | Concealed and total received audio samples. The ratio estimates how much audio the browser reconstructed. It cannot measure intelligibility. |
| `freezeMs` | Summed browser-reported video freezes. An ongoing freeze or an unsampled gap may be missing. |
| `pathChanges`, `resumes` | Changes of the selected ICE pair on the same connection since the previous sample, and cumulative successful signaling resumptions since starting the test. |
| `localRelay`, `remoteRelay`, `relay`, `paths` | Counts of local relay candidates, remote relay candidates, paths with either end relayed, and sampled connections. |
| `rttMs`, `upKbps` | The summary reports p95 of positive round-trip observations and the highest interval-average outbound RTP payload rate. |

The audio loss, discard, output, delay and pair-change fields are optional additions in 0.10. Older files remain readable. Optional measurements appear as null in the file or n/a in the summary when missing. Do not interpret absence as a clean link. Interpret counters alongside device permissions, muted microphones, audio-only periods and screen sharing.
