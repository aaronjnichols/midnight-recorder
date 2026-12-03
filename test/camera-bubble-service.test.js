import { test } from "node:test";
import assert from "node:assert/strict";
import { Service, commands } from "../src/application/service.js";

const display = {
  id: "1",
  primary: true,
  workArea: { x: 0, y: 0, width: 1920, height: 1040 },
};

function fakeBubble() {
  const calls = [];
  return {
    calls,
    displays: () => [display],
    show: async (placed) => calls.push(["show", placed]),
    hide: async () => calls.push(["hide"]),
  };
}

function fakeCapture(started) {
  return {
    start: async (options) => started.push(options),
    pause: async () => {},
    resume: async () => {},
    stop: async () => "pending.webm",
    cancel: async () => {},
  };
}

test("the bubble commands are available to the CLI and MCP", () => {
  const names = commands.map((command) => command.name);
  for (const name of ["bubble.show", "bubble.hide", "bubble.set"])
    assert.ok(names.includes(name), name);
});

test("bubble.show, bubble.set, and bubble.hide control one shared bubble", async () => {
  const cameraBubble = fakeBubble();
  const service = new Service({ cameraBubble });
  assert.deepEqual((await service.execute("app.status")).bubble, {
    visible: false,
    size: 240,
  });

  const shown = await service.execute("bubble.show", { cameraId: "cam-1" });
  assert.deepEqual(shown, {
    visible: true,
    cameraId: "cam-1",
    x: 24,
    y: 1040 - 240 - 24,
    size: 240,
    displayId: "1",
  });
  assert.deepEqual(cameraBubble.calls.at(-1), [
    "show",
    { cameraId: "cam-1", x: 24, y: 776, size: 240 },
  ]);

  // A drag reports the new position. The service keeps the bubble on screen.
  const moved = await service.execute("bubble.set", { x: 1800, y: 300 });
  assert.equal(moved.x, 1920 - 240);
  assert.equal(moved.y, 300);

  // A resize keeps the center of the bubble.
  const resized = await service.execute("bubble.set", { size: 160 });
  assert.deepEqual([resized.x, resized.y, resized.size], [1680 + 40, 340, 160]);

  await assert.rejects(
    () => service.execute("bubble.set", { size: 20 }),
    /between/,
  );

  assert.deepEqual(await service.execute("bubble.hide"), {
    ...resized,
    visible: false,
  });
  assert.deepEqual(cameraBubble.calls.at(-1), ["hide"]);
  assert.equal((await service.execute("app.status")).bubble.visible, false);

  // A change while the bubble is hidden is kept for the next show.
  const calls = cameraBubble.calls.length;
  await service.execute("bubble.set", { size: 360 });
  assert.equal(cameraBubble.calls.length, calls);
  const again = await service.execute("bubble.show");
  assert.equal(again.size, 360);
  assert.equal(again.cameraId, "cam-1");
});

test("bubble.show needs a camera", async () => {
  const service = new Service({ cameraBubble: fakeBubble() });
  await assert.rejects(() => service.execute("bubble.show"), /camera/i);
});

test("a failed bubble stays hidden and reports the camera error", async () => {
  const cameraBubble = {
    ...fakeBubble(),
    show: async () => {
      throw new Error("Could not open the camera.");
    },
  };
  const service = new Service({ cameraBubble });
  await assert.rejects(
    () => service.execute("bubble.show", { cameraId: "cam-1" }),
    /Could not open/,
  );
  assert.equal((await service.execute("app.status")).bubble.visible, false);
});

test("a screen recording with a camera shows the bubble and does not draw a second circle", async () => {
  const cameraBubble = fakeBubble();
  const started = [];
  const service = new Service({ cameraBubble, capture: fakeCapture(started) });
  await service.execute("recording.start", {
    sourceId: "screen:1:0",
    cameraId: "cam-2",
  });
  assert.equal((await service.execute("app.status")).bubble.visible, true);
  assert.equal(cameraBubble.calls[0][1].cameraId, "cam-2");
  assert.equal(started[0].cameraOverlay, false);
});

test("a window recording draws the camera into the video and shows no bubble", async () => {
  const cameraBubble = fakeBubble();
  const started = [];
  const service = new Service({ cameraBubble, capture: fakeCapture(started) });
  await service.execute("recording.start", {
    sourceId: "window:4:0",
    cameraId: "cam-2",
  });
  assert.deepEqual(cameraBubble.calls, []);
  assert.equal(started[0].cameraOverlay, true);
});

test("a recording without a camera does not touch the bubble", async () => {
  const cameraBubble = fakeBubble();
  const started = [];
  const service = new Service({ cameraBubble, capture: fakeCapture(started) });
  await service.execute("recording.start", { sourceId: "screen:1:0" });
  assert.deepEqual(cameraBubble.calls, []);
  assert.equal(started[0].cameraOverlay, false);
});

