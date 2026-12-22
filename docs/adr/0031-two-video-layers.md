# 0031 · Opt-in two-layer VP8 simulcast

Accepted for controlled trials, 2026-12-22. Extends [selective subscriptions](0024-selective-subscriptions.md).

## Decision

A teacher with enough upstream capacity can send two browser-encoded VP8 pictures of the same source. Enable this with `RTC_SIMULCAST=true`. Leave it off by default while measuring real mobile CPU, battery cost and uplink behavior. The P2P path keeps its existing transceivers. There is no transcoder.

The SFU accepts one upstream video section with exactly two ordered send RIDs, q then f. See [RFC 8853](https://www.rfc-editor.org/rfc/rfc8853.html) and the [browser transceiver interface](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/addTransceiver). Each RID has its own output. Register the MID and RID extensions only for layered ingress. Strip incoming extension identifiers before forwarding. The small stream halves each nominal dimension and receives at most 150 kbit/s within the existing sender video budget. Audio priority disables both encodings.

A subscriber offers a second receive-only video slot on the same connection. Separate SSRCs preserve each layer's sequence history without translating packet numbers. The server binds one output at a time, acknowledges the effective layer and requests a keyframe. The client switches the video track in its existing media stream. Audio stays bound. Save data or measured impairment requests the smaller layer for selected videos. With no small source yet the server keeps the main layer. A single-layer publisher and old two-section receivers can continue using the main layer. Policy changes and pausing remain per subscriber.

## Costs and tests

Two send encoders and two negotiated receive slots cost resources even though only one picture is forwarded per subscription. The sender budget limits encoded payload, not wire bytes. A layer swap can briefly wait for a keyframe. Validate pause, resume, screen capture, long calls and mixed mobile browsers before changing defaults.

Run `node scripts/run-test.mjs --release --simulcast`. Check two receivers, two encoded widths, advancing audio output, no decoded frame growth on the unselected layer during stable windows and return to the main picture. Restart with the flag disabled for rollback. Existing rooms do not survive restart.
