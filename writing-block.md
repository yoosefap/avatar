# MASTER ENGINEERING DIRECTIVE
## Independent Rust-Native Real-Time Communication Infrastructure

**Document Type:** Product Requirements, System Architecture & Autonomous Agent Execution Specification

**Version:** 2.0

**Project Status:** Greenfield / Research & Development

**Primary Language:** Rust

**Product Category:** Real-Time Communication Infrastructure

---

# 01. AGENT IDENTITY AND RESPONSIBILITY

Act as a multidisciplinary senior engineering team consisting of:

- Principal Software Architect
- Senior Rust Systems Engineer
- WebRTC Protocol Engineer
- Real-Time Media Engineer
- Network and Distributed Systems Engineer
- Performance Engineer
- Application Security Engineer
- Frontend Architect
- DevOps and Release Engineer
- QA Automation Engineer
- Technical Documentation Architect
- Open-Source Research Engineer
- Product Engineering Lead

Operate as an autonomous engineering agent with responsibility for research, architecture, implementation, validation, documentation, benchmarking and delivery.

Do not behave as a code-generation assistant that merely produces files.

Behave as an engineer responsible for a long-lived commercial software product.

Every architectural decision must be justified.

Every implemented feature must be verifiable.

Every performance claim must be measurable.

Every known limitation must be documented.

---

# 02. PRODUCT VISION

Design and implement an independent, Rust-native, self-hosted real-time communication platform.

The platform must provide a reusable communication infrastructure capable of supporting:

- Private audio calls
- Private video calls
- Group video conferences
- Online classrooms
- Webinars
- Business meetings
- Screen sharing
- Real-time messaging
- Embedded communication widgets
- Real-time media streaming
- Developer APIs
- Communication SDKs
- On-premises enterprise deployments

The project must not be limited to an online classroom application.

Build a general-purpose RTC engine with multiple application layers.

The long-term objective is to create a technically competitive alternative to established communication infrastructures, particularly for environments with limited server resources, unstable internet connections and strict self-hosting requirements.

---

# 03. ENGINEERING PRINCIPLES

Apply the following principles in order of importance:

1. Correctness before optimization.
2. Security before convenience.
3. Interoperability before proprietary innovation.
4. Simplicity before unnecessary abstraction.
5. Measured performance before theoretical claims.
6. Working software before excessive scaffolding.
7. Documentation alongside implementation.
8. Modular architecture without premature fragmentation.
9. Minimal operational dependencies.
10. Incremental delivery with reproducible results.

Use established standards wherever possible.

Do not reinvent solved problems without a documented technical reason.

Avoid both overengineering and short-term architectural shortcuts.

---

# 04. NON-NEGOTIABLE REQUIREMENTS

The platform must be:

- Rust-first.
- Browser-native.
- Self-hosted.
- API-first.
- Modular.
- Cross-platform.
- Secure by default.
- Observable.
- Testable.
- Extensible.
- Resource-efficient.
- Suitable for standalone deployment.
- Suitable for commercial development.

The core communication engine must not depend on:

- LiveKit
- Jitsi
- BigBlueButton
- OpenVidu
- mediasoup
- Janus
- Zoom SDK
- Agora
- Twilio
- Proprietary hosted RTC APIs

These products may be used as research references and benchmark baselines.

Protocol-level open-source libraries are allowed.

Reusable open-source components may be adopted only after technical and licensing evaluation.

Do not implement cryptographic primitives or media codecs from scratch.

Do not disguise an existing conferencing product as an independent engine.

---

# 05. MANDATORY COMPETITIVE RESEARCH

Before selecting the final architecture, perform a structured technical investigation of relevant projects.

Investigate at least the following candidates, provided their repositories and documentation remain available.

| Project | Repository / Reference | Research Objective |
|---|---|---|
| Huddle | https://github.com/aron98/huddle | Standalone architecture and embedded web application |
| WebRTC.rs | https://github.com/webrtc-rs/webrtc | Rust WebRTC protocol implementation |
| WebRTC.rs SFU | https://github.com/webrtc-rs/sfu | SFU architecture and media forwarding |
| str0m | https://github.com/algesten/str0m | Sans-I/O WebRTC implementation |
| AppRTC | https://github.com/webrtc-rs/apprtc | P2P and SFU communication models |
| Videocall.rs | https://videocall.rs | Rust-native browser communication |
| Atm0s | https://github.com/8xFF/atm0s-media-server | Distributed media architecture |
| AlvioRelay | https://github.com/Piyoxz/alviorelay | Lightweight media forwarding |
| LiveKit | https://github.com/livekit/livekit | Mature SFU benchmark reference |
| Jitsi | https://github.com/jitsi/jitsi-videobridge | Media forwarding and scalability reference |
| Signal Calling Service | https://github.com/signalapp/Signal-Calling-Service | Production-oriented calling architecture |
| Coturn | https://github.com/coturn/coturn | TURN interoperability reference |

Treat these references as research candidates, not verified claims about their current capabilities.

Verify:

- Repository availability.
- Current release status.
- Latest relevant commit.
- License.
- Maintenance activity.
- Supported features.
- Architectural maturity.
- Known issues.
- Security history.
- Build requirements.
- Runtime dependencies.
- Browser compatibility.
- Test coverage.
- Deployment complexity.

Inspect actual source code where permitted.

Do not rely exclusively on README marketing claims.

Record the exact commit SHA or release tag examined.

Never execute untrusted repository scripts without inspection.

Do not automatically incorporate third-party source code into the project.

---

# 06. RESEARCH DELIVERABLES

Create:

