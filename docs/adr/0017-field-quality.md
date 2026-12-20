# 0017 · Receiver feedback and local call diagnostics

Accepted for controlled trials. Extends [0015](0015-low-bandwidth-strategy.md) and [0016](0016-video-recovery.md).

A receiver can observe concealed audio even when reported packet loss stays low. For at least 8,000 received samples per observation interval, use the change in concealed samples divided by the change in total samples. Ignore invalid deltas. At 5% or 10% request level 2 or 3 respectively, retaining the existing hysteresis. Browser support varies. This is a signal of playout stress, not a measure of intelligibility.

In P2P, send only a coarse receiver limit to the other member through authenticated signaling. Refresh a nonzero request every six seconds and expire it locally after fifteen seconds. Never use a peer request to enable tracks or override stricter local limits. In SFU sessions, keep the per-subscriber video gate. Where supported, assign high encoding priority to audio and limit it to 48, 40, 32 or 24 kbps according to the outgoing level. These are requested ceilings. Browsers and codecs determine actual transmission rates. Unsupported overrides must not block video control.

Keep call diagnostics opt-in and local. Do not send reports to a collector. The offline tool matches reciprocal participant IDs and nearby times. User-selected labels do not establish device identity, connectivity type or carrier independence. Protect reports as metadata and keep them out of source control.

Verify with the two-party checks, adverse TURN test and [device procedure](../testing/field.md). Roll back receiver hints and sender caps independently if they introduce oscillation or voice artifacts.
