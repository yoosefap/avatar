# Avatar 0.4.0 · Field validation and weak links

[Previous report](phase4.md) · [Decision](../adr/0017-field-quality.md) · [Procedure](../testing/field.md)

## Two physical endpoints

The operator used the computer and a mobile-data phone. A temporary HTTPS tunnel carried the phone web application and WebSocket signaling. The computer used loopback. The server accepted two members in a strict P2P room with public STUN and no TURN or SFU fallback. The operator confirmed audio and video in both directions. The temporary server and tunnel were stopped after both participants departed. No room invite or real diagnostic trace is committed.

This is qualitative device evidence from the development build before receiver feedback was added. Neither ISP identity nor packet-level metrics were measured independently. No claim about video freezes, relayed Internet media, carrier handover or sustained quality can be inferred from this call.

## Local verification

The changed direct browser test timed out when launched against the preceding binary during a rebuild. The matching 0.4 release passed the remote cap, continued audio, video return, migration and rollback checks. Cargo formatting, Clippy, nine Rust tests, documentation, debug and release builds, TLS validation and eight browser-side unit tests passed. The report comparator rejected a duplicate single-sided trace.

## Next gate

Repeat paired capture on physical devices with the final receiver feedback, forced TURN via an external relay and a controlled Wi-Fi to cellular change. Check recovery after a tab resumes and compare loaded and unloaded audio concealment. Save reports only with consent. Quantify audio quality before adjusting thresholds further.

[Local TURN evidence](../testing/network.md) includes the controlled 2.5-second outage, variable delay, packet loss and both exported lab reports analyzed offline.
