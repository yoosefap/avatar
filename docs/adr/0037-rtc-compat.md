# 0037 · RustCrypto compatibility for rtc-dtls

Accepted for the 0.20 pilot.

## Context

After enabling the optional adapter, the workspace audit reported RUSTSEC-2026-0387. The pinned rtc-dtls and rtc-shared crates requested RustCrypto curve packages from the 0.13 series, pulling crypto-bigint 0.5.5 into the lockfiles.

## Decision

Use private [compatibility packages](../../compat/rtc-curve.rs) in both workspaces. They expose only the API surface used by the pinned consumers and forward to RustCrypto p256 and p384 0.14. Generation uses the library OS-backed generator. Encoding, validation and shared secret derivation remain library operations. Keep the existing X25519 adapter and the upstream DTLS implementation. Audit both lockfiles without ignoring the advisory.

## Verification and removal

Run the workspace tests for both compatibility packages, the feature tests and the browser probes. The package tests check public key round trips, matching library outputs and rejection of empty point encodings. These tests do not establish which curve a browser selected. Both lockfiles resolve crypto-bigint 0.7.12. Remove the two path patches when the upstream dependencies support the updated packages directly and re-run all gates.
