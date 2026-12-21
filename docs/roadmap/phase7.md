# Avatar 0.6.0 · Device trial, dedicated relay and browser client

[Previous report](phase6.md) · [Client decision](../adr/0019-web-and-recording.md) · [Coturn decision](../adr/0020-private-coturn.md)

## Two physical devices

During development the computer joined through loopback and the phone used temporary HTTPS signaling. The room used direct P2P and public STUN. The operator reported working audio and video on Wi-Fi, mobile data and Wi-Fi again. A sampled member count went from two to one and back to two. The server resume counter remained zero. No paired traces were provided. This verifies reported usability in all three stages, without establishing an uninterrupted session, outage duration or the cause of the earlier missing video on the public TURN trial. The temporary server and tunnel were stopped.

## Dedicated relay and impairment

A local Docker instance of Coturn 4.19.2 accepted Avatar REST credentials. In a release trial with two Chrome contexts, both selected relay pairs over TCP. Received audio packets advanced from 63 to 180 and decoded frames from 24 to 71 at each endpoint across a forced WebSocket interruption and fresh ICE generation. A separate attempt publishing the container via UDP failed to establish two-way media. The local launcher is TCP-only.

In a separate UDP impairment fixture, 318 downstream datagrams were dropped, Normal returned after 25.2 seconds and advancing media was observed 506 ms after lifting a 2.5 second interruption. The report comparison found 25 aligned windows with 16 containing bidirectional audio and video. All selected paths were relayed. This fixture uses the Rust test relay, distinct from Coturn.

## Client and next gate

Build with Node 24, npm ci --ignore-scripts and npm run build before Cargo. Windows checks included formatting, Clippy, workspace tests, documentation, TLS, quality and field tests, direct and hybrid routes, classroom permission changes, screen sharing and the two relay checks. The recording test waited for participant consent, withdrew it, downloaded the local result and found VP8 and Opus tracks. It does not measure subjective recording quality.

There is no public relay host available. Repeat the strict trial with routable Coturn, matching advertised relay addresses and a restricted port range. Collect paired field reports during both physical transitions. Check selected pairs, audio and decoded frames, elapsed gaps and member continuity independently. Investigate Docker UDP forwarding separately.