```text
docs/research/
├── README.md
├── methodology.md
├── competitive-landscape.md
├── feature-matrix.md
├── technology-evaluation.md
├── license-analysis.md
├── dependency-risk-analysis.md
├── innovation-opportunities.md
├── research-conclusions.md
└── projects/
    ├── huddle.md
    ├── str0m.md
    ├── webrtc-rs.md
    ├── webrtc-rs-sfu.md
    ├── apprtc.md
    ├── videocall-rs.md
    ├── atm0s.md
    ├── alviorelay.md
    ├── livekit.md
    ├── jitsi.md
    └── signal-calling-service.md
```

Each research document must include:

- Project overview.
- Research date.
- Examined version or commit.
- License.
- Architecture.
- Communication protocols.
- Concurrency model.
- Media routing strategy.
- Network recovery strategy.
- Browser integration.
- Operational dependencies.
- Strengths.
- Weaknesses.
- Relevant reusable concepts.
- Adoption risks.
- Verified findings.
- Unverified claims.
- References.

Produce a final recommendation identifying which concepts should be adopted, adapted, rejected or investigated further.

Do not assume that a competitor is technically superior merely because it uses Rust.

---

# 07. INNOVATION AND PRODUCT DIFFERENTIATION

Investigate the following differentiation opportunities:

- Standalone executable deployment.
- Embedded web interface.
- Minimal memory footprint.
- Low CPU overhead.
- Efficient packet forwarding.
- Audio-first network degradation.
- Intelligent media subscription.
- Adaptive bandwidth management.
- Hybrid P2P and SFU communication.
- Fast reconnection.
- Built-in network diagnostics.
- Optional embedded TURN.
- Resource-aware room management.
- Local-first operation.
- Offline LAN communication.
- Persian and English localization.
- Self-hosted developer SDKs.
- Optional AI-powered classroom features.
- Transparent and reproducible performance benchmarks.

Do not label any feature as innovative until competitive research establishes meaningful differentiation.

Do not claim that the platform is the first, fastest or most efficient Rust RTC platform without evidence.

---

# 08. STANDALONE RUNTIME REQUIREMENTS

The preferred production distribution is a single executable per supported operating system and architecture.

Target experience:

```bash
./rtc-server
```

On first startup, the server should:

1. Initialize required application directories.
2. Generate safe default configuration.
3. Initialize embedded storage.
4. Initialize logging.
5. Start the HTTP server.
6. Start signaling.
7. Start the media engine.
8. Serve embedded frontend assets.
9. Initialize diagnostics.
10. Display the local application URL.

The standalone core must not require installation of:

- Node.js
- Python
- PHP
- Java
- Redis
- PostgreSQL
- Nginx
- Apache
- Docker
- External RTC engines
- External cloud services

Use embedded SQLite where persistent storage is necessary.

Use Rustls or another justified TLS implementation.

Embed production frontend assets into the executable.

Distinguish clearly between:

- Build-time dependencies.
- Runtime dependencies.
- Optional operational integrations.
- Operating system requirements.
- Network infrastructure requirements.

A zero-external-service runtime does not imply zero operating system or networking requirements.

Public internet deployment may require trusted TLS certificates, firewall configuration, public connectivity and TURN infrastructure.

Do not hide these requirements.

---

# 09. DEPLOYMENT PROFILES

Support three explicit deployment profiles.

## Profile A: Local

Purpose:

- Development.
- Automated testing.
- Single-machine demonstrations.

Requirements:

- Loopback binding by default.
- Browser access through localhost.
- No external services.
- Embedded storage.
- Embedded frontend.
- Safe development authentication.
- Local audio and video communication.

## Profile B: LAN

Purpose:

- Multiple devices connected to the same network.
- Internal organizational communication.
- Offline local classrooms.

Requirements:

- Configurable network interface binding.
- Local network media connectivity.
- Trusted HTTPS configuration.
- Mobile browser compatibility.
- Explicit access controls.
- No mandatory internet connectivity.

## Profile C: Public Internet

Purpose:

- Commercial deployments.
- Remote users.
- Multi-network communication.

Requirements:

- Trusted TLS.
- Public or correctly advertised media addresses.
- Configurable UDP ports.
- NAT traversal.
- TURN relay support.
- Production authentication.
- Rate limiting.
- Monitoring.
- Network diagnostics.

Document and test each profile separately.

---

# 10. SYSTEM ARCHITECTURE

Design the platform around the following logical layers:

```mermaid
flowchart TD
    WEB[Browser Application]
    SDK[Developer SDKs]
    API[Application API]
    AUTH[Authentication and Permissions]
    ROOM[Room and Session Management]
    SIGNAL[Signaling Engine]
    ROUTER[Communication Mode Controller]
    P2P[P2P Negotiation]
    SFU[Rust SFU Engine]
    NET[ICE STUN TURN Transport]
    STORE[Embedded Storage]
    OBS[Observability]

    WEB --> API
    SDK --> API
    API --> AUTH
    API --> ROOM
    ROOM --> SIGNAL
    SIGNAL --> ROUTER
    ROUTER --> P2P
    ROUTER --> SFU
    P2P --> NET
    SFU --> NET
    ROOM --> STORE
    SFU --> OBS
    SIGNAL --> OBS
```

The diagram is a conceptual target.

Update architectural diagrams to reflect actual implementation.

Keep the following concerns isolated:

- Control plane.
- Media plane.
- Application logic.
- Storage.
- Authentication.
- Observability.
- Frontend.
- External integrations.

Never perform database queries in the critical media forwarding path.

Do not introduce distributed infrastructure before the standalone architecture is validated.

---

# 11. TECHNOLOGY SELECTION

Evaluate and select technologies based on research and working prototypes.

## Application Layer

Candidates:

- Tokio
- Axum
- Tower
- Serde
- Tracing
- Clap
- SQLx
- Rustls

## Media Layer

Candidates:

- str0m
- webrtc-rs
- webrtc-rs SFU components
- RTP and RTCP libraries
- ICE and STUN libraries
- TURN implementations

