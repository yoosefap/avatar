# Avatar compatibility patch for webrtc 0.20.0

This directory contains the library source from the crates.io webrtc 0.20.0 package at upstream commit 97081d75d65fa24bf916f2857072f8a78d6168d7. The original archive SHA-256 from the registry lock was 530c3a4621c0a7a6559eae25f34ee7a430e78ecf4a6bfece1fc43a5b71985193. The original LICENSE-APACHE and LICENSE-MIT are included. The published library manifest omits development dependencies, examples and test targets here.

Avatar modifies src/peer_connection/mod.rs and src/peer_connection/driver.rs. The transceiver map holds strong references back to the connection through transceivers and RTP senders and receivers. Clear it during close and driver exit, stop a detached driver on owner drop, and prevent a racing remote track event from repopulating the map after close. The application serializes negotiation and close. No cryptographic or wire-format changes.

Both the root workspace and the 0.20 probe select this source through Cargo patch tables. To retire it, remove both webrtc patches, restore registry lock entries, then check the avatar-transport track lifetime tests, browser media, UDP port reuse and repeated teardown under load. Review upstream fixes explicitly since registry audit results alone do not cover a path dependency.
