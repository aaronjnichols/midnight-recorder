import {
  app,
  BrowserWindow,
  ipcMain,
  desktopCapturer,
  dialog,
  session,
  screen,
} from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Service } from "../application/service.js";
import { ShortcutStore } from "../adapters/shortcut-store.js";
import { Library } from "../adapters/library.js";
import { Media } from "../adapters/media.js";
import { PreviewCache } from "../adapters/preview.js";
import { FrameInspection } from "../adapters/inspection.js";
import { TimelineOverview } from "../adapters/overview.js";
import { LocalTranscriber } from "../adapters/transcriber.js";
import { PythonSpeechRunner } from "../adapters/transcription-worker.js";
import { serve } from "../agent/server.js";
import { dataRoot } from "../agent/client.js";
import { RecordingFeedback } from "./recording-feedback.js";
import { CameraBubble } from "./camera-bubble.js";

const RECORDING_WRITE_TIMEOUT_MS = 8000;
const NO_RECORDING_DATA =
  "No readable video reached the recording file. Check the selected inputs and try a short test recording.";
const RECORDING_WRITE_STALL =
  "Recording data stopped reaching the file. Select Stop and save to save the part already recorded.";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = dataRoot();
app.setPath("userData", path.join(root, "electron"));
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
if (process.platform === "win32") {
  // The D3D11 camera path can crash during screen and camera capture.
  const disabled = app.commandLine.getSwitchValue("disable-features");
  app.commandLine.appendSwitch(
    "disable-features",
    [disabled, "MediaFoundationD3D11VideoCapture"].filter(Boolean).join(","),
  );
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(async () => {
      let ui;
      const worker = new BrowserWindow({
        show: false,
        webPreferences: {
          preload: path.join(here, "capture-preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          backgroundThrottling: false,
        },
      });
      const pending = new Map();
      const rpc = (action, args = {}) =>
        new Promise((resolve, reject) => {
          const id = randomUUID();
          const timer = setTimeout(() => {
            pending.delete(id);
            reject(new Error(`Recorder did not respond to ${action}.`));
          }, 60000);
          pending.set(id, { resolve, reject, timer });
          worker.webContents.send("capture:request", { id, action, args });
        });
      ipcMain.on("capture:reply", (event, { id, result, error }) => {
        if (event.sender !== worker.webContents || !pending.has(id)) return;
        const request = pending.get(id);
        pending.delete(id);
        clearTimeout(request.timer);
        if (error) request.reject(new Error(error));
        else request.resolve(result);
      });
      let selected,
        file,
        stream,
        stopped = false,
        writeError,
        captureError,
        rejectVideoCheck,
        writeTimer,
        startCleanup;
      const clearWriteTimer = () => {
        clearTimeout(writeTimer);
        writeTimer = undefined;
      };
      const reportCaptureFailure = (failure) => {
        if (selected?.recordingId !== failure.recordingId || captureError)
          return;
        captureError = new Error(failure.error);
        clearWriteTimer();
        rejectVideoCheck?.(captureError);
        if (["recording", "paused"].includes(service.recording.state))
          service.execute("recording.fail", failure).catch(console.error);
      };
      const watchWrites = (error) => {
        clearWriteTimer();
        const recordingId = selected.recordingId;
        writeTimer = setTimeout(
          () => reportCaptureFailure({ recordingId, error }),
          RECORDING_WRITE_TIMEOUT_MS,
        );
      };
      const waitForVideo = async (writer, recordingFile, signal) => {
        let checkedBytes = 0;
        while (!signal.aborted) {
          const bytes = writer.bytesWritten;
          if (bytes > checkedBytes) {
            checkedBytes = bytes;
            if (await media.hasRecordingVideo(recordingFile, { signal }))
              return;
          }
          await delay(250, undefined, { signal });
        }
      };
      ipcMain.handle("capture:chunk", async (event, bytes) => {
        if (event.sender !== worker.webContents || !stream)
          throw new Error("Recorder stream is unavailable.");
        if (writeError) throw writeError;
        const current = stream;
        const buffer = Buffer.from(bytes);
        if (!buffer.length) return;
        await new Promise((resolve, reject) =>
          current.write(buffer, (error) => (error ? reject(error) : resolve())),
        );
        if (stream !== current) return;
        if (!rejectVideoCheck && writeTimer) watchWrites(RECORDING_WRITE_STALL);
      });
      const sources = async () =>
        (
          await desktopCapturer.getSources({
            types: ["screen", "window"],
            thumbnailSize: { width: 320, height: 180 },
          })
        ).map((s) => ({
          id: s.id,
          name: s.name,
          displayId: s.display_id,
          thumbnail: s.thumbnail.toDataURL(),
        }));
      const feedback = new RecordingFeedback({
        BrowserWindow,
        screen,
        onError: (error) => {
          if (ui && !ui.isDestroyed())
            ui.webContents.send(
              "notice",
              `Cannot show the recording border on the new display. ${error.message}`,
            );
        },
        sources: async () =>
          (
            await desktopCapturer.getSources({
              types: ["screen"],
              thumbnailSize: { width: 0, height: 0 },
            })
          ).map((s) => ({ id: s.id, displayId: s.display_id })),
      });
      const notify = (message) => {
        if (ui && !ui.isDestroyed()) ui.webContents.send("notice", message);
      };
      // The bubble window sends drags and size changes. They go through the
      // shared command service, as do commands from the UI, CLI, and MCP.
      const bubble = new CameraBubble({
        BrowserWindow,
        screen,
        ipcMain,
        onChange: (change) =>
          service
            .execute("bubble.set", change)
            .catch((error) => notify(error.message)),
        onDisplays: () => {
          if (service.bubble.visible)
            service
              .execute("bubble.set", {})
              .catch((error) => notify(error.message));
        },
        // A lost camera or a closed bubble window changes the shared state
        // through the same command as the UI.
        onGone: (message) =>
          service.execute("bubble.hide").then(
            () => notify(message),
            (error) => notify(`${message} ${error.message}`),
          ),
      });
      // The bubble window can use only the camera.
      const allowed = (contents, permission, mediaTypes) =>
        (contents === worker.webContents &&
          ["media", "display-capture"].includes(permission)) ||
        (bubble.owns(contents) &&
          permission === "media" &&
          Array.isArray(mediaTypes) &&
          mediaTypes.length > 0 &&
          mediaTypes.every((type) => type === "video"));
      session.defaultSession.setPermissionRequestHandler(
        (contents, permission, callback, details) =>
          callback(allowed(contents, permission, details?.mediaTypes)),
      );
      session.defaultSession.setPermissionCheckHandler(
        (contents, permission, _origin, details) =>
          allowed(
            contents,
            permission,
            details?.mediaType ? [details.mediaType] : [],
          ),
      );
      session.defaultSession.setDisplayMediaRequestHandler(
        async (request, callback) => {
          try {
            if (request.frame !== worker.webContents.mainFrame)
              return callback({});
            const available = await desktopCapturer.getSources({
              types: ["screen", "window"],
            });
            const source =
              available.find((s) => s.id === selected?.sourceId) ||
              (!selected?.sourceId &&
              selected?.cameraOnly &&
              selected?.systemAudio
                ? available.find((s) => s.id.startsWith("screen:"))
                : null);
            if (!source) return callback({});
            callback({
              video: source,
              ...(selected.systemAudio ? { audio: "loopback" } : {}),
            });
          } catch {
            callback({});
          }
        },
      );
      const closeStream = async () => {
        if (!stream) return;
        const current = stream;
        stream = null;
        if (writeError) {
          current.destroy();
          throw writeError;
        }
        await new Promise((resolve, reject) =>
          current.end((error) => (error ? reject(error) : resolve())),
        );
      };
      const capture = {
        sources,
        devices: () => rpc("devices"),
        start: async (options) => {
          await startCleanup;
          selected = options;
          stopped = false;
          writeError = null;
          captureError = null;
          await mkdir(path.join(root, "pending"), { recursive: true });
          file = path.join(root, "pending", randomUUID() + ".webm");
          stream = createWriteStream(file, { flags: "wx" });
          stream.on("error", (error) => {
            if (selected?.recordingId !== options.recordingId) return;
            writeError = error;
            reportCaptureFailure({
              recordingId: options.recordingId,
              error: error.message,
            });
          });
          try {
            const result = await rpc("start", options);
            if (captureError) throw captureError;
            const validation = new AbortController();
            try {
              await new Promise((resolve, reject) => {
                rejectVideoCheck = reject;
                watchWrites(NO_RECORDING_DATA);
                waitForVideo(stream, file, validation.signal).then(
                  resolve,
                  reject,
                );
              });
            } finally {
              rejectVideoCheck = undefined;
              validation.abort();
            }
            if (captureError) throw captureError;
            watchWrites(RECORDING_WRITE_STALL);
            return result;
          } catch (error) {
            // A stalled write can delay cleanup. Report the startup failure
            // now and let the next start wait for this writer to close.
            startCleanup = capture.cancel().catch(console.error);
            throw error;
          }
        },
        pause: async () => {
          clearWriteTimer();
          try {
            await rpc("pause");
          } catch (error) {
            if (!captureError) watchWrites(RECORDING_WRITE_STALL);
            throw error;
          }
        },
        resume: async () => {
          await rpc("resume");
          if (!captureError) watchWrites(RECORDING_WRITE_STALL);
        },
        stop: async () => {
          clearWriteTimer();
          if (!stopped) {
            try {
              await rpc("stop");
            } catch (error) {
              reportCaptureFailure({
                recordingId: selected.recordingId,
                error: error.message,
              });
              throw error;
            }
            stopped = true;
            feedback.update({ state: "stopped" });
            await closeStream();
          }
          if (writeError) throw writeError;
          return file;
        },
        cancel: async () => {
          clearWriteTimer();
          selected = undefined;
          feedback.update({ state: "idle" });
          try {
            await rpc("cancel");
          } finally {
            await closeStream().catch(() => {});
            if (file) await rm(file, { force: true });
            file = null;
            stopped = false;
          }
        },
      };
      await worker.loadFile(path.join(here, "capture.html"));
      const playbackPending = new Map();
      const playback = {
        request: async (action, args) => {
          const result = await new Promise((resolve, reject) => {
            const id = randomUUID();
            const timer = setTimeout(() => {
              playbackPending.delete(id);
              reject(new Error("The video preview did not respond."));
            }, 20000);
            playbackPending.set(id, { resolve, reject, timer });
            ui.webContents.send("playback:request", { id, action, args });
          });
          const enabled = action === "view" ? false : args.enabled;
          if (
            (action === "fullscreen" || action === "view") &&
            ui.isFullScreen() !== enabled
          ) {
            await new Promise((resolve, reject) => {
              const event = enabled ? "enter-full-screen" : "leave-full-screen";
              const done = () => {
                clearTimeout(timer);
                resolve();
              };
              const timer = setTimeout(() => {
                ui.removeListener(event, done);
                reject(new Error("Fullscreen did not respond."));
              }, 5000);
              ui.once(event, done);
              ui.setFullScreen(enabled);
            });
          }
          return result;
        },
      };
      const media = new Media({
        ffmpeg: process.env.FFMPEG_PATH || "ffmpeg",
        ffprobe: process.env.FFPROBE_PATH || "ffprobe",
      });
      const previews = new PreviewCache(root, media);
      const service = new Service({
        library: new Library(root),
        shortcutStore: new ShortcutStore(root),
        media,
        previews,
        inspection: new FrameInspection(media, previews),
        overview: new TimelineOverview(media, previews),
        transcription: new LocalTranscriber(root, media, {
          runner: new PythonSpeechRunner(),
        }),
        capture,
        playback,
        cameraBubble: bubble,
        recordingFeedback: {
          prepare: (options) => feedback.prepare(options),
          update: (recording) => {
            feedback.update(recording);
            if (ui && !ui.isDestroyed()) {
              ui.webContents.send("recording:state", recording);
              if (recording.state === "failed")
                ui.webContents.send(
                  "notice",
                  `Recording failed. ${recording.error}`,
                );
            }
          },
        },
      });
      ipcMain.on("capture:failed", (event, failure) => {
        if (event.sender !== worker.webContents) return;
        reportCaptureFailure(failure);
      });
      ipcMain.on("capture:ended", (event) => {
        if (event.sender !== worker.webContents) return;
        if (service.recording.state === "starting") {
          reportCaptureFailure({
            recordingId: service.recording.id,
            error: "A recording input ended before startup completed.",
          });
          return;
        }
        if (!["recording", "paused"].includes(service.recording.state)) return;
        service.execute("recording.stop").then(
          () =>
            ui.webContents.send(
              "notice",
              "The recording input ended. The app saved your video.",
            ),
          (error) =>
            ui.webContents.send(
              "notice",
              `The recording input ended. Select Stop and save to retry. ${error.message}`,
            ),
        );
      });
      const server = await serve(service, root);
      ui = new BrowserWindow({
        width: 1440,
        height: 940,
        minWidth: 1000,
        minHeight: 720,
        backgroundColor: "#1e2127",
        title: "Midnight Recorder",
        webPreferences: {
          preload: path.join(here, "preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      ui.setMenuBarVisibility(false);
      const trusted = (event) => {
        if (event.sender !== ui.webContents)
          throw new Error("Unknown app window.");
      };
      ipcMain.on("playback:reply", (event, { id, result, error }) => {
        trusted(event);
        const pending = playbackPending.get(id);
        if (!pending) return;
        clearTimeout(pending.timer);
        playbackPending.delete(id);
        if (error) pending.reject(new Error(error));
        else pending.resolve(result);
      });
      ipcMain.handle("command", (event, name, args) => {
        trusted(event);
        return service.execute(name, args);
      });
      ipcMain.handle("pick-import", async (event) => {
        trusted(event);
        return (
          (
            await dialog.showOpenDialog(ui, {
              properties: ["openFile"],
              filters: [
                { name: "Video", extensions: ["mp4", "webm", "mov", "mkv"] },
              ],
            })
          ).filePaths[0] || null
        );
      });
      ipcMain.handle("pick-export", async (event, title) => {
        trusted(event);
        return (
          (
            await dialog.showSaveDialog(ui, {
              defaultPath: path.join(
                root,
                "exports",
                title.replace(/[<>:"/\\|?*]/g, "_") + ".mp4",
              ),
              filters: [{ name: "MP4 video", extensions: ["mp4"] }],
            })
          ).filePath || null
        );
      });
      ui.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      ui.webContents.on("will-navigate", (event) => event.preventDefault());
      ui.on("close", (event) => {
        // An overview read is not the user's work, so it does not hold the
        // window open.
        if (
          service.recording.state !== "idle" ||
          [...service.jobs.values()].some(
            (j) => j.state === "running" && j.kind !== "overview",
          )
        ) {
          event.preventDefault();
          ui.webContents.send(
            "notice",
            service.recording.state !== "idle"
              ? "Stop or cancel the recording before closing."
              : "Wait for video processing to finish before closing.",
          );
        }
      });
      ui.on("closed", () => {
        service.overviewJobs.cancelAll();
        feedback.dispose();
        bubble.dispose();
        server.close();
        worker.destroy();
        app.quit();
      });
      app.on("second-instance", () => {
        ui.show();
        ui.focus();
      });
      await ui.loadFile(path.join(here, "../ui/index.html"));
    })
    .catch((error) => {
      console.error(error);
      app.exit(1);
    });
