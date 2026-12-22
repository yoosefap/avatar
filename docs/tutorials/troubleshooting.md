# Diagnose a call and tune audio

[README](../../README.md) · [Documentation](../index.md) · [Operator checks](operations.md)

Start with one affected pair. Keep the meeting open, note the route and change one setting at a time. On a small screen, open **Call settings** to find the network preference, **Reconnect media** and **Test call**. **Device settings** opens the input selectors.

## Chat works but media does not

Chat travels over the signaling connection. The browser negotiates a separate path for audio and video. A successful message tells you the room is reachable. Test the media path in this order.

1. **Check the sender.** Can the person see their local preview? Verify the selected devices and browser permissions. A classroom listener needs **Allow** from the teacher, then **Unmute** or **Camera on**.
2. **Check the receiver.** If **Enable sound** appears, select it. Check the output device and whether the browser tab is muted. Verify that **Audio only** is off for the speaker. If the row offers **Video**, choose it to restore that picture.
3. **Check the video state.** A **Camera off** tile is intentional. A waiting tile means the browser has yet to present a usable frame. Return the network preference to **Automatic** on both ends and allow time for video to recover.
4. **Check the direction.** Ask A to speak while B listens, then reverse roles. Write down exactly which receiver lost audio or picture. A local preview alone cannot show what arrived remotely.
5. **Retry media.** Keep both tabs visible. Once connectivity returns, allow automatic recovery and try **Reconnect media** if the stream remains stalled. Record whether manual recovery was needed.
6. **Compare routes.** With trusted participants, try a new **Server (SFU)** room. If direct calls are allowed, compare a new **Direct** room. Ask the operator to [check UDP and relay routing](operations.md#verify-the-media-path) with the failing route identified.

## Choose a network setting

| What you observe | Try first | What to watch |
| --- | --- | --- |
| Video makes speech break up | Select **Save data**. | Lower camera bitrate and at most one automatically selected remote SFU video after settling. |
| Speech is still difficult to follow | Select **Prioritize audio**. | Video pauses. The camera may stay open. Turn it off separately for privacy. |
| Words drop out on a direct path with spare capacity | Create a fresh automatic or two-person room with **Protect direct audio from packet loss**. | Supporting browsers can send redundant speech. Compare speech clarity and data use. |
| The connection has recovered | Restore **Automatic**. | Recovery is gradual. The other participant's limits may still constrain the call. |
| Problems start when the third guest joins | Compare the same people in a new SFU room. | The original meeting now uses server forwarding. Direct audio protection applies only to P2P. |

**Automatic** in the lobby selects the room route. **Automatic** in call settings selects the adaptive quality policy. Changing quality cannot move an SFU meeting back to P2P.

### Exercise with two calls

With permission, use the same devices, browser versions and network for two direct calls. Leave protection off in the first call and enable it when creating the second. Keep the video preference identical. Read the same short passage in both directions. Count words the listener asks to repeat. Use [local reports](../testing/field.md) to compare the matching intervals.

- **Loss** counts missing RTP packets. A redundant copy may restore speech despite an unchanged loss counter.
- **Concealment** counts the samples the browser synthesizes to cover missing audio. A lower value is useful evidence, but listening still matters.
- **Buffer time** describes how long audio waited in the receiver. It excludes other parts of the path from microphone to speaker.
- **Discarded packets** can include unused redundant copies. A rising discard counter alone cannot establish that the call sounds worse.

For a reproducible impairment, see the [network lab](../testing/network.md#severe-direct-loss) and [version comparison](../roadmap/phase13.md#paired-speech-trial). Redundancy adds traffic. Leave it off when bandwidth is already exhausted.

## Understand room errors

| Message or symptom | Next step |
| --- | --- |
| **Check room creation key** | The host enters the key issued for this server. Guests should open their complete invitation. |
| **Direct calls disabled on this server** | Choose **Server (SFU)** or ask the operator about the routing policy. |
| **Room locked** | Ask the host to verify the guest and unlock admission if appropriate. |
| **Room full** | Check the room mode and the [seat limits](../../README.md#choose-a-route). In a classroom, check publishing grants too. |
| **Revoke one publishing grant first** | The teacher chooses **Block** for an inactive speaker. Muting alone keeps the grant. |
| **Invite expired** | Check for a restart, ended room or expired empty room. Ask the host to create a fresh invitation. |
| **Switch in progress, retry shortly** | Wait for the current route change to finish before joining again. |
| **Recording unavailable** | Check browser capture and recording support and available storage. Rehearse a short [consent and download test](classroom.md#record-a-short-session). |

## Collect useful evidence

Record the build from `/version`, device and browser versions, route, approximate time, affected direction, selected quality and whether recovery was automatic. For a network switch, follow the [handover checklist](../testing/handover.md). With permission, start **Test call** at both ends, choose the actual starting network, speak and move for at least 60 seconds, reopen the test dialog and select **Save JSON** before leaving.

Keep the two files private. Share a sanitized summary with the operator. Omit invitations, names, credentials, addresses, raw signaling, SDP and recordings.