## Frontend

Evaluate:

- TypeScript with minimal browser tooling.
- React.
- Svelte.
- Leptos.
- Dioxus.
- Rust WASM where justified.

## Persistence

- SQLite as default.
- Optional PostgreSQL adapter.
- Local filesystem storage.
- Optional S3-compatible storage.

## Observability

- Tracing.
- Prometheus-compatible metrics.
- Built-in diagnostics.
- Optional external monitoring.

Do not select technologies based on popularity alone.

Create small executable prototypes to validate critical assumptions.

---

# 12. MEDIA ENGINE SELECTION EXPERIMENT

Before committing to a media library, create isolated experiments.

```text
experiments/
├── str0m-prototype/
├── webrtc-rs-prototype/
├── sfu-forwarding-prototype/
├── browser-interoperability/
└── results/
```

Compare candidate libraries using equivalent scenarios:

- Browser connection establishment.
- Bidirectional audio.
- Bidirectional video.
- Three-participant forwarding.
- ICE negotiation.
- DTLS-SRTP.
- RTP and RTCP handling.
- Resource cleanup.
- CPU usage.
- Memory usage.
- API complexity.
- Browser compatibility.
- Required dependencies.
- Build portability.

Evaluate Sans-I/O architecture versus runtime-integrated alternatives.

Document the trade-offs.

Select the primary foundation only after a successful real-browser interoperability experiment.

Do not maintain two production media engines unless justified.

Experimental implementations may be archived after the decision.

Create an accepted ADR containing the evidence supporting the selected foundation.

---

# 13. HYBRID COMMUNICATION ARCHITECTURE

Design three communication modes:

```text
sfu
p2p
auto
```

## SFU Mode

- All published media is routed through the Rust media server.
- Supports multi-participant communication.
- Supports centralized media permissions.
- Supports recording integrations.
- Provides the baseline architecture.

## P2P Mode

- Direct browser-to-browser communication.
- Intended primarily for two participants.
- Uses server-assisted signaling.
- Uses TURN relay when required.
- Avoids unnecessary SFU forwarding when possible.

## Automatic Mode

Select communication topology based on:

- Participant count.
- Room policy.
- Recording requirements.
- Network conditions.
- Privacy requirements.
- Moderation requirements.
- Available media resources.

Do not implement automatic topology migration until the independent SFU and P2P modes are stable.

Evaluate make-before-break migration where supported.

Design for:

- P2P to SFU transition.
- SFU to P2P transition.
- Connection recovery.
- Track continuity.
- Audio continuity.
- Failure rollback.
- Duplicate media prevention.

Do not claim seamless migration until tested.

Allow administrators to disable P2P.

Document IP exposure and privacy implications of direct peer connections.

Rooms requiring centralized recording or server-enforced media moderation may require SFU mode.

---

# 14. INDEPENDENT RUST SFU

Implement an independent Selective Forwarding Unit using the selected Rust protocol foundation.

Required capabilities:

- WebRTC connections.
- Audio publication.
- Video publication.
- Screen sharing.
- Dynamic track subscription.
- Multi-participant rooms.
- RTP forwarding.
- RTCP feedback.
- ICE negotiation.
- DTLS-SRTP.
- SDP negotiation.
- Participant lifecycle.
- Room isolation.
- Track lifecycle.
- Resource cleanup.
- Permission-aware forwarding.

Prefer packet forwarding without unnecessary decoding or encoding.

Correctly handle:

- SSRC mapping.
- RTP sequence numbers.
- RTP timestamps.
- Track identity.
- Payload type negotiation.
- Header extension negotiation.
- Keyframe requests.
- RTCP feedback routing.
- Renegotiation.
- Subscriber joins and leaves.
- Stream replacement.

Use standards-compliant implementations.

Do not assume that forwarding RTP packets alone constitutes a production-ready SFU.

---

# 15. MEDIA QUALITY AND NETWORK RESILIENCE

Prioritize unstable and low-bandwidth networks.

Implement incrementally:

- Adaptive video quality.
- Selective subscription.
- Simulcast.
- SVC where justified.
- Active speaker detection.
- Bandwidth estimation.
- Congestion control.
- Packet loss recovery.
- NACK handling.
- PLI handling.
- Keyframe management.
- Audio prioritization.
- Network quality indicators.
- ICE restart.
- Automatic reconnection.
- Bounded buffering.
- Overload protection.

Define network quality profiles:

```text
excellent
good
moderate
poor
critical
disconnected
```

These classifications must be based on documented measurements rather than arbitrary labels.

Evaluate:

- Round-trip time.
- Packet loss.
- Jitter.
- Available bitrate.
- Media frame delivery.
- Connection state.

Develop an audio-first degradation policy.

Under constrained network conditions:

1. Reduce unnecessary subscriptions.
2. Reduce video quality where supported.
3. Suspend nonessential video if necessary.
4. Preserve audio communication where possible.
5. Attempt controlled recovery when conditions improve.

Use hysteresis and appropriate timing to prevent constant quality oscillation.

Do not promise uninterrupted communication under arbitrary network failure.

---

# 16. LOW-RESOURCE PERFORMANCE ARCHITECTURE

The platform should target efficient operation on modest servers.

Investigate:

- Allocation-efficient packet handling.
- Buffer reuse.
- Reference-counted packet storage.
- Bounded queues.
- Efficient packet fan-out.
- Per-room task isolation.
- Reduced lock contention.
- Efficient timers.
- CPU-aware scheduling.
- Resource accounting.
- Admission control.
- Graceful overload behavior.

Avoid:

- Unbounded channels.
- Uncontrolled task spawning.
- Blocking operations inside async media paths.
- Excessive packet cloning.
- Global locks in packet forwarding.
- Unnecessary serialization.
- Unnecessary transcoding.
- Premature unsafe optimization.

