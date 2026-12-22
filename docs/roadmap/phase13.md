# Avatar 0.11.0 · Speech under severe loss and cross-platform packages

[Previous report](phase12.md) · [Decision](../adr/0027-direct-redundancy.md) · [Reproduction](../testing/network.md) · [Synthetic observations](../../experiments/results/audio-0.11.0.json) · [Release guide](../deployment/release.md)

## What changed

Hosts can enable **Protect direct audio from packet loss** before creating an automatic or two-seat room. This prefers browser-managed Opus redundancy in direct calls when supported. It costs bandwidth, so it remains off by default. SFU forwarding is unchanged. The receiver requests shorter playout targets on both paths. A room preference alone cannot verify the payload on the network.

## Paired speech trial

Windows x64, Chrome 159.0.8154.110, Node 24.11.0, local TURN over UDP. Two synthetic contexts selected Prioritize audio with the same offline 48 kHz mono voice. The three release binaries ran sequentially. Each phase had seven clean seconds, 25 seconds of packet removal and a 150 ms drain. The proxy removed every eighth packet, then every fourth packet, then adjacent pairs every eight packets. Offered bytes include relay framing, IPv4 and UDP in both directions. Each receiver column lists the two browsers in order.

| Build | Loss pattern | Proxy drops / packets | Offered bytes | Concealed samples | Mean buffer (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| 0.9.0 | isolated | 312 / 2500 | 291968 | 5.83% / 5.8% | 28 / 28 |
| 0.9.0 | heavy | 624 / 2500 | 288296 | 7.58% / 7.58% | 32 / 32 |
| 0.9.0 | burst | 626 / 2500 | 292760 | 15.51% / 15.39% | 35 / 33 |
| 0.10.1 | isolated | 312 / 2500 | 279120 | 5.64% / 7.23% | 47 / 53 |
| 0.10.1 | heavy | 624 / 2500 | 251108 | 7.13% / 7.16% | 48 / 52 |
| 0.10.1 | burst | 626 / 2500 | 252108 | 15.49% / 15.4% | 53 / 53 |
| 0.11.0 | isolated | 312 / 2501 | 398212 | 0% / 0.06% | 37 / 37 |
| 0.11.0 | heavy | 624 / 2500 | 339260 | 0% / 0% | 35 / 35 |
| 0.11.0 | burst | 626 / 2500 | 346192 | 3.49% / 3.33% | 50 / 49 |

Under one-in-four loss, the protected run reported zero concealed samples in both directions. Removing pairs of packets still caused 3.49% / 3.33% concealment. Both patterns used about 18% more offered bytes than 0.9.0, and 35% and 37% more respectively than 0.10.1. In the one-in-four case, mean buffer residence fell from 48 / 52 ms on 0.10.1 to 35 / 35 ms. The 0.9.0 receivers still had shorter buffer times across all three patterns. Avoid this option on a congested link.

These are single observations of browser counters. The test did not measure perceived intelligibility or mouth-to-ear latency. The proxy removes the same fraction of packets regardless of whether a later packet carries a redundant copy. RED can increase the browser's discard counter even when the concealed fraction falls. The fixture checks the first observed audio payload type against both browsers' RED mappings. The inbound codec counter can still identify Opus.

## Other checks

- With the default artificial source and protection enabled, the one-in-four phase again reported zero concealment. Pair removal produced 11.44% / 6.76% concealment. This higher residual error illustrates the sensitivity to source material and encoder behavior.

- The ordinary audio fixture with the default artificial source had no proxy drops at 40 kbit/s on either topology. With one in eight packets removed and the option off, P2P concealment reached 11.18% / 11.19% and SFU reached 11.27% / 11.43%. These runs used a different signal and duration from the speech table.
- With automatic adaptation, both sides emitted audio, decoded video and presented frames at the 3,083 ms poll after periodic SFU loss, the 2,821 ms poll after SFU burst loss and the 2,793 ms poll after direct burst loss. After a separate 2.5-second outage both sides received audio packets and decoded video by the 505 ms poll. The comparator aligned 39 SFU windows, 18 with two-way audio and decoded video.
- The hybrid test checked plain Opus in a two-seat room, RED preference on both ends in automatic mode, rollback on failed migration, screen sharing during successful migration and fallback after a failed direct restart. The third join selected SFU after 1,150 ms including browser startup. The five-seat meeting reached 25 connections and the 16-seat classroom reached 31, 46 and 61 connections with one, two and three publishers. These are brief single-host checks.
- Chrome and Edge passed the browser call suite. Docker Coturn verified selected relay paths, preserved session identity and increasing audio output and decoded video after ICE restart on UDP and TCP. Recovery checks succeeded after 2,380 ms with UDP forwarding mappings cleared and 2,381 ms over TCP.
- Rust builds, formatting, Clippy, workspace and comparator tests, documentation, TLS authorization and 29 Node tests passed locally. The Windows x64 package started and served the expected version and exact asset bytes. A 390 px Chrome viewport verified lobby control visibility and decoded both manifest icons. The [release workflow](../../.github/workflows/release.yml) checks the other native packages and requires branch checks before publication.

## Tutorial verification

The [learning paths](../index.md#choose-a-learning-path) cover first calls, teaching, troubleshooting, deployment and development. On Windows, the [room client](../tutorials/room-client.mjs) confirmed host membership, locking and closure on a loopback server. A classroom variant confirmed SFU mode with direct protection disabled. A browser rehearsal checked hand raising, grants, revocation, locking and ending the room. The screenshots use fictional participants and synthetic devices.

An initial classroom rehearsal on the private Direct-only Coturn fixture showed ICE restarts with no SFU ingress. Running the exercise on the default local server yielded a connected classroom. Keep the fixture for relay trials and use a server with a reachable SFU path for teaching exercises. The local Rust checks, TLS, Node tests, Chrome and Edge calls, hybrid migration, classroom scaling and synthetic TURN impairment checks passed. These checks do not establish physical-device support.

## Failures and next gate

A 10 ms packetization experiment doubled the packet rate. With paired losses the two receivers reported 10.64% and 12.36% concealment. Drop pairs at that interval span less time than at 20 ms. The release keeps native packetization. Low target hints still leave a browser-controlled buffering floor.

Test speech intelligibility with two people, mixed browsers, bandwidth competition and asymmetric burst loss. Measure end-to-end delay separately. Keep the opt-in default until data cost and behavior on narrow links are characterized. Repeat the [physical handover test](../testing/handover.md) on independent networks and a routable, authenticated TURN service. No phone or public relay was used for this release trial. Mobile clients use HTTPS. There are no native phone installers.
