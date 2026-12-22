# Make your first call

[README](../../README.md) · [Documentation](../index.md) · [Next lesson](classroom.md)

Use one computer to learn the controls, then repeat with another person on a second device. You will create a room, check both directions of a call and watch a third guest change the media route.

## Choose a starting point

| What you have | Where to start |
| --- | --- |
| An invitation | Open the complete private link and skip to [Join as a guest](#join-as-a-guest). |
| One computer | [Download and start Avatar](../deployment/release.md). Open [localhost:8080](http://localhost:8080). Have a normal window, a private window and another browser profile available. |
| A phone and a computer on the same network | Configure [trusted LAN HTTPS](../deployment/lan.md). Use the same HTTPS hostname on both devices. |
| People on separate networks | Have the operator verify [Internet media routing](../deployment/internet.md) before sending invites. |

An active private IPv4 interface can be necessary even in a local test. A phone opening a localhost link looks for a server on the phone itself.

## Create the meeting

1. Choose **EN** in the header if the interface opens in Persian. The language switch reloads the page, so choose it before joining.
2. Enter a recognizable **Display name** of up to 40 characters. Choose **Check camera and mic**. Grant the browser access to the devices you intend to use. Check your preview and choose a different input if needed.
3. Select **Meeting**, then **Automatic · direct until a third joins**. Leave audio protection off for this first test. If the deployment asks for a **Room creation key**, the authorized host enters it privately.
4. Choose **Create room**. Select **Invite**. If the clipboard is unavailable, copy the link from the invitation dialog. Send it only to intended guests.

![Meeting setup with Automatic selected and the preview button on the right](../images/lobby.png)

The preview is local. Joining can request device access even if you skipped the preview. You can listen with capture permissions denied. Browser permissions and classroom permission to publish are separate controls.

## Join as a guest

Open the invitation in a separate browser profile or private window. Avoid duplicating the host tab because browsers can copy its session storage. The new page should say **Join the meeting**. Enter a different display name, check your devices and select **Join room**.

If you see **Create room**, check that the invitation includes the part after `#`. Ask the host for a new copy using **Invite**. A guest does not need the creation key. Keep the link out of screenshots and issue reports.

## Prove that media flows

1. Look for two names in **Participants** and a **P2P** route on an unmodified local server. A deployment that enforces server routing can show **SFU** immediately.
2. Use headphones. On one computer, mute one microphone at a time. If the camera is exclusive to one browser, use a second camera or a second device. The in-call camera button can leave the device open.
3. Have one person say a number and move a hand. Ask the other person to repeat the number and describe the movement. Swap roles. If sound is blocked, choose **Enable sound**.
4. Send a chat message. If chat arrives but speech or the picture is missing, follow [the media checklist](troubleshooting.md#chat-works-but-media-does-not).

## Add a third person

Open the same invitation in a third profile. Watch the original pair while the new browser joins. In a successful automatic meeting, all three browsers show **SFU** and receive media. Ask the third guest to choose **Leave**. The first pair stays on the SFU.

A **Direct** room has only two seats. If the automatic switch fails, the original pair can remain on P2P. Check the [operator exercise](operations.md#verify-the-media-path) before retrying. Only invite trusted guests because staged media may arrive before the transition completes.

## Close the room

The host selects **End for all** and confirms. Reopening the old invite should no longer admit a guest. **Leave** only ends the current participant's session. Rooms with no members expire after 15 minutes, with a periodic cleanup sweep.

For the next exercise, [host a classroom](classroom.md) or [compare Wi-Fi and mobile data](../testing/handover.md).
