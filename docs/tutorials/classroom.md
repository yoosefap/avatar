# Host a class and record a short session

[README](../../README.md) · [Documentation](../index.md) · [Previous lesson](first-call.md)

Use two separate browser profiles for a rehearsal. Alex will teach. Sam will ask a question, speak and return to listening. The same presentation and recording controls also work in supported meetings.

## Open the classroom

1. Alex chooses **Classroom** in the lobby and selects **Create room**. Use **Invite** to send Sam the private guest link.
2. Sam joins with a display name. Alex opens **Participants and chat** if the side panel is hidden.
3. Check that the route reads **SFU**. Sam starts as a listener. The teacher can see Sam in the roster even when only the teacher appears on stage.

## Give a student the floor

| Person | Action | Expected change |
| --- | --- | --- |
| Sam | Select **Raise hand** and post a question in **Chat**. | A hand appears beside Sam's name. |
| Alex | Choose **Allow** on Sam's row. | The publishing count increases. Sam can now choose what to send. |
| Sam | Choose **Unmute**, optionally **Camera on**, and grant device access. | Alex can hear Sam and see any enabled video. |
| Sam | Choose **Lower hand** when finished. | The hand disappears. The publishing grant is still active. |
| Alex | Choose **Block** on Sam's row. | Sam remains in class and can listen. Publication stops and a new grant is needed to speak again. |

![Teacher view after granting Sam permission, with the publishing count, raised hand and Block action visible](../images/classroom.png)

Above 16 seats, Avatar requests a camera limit of 15 frames per second and 540 kbit/s per publisher across encodings. With a single encoding, the client also scales the camera down by at least 1.5. Screen sharing keeps its own budget. In a large class a new speaker can take an extra 1.35 seconds to start connecting to all viewers. A viewer with a weak connection may see fewer live videos while audio continues.

The example shows two permitted publishers with both cameras off. The **Publishing** count tracks grants, including the teacher. Muting a microphone retains the grant. At 32 to 40 seats there is room for the teacher and two other publishers. If admission or a new grant fails, release an unused grant and retry. The [admission policy](../adr/0041-classroom-join-waves.md) explains how the limit changes as students join.

**Audio only** affects what the person clicking it receives. **Block** stops the student's publication for the room. **Remove** disconnects the student. Use **Lock room** before removal to prevent a fresh join with the same invitation. Use **Unlock** when you are ready to admit new guests.

## Present a window

1. Open a sample document with no personal information. Close unrelated notifications.
2. In a supported desktop browser, select **Share screen** and choose the document window. The shared picture replaces your camera. Continue speaking through your microphone. System sound is excluded.
3. Ask the student to read a line from the document. They can focus the shared tile. If the image is missing, check **Audio only** for that tile and the **Prioritize audio** network preference on both ends.
4. Select **Stop sharing**. Check the camera state before moving on. If the button is unavailable, verify publishing permission, a secure origin and browser support for screen capture.

## Record a short session

Use a rehearsal with willing participants and non-sensitive material. Agree on who keeps the file, who can view it and when it will be deleted.

1. Once everyone is present, the host selects **Record** and confirms. Each guest can choose **Allow recording** or **Decline**. The request expires after 60 seconds. The host can choose **Cancel request**.
2. Wait for the **Recording** indicator. Say a short phrase in turn and share a test window. The host's browser records the audio mix and the video available to it. A participant whose video is unavailable can appear as a name tile.
3. Select **Stop recording**. Wait for the download. Play the file locally and check each speaker and the shared window before closing the tab. The browser selects WebM or MP4 according to its support.
4. For a second rehearsal, have a guest choose **Withdraw consent**. Verify that recording stops. A membership change or loss of the host's signaling connection also stops recording. Request fresh consent before restarting.

The client targets 15 minutes or 240 MiB per recording. A browser crash or a failed download can lose the file. Avatar does not upload the recording. Withdrawing consent does not erase a file already saved. The host manages the local copy. See [recording and diagnostics](../security/threats.md#recording-and-diagnostics).

## Finish

Save any agreed diagnostic reports first. Select **End for all** and confirm. Use a new room for the next class. If sound or video failed during the rehearsal, [diagnose the call](troubleshooting.md) before inviting the full group.
