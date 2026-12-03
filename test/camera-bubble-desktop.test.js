import { test } from "node:test";
import assert from "node:assert/strict";
import { _electron } from "playwright";
import { mkdir, mkdtemp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";

async function launch(t, name) {
  await mkdir(".local", { recursive: true });
  const root = await mkdtemp(path.resolve(".local", name));
  const app = await _electron.launch({
    args: [".", "--use-fake-device-for-media-stream"],
    env: { ...process.env, MIDNIGHT_DATA: root },
  });
  t.after(async () => {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  });
  const page =
    app.windows().find((p) => p.url().endsWith("/ui/index.html")) ||
    (await app.waitForEvent("window", {
      predicate: async (p) => {
        await p.waitForLoadState();
        return p.url().endsWith("/ui/index.html");
      },
    }));
  const call = (name, args = {}) =>
    page.evaluate(
      ([name, args]) => window.midnight.execute(name, args),
      [name, args],
    );
  return { app, page, call };
}

const bubbleWindow = (app) =>
  app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(
      (w) => w.getTitle() === "Midnight camera bubble",
    );
    return win
      ? {
          bounds: win.getBounds(),
          visible: win.isVisible(),
          onTop: win.isAlwaysOnTop(),
          focusable: win.isFocusable(),
        }
      : null;
  });

