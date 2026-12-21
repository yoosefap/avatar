# 0021 · Local UDP and media continuity

Accepted. Supersedes [0020](0020-private-coturn.md) for launcher transport selection and extends [0018](0018-network-handover.md).

## Evidence and decision

On the Windows test machine the first Chrome peer had no relay candidates after 10.5 seconds with the Docker UDP listener at 127.0.0.1. Use the same private-interface pattern as the existing impairment fixture. Keep Coturn on loopback and forward opaque datagrams from a single private IPv4 address on an ephemeral port. Accept only the same machine's selected address. Give each source port its own upstream socket. Check the return address and port, cap mappings at 32 and reclaim idle mappings after 90 seconds. Coturn authenticates allocations and limits peers to itself. TCP remains available as an explicit transport. Do not silently substitute TCP when testing UDP.

The launcher drops its UDP mappings immediately before a signaling interruption. Require a changed ICE generation and increasing decoded frames and audio packets on both ends with the requested relay protocol. This does not identify a browser or Docker defect in isolation. It models loss of forwarding state on one host. It cannot verify a physical network change or NAT behavior on a carrier network.

## Recovery

Coalesce network hints and foreground events. Probe signaling before initiating a hinted restart. Replace an unresponsive socket after three seconds using the existing bounded session capability. Detect previously active inbound RTP stopping for at least five seconds. Limit retries to two per stall with a longer second interval. Keep the existing deterministic offerer and SFU recovery mechanisms.

A camera flag is a display hint subject to publication permission. Hide video until presentation of a frame, or use playback with valid dimensions and a live video track on older browsers. Treat disabled cameras, audio-only subscriptions and suspended video separately. Show a delayed state after ten seconds. Never use pixel brightness to infer availability.

## Trade-offs

The selected local IP must remain assigned during the lab. Address filtering alone cannot authenticate a client. Keep the relay isolated and never deploy the forwarding helper as a public service. Some devices suspend browser events or intentionally send no RTP. The stall detector can trigger a needless ICE restart, and a frozen video with healthy audio may require manual recovery. To roll back the UDP path use the TCP option.
