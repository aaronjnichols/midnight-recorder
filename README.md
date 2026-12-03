# Midnight Recorder

A local Windows video recorder and editor. The desktop app, CLI, and MCP server use the same command service.

The app uses the colors from the active Cursor Midnight theme in the Second Brain Obsidian vault.

## Start

Requirements: Windows 10 or 11, Node.js 22 or later, and FFmpeg with FFprobe on `PATH`.

```powershell
npm ci
npm start
```

You can also run `Start Midnight Recorder.cmd` from this folder.

Select a screen or window. Select a microphone or camera if needed. Select Start recording. The app shows 3, 2, 1 before capture starts. Use Cancel countdown if you are not ready. A red screen border and a Recording label show when capture is active. The border turns amber when paused. It closes when capture stops. Use Pause, Resume, and Stop and save to control the recording. For a camera recording without a screen, select Camera only.

When you select a camera and a screen, a round camera bubble shows on the desktop before the recording starts. Drag the bubble to move it. Put the pointer on the bubble and select S, M, or L to change its size. The bubble stays on top of other windows. The screen recording includes the bubble at its position. The bubble closes when you stop or cancel the recording. It shows again at the same position when the next recording starts, or when you change the camera or source. To remove the bubble, set Camera to Off or select Camera only. A window recording does not include other windows, so it shows the camera in a fixed circle in the lower-right corner. Agents can use `bubble.show`, `bubble.set`, and `bubble.hide`, and `app.status` gives the bubble position and size.

The top bar of the app shows the recording state and the recorded time in the library and the editor. Select it to show the recording controls. Settings are locked during a recording.

For screen capture, the border marks the selected display. For window or camera capture, it appears on all connected displays as a recording indicator. It also appears on all displays if Windows does not supply the screen's display ID. The border lets mouse clicks pass through and does not take keyboard focus. Windows capture protection is enabled for the indicator. Verify that it stays out of the saved video on your Windows capture system.

Use Import video to add an existing MP4, WebM, MOV, or MKV file. The app copies the source into its library.

Type in Search by title to find a video. The library count always shows all videos. If no title matches, select Clear search. An Edited label shows on a video that has edits.

Open a video to edit it. The editor fills the window, and the page does not scroll. The top bar has Library, the title, the save and preview state, Undo, Redo, and Export MP4. The Add buttons are above the video. The inspector is to the right of the video, and the tool rail is at the far right. The tools are **Trim & cut**, **Transcript**, **Text & shapes**, **Captions**, **Speed & sound**, and **Details**. A video opens with Trim & cut. The timeline is below the video and is as wide as the window.

To trim or cut, drag on the timeline to select a part of the video. Drag a gold handle to change the selection, or drag the selection to move it. A drag changes only the draft selection. The video does not change until you select an action. **Keep** (Keep only the selection) removes the video before and after the selection. **Remove** (Remove the selection) removes it and joins the parts around it. Each is one undo step. Esc during a drag restores the earlier selection. After a drag, Esc first clears a selected element or caption. If none is selected, Esc clears the selection on the timeline. The X beside the selection also clears it.

You can also use buttons, in every tool. Move the playhead, then select **Set start** or **Set end** beside Keep and Remove. These buttons change only the draft selection. The keys I and O do the same, and you do not have to use them. To type exact times, use the fields in Trim & cut. With a handle in focus, the arrow keys move it 0.1 seconds, and Shift with an arrow key moves it 1 second. All times refer to the current edited video. The fields show two decimals. At some speeds, the edited end has more decimals. For example, a 10 second video at 1.5x speed ends at 6.666... seconds. A handle at the end of the track, a playhead at the end, or an end value up to 0.005 seconds after the end selects the exact end.

