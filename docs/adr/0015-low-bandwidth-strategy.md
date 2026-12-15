# 0015 · Audio-first video control
Accepted for experimental use, 2026-12-15. Extends [0004](0004-sfu-architecture.md).

Preserve Opus and its negotiated transport when reducing video. Adapt the upstream video encoding with [setParameters](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpSender/setParameters). Per receiver, swap only its VP8 sender to an idle track when necessary and request a keyframe on return. Avoid renegotiating audio or transcoding. The source camera can remain active. A user who selects per-person audio only still uses the older drop/re-offer path, which can briefly interrupt sound.

Use measured windows and asymmetric recovery to limit oscillation. The [thresholds and test](../testing/network.md) are starting points. Pauses can cause RTP sequence gaps and delayed keyframes. This scheme cannot offer multiple resolutions from a single publisher concurrently. Evaluate simulcast after profiling. Roll back by restoring the pre-adaptation client and disabling video-control requests. No universal improvement in subjective audio quality is inferred.