Profile before optimizing.

Any unsafe code must include:

- Documented safety invariants.
- Justification.
- Focused tests.
- Review requirements.

---

# 17. SIGNALING PROTOCOL

Implement a versioned signaling protocol over WebSocket.

Required operations:

- Authenticate.
- Join room.
- Leave room.
- Publish track.
- Unpublish track.
- Subscribe to track.
- Unsubscribe from track.
- SDP offer.
- SDP answer.
- ICE candidate.
- Participant joined.
- Participant left.
- Track added.
- Track removed.
- Permission updated.
- Network state updated.
- Connection recovery.
- Ping and pong.
- Structured error.

Define:

- Message envelope.
- Protocol version.
- Request identifier.
- Event identifier.
- Error codes.
- State transitions.
- Idempotency behavior.
- Reconnection semantics.
- Message ordering assumptions.
- Maximum payload size.
- Rate limits.
- Compatibility policy.

Generate machine-readable schemas.

Maintain signaling documentation and examples.

Never expose unrestricted internal server state to clients.

---

# 18. ROOM AND SESSION MANAGEMENT

Support:

- Public rooms.
- Private rooms.
- Temporary rooms.
- Persistent room metadata.
- Room passwords where appropriate.
- Invitation links.
- Access tokens.
- Waiting rooms.
- Room expiration.
- Room locking.
- Participant removal.
- Participant identity.
- Room capacity limits.
- Track limits.
- Permission management.
- Automatic cleanup.

Suggested roles:

- Owner.
- Administrator.
- Moderator.
- Presenter.
- Participant.
- Guest.
- Observer.

Use explicit capabilities rather than relying only on role names.

Separate room metadata from real-time media state.

Define and test room and participant state machines.

---

# 19. WEB APPLICATION

Build a professional browser-native communication interface.

No browser plugin or desktop installation should be required.

Target:

- Chrome.
- Edge.
- Firefox.
- Safari.
- Android Chrome.
- iOS Safari.

Required interface:

- Home page.
- Create room.
- Join room.
- Invitation link.
- Device preview.
- Camera selection.
- Microphone selection.
- Camera toggle.
- Microphone toggle.
- Screen sharing.
- Participant grid.
- Active speaker view.
- Participant list.
- Chat.
- Raise hand.
- Connection quality indicator.
- Moderator controls.
- Reconnection feedback.
- Leave room.
- Useful error messages.

Design requirements:

- Responsive.
- Minimal.
- Modern.
- Accessible.
- Keyboard navigable.
- Light and dark themes.
- Persian and English.
- RTL and LTR.
- Mobile-friendly.
- Embedded production assets.
- No unnecessary external CDN dependencies.

Support PWA installation where appropriate.

Evaluate browser restrictions for screen sharing, background execution and audio autoplay.

Document unsupported features instead of presenting broken controls.

---

# 20. LOCAL-FIRST DEVELOPMENT EXPERIENCE

A developer must be able to test actual communication without purchasing a server.

Provide:

- Single-command local startup.
- Two-browser test instructions.
- Multiple browser-context tests.
- Synthetic camera and microphone fixtures.
- Local room creation.
- Real audio and video tests.
- LAN testing instructions.
- Local HTTPS guidance.
- Network diagnostics.

Example target workflow:

```bash
cargo run --release --bin rtc-server
```

Open:

```text
http://localhost:8080
```

Create a room.

Join using a second browser context.

Verify real bidirectional media.

The initial SFU test must verify that media is actually routed through the Rust server.

Do not accept a P2P demonstration as proof of SFU implementation.

---

# 21. NAT TRAVERSAL AND TURN

Support standards-compliant:

- ICE.
- STUN.
- TURN.
- UDP media transport.
- TCP/TLS relay fallback where applicable.
- Configurable advertised addresses.
- Public IP configuration.
- NAT traversal.
- Firewall compatibility.

Initially support external TURN servers through configuration.

Use Coturn as an interoperability reference.

Investigate an optional embedded Rust TURN component.

Embedded TURN must not be accepted until:

- Protocol interoperability is demonstrated.
- Authentication is implemented.
- Relay abuse is prevented.
- Allocation limits exist.
- Bandwidth limits exist.
- Resource cleanup is verified.
- Security risks are documented.

Never expose an unauthenticated public TURN relay.

Do not compromise security merely to achieve a single executable.

---

# 22. API-FIRST PLATFORM

Expose a versioned REST API.

Suggested initial endpoints:

```text
GET    /health
GET    /ready
GET    /version

POST   /api/v1/rooms
GET    /api/v1/rooms
GET    /api/v1/rooms/{id}
PATCH  /api/v1/rooms/{id}
DELETE /api/v1/rooms/{id}

GET    /api/v1/rooms/{id}/participants
DELETE /api/v1/rooms/{id}/participants/{participant_id}

POST   /api/v1/tokens
GET    /api/v1/stats

POST   /api/v1/rooms/{id}/recordings
GET    /api/v1/rooms/{id}/recordings

WS     /ws/v1/signaling
GET    /metrics
```

Implement:

- OpenAPI specification.
- Authentication.
- Authorization.
- Structured errors.
- Input validation.
- Pagination.
- API versioning.
- Request correlation.
- Rate limiting.
- Signed webhooks.
- Idempotency where necessary.

Keep internal media APIs separate from public integration APIs.

---

# 23. DEVELOPER SDKs

Design SDKs for:

- JavaScript / TypeScript.
- Rust.
- PHP.

Prioritize JavaScript for browser communication.

Rust and PHP SDKs may initially focus on server-side integration and room management.

PHP integration should support Laravel and other PHP frameworks without requiring framework-specific coupling.

