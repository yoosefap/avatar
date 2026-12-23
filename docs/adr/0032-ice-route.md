# 0032 · Require a selected ICE pair before writing subscriber RTP

Accepted 2026-12-23. Extends [network handover](0018-network-handover.md) and [layer selection](0031-two-video-layers.md).

## Evidence

The Windows [simulcast test](https://github.com/yoosefap/avatar/actions/runs/51131621892) counted five RTP write failures during an ICE restart. A [diagnostic build](https://github.com/yoosefap/avatar/actions/runs/51135655617) observed three failures in that scenario. The sampled category was [WSAENETUNREACH, 10051](https://learn.microsoft.com/en-us/windows/win32/winsock/windows-sockets-error-codes-2). The historical runs did not record individual error categories.

The 0.17.4 ICE agent clears the nominated pair on [restart](https://docs.rs/crate/webrtc-ice/0.17.4/source/src/agent/mod.rs). Its [send path](https://docs.rs/crate/webrtc-ice/0.17.4/source/src/agent/agent_transport.rs) can fall back to the highest-priority checklist entry that has not failed, even before a successful check. The SFU continued passing packets into that path. Browser signaling readiness can precede pair selection on the server.

## Decision

Install a per-peer outbound interceptor inside the default interceptor chain. Acquire exclusive access before renegotiation clears the old pair. Existing writes complete first. New packets for this subscriber skip the socket while restarting. Reopen on the first write that observes a selected pair. Keep a shared permit through each subsequent write. The session timeout bounds the restart. Each subscriber has its own gate. Other subscribers continue receiving the shared track.

Count skipped sends separately from failed writes. Keep the queue empty to avoid a burst of old speech after recovery. Skipping packets can cause loss and can delay video until the next keyframe. The policy covers explicit SFU ICE restart and setup. It cannot guarantee delivery if an established link becomes unreachable.

## Verification

Run the transport unit test and the [browser suite](../../README.md#develop-and-verify). Require bytes on a new selected pair, progressing audio and correct layers for two viewers. Require zero cumulative RTP write errors including the forced restart. Monitor skipped sends and playback gaps separately. Carry these gates forward to the [new adapter](../roadmap/webrtc-020.md).
