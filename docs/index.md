# Avatar engineering guide

Start with the [project README](../README.md) for a local call or the [latest handoff](roadmap/handoff.md) for measured results, failures and pending tests.

## Deploy and operate

- [Release downloads and setup](deployment/release.md) covers native servers, checksums and the mobile web client.
- [Trusted LAN](deployment/lan.md) covers HTTPS, adapters, ports and two-device checks.
- [Internet and TURN](deployment/internet.md) lists configuration, relay restrictions, diagnostics and rollback.
- [Security boundaries](security/threats.md) describes the trust model for invites, signaling, recording and media.

## Understand the implementation

- [Workspace architecture](architecture/overview.md) maps the Rust crates, Vue client and media paths.
- [Signaling v1](protocols/signaling.md) covers rooms, migration, feedback, resume and consent. See the [client schema](protocols/client.schema.json).
- [Decision log](adr/README.md) contains accepted records and their successors. Recent changes cover [classroom subscriptions](adr/0024-selective-subscriptions.md), [direct audio bitrate](adr/0026-direct-audio-repair.md), [redundant speech and playout](adr/0027-direct-redundancy.md) and [release packaging](adr/0028-release-packaging.md).
- [Research](research/README.md) and [findings](research/research-conclusions.md) record the original evaluation. Review [third-party notices](../THIRD_PARTY_NOTICES.md) and [web licenses](web-licenses.txt).

## Verify and plan

- [Network lab](testing/network.md) describes synthetic loss, delay, bottlenecks, recovery and room-size checks.
- [Field reports](testing/field.md) explains two-device measurements and the offline comparator.
- [Handover](testing/handover.md) separates local relay checks from physical Wi-Fi and cellular trials.
- [Roadmap](roadmap/roadmap.md) lists the next verification gates. See the [0.10.1 speech trial](roadmap/phase12.md), [0.10.0 bottleneck trial](roadmap/phase11.md), [0.9 evaluation](roadmap/phase10.md) and [0.8 physical trials](roadmap/phase9.md) for historical context.
