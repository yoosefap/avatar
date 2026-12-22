# 0026 · Direct audio bitrate during sustained packet loss

Accepted for controlled trials, 2026-12-22. Supersedes only the fixed direct audio-first ceiling in [0025](0025-audio-playout.md). SFU senders, receiver buffering and the [feedback protocol](0017-field-quality.md) retain their existing behavior.

## Problem and evidence

The 16 kbit/s audio-first ceiling reduced drops at the lab bottleneck. A second trial using synthesized speech exposed a cost that the default synthetic source had obscured. With one in eight packets removed in each direction, P2P receivers in 0.10.0 reported 11.22% and 10.93% concealment, compared with 2.81% and 4.80% on 0.9.0. The browser reported zero FEC packets in the 0.10.0 trial. Negotiating Opus in-band FEC alone cannot establish that the encoder will use it.

Keeping 24 kbit/s throughout increased bottleneck drops in the older release. An exploratory 18 kbit/s trial still had 80 proxy drops across 1,200 speech datagrams at 40 kbit/s. A proposal requiring two fresh RTCP reports within 4.5 seconds missed the impairment because consecutive statistics snapshots repeated one report. A rate increase on every high-loss observation would also risk worsening congestion.

## Decision

Keep the 16 kbit/s ceiling in audio priority. During a direct call only, allow a temporary ceiling of 24 kbit/s to give the browser room for in-band protection. Do not change the codec, SDP, track, video suspension or transport. Use the remote receiver's report about this sender's audio. The SFU's upstream feedback cannot represent every listener's downlink.

All entry conditions must hold together.

- The sender has already spent at least one full report interval at 16 kbit/s.
- The audio RTCP timestamp advances by 1.5 to 8.5 seconds, packet loss is at least 9% and below 18%, and reported audio jitter is below 30 ms.
- The selected candidate pair is unchanged, with measured RTT below 260 ms and estimated available outgoing bitrate of at least 115 kbit/s.
- No cooldown is active.

A qualifying report allows up to 8.5 seconds before the next renewal is required. Repeated reports cannot renew it. At each budget evaluation check expiry. Back off when loss exceeds the initial report by more than three percentage points, moves outside the eligible interval, jitter rises, the route changes or the capacity check fails. After backoff, wait 30 seconds before another attempt. Leaving audio priority clears the temporary ceiling. Higher quality levels retain their existing limits.

## Validation and risks

Run the [speech and default audio trials](../testing/network.md), direct receiver budget test, combined TURN impairment suite and unit tests covering stale feedback, expiry, rising loss, path changes, jitter and low capacity. Compare proxy drops, receiver concealment, FEC counters and buffer delay. The [handoff](../roadmap/handoff.md) records the release evidence.

Capacity estimates can lag a bottleneck. Allowing a higher ceiling may add traffic. A long first RTCP interval delays protection. Browser support and audio content affect FEC selection. No new participant data, remote command or server queue is required. Roll back by removing the direct probe and using the original 16 kbit/s ceiling at level 3. The lower bitrate can still be preferable on constrained links.
