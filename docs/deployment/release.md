# Avatar release guide

## Choose a download

Download one server archive matching the **host** computer. Each server includes its own browser client and the offline report comparator. No Node installation or separate web bundle is needed to run it.

| Host | x64 | ARM64 |
| --- | --- | --- |
| Windows | windows-x64.zip | windows-arm64.zip |
| Linux | linux-x64.tar.gz | linux-arm64.tar.gz |
| macOS | macos-x64.tar.gz for Intel | macos-arm64.tar.gz for Apple silicon |

Use a recent OS. The Linux packages target Ubuntu 24.04 with glibc. They are dynamically linked. Older distributions and musl are outside the tested matrix. Windows and macOS binaries are unsigned. The SHA256SUMS file checks file integrity. Confirm the release origin separately.

## Check and launch

From 0.12.0, both native and web packages include the project [Apache license](../../LICENSE). Keep the dependency notices with redistributed artifacts. The feature set in a published archive follows its tag.

Download the release checksums and verify the checksum of your selected archive. On Windows run `Get-FileHash .\archive.zip -Algorithm SHA256` with the actual archive name. On Linux use `sha256sum`, and on macOS use `shasum -a 256`. Compare with the corresponding entry in SHA256SUMS.

Extract the folder first. Run `.\avatar-server.exe` on Windows or `./avatar-server` on Linux and macOS. Leave the terminal open. Open http://localhost:8080 on the same host and allow camera and microphone access. Use an invitation in a second browser profile for local testing. Stop with Ctrl+C. The offline comparator accepts two JSON reports as arguments.

## Phones, tablets and other clients

Use a reachable HTTPS deployment for iPhone, iPad, Android, ChromeOS or a second computer. Open the private invite in a WebRTC browser. Add the site to the home screen where supported. The installed shortcut opens the lobby without retaining any invite capability. An Internet connection to the server is required. Keep the tab visible. Device and screen-sharing support varies. This release distributes a mobile web client. Native Android and iOS installers are outside this build.

The web ZIP contains the exact client for same-origin deployments. Serve its web directory at the origin root with correct MIME types. Route /api/ and /ws/ to the matching Avatar server, preserving the original Host and Origin and enabling WebSocket upgrades. Keep HTTPS, room creation controls and media routing configured. Opening the HTML directly or serving it without the backend will not enable calls.

## Upgrading to 0.13.0

Drain active rooms before replacing the server. Keep a copy of the previous binary and its matching web assets for rollback. The packaged server now uses WebRTC 0.20 by default. If you serve the optional web ZIP separately, update both together. Verify UDP reachability, TURN and media recovery before admitting participants. Meetings allow up to 12 seats and classes up to 48. These are admission ceilings. The two-hour shared-host test with two 40-seat classes recorded video interruptions and audio queue loss.

## Pilot boundaries

Use trusted participants. A local address on one device cannot reach another device's loopback service. Before deploying beyond loopback, read the matching release's README, docs/deployment/internet.md and docs/security/threats.md in the repository. Use a valid TLS chain, restricted UDP access and private credentials. Treat invitations, local recordings and diagnostics as sensitive.

In a direct call with spare bandwidth and frequent loss, select **Protect direct audio from packet loss** before creating the room. It can increase data usage. Keep it off on bandwidth-starved links. The option only affects direct media between supporting peers.
