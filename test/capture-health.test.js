import assert from "node:assert/strict";
import { mkdtemp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { _electron } from "playwright";

async function launch(t) {
  const root = await mkdtemp(path.join(tmpdir(), "midnight-capture-health-"));
  const app = await _electron.launch({
    args: [".", "--use-fake-device-for-media-stream"],
    env: { ...process.env, MIDNIGHT_DATA: root },
    timeout: 12000,
  });
  t.after(async () => {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  });

  const page =
    app.windows().find((page) => page.url().endsWith("/ui/index.html")) ||
    (await app.waitForEvent("window", {
      predicate: async (page) => {
        await page.waitForLoadState();
        return page.url().endsWith("/ui/index.html");
      },
    }));
  const worker = app
    .windows()
    .find((page) => page.url().endsWith("/capture.html"));
  await worker.evaluate(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...args) {
      window.testRecorder = this;
      const receive = this.ondataavailable;
      this.ondataavailable = (event) => {
        if (!window.suppressRecordingData) receive(event);
      };
      start.apply(this, args);
      if (window.failRecordingAtStartup)
        setTimeout(() => {
          this.dispatchEvent(
            new ErrorEvent("error", {
              error: new Error("Test encoder failure"),
            }),
          );
          this.stop();
        }, 50);
    };
  });
  const call = (name, args = {}) =>
    page.evaluate(
      ([name, args]) => window.midnight.execute(name, args),
      [name, args],
    );
  const suppressData = (suppress) =>
    worker.evaluate((value) => {
      window.suppressRecordingData = value;
    }, suppress);
  return { app, root, page, worker, call, suppressData };
}

async function failCameraRequests(worker, count, name = "NotReadableError") {
  await worker.evaluate(
    ({ count, name }) => {
      const open = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      window.cameraRequests = 0;
      window.cameraRequestIds = [];
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        if (constraints.video) {
          window.cameraRequestIds.push(constraints.video.deviceId?.exact);
          if (++window.cameraRequests <= count)
            throw new DOMException("Test camera startup error", name);
        }
        return open(constraints);
      };
    },
    { count, name },
  );
}

test(
  "camera startup retries a device read error once",
  { timeout: 25000 },
  async (t) => {
    const { call, worker } = await launch(t);
    const camera = (await call("capture.devices")).find(
      ({ kind }) => kind === "videoinput",
    );
    assert.ok(camera?.id);
    await failCameraRequests(worker, 1);
    assert.equal(
      (await call("recording.start", { cameraOnly: true, cameraId: camera.id }))
        .state,
      "recording",
    );
    assert.deepEqual(await worker.evaluate(() => window.cameraRequestIds), [
      camera.id,
      camera.id,
    ]);
    const video = await call("recording.stop");
    assert.ok(video.metadata.duration > 0);
  },
);

test(
  "camera startup reports a persistent device read error",
  { timeout: 25000 },
  async (t) => {
    const { call, worker } = await launch(t);
    await failCameraRequests(worker, 2);
    await assert.rejects(
      call("recording.start", { cameraOnly: true }),
      /Could not open the selected camera.*Test camera startup error/,
    );
    assert.equal(await worker.evaluate(() => window.cameraRequests), 2);
    assert.equal((await call("app.status")).recording.state, "idle");
  },
);

test(
  "camera startup does not retry denied access",
  { timeout: 25000 },
  async (t) => {
    const { call, worker } = await launch(t);
    await failCameraRequests(worker, 2, "NotAllowedError");
    await assert.rejects(
      call("recording.start", { cameraOnly: true }),
      /Could not open the selected camera.*Test camera startup error/,
    );
    assert.equal(await worker.evaluate(() => window.cameraRequests), 1);
  },
);

test(
  "capture without a first write fails before the app reports Recording",
  { timeout: 25000 },
  async (t) => {
    const { call, root, suppressData } = await launch(t);
    await suppressData(true);
    await assert.rejects(
      call("recording.start", { cameraOnly: true }),
      /No readable video reached the recording file/,
    );
    const status = await call("app.status");
    assert.equal(status.recording.state, "idle");
    assert.match(
      status.recording.error,
      /No readable video reached the recording file/,
    );
    await suppressData(false);
    await call("recording.start", { cameraOnly: true });
    assert.equal((await readdir(path.join(root, "pending"))).length, 1);
    await call("recording.cancel");
  },
);

test(
  "a write that never replies cannot hide the startup error",
  { timeout: 22000 },
  async (t) => {
    const { app, call } = await launch(t);
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler("capture:chunk");
      ipcMain.handle("capture:chunk", () => new Promise(() => {}));
    });
    await assert.rejects(
      call("recording.start", { cameraOnly: true }),
      /No readable video reached the recording file/,
    );
    assert.equal((await call("app.status")).recording.state, "idle");
  },
);

test(
  "an encoder startup error reaches the app before it reports Recording",
  { timeout: 25000 },
  async (t) => {
    const { call, worker, suppressData } = await launch(t);
    await suppressData(true);
    await worker.evaluate(() => {
      window.failRecordingAtStartup = true;
    });
    await assert.rejects(
      call("recording.start", { cameraOnly: true }),
      /Test encoder failure/,
    );
    assert.equal((await call("app.status")).recording.state, "idle");
  },
);

test(
  "the app reports a write stall after resume and can save earlier footage",
  { timeout: 40000 },
  async (t) => {
    const { app, call, root, page, suppressData } = await launch(t);
    await call("recording.start", { cameraOnly: true });
    const overlay = app
      .windows()
      .find((page) => page.url().endsWith("/recording-feedback.html"));
    const pending = path.join(root, "pending");
    const [file] = await readdir(pending);
    assert.ok((await stat(path.join(pending, file))).size > 0);
    await call("recording.pause");
    await suppressData(true);
    await new Promise((resolve) => setTimeout(resolve, 8500));
    assert.equal((await call("app.status")).recording.state, "paused");
    await call("recording.resume");
    await page
      .locator("#record-status")
      .getByText("Recording failed", { exact: true })
      .waitFor({ timeout: 16000 });
    await overlay.getByText("Recording failed", { exact: true }).waitFor();
    assert.equal(
      await overlay
        .locator("#border")
        .evaluate((element) => getComputedStyle(element).borderTopWidth),
      "0px",
    );
    const status = await call("app.status");
    assert.equal(status.recording.state, "failed");
    assert.match(
      status.recording.error,
      /Recording data stopped reaching the file/,
    );
    const saved = await call("recording.stop");
    assert.ok(saved.metadata.duration > 0);
    assert.equal(overlay.isClosed(), true);
  },
);
