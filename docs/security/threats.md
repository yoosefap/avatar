# Security boundaries

Avatar is a controlled pilot. Review [deployment requirements](../deployment/internet.md) before granting access outside loopback.

## Admission and signaling

[Admission controls](../deployment/internet.md#admission-limits) separate idle sockets from joined seats. They use the actual socket peer, so a proxy and its clients share one quota. A distributed flood can still exhaust pending capacity. Enforce connection, header timeout and rate limits at the network edge. Monitor rejected upgrades without retaining private headers.

HTTP defaults to loopback. Off-loopback requires HTTPS, exact Host and Origin checks for creation and signaling, and a creation key. Browser origin checks cannot authenticate an account. Use trusted PEM files outside the repository. The creation key also protects metrics when configured.

Treat invites as bearer credentials. They travel in fragments and the join frame. Keep owner secrets in session storage. Duplicating a tab can copy them. Fresh joins obtain new IDs and respect room locking. Lock a room before removing a guest. A private, memory-only resume capability lets the same active participant replace their socket even in a locked room. Theft allows session takeover. Expiry, leave and removal invalidate it. Protect both WebSocket directions with TLS. Never log SDP, secrets, fragments or WebSocket bodies.

## Media and relay trust

P2P carries DTLS-SRTP between browsers with fingerprints conveyed by trusted signaling. Direct SDP may disclose IP addresses to another member. Restrict auto and direct rooms to trusted peers. Set `RTC_ALLOW_P2P=false` to disable these routes. The SFU cannot revoke direct tracks. A third member admitted during switching can receive staged media before all acknowledgements arrive. A rollback cannot undo delivery. SFU sessions terminate DTLS-SRTP at the server, including when relayed over TURN.

In TURN REST mode admitted members receive a one-hour credential refreshed in the signaling session every 30 minutes. The shared secret stays server-side. Credentials can remain usable until expiry even after removal. The username identifies the participant but carries no room or destination ACL. Enforce TURN destinations and allocation limits externally. Existing TURN allocations need long-duration renewal testing. Browser STUN and TURN operators can learn IP metadata. Only deploy relays you trust.

Temporary evaluation credentials are shared with every admitted participant. Use isolated rooms, short expiry and restricted quotas. Expiry stops new issuance. Existing allocations depend on the relay provider.

## End-to-end media roadmap

Server rooms and automatic meetings after migration allow the SFU to read audio and video. TURN does not change this boundary. For two trusted endpoints that must avoid SFU termination, choose **Direct** at creation and verify the peer through an independent channel. The web application and signaling service are still trusted. Chat and participant state travel through the server.

Before offering encrypted group media, require all of the following.

1. Select an independently reviewed [SFrame implementation](https://www.rfc-editor.org/rfc/rfc9605.html) and validate its test vectors. Check [encoded transform support](https://www.w3.org/TR/webrtc-encoded-transform/) for every browser, worker and media type. A transform hook by itself provides no encryption.
2. Authenticate member identities independently of signaling. Use a reviewed group key management library. Keep keys off the SFU and change epochs on arrival, removal and device replacement. Define how clients verify the delivered application.
3. Bind the mode to room admission. Refuse incompatible participants, failed key updates and unprotected migration. Require explicit consent for recording at a receiving endpoint. Show which metadata remains visible.
4. Verify that a server capture cannot decode either simulcast layer, audio or shared screens. Test a removed device, reordered frames, key changes, reconnects and downgrade refusal. Obtain an independent review before making a privacy claim.

Run `node experiments/browser-interoperability/sframe.mjs` after installing the development dependencies to inspect the available browser interfaces in a secure page and worker. Set `BROWSER=msedge` for Edge. The probe uses a locally intercepted page and requests no device access. It only reports API availability.

## Recording and diagnostics

The stock client checks consent before local recording. This cannot prevent another participant from recording with other software. Protect downloaded files, agree on retention and stop recording before sharing sensitive material. Revocation cannot recall already captured data. Check which window is visible before sharing a screen.

The [optional local report](../testing/field.md) contains timestamps, temporary identifiers and aggregate quality metrics. Treat it as sensitive metadata. Never commit field reports or private relay configuration. The lab publishes synthetic aggregate results only.

## Operational risks

The SFU strips offered ICE candidates and uses inbound connectivity checks. Use a fixed interface and restricted UDP range. Fail startup on invalid policy combinations. Monitor packet write failures, churn and allocation exhaustion. A slow subscriber can delay its source. Signaling queues are bounded but can drop events. Input sizes, sockets, rooms and participants have hard ceilings. Pre-upgrade HTTP traffic, persistent identity, comprehensive rate limiting and DDoS mitigation require further work. Never deploy the test relay as a service.