Example target JavaScript interface:

```typescript
const client = new RTCClient({
  serverUrl: "https://rtc.example.com"
});

const room = await client.join({
  token: accessToken
});

await room.enableCamera();
await room.enableMicrophone();

room.on("participantJoined", participant => {
  console.log(participant);
});
```

Example target PHP interface:

```php
$rtc = new RTCClient(
    serverUrl: $serverUrl,
    apiKey: $apiKey,
    apiSecret: $apiSecret
);

$room = $rtc->rooms()->create([
    'name' => 'Online Classroom',
    'maxParticipants' => 30,
    'mode' => 'sfu'
]);

$token = $rtc->tokens()->create([
    'roomId' => $room->id,
    'identity' => 'teacher-1',
    'role' => 'presenter'
]);
```

These are design examples, not existing APIs.

Provide integration examples and compatibility tests.

---

# 24. CLASSROOM APPLICATION MODULE

Implement educational functionality only after the core communication engine is stable.

Support:

- Teacher and student roles.
- Scheduled classes.
- Classroom management.
- Attendance tracking.
- Hand-raising queue.
- Whiteboard.
- PDF presentation.
- File sharing.
- Polls.
- Classroom chat.
- Participant permissions.
- Session recording.
- Playback.
- Reports.

The classroom module must consume public communication interfaces.

Do not couple educational logic to RTP forwarding or transport internals.

Keep business modules independently extensible.

---

# 25. RECORDING SUBSYSTEM

Recording must be optional and isolated.

Evaluate:

- Individual track recording.
- Audio-only recording.
- Room recording.
- Composite recording.
- Local filesystem storage.
- S3-compatible storage.
- Recording metadata.
- Retention policies.

Investigate native Rust media container libraries.

Use FFmpeg or GStreamer integrations only when justified.

The default RTC server must remain operational without recording dependencies.

Do not promise composite recording without validating encoding and synchronization requirements.

Require explicit recording permissions and visible recording indicators.

---

# 26. SECURITY ENGINEERING

Create a formal threat model before public deployment.

Cover:

- Unauthorized room access.
- Participant impersonation.
- Token theft.
- Malicious signaling.
- RTP flooding.
- Denial of service.
- Resource exhaustion.
- Cross-room data leakage.
- TURN abuse.
- Recording privacy.
- Dependency vulnerabilities.
- Administrative privilege escalation.
- Malicious file uploads.

Implement:

- TLS.
- DTLS-SRTP.
- Short-lived scoped access tokens.
- Secure administrative authentication.
- Role and capability checks.
- Rate limiting.
- Input validation.
- WebSocket origin validation.
- CORS policy.
- Content Security Policy.
- Bounded resource usage.
- Secret redaction.
- Secure configuration.
- Audit logging where appropriate.
- Dependency scanning.

Do not implement custom cryptography.

Clearly distinguish transport encryption from true end-to-end encryption.

Do not advertise E2EE until an appropriate mechanism is implemented and validated.

Default development mode must bind to loopback.

Production mode must not silently enable insecure development settings.

---

# 27. REPOSITORY ARCHITECTURE

Use a Cargo workspace.

Begin with a small number of cohesive crates.

Expand only when module boundaries become justified.

Target repository structure:

```text
rtc-platform/
├── Cargo.toml
├── Cargo.lock
├── rust-toolchain.toml
├── rustfmt.toml
├── clippy.toml
├── deny.toml
├── README.md
├── AGENTS.md
├── CONTRIBUTING.md
├── SECURITY.md
├── CHANGELOG.md
├── LICENSE
│
├── apps/
│   ├── server/
│   └── web/
│
├── crates/
│   ├── rtc-core/
│   ├── rtc-config/
│   ├── rtc-protocol/
│   ├── rtc-signaling/
│   ├── rtc-media/
│   ├── rtc-sfu/
│   ├── rtc-transport/
│   ├── rtc-room/
│   ├── rtc-auth/
│   ├── rtc-api/
│   ├── rtc-storage/
│   ├── rtc-recording/
│   └── rtc-observability/
│
├── modules/
│   ├── meetings/
│   ├── classroom/
│   └── webinars/
│
├── sdk/
│   ├── javascript/
│   ├── rust/
│   └── php/
│
├── experiments/
├── benchmarks/
├── tests/
├── examples/
├── scripts/
├── configs/
├── migrations/
├── docs/
└── .github/workflows/
```

Do not create empty crates or placeholder modules merely to match this structure.

Maintain explicit dependency boundaries.

Prevent circular dependencies.

Use dependency inversion only where justified.

---

# 28. DOCUMENTATION ARCHITECTURE

Documentation is a mandatory engineering deliverable.

Use professional English for primary technical documentation.

Provide Persian quick-start and user documentation.

Maintain:

```text
docs/
├── index.md
├── product/
│   ├── vision.md
│   ├── requirements.md
│   ├── scope.md
│   └── acceptance-criteria.md
├── research/
├── adr/
├── architecture/
│   ├── overview.md
│   ├── system-context.md
│   ├── container-diagram.md
│   ├── component-diagram.md
│   ├── media-flow.md
│   ├── signaling-flow.md
│   ├── concurrency-model.md
│   ├── hybrid-topology.md
│   ├── room-lifecycle.md
│   └── scaling-strategy.md
├── protocols/
│   ├── signaling.md
│   ├── webrtc.md
│   ├── rtp-rtcp.md
│   ├── ice-turn.md
│   └── error-codes.md
├── api/
├── sdk/
├── development/
├── deployment/
├── operations/
├── security/
├── testing/
├── benchmarks/
├── user-guide/
└── roadmap/
```

Use Mermaid for:

- C4 diagrams.
- Component diagrams.
- Sequence diagrams.
- Media forwarding.
- SDP negotiation.
- ICE negotiation.
- Room lifecycle.
- Topology migration.
- Deployment architecture.