test("a failed camera change hides the bubble in the shared state", async () => {
  let fail = false;
  const cameraBubble = {
    ...fakeBubble(),
    show: async () => {
      if (fail) throw new Error("Could not open the camera.");
    },
  };
  const service = new Service({ cameraBubble });
  await service.execute("bubble.show", { cameraId: "cam-1" });
  fail = true;
  await assert.rejects(
    () => service.execute("bubble.show", { cameraId: "cam-2" }),
    /Could not open/,
  );
  assert.equal((await service.execute("app.status")).bubble.visible, false);
});

test("the bubble goes to the display of the screen source", async () => {
  const second = {
    id: "2",
    primary: false,
    workArea: { x: 1920, y: 0, width: 1280, height: 1000 },
  };
  const cameraBubble = { ...fakeBubble(), displays: () => [display, second] };
  const started = [];
  const service = new Service({
    cameraBubble,
    capture: {
      ...fakeCapture(started),
      sources: async () => [
        { id: "screen:1:0", displayId: "1" },
        { id: "screen:2:0", displayId: "2" },
        { id: "window:5:0", displayId: "" },
      ],
    },
  });
  const shown = await service.execute("bubble.show", {
    cameraId: "cam-1",
    sourceId: "screen:2:0",
  });
  assert.deepEqual([shown.displayId, shown.x, shown.y], ["2", 1944, 736]);

  // A move on the same display stays.
  await service.execute("bubble.set", { x: 2500, y: 100 });
  await service.execute("recording.start", {
    sourceId: "screen:2:0",
    cameraId: "cam-1",
  });
  assert.deepEqual([(await service.execute("app.status")).bubble.x], [2500]);
  await service.execute("recording.cancel");

  // A recording of the other display moves the bubble onto that display.
  await service.execute("recording.start", {
    sourceId: "screen:1:0",
    cameraId: "cam-1",
  });
  const moved = (await service.execute("app.status")).bubble;
  assert.deepEqual([moved.displayId, moved.x, moved.y], ["1", 24, 776]);
});

test("the bubble closes when the recording stops or is cancelled and keeps its position", async () => {
  const cameraBubble = fakeBubble();
  const started = [];
  const service = new Service({
    cameraBubble,
    capture: fakeCapture(started),
    media: { probe: async () => ({ duration: 2 }) },
    library: { import: async () => ({ id: "saved" }) },
  });
  const options = { sourceId: "screen:1:0", cameraId: "cam-1" };
  await service.execute("recording.start", options);
  await service.execute("bubble.set", { x: 600, y: 400 });
  assert.equal((await service.execute("recording.stop")).id, "saved");
  const stopped = (await service.execute("app.status")).bubble;
  assert.equal(stopped.visible, false);
  assert.deepEqual(cameraBubble.calls.at(-1), ["hide"]);

  // The next recording shows the bubble again at the same position.
  await service.execute("recording.countdown", options);
  const shown = (await service.execute("app.status")).bubble;
  assert.deepEqual([shown.visible, shown.x, shown.y], [true, 600, 400]);
  await service.execute("recording.cancel");
  assert.equal((await service.execute("app.status")).bubble.visible, false);
});

test("a recording without the bubble does not close a bubble that an agent opened", async () => {
  const cameraBubble = fakeBubble();
  const started = [];
  const service = new Service({
    cameraBubble,
    capture: fakeCapture(started),
    media: { probe: async () => ({ duration: 2 }) },
    library: { import: async () => ({ id: "saved" }) },
  });
  await service.execute("bubble.show", { cameraId: "cam-1" });
  await service.execute("recording.start", { cameraOnly: true });
  await service.execute("recording.stop");
  assert.equal((await service.execute("app.status")).bubble.visible, true);
});

test("cancel of an active recording closes the bubble", async () => {
  const cameraBubble = fakeBubble();
  const service = new Service({ cameraBubble, capture: fakeCapture([]) });
  await service.execute("recording.start", {
    sourceId: "screen:1:0",
    cameraId: "cam-1",
  });
  await service.execute("recording.cancel");
  assert.equal((await service.execute("app.status")).bubble.visible, false);
});

test("a bubble that does not close does not break the stop", async () => {
  const cameraBubble = {
    ...fakeBubble(),
    hide: async () => {
      throw new Error("Window error.");
    },
  };
  const service = new Service({
    cameraBubble,
    capture: fakeCapture([]),
    media: { probe: async () => ({ duration: 2 }) },
    library: { import: async () => ({ id: "saved" }) },
  });
  await service.execute("recording.start", {
    sourceId: "screen:1:0",
    cameraId: "cam-1",
  });
  assert.equal((await service.execute("recording.stop")).id, "saved");
  assert.equal((await service.execute("app.status")).recording.state, "idle");
});