To divide the video, move the playhead, then select **Split at playhead**, or press S. A split removes no time and does not change the rendered video, elements, or captions. It shows as a pale blue line on the track. Select a part on the track, or in the Parts list of Trim & cut, then use Keep or Remove. Each split and each Keep or Remove is one undo step. See [split and parts](docs/editing.md#split-and-parts).

To cut by words, open **Transcript** and select **Make transcript**. Speech recognition runs on this computer. Drag across words to select them. The time range shows in gold on the timeline. **Cut selected words** removes that footage as one undo step. Word times are estimates. Play the join after each cut. If a part of a word stays, undo the cut, widen the gold selection, then select Remove. See [cut by words](docs/editing.md#cut-by-words).

The timeline has a time ruler, the kept parts of the video, real frames, a real sound wave, the playhead, the selection, and one bar for each element and caption. Select a point on the ruler or the track to move the playhead, or drag the ruler. If the video has two or more parts and no manual selection, a click on the track also selects the part. Use Zoom in, Zoom out, and Fit, or hold Ctrl and turn the mouse wheel over the timeline. A selection shows in every tool, and its button opens Trim & cut. The selection stays when you change elements or captions. A trim, cut, or speed change resets it. Speed, mute, and the video fades are in Speed & sound and also apply to export. The title, the Exports list, the keyboard shortcuts, Reset all edits, and Delete video are in Details. Undo, Redo, and Reset all edits keep the source file unchanged. A tool change does not change the video or the undo history.

The frames and the sound wave on the track come from the source video, mapped through your cuts and speed. They do not show text, shapes, or captions. The rendered preview above the timeline shows those. The track tells you when the app reads the source, when a video has no sound, when the sound is silent or muted, or when a read failed. Retry reads the source again. Trimming works in all of these states. See [timeline overview](docs/editing.md#timeline-overview).

The top bar shows Saved only when all edits to the open video are saved. It shows Saving… during a change, Not saved yet when a field has a change, and Not saved after a rejected change. The app saves each change to the library at once. A draft selection is not an edit.

The app prepares edited previews in the background. The preview and export use the same FFmpeg renderer. The app also prepares a compatible preview if it cannot play an imported source codec. Preview controls become available when the preview is ready.

Export MP4 writes a new H.264 MP4 file at 30 frames per second. It does not replace an existing file. The top bar shows Exporting… while an export runs. The Exports list in Details shows the file name, folder, and state of each export of the open video. A message shows when an export is complete or fails.

### Keyboard shortcuts

Open **Keyboard shortcuts** in the library sidebar or in the editor's **Details** tool. Select an action and press a new key combination. The app saves it for this computer. Select **Restore defaults** to restore all of the keys in the table.

The CLI and MCP use the same settings. Use `shortcuts.list` to see action IDs and current keys. Use `shortcuts.set` with an `action` and a `key` such as `Control+Shift+B`. Use `shortcuts.reset` to restore the defaults.

Editor keys do not operate when a text field or a list has focus. A key that you press during an operation applies after the operation is complete. On a tool tab, the arrow keys, Home, and End move between the tools and do not move the playhead. On a selection handle, the arrow keys, Page Up, Page Down, Home, and End move the handle and do not move the playhead. Delete and Backspace change only the selection of the open tool. A selection in another tool stays and does not change.

| Key                                       | Action                                                                    | Shared command                      |
| ----------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------- |
| Space or K                                | Play or pause the preview                                                 | `playback.play`, `playback.pause`   |
| Left arrow or Right arrow                 | Move the playhead 5 seconds                                               | `playback.seek`                     |
| Shift + Left arrow or Shift + Right arrow | Move the playhead 1 second                                                | `playback.seek`                     |
| I or O                                    | The same as Set start or Set end, in any tool                             | None. This changes a form value.    |
| S                                         | Split at the playhead                                                     | `edit.split`                        |
| + or -                                    | Zoom the timeline in or out                                               | None. This changes the page view.   |
| 0                                         | Fit the video in the timeline                                             | None. This changes the page view.   |
| Ctrl + Z                                  | Undo an edit                                                              | `edit.undo`                         |
| Ctrl + Shift + Z or Ctrl + Y              | Redo an edit                                                              | `edit.redo`                         |
| F                                         | Enter or leave fullscreen preview                                         | `playback.fullscreen`               |
| / or Ctrl + F                             | Go to the library search                                                  | None                                |
| Delete or Backspace                       | Delete the selected element or caption of the open tool                   | `element.remove`, `captions.delete` |
| F2                                        | Edit the selected text box or label on the video                          | `element.update`                    |
| Esc                                       | Cancel a drag, clear the search, leave fullscreen, or clear the selection | `playback.fullscreen`               |

When the words of the Transcript tool have focus, the arrow keys move a word caret. Up and Down go to the next paragraph. Shift with an arrow key selects words. Enter moves the playhead to the word. Esc clears the word selection. Delete does not cut words. Tab goes to Cut selected words.

## Storage

The default data folder is `.local/data` in this project folder. The app, CLI, and MCP use this same folder even when they start from another working folder. It contains:

- `library.json`, the video records and edit history.
- `shortcuts.json`, the custom keyboard shortcuts.
- `media`, the source video copies.
- `pending`, recording files that the app has not yet imported.
- `previews`, cached copies of edited videos and timeline overviews. Deleting a library video also removes them.
- `connection.json`, the local agent connection and token.
- `electron`, the desktop session data.

Set `MIDNIGHT_DATA` to use another folder. Use the same value for the desktop app, CLI, and MCP server. Use an absolute path when you start these programs from different folders.

If an earlier version created a library in another working folder, set `MIDNIGHT_DATA` to that library's `.local/data` path. The app does not move existing video files.

```powershell
$env:MIDNIGHT_DATA = 'C:\Videos\Midnight'
npm start
```

Set `FFMPEG_PATH` and `FFPROBE_PATH` if the programs are not on `PATH`.

If a save fails, leave the app open. Select Stop and save to retry. Cancel recording removes the pending recording. If the app stops unexpectedly, keep files in `pending`. You can import a readable pending file through `library.import`. Automatic recovery after an app crash is not yet available. Cached previews use extra disk space.

After capture stops, the recording state is `stopped` while the app adds the video to the library. The app shows Saving. The state has no `error` value during this step. If the import fails, the state stays `stopped`, `error` has the message, and the app shows Not saved. If the import is complete but the recorder cleanup fails, `saved` has the library video, `error` has the cleanup message, and the app shows Saved. Cleanup failed. Stop and save then tries the cleanup again and does not import a second copy. Cancel recording keeps the saved video. A retry removes the old `error` value before it starts.

If a recording write fails, capture pauses and `app.status` reports a recording state of `failed` with an `error` message. The desktop app shows the same error. Stop and save and Cancel remain available. The app keeps the pending file after a failed Stop. It does not repeat a failed write because the file can contain part of that write. The pending file can be incomplete or unreadable. Copy it before you select Cancel if you want to attempt manual recovery.

## CLI

Start the desktop app first. The examples use this project folder. From another folder, use the full path to `src/agent/cli.js`. Commands return JSON. Errors use standard error and a nonzero exit code.

```powershell
node src/agent/cli.js help
node src/agent/cli.js capture.sources
node src/agent/cli.js capture.devices
node src/agent/cli.js app.status
```

Pass arguments as one JSON value. PowerShell examples:

```powershell
node src/agent/cli.js recording.start '{"sourceId":"screen:0:0","title":"Demo"}'
node src/agent/cli.js recording.pause
node src/agent/cli.js recording.resume
node src/agent/cli.js recording.stop
node src/agent/cli.js library.list
node src/agent/cli.js edit.trim '{"id":"VIDEO_ID","start":1,"end":8}'
node src/agent/cli.js edit.cut '{"id":"VIDEO_ID","start":2,"end":3}'
node src/agent/cli.js export.start '{"id":"VIDEO_ID","path":"C:/Videos/demo.mp4"}'
node src/agent/cli.js export.status '{"jobId":"JOB_ID"}'
```

Use IDs from command results. Source IDs can change when a window closes. Export commands return a job ID. Poll `export.status` until its state is `complete` or `failed`.

Use `recording.countdown` with the same arguments as `recording.start` to get the same 3, 2, 1 countdown as the desktop button. It returns an `id`, `state: "countdown"`, and `remaining: 3`. Poll `app.status` until recording starts. Use `recording.cancel` to cancel the countdown. A startup failure returns the recorder to `idle` with an `error` message. `recording.start` starts capture immediately. Both commands use the native recording border. These commands are also available through MCP.

The service keeps the recording time in the shared state. A reloaded app page and CLI or MCP clients read the same values from `app.status`:

- `startedAt` is the time when capture started.
- `pausedSeconds` is the total time of completed pauses, in seconds.
- `pausedAt` is the start time of the current pause or capture failure. It is not present while capture is active.
- `stoppedAt` is the time when capture stopped.
- `recordedSeconds` is the recorded time without pauses at the time of the request. Only `app.status` adds this value.

The recorded time is the time from `startedAt` to `pausedAt`, `stoppedAt`, or now, less `pausedSeconds`. The times are ISO 8601 strings from the computer clock.

`recording.start` returns a recording `id`. Capture adapters use `recording.fail` with this `recordingId` and an `error` message to report a failure through the shared service. This command pauses capture and retains the pending data. The service ignores duplicate failure reports and reports for an old recording ID.

`help` returns the complete command catalog and argument schemas. It works when the desktop app is closed.

After `playback.open`, poll `playback.status` until `ready` is `true`. If `error` has a value, preview preparation failed. `preview.start` prepares a cached preview without opening the editor. Use `export.status` to read its job state.

## Inspect video frames

Agents can read images from the edited video without moving the player. Use one timestamp for one frame, or up to 12 timestamps to check a sequence. These times include cuts and speed changes.

```powershell
node src/agent/cli.js inspect.start '{"id":"VIDEO_ID","timestamps":[1,2.9,3,4.5],"width":960,"grid":true}'
node src/agent/cli.js export.status '{"jobId":"JOB_ID"}'
node src/agent/cli.js inspect.result '{"jobId":"JOB_ID","includeImages":false}'
```

Wait until the job state is `complete` before calling `inspect.result`. A failed job has an `error` value. `export.status` returns paths and metadata. It does not load image data. Inspection jobs run in the background. Recording controls remain available. The first request can require a full edited preview render. Each inspection scans the preview's frame times, so long videos take more time.

`inspect.result` includes image data by default. MCP returns native PNG image blocks that an image-capable agent can see. The CLI returns the same images as base64 in JSON. Set `includeImages` to `false` to get paths only. Inline image data has an 8 MiB total limit. If this limit is exceeded, use fewer timestamps, a smaller width, or paths only.

Each frame has these fields:

- `requestedSeconds` is the time you requested in the edited video.
- `seconds` is the selected frame's actual presentation time. The tool selects the frame at or before the requested time.
- `sourceSeconds` maps that edited time back to the source timeline. This is a timeline position, not a source frame number.
- `width` and `height` are the image dimensions. `videoSize` gives the edited video's full dimensions.
- `path` is the local PNG file. `data` contains base64 PNG data when requested through the CLI.

The edited preview and export have 30 frames per second at all speeds. Frame n starts at exactly n ÷ 30 seconds, also after many cuts. See [output clock](docs/editing.md#output-clock).

The origin is the top left corner. The x coordinate increases to the right. The y coordinate increases down. Divide image x by image width, and image y by image height, to get coordinates from 0 to 1. Multiply those values by `videoSize.width` and `videoSize.height` to get full-size video coordinates. The optional grid has 10 rows and 10 columns. It appears only on inspection images.

The width defaults to 960 pixels. The allowed width is 160 to 1920 pixels. The height is at most 1080 pixels. Small images do not enlarge. Timestamps must be at least zero and strictly before the edited duration. Results keep the request order, including duplicate timestamps.

Check `stale` before using a result to place elements. It becomes `true` if the current edits differ from the inspected edits. Pass the returned `revision` to `inspect.start` to reject a request based on changed edits. Jobs last until the app closes. Deleting a library video also deletes its inspection images.

For label placement, inspect the start, middle, and end of the proposed interval. Inspect more frames near a visible change. Sampling can miss motion between frames. Timed elements use the same coordinates and edited times.

## Timed elements and fades

Add text, labels, rectangles, ellipses, and arrows to the edited video. Each element has a start and end time, a layer, an opacity, and an optional fade in and fade out. The video can also fade in from black and fade out to black. The preview, the export, and frame inspection show the same result. The original file does not change.

In the desktop editor, use the Add buttons above the video to add an element at the playhead. Select an element in the video, on the timeline, or in Layers: the Text & shapes tool opens with its properties. Drag it to move it, or drag a handle to change its size or an arrow end. On the timeline, drag its bar to move its time, or drag a handle of the selected bar to change its start or end. Change exact values in the properties. Position, size, fades, and opacity are in disclosures. Duplicate, Forward, Backward, and Delete are in the Layers heading. Each change is one undo step.

To change a text box or a label, double-click it on the video and type, or select **Edit on video**, or press the shortcut for **Edit selected text on the video**. The default is F2. You can also type in the Text field. The new text shows at once in a draft view, and the old text does not show under it. Other elements and captions stay in their layers. Enter adds a line. **Done** or Ctrl+Enter applies, and a click outside also applies. **Cancel** or Esc goes back to the saved text. The draft saves once, when you apply it, so one session is one undo step and one exact render. A key press saves nothing and starts no render. The text stays on the picture until the exact preview is ready. The draft view is an approximation. The exact preview and the export are the true result. See [Edit text on the video](docs/editing.md#edit-text-on-the-video).

Agents use `element.add`, `element.update`, `element.duplicate`, `element.order`, `element.remove`, `element.list`, and `edit.configure` for video fades:

```powershell
node src/agent/cli.js element.add '{"id":"VIDEO_ID","type":"text","text":"Click Save","start":1.5,"end":4,"x":0.1,"y":0.45,"width":0.2,"height":0.12,"background":"#5E81AC","fadeIn":0.3}'
node src/agent/cli.js element.add '{"id":"VIDEO_ID","type":"arrow","start":1.5,"end":4,"x1":0.4,"y1":0.3,"x2":0.21,"y2":0.68}'
node src/agent/cli.js edit.configure '{"id":"VIDEO_ID","fadeIn":1,"fadeOut":1}'
node src/agent/cli.js element.list '{"id":"VIDEO_ID"}'
```

See [timed elements](docs/editing.md) for the editor, coordinates, time rules, fades, properties, limits, and revisions.

The only transition effects are an element fade in and fade out (an opacity change), and a video fade from black at the start and to black at the end, with the sound. There are no crossfades between clips, no wipes, and no multiple video tracks.

## Captions

Make captions from the English speech in a video. Speech recognition runs on this computer. In the editor, open the Captions tool and select Make captions from speech. The tool shows the progress, and Cancel stops the job. When recognition is complete, the captions are added as one undo step. Labels and shapes do not change.

The caption list in the Captions tool reads like a transcript: each caption with its time and text. It follows the playhead, and stops following while you type or scroll. Select a caption in the list or on the timeline to move the playhead to it and to show its text, start, and end below the list. Correct the text, drag its bar on the timeline, or use Set to playhead to change a time. Check marks the captions where recognition was not sure of a word, or where a cut removed part of a word. Caption style for all captions sets the size, position, color, and an optional background band. Show captions turns the captions on or off in the preview and export. Add caption adds a caption by hand at the playhead. Delete caption removes the selected caption, and does not change the video. Remove all captions removes the track. Each change is one undo step.

To cut the speech of a caption, select the caption and select **Select on timeline**. This makes a draft selection. Then select Remove. The video changes only at that step.

If the video has captions, Make new captions from speech asks you to confirm the replacement first. Only the selection uses the selection on the timeline, so the other captions stay. The confirmation shows the exact scope.

Agents use the same commands:

```powershell
node src/agent/cli.js captions.generate '{"id":"VIDEO_ID","apply":true}'
node src/agent/cli.js captions.status '{"jobId":"JOB_ID"}'
node src/agent/cli.js captions.list '{"id":"VIDEO_ID","start":0,"end":30,"limit":50}'
node src/agent/cli.js captions.update '{"id":"VIDEO_ID","cueId":"CUE_ID","text":"Click Save."}'
node src/agent/cli.js captions.configure '{"id":"VIDEO_ID","background":"#000000","backgroundOpacity":0.55}'
```

See [captions](docs/editing.md#captions) for the cue rules, the commands, and the limits. Word times are estimates. Check the text before you export.

Run `npm run practice:inspection` to test the workflow. It opens a separate app with a test library, makes a sample video, calls the CLI and MCP, and saves images and a JSON report under `.local`. The sample Save button changes position at source time 3. The practice then cuts source time 1 to 2 and sets speed to 0.5. The button changes position at edited time 4. The normal library stays unchanged.

## Timed speech

Run `npm run setup:transcription` once to install local English speech recognition. Start the app, then use `transcript.start`, `transcript.status`, `transcript.read`, and `transcript.search`. Search results include edited timestamps for frame inspection. Speech jobs support cancellation, bounded reads, cached results, and cut-word warnings.

`transcript.read` and `transcript.search` use the edits from the start of the job, and they report `stale`. `transcript.words` reads the same result through the current edits, so a cut, undo, or speed change needs no new recognition. `transcript.selection` previews a word range. `transcript.cut` removes it as one undo step. See [cut by words](docs/editing.md#cut-by-words).

See [setup and agent instructions](docs/transcription.md) and [tests on downloaded public videos](docs/transcription-validation.md). Audio stays on this computer. Word times and text are estimates. To make captions from speech, see [Captions](#captions).

## MCP

Configure your MCP client to start Node with `src/agent/mcp.js`. Example server entry:

```json
{
  "mcpServers": {
    "midnight-recorder": {
      "command": "node",
      "args": ["C:/PATH/TO/PROJECT/src/agent/mcp.js"],
      "env": {
        "MIDNIGHT_DATA": "C:/PATH/TO/PROJECT/.local/data"
      }
    }
  }
}
```

The MCP server uses standard input and output. It exposes the same names and schemas as the CLI. The desktop app must be open to run commands.

The agent connection binds to `127.0.0.1` on a random port. It requires a random token. It rejects browser origins. Do not share `connection.json`. The agent has the same file and recording controls as the desktop app.

## Commands

| Task               | Commands                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App state and view | `app.status`, `app.view`                                                                                                                                                                                      |
| Capture selection  | `capture.sources`, `capture.devices`                                                                                                                                                                          |
| Recording          | `recording.countdown`, `recording.start`, `recording.pause`, `recording.resume`, `recording.stop`, `recording.cancel`, `recording.fail`                                                                       |
| Library            | `library.list`, `library.get`, `library.revision`, `library.import`, `library.rename`, `library.delete`                                                                                                       |
| Editing            | `edit.trim`, `edit.cut`, `edit.configure`, `edit.undo`, `edit.redo`, `edit.reset`                                                                                                                             |
| Split and parts    | `edit.split`, `edit.unsplit`, `edit.keepPart`, `edit.removePart`, `parts.list`                                                                                                                                |
| Timed elements     | `element.add`, `element.update`, `element.duplicate`, `element.order`, `element.remove`, `element.list`; video fades with `edit.configure`                                                                    |
| Export             | `export.start`, `export.status`                                                                                                                                                                               |
| Preview rendering  | `preview.start` and `preview.frame`, with job state from `export.status`                                                                                                                                      |
| Frame inspection   | `inspect.start`, `inspect.result`, with job state from `export.status`                                                                                                                                        |
| Timeline overview  | `overview.start`, `overview.cancel`, `overview.result`, with job state from `export.status`                                                                                                                   |
| Timed speech       | `transcript.capabilities`, `transcript.start`, `transcript.status`, `transcript.read`, `transcript.search`, `transcript.cancel`, `transcript.words`, `transcript.selection`, `transcript.cut`                 |
| Captions           | `captions.generate`, `captions.status`, `captions.cancel`, `captions.draft`, `captions.apply`, `captions.list`, `captions.update`, `captions.add`, `captions.delete`, `captions.configure`, `captions.remove` |
| Preview            | `playback.open`, `playback.play`, `playback.pause`, `playback.seek`, `playback.status`, `playback.configure`, `playback.fullscreen`                                                                           |

## Code structure

- `src/domain` has time-range edits, split marks and parts, time conversion, timed elements, human words and their current view, captions from words, the render plans, and the overview plan and mapping. It has no Electron or file-system dependencies.
- `src/application` has command schemas, validation, and workflow state. It uses injected adapters.
- `src/adapters` has file storage and FFmpeg operations. `src/adapters/overview.js` reads the sound levels and frames of a source.
- `src/desktop` has Electron setup, capture, permissions, and IPC.
- `src/ui` has the desktop page and styles. `src/ui/view-model.js` has the page state rules and keyboard map. `src/ui/stage.js` has the geometry for direct editing on the video, and `src/ui/element-view.js` has the element panel rules. `src/ui/caption-view.js` has the caption panel rules. `src/ui/transcript-view.js` has the Transcript and Parts rules. These have no DOM or Electron dependencies, so `node:test` checks them directly. `src/ui/timeline-view.js` has the timeline rules: pixels and times, zoom, the ruler, drags, snapping, and lanes. `src/ui/element-editor.js` has the element toolbar, layers, panel, and handles. `src/ui/caption-editor.js` has the caption jobs, list, and panel. `src/ui/transcript-editor.js` has the speech job, the words, and the word selection. `src/ui/parts-panel.js` has the Parts list. `src/ui/range-player.js` plays a selection and stops at its end. `src/ui/tools.js` has the editing tool rail. `src/ui/timeline.js` has the timeline dock and its pointer gestures. `src/ui/timeline-overview.js` loads the overview of the open video.
- `src/agent` has the local server, CLI, and MCP adapters.

The command service serializes changes. Exports run as background jobs. Each export uses the edit state from the time the job starts.

## Tests and verification limits

```powershell
npm test
```

The suite includes real FFmpeg operations, authenticated CLI and MCP calls, and Electron desktop tests. It needs a Windows desktop session and local loopback access. Tests use separate folders under `.local`.

Camera and microphone tests use Chromium test devices. They check visible video frames and an audio track. They do not verify physical devices.

Run `npm run verify:desktop` in a normal Windows desktop session to check real screen video, window video, and system audio. This check plays a short, quiet test tone.

The current agent execution session reports Windows capture access errors and produces black screen and window video. A direct FFmpeg GDI capture also fails with Windows error 5, access denied. System audio passes the tone check. Camera, microphone, and overlay tests use Chromium test devices. Visible desktop content and physical devices still require verification in a normal desktop session. Do not treat the lifecycle test as proof of visible screen capture.

The app uses Electron 45.2.1. It disables the Windows D3D11 camera capture path because that path caused the video capture service to stop during the combined camera and screen test. GPU rendering remains enabled.

`test/caption-ui.test.js` and three tests of `test/transcript-ui.test.js` use the local speech engine and a short excerpt of a public tutorial video in `.local/transcript-validation`. They skip if the engine or the video is not on the computer. Other caption and transcript tests use word fixtures and do not need the engine.

There is no cloud upload, hosted share link, or account system. Share an exported MP4 through a file-sharing method of your choice. Timed English transcripts and captions are local.
