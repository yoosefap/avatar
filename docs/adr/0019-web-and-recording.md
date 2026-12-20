# 0019 · Vue client and local recording

Accepted for controlled trials. Extends [0018](0018-network-handover.md).

## Decision

Use Vue single-file components for the lobby, room controls and recording consent. Keep the existing transport, tile and device lifetimes in the browser session adapter. Vite builds a fixed asset set before Cargo compiles the embedded web server. The development proxy accepts the exact local development origin. No CDN or runtime Node process is required for the packaged app.

A host requests recording. Every current member must opt in before the official client starts. Members can decline or withdraw. Reset permissions on any membership change. A new recording requires a new request. The browser combines visible tiles and live audio into a bounded local file. It stops on signaling loss and discards the pending request after one minute. No server media recording, upload or persistent consent history is introduced.

## Trade-offs

Consent events are room state, not evidence that an untrusted client honored them. Participants can still independently capture their own device. Revocation takes effect when the snapshot reaches the recorder. The file stays with the host until they delete it. Browser background suspension, closing the tab, device memory pressure and download policies can interrupt or lose a recording.

Verify host authorization, withheld consent, withdrawal and container tracks with the room and browser suites. To roll back, restore the previous server and client together.