async function until(check, message, timeout = 8000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(message);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

test(
  "the camera bubble shows before recording and the user can drag and resize it",
  { timeout: 45000 },
  async (t) => {
    const { app, page, call } = await launch(t, "bubble-");
    await page.waitForSelector('#source option[value^="screen:"]', {
      state: "attached",
    });
    await page.waitForSelector(
      '#camera option[value="default"], #camera option:nth-child(2)',
      {
        state: "attached",
      },
    );
    const opened = app.waitForEvent("window", {
      predicate: (p) => p.url().endsWith("/camera-bubble.html"),
    });
    const cameraId = await page
      .locator("#camera option")
      .nth(1)
      .getAttribute("value");
    await page.locator("#camera").selectOption(cameraId);
    const bubble = await opened;
    const shown = await until(async () => {
      const status = (await call("app.status")).bubble;
      return status.visible && status;
    }, "The bubble did not show.");
    assert.equal(shown.cameraId, cameraId);
    assert.equal(shown.size, 240);
    await bubble.waitForFunction(() => {
      const video = document.querySelector("#camera");
      return video.readyState >= 2 && video.videoWidth > 0;
    });
    const native = await bubbleWindow(app);
    assert.deepEqual(native.bounds, {
      x: shown.x,
      y: shown.y,
      width: 240,
      height: 240,
    });
    assert.equal(native.visible, true);
    assert.equal(native.onTop, true);
    assert.equal(native.focusable, false, "A click must not take focus.");

    // Drag the bubble with the pointer. Test pointer positions are relative to
    // the window, and the window moves, so each step converts a desktop point.
    const grab = { x: 120, y: 60 };
    await bubble.mouse.move(grab.x, grab.y);
    await bubble.mouse.down();
    for (const step of [1, 2, 3, 4]) {
      const point = {
        x: shown.x + grab.x + 25 * step,
        y: shown.y + grab.y - 15 * step,
      };
      const { bounds } = await bubbleWindow(app);
      await bubble.mouse.move(point.x - bounds.x, point.y - bounds.y);
      await until(async () => {
        const now = (await bubbleWindow(app)).bounds;
        return now.x === point.x - grab.x && now.y === point.y - grab.y;
      }, "The bubble did not follow the pointer.");
    }
    await bubble.mouse.up();
    const dragged = await until(async () => {
      const status = (await call("app.status")).bubble;
      return status.x !== shown.x && status;
    }, "A drag did not move the bubble.");
    assert.equal(dragged.x, shown.x + 100);
    assert.equal(dragged.y, shown.y - 60);
    assert.deepEqual((await bubbleWindow(app)).bounds, {
      x: dragged.x,
      y: dragged.y,
      width: 240,
      height: 240,
    });

    // A size button changes the size and keeps the center.
    await bubble.mouse.move(120, 120);
    await bubble.locator('[data-size="large"]').click();
    const large = await until(async () => {
      const status = (await call("app.status")).bubble;
      return status.size === 360 && status;
    }, "The size button did not resize the bubble.");
    assert.equal((await bubbleWindow(app)).bounds.width, 360);
    assert.equal(
      await bubble.locator('[data-size="large"]').getAttribute("aria-pressed"),
      "true",
    );
    assert.ok(Math.abs(large.x + 180 - (dragged.x + 120)) <= 1);

    // An agent command moves the same window.
    const moved = await call("bubble.set", { x: shown.x, y: shown.y - 200 });
    assert.deepEqual((await bubbleWindow(app)).bounds, {
      x: moved.x,
      y: moved.y,
      width: 360,
      height: 360,
    });

    // Camera only and Off hide the bubble and release the camera.
    await page.locator("#camera-only").check();
    await until(
      async () => !(await bubbleWindow(app)),
      "Camera only did not hide the bubble.",
    );
    await page.locator("#camera-only").uncheck();
    await until(bubbleWindow.bind(null, app), "The bubble did not come back.");
    assert.equal((await call("app.status")).bubble.size, 360);
    await page.locator("#camera").selectOption("");
    await until(
      async () => !(await bubbleWindow(app)),
      "Off did not hide the bubble.",
    );
    assert.equal((await call("app.status")).bubble.visible, false);

    // A lost camera closes the bubble and tells the user.
    const again = app.waitForEvent("window", {
      predicate: (p) => p.url().endsWith("/camera-bubble.html"),
    });
    await page.locator("#camera").selectOption(cameraId);
    const reopened = await again;
    await until(
      async () => (await call("app.status")).bubble.visible,
      "The bubble did not show again.",
    );
    // The window closes at once, so the event comes after this call returns.
    await reopened.evaluate(() =>
      setTimeout(() =>
        document
          .querySelector("#camera")
          .srcObject.getVideoTracks()[0]
          .dispatchEvent(new Event("ended")),
      ),
    );
    await until(
      async () =>
        !(await bubbleWindow(app)) &&
        !(await call("app.status")).bubble.visible,
      "A lost camera did not close the bubble.",
    );
    await page.getByText("The camera stopped.").first().waitFor();
  },
);

test(
  "a screen recording includes the camera bubble at its position",
  { timeout: 45000 },
  async (t) => {
    const { app, call } = await launch(t, "bubble-record-");
    const display = await app.evaluate(({ screen }) => {
      const d = screen.getPrimaryDisplay();
      return { id: String(d.id), bounds: d.bounds };
    });
    const sources = await call("capture.sources");
    const source =
      sources.find((s) => s.displayId === display.id) ||
      sources.find((s) => s.id.startsWith("screen:"));
    const placed = await call("bubble.set", { size: 240 });
    assert.equal(placed.visible, false);
    await call("recording.start", { sourceId: source.id, cameraId: "default" });
    const bubble = (await call("app.status")).bubble;
    assert.equal(bubble.visible, true);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await call("bubble.hide");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const video = await call("recording.stop");

    const scale = video.metadata.width / display.bounds.width;
    const crop = [
      Math.round(bubble.size * 0.5 * scale),
      Math.round(bubble.size * 0.5 * scale),
      Math.round((bubble.x - display.bounds.x + bubble.size * 0.25) * scale),
      Math.round((bubble.y - display.bounds.y + bubble.size * 0.25) * scale),
    ].join(":");
    const frame = (seconds) =>
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-ss",
        String(seconds),
        "-i",
        video.path,
        "-frames:v",
        "1",
        "-vf",
        `crop=${crop},scale=16:16,format=gray`,
        "-f",
        "rawvideo",
        "pipe:1",
      ]);
    const withBubble = frame(1);
    const without = frame(Math.max(video.metadata.duration - 0.4, 2.2));
    const difference =
      withBubble.reduce(
        (sum, value, i) => sum + Math.abs(value - without[i]),
        0,
      ) / withBubble.length;
    assert.ok(
      difference > 10,
      `The recording does not show the bubble. Difference ${difference}.`,
    );
  },
);