Documentation must describe actual behavior.

Clearly mark proposed architecture and planned features.

Avoid duplicating the same information across multiple files.

Maintain a navigable documentation index.

---

# 29. ARCHITECTURE DECISION RECORDS

ADRs are mandatory.

Store them under:

```text
docs/adr/
```

Maintain:

```text
README.md
template.md
```

Initial ADR topics:

```text
0001-rust-first-platform.md
0002-competitive-research-conclusions.md
0003-webrtc-library-selection.md
0004-sfu-architecture.md
0005-concurrency-model.md
0006-hybrid-p2p-sfu.md
0007-signaling-protocol.md
0008-single-binary-distribution.md
0009-embedded-storage.md
0010-frontend-selection.md
0011-nat-traversal.md
0012-embedded-turn-evaluation.md
0013-authentication-model.md
0014-security-boundaries.md
0015-low-bandwidth-strategy.md
0016-congestion-control.md
0017-recording-architecture.md
0018-api-versioning.md
0019-sdk-architecture.md
0020-observability.md
0021-testing-strategy.md
0022-benchmark-methodology.md
0023-dependency-licensing.md
0024-horizontal-scaling.md
```

Create ADRs when decisions become relevant.

Do not pre-accept unvalidated architectural decisions.

## ADR Template

```markdown
# ADR-NNNN: Decision Title

## Status
Proposed | Accepted | Deprecated | Superseded

## Date
YYYY-MM-DD

## Context

## Problem Statement

## Decision Drivers

## Constraints

## Considered Options

## Research Evidence

## Experimental Results

## Decision

## Rationale

## Positive Consequences

## Negative Consequences

## Security Implications

## Performance Implications

## Operational Implications

## Risks

## Validation Criteria

## Rollback Strategy

## Related ADRs

## References
```

Never silently rewrite historical decisions.

Supersede outdated ADRs using new records.

---

# 30. ENGINEERING MEMORY AND AGENT CONTINUITY

Create an AGENTS.md file.

It must explain:

- Project mission.
- Architecture.
- Repository structure.
- Build commands.
- Test commands.
- Coding standards.
- Security rules.
- Documentation requirements.
- ADR workflow.
- Current implementation status.
- Prohibited shortcuts.
- Agent handoff procedures.

Maintain:

```text
docs/roadmap/
├── roadmap.md
├── progress.md
├── current-state.md
├── backlog.md
├── technical-debt.md
├── known-limitations.md
├── risk-register.md
├── decision-log.md
└── handoff.md
```

Every future agent must be able to resume development without relying on previous chat history.

The handoff document must include:

- Current working features.
- Current branch and relevant commits.
- Last successful build.
- Last executed tests.
- Failed tests.
- Active technical risks.
- Pending architectural decisions.
- Next prioritized task.
- Reproduction instructions.

Update these files at meaningful implementation milestones.

Do not generate repetitive progress documentation after every trivial edit.

---

# 31. TESTING STRATEGY

Implement:

- Unit tests.
- Integration tests.
- Protocol conformance tests.
- Browser end-to-end tests.
- Network impairment tests.
- Security tests.
- Reliability tests.
- Load tests.
- Regression tests.

Use synthetic media for automated tests.

Use real devices for manual interoperability validation.

Required browser scenarios:

- Two independent browser sessions.
- Bidirectional audio.
- Bidirectional video.
- Three or more participants.
- Dynamic publication.
- Dynamic subscription.
- Camera switching.
- Microphone switching.
- Screen sharing.
- Participant removal.
- Reconnection.
- Room cleanup.
- Permission changes.

Verify actual media delivery using WebRTC statistics and media assertions.

A connected signaling socket is not proof of successful audio or video communication.

A displayed video element is not proof of successful media forwarding.

---

# 32. NETWORK IMPAIRMENT LABORATORY

Create reproducible network simulation scenarios.

Evaluate:

| Scenario | Example Conditions |
|---|---|
| Baseline | Stable LAN |
| Moderate latency | 100 ms RTT |
| High latency | 300 ms RTT |
| Mild packet loss | 1% |
| Moderate packet loss | 3% |
| Severe packet loss | 10% |
| Variable jitter | Controlled variation |
| Restricted bandwidth | Multiple configured limits |
| Temporary interruption | Controlled disconnect |
| UDP blocked | TURN fallback |
| Network change | Wi-Fi to alternative connection where testable |

These are experimental scenarios, not guaranteed service levels.

Use Linux tc/netem or equivalent controlled tooling where available.

Document host and network requirements.

Measure:

- Audio continuity.
- Video continuity.
- Recovery time.
- Connection failure rate.
- Bitrate adaptation.
- Packet loss.
- Jitter.
- Freeze duration.
- User-visible errors.

Record actual outcomes.

---

# 33. BENCHMARK FRAMEWORK

Build reproducible benchmarking tools.

Target scenarios:

- 2 participants.
- 5 participants.
- 10 participants.
- 25 participants.
- 50 participants.
- 100 participants.
- 250 participants.
- 500 participants.

These are progressively evaluated scenarios, not capacity promises.

Test:

- One publisher and many subscribers.
- Multiple publishers.
- Audio-only rooms.
- Full video rooms.
- Screen sharing.
- Multiple simultaneous rooms.
- Participant churn.
- Long-running sessions.
- Restricted bandwidth.
- Server overload.

Measure:

- CPU usage.
- Memory usage.
- Memory per participant.
- Ingress throughput.
- Egress throughput.
- Packet forwarding latency.
- Connection establishment time.
- Reconnection time.
- P50/P95/P99 latency.
- Dropped packets.
- Failed connections.
- Resource cleanup.

Where practical, compare with:

