# 0040 · Release transceivers on 0.20 teardown

Accepted for experimental use. Extends [0038](0038-default-transport.md).

## Evidence

In three successive six-seat sessions on a single server, private bytes sampled ten seconds after leaving grew from 18.54 to 30.46 to 40.93 MiB. The membership and link gauges returned to zero every time. A process memory curve alone cannot identify the retained objects. On the original 0.20.0 library, a weak reference to the sender track could still be upgraded after dropping all outputs, closing the peer and dropping it. No browser, connection handshake or TURN server was necessary to reproduce that failure.

## Decision

Use the [local source patch](../../compat/webrtc-020/README.md) in both Cargo workspaces. The connection owns a transceiver map. Each entry holds the connection through a strong reference, including through its sender or receiver. Clear the map on close and driver exit. On owner drop wake the driver even on the general runtime. Recheck shutdown under the map lock before inserting an incoming transceiver. Keep peer operations serialized in Avatar. Preserve the published media, cryptography and protocol dependencies.

This introduces local maintenance and requires separate upstream advisory monitoring for the path dependency. Keep the original licenses in native packages. Remove the patch once the published dependency passes both lifetime tests, the [soak and churn checks](../testing/soak.md) and the existing negotiation, loss recovery, relay and port reuse probes. Drain active rooms before replacing the process.
