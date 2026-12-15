# 0003 · WebRTC foundation
Proposed 2026-12-15. Compare explicit scheduling in str0m against Tokio callbacks in webrtc 0.14. Prefer the latter for a bounded prototype if Chromium decodes returned video and receives audio. Fall back to the explicit event loop if routing or resource ownership cannot be validated. No final production selection yet.
