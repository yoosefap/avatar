# Avatar 0.7.0 · Coturn UDP, handover recovery and first-frame UI

[Previous report](phase7.md) · [Decision](../adr/0021-local-turn-udp.md)

## Local relay

Reproduced zero allocations visible to the first browser after 10.5 seconds using the Docker listener directly on loopback. A same-machine private IPv4 forwarder delivered bidirectional media. An early optimization that immediately used the first candidate for all single-relay configurations failed a TCP selected-pair assertion. Retain the full gathering window for TCP. Only a single explicit UDP TURN URL in relay-only mode uses a 250 ms settling window.

In one Windows release trial, both Chrome contexts selected UDP relay pairs. The test removed the UDP mappings and closed signaling. The same peer resumed with new ICE credentials. Received audio packets advanced from 39/38 to 93/93 and decoded frames from 15/15 to 62/29. Verification took 1.51 seconds from the start of sampling and 2.36 seconds from mapping removal. A separate TCP run verified media after signaling resume in 2.17 seconds. These include the sampling intervals and are neither playback gap measurements nor service guarantees.

## Other checks

Windows builds, formatting, Clippy, Rust tests, documentation, TLS, JS tests, Chrome and Edge call suites, Chrome hybrid and local UDP impairment tests ran locally. In the impairment fixture 323 downstream datagrams were dropped, Normal returned after 25.17 seconds and bidirectional media advanced in the first sample 505 ms after lifting a 2.5 second interruption. The hybrid check suppressed a probe response on an apparently open connection and verified the retained peer and identity in a locked room.

Held the first remote video presentation callback while receiving RTP. The tile stayed concealed until presentation. Camera off and on changed the placeholder and restored video. Checked the Persian UI at 375 and 1280 pixels. The mobile toolbar now fits below both video tiles at 375 × 720.

## Next gate

No new physical or Internet relay run is claimed. With access to a routable relay, repeat Wi-Fi to mobile to Wi-Fi while capturing paired field reports. Verify actual route, media gap, identifier continuity and sustained recovery. Prior physical observations are in the previous report. The local Docker launcher deliberately permits only same-host clients.

## Windows launcher verification

PowerShell consumed the npm argument separator during an interactive serve check. Use npm run coturn:serve or npm run coturn:tcp. The explicit scripts were verified on Windows with both selected protocols. Serve kept the local 0.7.0 endpoint available after UDP mapping loss and relay recovery. Stop the foreground launcher with Ctrl+C or stop its named Docker container.
