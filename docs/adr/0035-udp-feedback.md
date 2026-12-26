# 0035 · UDP binding and RTCP feedback

Accepted for the standalone 0.20 migration probe.

## Context

The Tokio builder binds each supplied address. Passing the whole range would allocate multiple sockets per peer. In the pinned driver the settings for NAT mapping alone do not provide a verified advertised host address.

## Decision

Let the driver bind one concrete IPv4 socket per attempt. Retry only an occupied port within the configured range and retain the five-second construction deadline. Validate every local host candidate against the bind address and port policy. Replace only the address field in the outbound signaling copy for port-preserving one-to-one NAT. Keep the driver's original description for transport and shutdown checks.

Use the pinned RTC library's video NACK generator and responder on each leg. The responder caches up to 1024 packets per eligible stream by default. Generate RTCP sender and receiver reports per peer. Drain local track feedback and map a matching viewer PLI or FIR to a pending publisher PLI with a 300 ms minimum interval between viewer-triggered requests. Keep restart refreshes independent.

## Consequences

The [network test](../../experiments/webrtc-020/README.md#network-and-feedback) observes the RTP header of a deliberately dropped encrypted datagram and its retransmission. It uses a documentation address for signaling and loopback for transport. A public deployment still needs an assigned address, port-preserving routing and independent off-host verification. IPv6, port translation, multiple interfaces, RTX and simulcast feedback need separate qualification.
