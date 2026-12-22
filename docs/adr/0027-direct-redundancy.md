# 0027 · Optional redundant Opus and shorter playout hints

Accepted for controlled trials, 2026-12-22. Supersedes the receiver hint thresholds and direct codec ordering in [0025](0025-audio-playout.md). Retains the sender policy in [0026](0026-direct-audio-repair.md).

## Problem

The [0.10.1 trial](../roadmap/phase12.md) still showed substantial concealment during isolated losses. Increasing a sender's bitrate depends on delayed feedback. Waiting longer at the receiver costs time and cannot recover permanently missing packets by itself. Redundant speech needs spare capacity and can make a congested path worse.

## Decision

Offer a room creation preference, off by default. Allow it in automatic and two-person rooms. Only the direct connection uses it. Both endpoints check the browser's audio sender and receiver lists for 48 kHz RED and Opus. Prefer RED via setCodecPreferences while preserving native alternatives. Unsupported or rejected preferences leave normal negotiation available. A room flag describes intent. A successful offer alone cannot guarantee use on the wire.

No SDP rewriting, codec implementation or extra media transport is introduced. TURN can relay the protected peer connection. Transition to SFU reuses the established SFU codec policy. The preference remains in room state for a subsequent direct connection. Create a room with the option off to avoid the bandwidth overhead.

Use fresh inbound audio intervals on each receiver. As in 0025, rebase on a path change, ignore stale and starved windows, and release a hint after three clean windows below 20 ms jitter and 2% loss. A browser without jitterBufferTarget uses its own adaptation.

| First matching pressure | Requested buffer |
| --- | ---: |
| Jitter at least 30 ms, or discards at least 2% on ordinary audio | 80 ms |
| Concealment at least 5% | 32 ms |
| Loss at least 4.5% with RED first in the receiver codec list after local preference | 0 ms |
| Other loss at least 4.5% | 32 ms |

A zero hint asks the browser for its shortest feasible buffer. The browser still chooses actual playout. A lower hint can replace the high-jitter hint when pressure changes. The first negotiated codec is a heuristic. Under RED, unused copies can inflate discard counts, so the high-delay rule uses jitter alone on that path.

## Consequences and rollback

Compare packet counts and offered bytes at the proxy with sample concealment and buffer time in the browser. The [lab procedure](../testing/network.md) checks payload type without reading media. Shortening packet duration to 10 ms in an exploratory run doubled packet count and caused more concealment under paired losses. Keep the browser's native packetization. Future work includes speech listening trials, mixed browser pairs and a congestion gate before considering automatic activation.

Rollback can disable the creation preference and restore 0025 hints independently. Clients that lack the new optional field continue to use normal negotiation.
