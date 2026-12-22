# 0028 · Native server archives and shared WebRTC client

Accepted for controlled releases, 2026-12-22.

A self-hosted operator needs an executable matching the server CPU and OS. Participants need the matching browser application and HTTPS access. Deliver one embedded Vue build per native archive, plus a separate web bundle for same-origin hosting. Use a manifest with a fixed lobby URL and no invite fragment. Avoid mobile wrappers that would introduce new signing, capture and permission requirements.

Use a [tag workflow](../../.github/workflows/release.yml) on native runners for Windows, Linux and macOS, each on x64 and ARM64. Each build starts the staged executable on loopback and checks version and static asset bytes. Upload archives only, including notices, the [quick start](../deployment/release.md) and offline comparator. Require a successful Check push run for the same SHA. Only the final publish job can write releases. It requires all seven archives and creates SHA256SUMS. Checksums describe the artifacts and do not authenticate the publisher.

Keep the Rust workspace and npm versions aligned. Push the branch, then a matching vMAJOR.MINOR.PATCH tag at the same commit. A tag dispatch can retry publication after a failed check has been repaired and rerun at that commit. For source changes use a new version. Retain the previous verified release for rollback. Recheck signing and the supported runner list before expanding distribution.

Verify browser media separately from server startup. A successful package check cannot prove physical device performance, TURN reachability, mobile background behavior or compatibility with every OS version.
