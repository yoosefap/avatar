# Build a room control client

[README](../../README.md) · [Documentation](../index.md) · [Runnable example](room-client.mjs) · [Protocol reference](../protocols/signaling.md)

This lab uses Node.js and headless Chrome to create an isolated room, join as its host, verify a lock and end the room. It exercises control messages without requesting camera or microphone access. You can learn the room lifecycle before implementing WebRTC negotiation.

## Run the example

Use a local development instance with its default unkeyed loopback settings, Node.js 24 and installed Chrome. See [Build the first instance](development.md#build-the-first-instance) for prerequisites. In one terminal run the following from the repository root.

```sh
npm ci --ignore-scripts
npm run build
cargo run --locked --bin avatar-server
```

In a second terminal run the example. If the server uses a different loopback port, append that number as the only argument.

```sh
node docs/tutorials/room-client.mjs
```

Expected output on success

```text
Joined -> Host confirmed -> Lock confirmed -> Room ended
```

The script uses the project's Playwright dependency, a temporary browser context and the browser's same-origin networking. It prints only named milestones. Keep the example restricted to a local test instance. Stop the server with Ctrl+C after the exercise.

## Trace the exchange

```mermaid
sequenceDiagram
    participant H as Host browser
    participant A as Avatar
    H->>A: POST /api/v1/rooms
    A-->>H: Room and host capabilities
    H->>A: Upgrade /ws/v1/signaling
    H->>A: Join with version, name and capabilities
    A-->>H: joined
    A-->>H: state with host membership
    H->>A: lock with on set to true
    A-->>H: state with locked set to true
    H->>A: end
    A-->>H: removed
```

1. **Establish the origin.** The [example](room-client.mjs) opens `/ready` on loopback. A same-origin browser request supplies the Host and Origin the server expects. The browser can also receive a `ping` while waiting for state. The example answers with `pong`.
2. **Create.** POST JSON to `/api/v1/rooms`. The body is `{"classroom":false,"mode":"auto"}`. Omitting `mode` selects SFU at the API. The web lobby explicitly chooses automatic. Read the effective mode from the response because a deployment can disable direct routing.
3. **Separate capabilities.** The response includes `room` for admission and `owner` for host privileges. The web client puts only the room capability in the invitation fragment. Never send the owner value to guests. The deployment's creation key is a third, separate credential.
4. **Join.** Upgrade `/ws/v1/signaling` and send the first JSON text frame within eight seconds. Supply `v` equal to 1, the returned room and a display name. Only a host supplies the owner capability. There is no `op` on this initial join frame.
5. **Observe before acting.** Read the ID from `joined` and look it up in the next `state.members` snapshot. The example confirms `host` before sending `{"op":"lock","on":true}`. A successful send only queues a message. The next state must confirm the new lock.
6. **Clean up.** The host sends `{"op":"end"}`. The example waits for `removed` and closes the temporary browser. If a run fails after creation, an empty room can remain until expiry. Avoid tight retry loops.

## Extend the exercise

Change only the request body to `{"classroom":true}` and run the example again. Expect the same four milestones. To check the effective policy, read `mode` and `protectedAudio` from the creation response and assert that they equal `sfu` and `false`. Keep the rest of the response private. Restore the original body afterward.

For a real media client, continue with [direct calls and migration](../protocols/signaling.md#direct-calls-and-migration), [SFU exchange](../protocols/signaling.md#sfu-exchange) and the [client frame schema](../protocols/client.schema.json). The server may include ICE credentials in a join event. Never log entire frames, SDP, raw response bodies or private invitation URLs.
