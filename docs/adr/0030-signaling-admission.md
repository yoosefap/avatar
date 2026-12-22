# 0030 · Separate pending upgrades and admitted sessions

Accepted for controlled trials, 2026-12-22. Replaces the single 64-permit WebSocket pool. The [room media budget](0024-selective-subscriptions.md) is unchanged.

## Why

Previously an upgrade consumed a full session slot before a valid join. Increasing that pool alone leaves the same failure mode. Requiring a creation secret from all guests would break invitations. The server must distinguish an incomplete upgrade, a new seat and replacement of a retained session.

## Decision

Use the socket address provided by the HTTP or TLS acceptor. Ignore client-supplied forwarding headers. Before upgrade, atomically check the global pending limit, per-IP pending count and accepted attempts in a ten-second fixed window. Keep at most 8,192 source records. Expire inactive records at the next window. A fixed window can permit bursts across its boundary. The first message still has an eight-second deadline.

A v1 join takes a session permit before room admission and returns it on rejection. RAII releases quotas on cancellation, timeout, closure and early exits. An authenticated resume carries its pending permit through a bounded queue. The original task moves the session charge to the replacement IP under the same lock. At capacity a valid same-IP replacement requires no second seat. A refused transfer leaves the prior charge intact. Disconnected sessions reserve capacity for the resumption window.

See [deployment settings](../deployment/internet.md#admission-limits). The per-IP policy applies to the immediate peer. Clients behind one NAT share it. A reverse proxy must also enforce its own client limits. No application-level WebSocket policy protects a host from all connection floods before HTTP parsing, distributed traffic or exhausted TURN allocations. See [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).

## Verification and rollback

Unit tests exercise separate pools, source exhaustion, expiry, released permits and path changes. The TLS fixture uses one pending slot per IP to verify refusal and release. Browser tests exercise resumption. To reduce capacity, lower the configured limits at a scheduled restart. Keep pending limits independent of total membership and size the UDP range separately.