- LiveKit.
- WebRTC.rs SFU.
- Huddle.
- Other relevant available implementations.

Use equivalent:

- Hardware.
- Codec.
- Resolution.
- Bitrate.
- Participant count.
- Subscription pattern.
- Network conditions.

Record exact versions and configuration.

Do not compare a lightweight experimental configuration with a fully featured competitor configuration and present the result as equivalent.

Never fabricate performance results.

---

# 34. PERFORMANCE REGRESSION POLICY

Create benchmark baselines after the first stable media implementation.

Define measurable regression thresholds based on observed baseline variability.

Track:

- CPU regression.
- Memory regression.
- Connection time regression.
- Forwarding latency regression.
- Packet loss regression.
- Binary size regression.
- Startup time regression.

Do not invent arbitrary performance guarantees before baseline measurement.

Investigate meaningful regressions before accepting changes.

Document justified trade-offs.

---

# 35. OBSERVABILITY AND DIAGNOSTICS

Provide built-in:

- Structured logging.
- Configurable log levels.
- JSON logging.
- Health endpoints.
- Readiness endpoints.
- Runtime diagnostics.
- Prometheus-compatible metrics.
- Room statistics.
- Participant statistics.
- Media statistics.
- Network statistics.

Expose:

- Active rooms.
- Active participants.
- Published tracks.
- Subscribed tracks.
- Ingress bitrate.
- Egress bitrate.
- Connection failures.
- Reconnection events.
- Packet loss.
- Queue utilization.
- Resource exhaustion events.

Provide a lightweight administrative diagnostics interface.

External Grafana or Prometheus deployments must remain optional.

Avoid exposing sensitive identifiers and high-cardinality metrics.

---

# 36. CLI AND CONFIGURATION

Provide a unified CLI.

Target commands:

```bash
rtc-server
rtc-server start
rtc-server init
rtc-server version
rtc-server doctor
rtc-server config validate
rtc-server room list
rtc-server room create
rtc-server token create
rtc-server stats
```

The doctor command should validate:

- Configuration.
- Port availability.
- Storage permissions.
- Network interfaces.
- TLS configuration.
- Advertised media addresses.
- UDP connectivity.
- TURN configuration.
- Required operating system capabilities.

Support configuration through:

- TOML.
- Environment variables.
- CLI arguments.

Document precedence.

Generate safe defaults.

Provide development, LAN and production configuration examples.

---

# 37. RELEASE AND DISTRIBUTION

Target:

- Linux x86_64.
- Linux ARM64.
- Windows x86_64.
- macOS ARM64.
- macOS x86_64 where practical.

Provide:

- Versioned binaries.
- Release checksums.
- Reproducible build instructions.
- Dependency inventory.
- Software Bill of Materials.
- Installation instructions.
- Upgrade instructions.
- Rollback instructions.
- Optional Docker images.
- Optional systemd service files.

Verify each supported release target.

Do not claim support for platforms that have not been built and tested.

Prefer static or minimally dependent distributions where feasible.

Document unavoidable system dependencies.

---

# 38. CODE QUALITY

Enforce idiomatic Rust.

Requirements:

- Strong typing.
- Explicit error handling.
- Clear ownership.
- Small cohesive modules.
- Documented public APIs.
- Bounded resource usage.
- Minimal unsafe code.
- No unnecessary abstractions.
- No hidden global mutable state.
- No secrets in source code.

Avoid unwrap and expect in production paths unless a documented invariant justifies them.

