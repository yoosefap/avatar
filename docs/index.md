# Avatar documentation

[README](../README.md) · [Download](https://github.com/yoosefap/avatar/releases/latest) · [Current measurements](roadmap/handoff.md) · [Roadmap](roadmap/roadmap.md)

## Choose a learning path

| Reader | Start here | Continue with | Check your result |
| --- | --- | --- | --- |
| Participant | [Make your first call](tutorials/first-call.md) | [Diagnose sound or video](tutorials/troubleshooting.md) | [Compare two devices](testing/field.md) |
| Host or teacher | [Run a classroom](tutorials/classroom.md) | [Share a window](tutorials/classroom.md#present-a-window) | [Practice recording and withdrawal](tutorials/classroom.md#record-a-short-session) |
| Operator | [Choose an archive](deployment/release.md) | [Set up a LAN](deployment/lan.md) or [configure Internet access](deployment/internet.md) | [Verify the deployment](tutorials/operations.md) |
| Developer | [Build, edit and test](tutorials/development.md) | [Walk through the room API](tutorials/room-api.md) | [Run the client](tutorials/room-client.mjs) and [browser suite](../README.md#develop-and-verify) |

## Deployment and operations

Start with [admission limits](deployment/internet.md#admission-limits) for shared school networks. Review the [license](adr/0029-project-license.md), [WebSocket quotas](adr/0030-signaling-admission.md) and [optional simulcast](adr/0031-two-video-layers.md) for the 0.12 source build.

- [Release guide](deployment/release.md) covers native servers, checksums and the web bundle.
- [Trusted LAN](deployment/lan.md) covers HTTPS, adapters, ports and devices on one subnet.
- [Internet and TURN](deployment/internet.md) includes the [environment settings](deployment/internet.md#start-the-server), [monitoring counters](deployment/internet.md#monitor-and-restrict-access) and [restricted Coturn example](../configs/coturn.conf.example).
- [Security boundaries](security/threats.md) explains invitations, host credentials, signaling, recording, relay trust and deployment risks.

## Architecture and interfaces

- [Workspace architecture](architecture/overview.md) maps the Rust crates, Vue client and media paths. [Signaling v1](protocols/signaling.md) specifies room creation, WebSocket messages, migration, resume and consent. See the [client frame schema](protocols/client.schema.json).
- The [decision log](adr/README.md) includes [hybrid meetings](adr/0006-hybrid-p2p-sfu.md), [classroom subscriptions](adr/0024-selective-subscriptions.md), [direct bitrate](adr/0026-direct-audio-repair.md), [redundant speech and playout](adr/0027-direct-redundancy.md) and [release packaging](adr/0028-release-packaging.md). Use the [decision template](adr/template.md) for a new proposal.
- [Original design](../writing-block.md) describes the longer-term scope. Compare it with the [current handoff](roadmap/handoff.md) for implemented behavior and limitations.

## Testing and evidence

| Question | Procedure | Evidence |
| --- | --- | --- |
| Does audio survive deliberate loss? | [Network lab](testing/network.md) | [Speech trials](roadmap/phase13.md#paired-speech-trial) and [synthetic counters](../experiments/results/audio-0.11.0.json) |
| Can two mobile participants use an Internet relay? | [Iran phone trial](testing/handover.md#two-phone-trial-in-iran) | Pending access to two devices and an authorized public relay. |
| Did both people receive media? | [Two-device reports](testing/field.md) | Pair the local reports with the offline comparator and listening notes. |
| Did a phone recover after switching networks? | [Handover](testing/handover.md) | Record actual network transitions, both directions and any gaps. |
| Did the browser interoperate with the Rust endpoint? | [Early experiment](roadmap/local-baseline.md) | [Echo observations](../experiments/results/echo.md) |

[CPU, memory and capacity testing](testing/soak.md) · [Room budgets](adr/0042-classroom-pressure.md)

## Research and history

[Comparative review](research/README.md) · [Methodology](research/methodology.md) · [Matrix and individual project reviews](research/feature-matrix.md) · [Findings](research/research-conclusions.md) · [License analysis](research/license-analysis.md) · [Dependency inventory](../THIRD_PARTY_NOTICES.md) · [Web licenses](web-licenses.txt)

Historical reports describe the builds available at the time. For current setup commands use the [README](../README.md).

| Reports | Focus |
| --- | --- |
| [0.1](roadmap/local-baseline.md) · [0.2](roadmap/phase3.md) · [0.3](roadmap/phase4.md) | Early probes, local SFU and hybrid calls |
| [0.4](roadmap/phase5.md) · [0.5](roadmap/phase6.md) · [0.6](roadmap/phase7.md) | Field validation, TURN and browser client |
| [0.7](roadmap/phase8.md) · [0.8](roadmap/phase9.md) · [0.9](roadmap/phase10.md) | UDP recovery, network changes, packet loss and classroom scaling |
| [0.10.0](roadmap/phase11.md) · [0.10.1](roadmap/phase12.md) · [0.11.0](roadmap/phase13.md) | Audio budgets, speech repair and cross-platform packages |
| [0.12.0](roadmap/handoff.md) | Admission, browser modules, simulcast and [WebRTC migration gates](roadmap/webrtc-020.md) |
| [0.13.0](roadmap/handoff.md) | WebRTC 0.20 by default, subscriber isolation, ICE recovery and [classroom load tests](testing/soak.md#full-classrooms) |
