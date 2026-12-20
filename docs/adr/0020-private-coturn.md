# 0020 · Private Coturn fixture

Accepted. Extends [0011](0011-nat-traversal.md).

For reproducible local testing run a digest-pinned Coturn container with a fresh TURN REST key. Supply configuration on standard input into tmpfs. The Avatar server receives the matching key via its process environment. Keep the published TCP listener on loopback. Restrict IPv4 peer destinations to the relay itself so the two relayed candidates can communicate inside the container. Bound CPU, memory, bandwidth, allocations and relay ports.

The test requires two selected relay candidates, two-way media and a fresh ICE generation after resuming signaling. This checks real Coturn interoperability independently of the UDP impairment fixture. The loopback configuration cannot serve a cellular device. Do not expose this lab listener or advertise its private relay addresses. Internet deployment requires routable addresses, isolated egress policy and separate TLS provisioning. Stop the launcher to dispose of the ephemeral fixture.