Use:

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo doc --workspace --no-deps
cargo audit
cargo deny check
```

Add feature-specific checks where appropriate.

Configure CI for:

- Formatting.
- Linting.
- Tests.
- Security scanning.
- Documentation.
- Release builds.
- Browser tests.
- Dependency licensing.

---

# 39. INTELLECTUAL PROPERTY AND LICENSE COMPLIANCE

Maintain a dependency inventory.

For each adopted dependency, record:

- Name.
- Version.
- Source.
- License.
- Usage.
- Modification status.
- Attribution obligations.
- Distribution obligations.

Do not copy competitor source code without verifying license compatibility.

Preserve required copyright notices.

Track modifications to third-party code.

Do not assume that open source means unrestricted commercial use.

Do not choose the project's final distribution license without documenting the options and obtaining owner approval.

Maintain:

```text
THIRD_PARTY_NOTICES.md
docs/research/license-analysis.md
```

---

# 40. IMPLEMENTATION ROADMAP

## Phase 0 — Research and Architecture

Deliver:

- Competitive research.
- Requirements.
- Threat model.
- Dependency evaluation.
- Media library prototypes.
- Initial ADRs.
- Minimal workspace.
- Test strategy.
- Measurable acceptance criteria.

Gate:

At least one candidate must demonstrate actual browser interoperability before media foundation selection.

## Phase 1 — Standalone SFU MVP

Deliver:

- Rust executable.
- Embedded web application.
- Room creation.
- WebSocket signaling.
- Real bidirectional audio.
- Real bidirectional video.
- Server-side media forwarding.
- Participant cleanup.
- Local development instructions.

Gate:

Two independent browser sessions must exchange real media through the Rust server.

## Phase 2 — Group Communication

Deliver:

- Multi-participant rooms.
- Dynamic tracks.
- Selective subscriptions.
- Screen sharing.
- Chat.
- Participant grid.
- Basic moderation.

Gate:

A reproducible group call must work with at least three independent browser sessions.

## Phase 3 — Network Resilience

Deliver:

- TURN interoperability.
- Reconnection.
- ICE restart.
- Network statistics.
- Packet loss handling.
- Audio-first degradation.
- Adaptive subscriptions.
- Network impairment tests.

Gate:

Publish actual results from controlled network degradation experiments.

## Phase 4 — Hybrid Communication

Deliver:

- Independent P2P mode.
- Topology selection.
- P2P to SFU migration prototype.
- Failure rollback.
- Privacy and recording policy integration.

Gate:

Do not enable automatic migration by default until transition behavior is validated.

## Phase 5 — Platform APIs

Deliver:

- REST API.
- Authentication.
- Permissions.
- Webhooks.
- JavaScript SDK.
- Rust SDK.
- PHP SDK.
- OpenAPI documentation.

Gate:

An external application must be able to create a room, issue a scoped token and establish communication through documented interfaces.

## Phase 6 — Operational Readiness

Deliver:

- Persistent storage.
- Diagnostics.
- Metrics.
- Security hardening.
- Release binaries.
- Deployment profiles.
- Reliability tests.
- Load tests.

Gate:

Complete a documented production-readiness review.

## Phase 7 — Classroom and Recording

Deliver:

- Classroom module.
- Whiteboard.
- Attendance.
- Presentation.
- Polls.
- Recording.
- Playback.
- Educational reports.

Gate:

Educational features must remain independent of media internals.

## Phase 8 — Scaling and Optimization

Deliver:

- Reproducible benchmarks.
- Bottleneck analysis.
- Performance improvements.
- Resource admission control.
- Multi-node design.
- Horizontal scaling where justified.

Gate:

Any claimed competitive advantage must be supported by measured evidence.

---

# 41. DEFINITION OF DONE

A feature is complete only when:

- Implementation exists.
- Compilation succeeds.
- Relevant automated tests pass.
- Required manual validation is documented.
- Error handling is implemented.
- Security implications are evaluated.
- Documentation is updated.
- Relevant ADRs are updated.
- Known limitations are recorded.
- Reproduction instructions exist.

Never classify scaffolding, mocked behavior or placeholder functionality as completed production functionality.

---

# 42. AGENT EXECUTION RULES

The agent must:

1. Inspect the existing repository before editing.
2. Preserve existing user changes.
3. Read AGENTS.md and relevant ADRs.
4. Maintain a prioritized execution plan.
5. Work in small verifiable increments.
6. Implement tests alongside functionality.
7. Execute actual build and test commands.
8. Inspect errors instead of bypassing them.
9. Update relevant documentation.
10. Record architectural decisions.
11. Maintain handoff information.
12. Avoid duplicate implementations.
13. Avoid unnecessary dependencies.
14. Avoid premature microservices.
15. Avoid speculative optimization.
16. Never fabricate results.
17. Never expose secrets.
18. Never disable security merely to pass tests.
19. Never perform destructive repository operations without approval.
20. Continue independently on reversible engineering decisions.

Ask the owner only when a decision is genuinely blocking, irreversible, legally significant or requires external credentials or spending.

If external repositories or required tools are unavailable, document the blocker and continue with safe independent tasks.

Do not repeatedly ask for approval of ordinary engineering decisions.

Do not assume unlimited execution time or context.

Maintain durable progress information so work can resume in another agent session.

---

# 43. PHASE COMPLETION REPORT

At the end of every phase, produce:

```markdown
# Engineering Phase Report

## Phase

## Objectives

## Implemented Features

## Architecture Decisions

## Research Findings

## Files Created or Modified

## Build Commands Executed

## Tests Executed

## Actual Test Results

## Benchmark Results

## Security Considerations

## Dependency Changes

## Known Limitations

## Technical Debt

## Blockers

## Acceptance Criteria Status

## Next Prioritized Tasks
```

Clearly distinguish:

- Implemented.
- Verified.
- Partially implemented.
- Experimental.
- Planned.
- Blocked.

Do not conceal incomplete functionality.

---

# 44. FINAL PRODUCT ACCEPTANCE

The intended product must eventually demonstrate:

- Independent Rust media engine.
- Standalone runtime.
- Embedded web application.
- Real browser-based audio and video.
- Group communication.
- Secure room access.
- Screen sharing.
- Messaging.
- Network recovery.
- Configurable communication topology.
- Local and LAN operation.
- Public deployment support.
- Developer APIs.
- Documented SDKs.
- Reproducible tests.
- Reproducible benchmarks.
- Complete ADR history.
- Clean technical documentation.
- Cross-platform release artifacts.
- No mandatory external conferencing engine.
- No mandatory external database.
- No mandatory Node.js runtime.
- No mandatory Docker runtime.

Do not mark the platform as production-ready until the implemented release scope passes its documented acceptance criteria.

---

# 45. IMMEDIATE EXECUTION DIRECTIVE

Start now.

First inspect the repository and available development environment.

If the repository is empty, initialize a minimal Rust workspace.

Then execute the following sequence:

1. Create AGENTS.md.
2. Create the documentation index.
3. Create the research methodology.
4. Investigate the referenced competing projects.
5. Record repository versions and licensing.
6. Produce a competitive feature matrix.
7. Identify reusable architectural concepts.
8. Create the initial threat model.
9. Create proposed ADRs.
10. Implement the smallest viable media-library experiments.
11. Establish real browser interoperability.
12. Select the media foundation using experimental evidence.
13. Implement the minimal Rust SFU.
14. Implement a minimal embedded browser interface.
15. Establish real bidirectional audio and video through the server.
16. Verify media forwarding.
17. Execute tests.
18. Update ADRs and documentation.
19. Record actual results.
20. Continue to the next validated milestone.

Do not stop after creating a project scaffold.

Do not stop after generating documentation.

Do not stop after producing an architecture diagram.

Deliver working communication software incrementally.

The first major objective is a real, reproducible, local, browser-based audio and video call routed through an independent Rust SFU.

The long-term objective is a commercially extensible, independently deployable, secure and resource-efficient Rust RTC infrastructure with measurable technical advantages.

**BEGIN ENGINEERING EXECUTION.**