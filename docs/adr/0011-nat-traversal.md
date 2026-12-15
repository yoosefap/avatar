# 0011 · Network boundary
Accepted for controlled trials, 2026-12-15. Extends [0004](0004-sfu-architecture.md).

Keep [ICE-lite](https://www.rfc-editor.org/rfc/rfc8445.html) on the reachable SFU and full ICE in the browser. Restrict host candidates to a selected interface when configured. Advertise the mapped IPv4 on the actual UDP port using the WebRTC library. External TURN solves restricted client paths. A public mapping or direct interface remains necessary for the SFU. An embedded general-purpose relay would expand the abuse surface.

After admission, issue participant-specific expiring TURN REST credentials using ring and Base64. Use the existing Coturn shared-secret scheme. The time-limited password can be reused outside Avatar until expiry. Limit relay destinations and enforce quotas. The test-only UDP server is excluded from the runtime. Verify actual selected pairs and packet deltas in [the lab](../testing/network.md). A fresh ICE offer reuses an existing PC and its authorization. A failed retry falls back to fresh membership. Roll back by unsetting network deployment options and returning to loopback. TCP/TLS interoperability and physical WAN testing remain open.
