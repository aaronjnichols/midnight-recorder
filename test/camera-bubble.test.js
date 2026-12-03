import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUBBLE_MARGIN,
  BUBBLE_SIZES,
  MAX_BUBBLE_SIZE,
  MIN_BUBBLE_SIZE,
  bubbleSize,
  cameraPlan,
  placeBubble,
} from "../src/domain/camera-bubble.js";

const primary = {
  id: "1",
  primary: true,
  workArea: { x: 0, y: 0, width: 1920, height: 1040 },
};
const second = {
  id: "2",
  primary: false,
  workArea: { x: 1920, y: 0, width: 1280, height: 1000 },
};

test("a new bubble goes to the lower-left corner of the primary display", () => {
  assert.deepEqual(placeBubble({ size: 240 }, [second, primary]), {
    x: BUBBLE_MARGIN,
    y: 1040 - 240 - BUBBLE_MARGIN,
    size: 240,
    displayId: "1",
  });
});

test("a bubble stays on the display that holds its center", () => {
  assert.deepEqual(
    placeBubble({ x: 2000, y: 100, size: 200 }, [primary, second]),
    { x: 2000, y: 100, size: 200, displayId: "2" },
  );
  // Most of the bubble is on the second display, so it moves fully onto it.
  assert.deepEqual(
    placeBubble({ x: 1850, y: 100, size: 200 }, [primary, second]),
    { x: 1920, y: 100, size: 200, displayId: "2" },
  );
});

test("a bubble out of all displays moves into the nearest work area", () => {
  assert.deepEqual(
    placeBubble({ x: -500, y: 2000, size: 160 }, [primary, second]),
    { x: 0, y: 1040 - 160, size: 160, displayId: "1" },
  );
  assert.deepEqual(
    placeBubble({ x: 4000, y: -300, size: 160 }, [primary, second]),
    { x: 1920 + 1280 - 160, y: 0, size: 160, displayId: "2" },
  );
});

test("a bubble is never larger than its display", () => {
  const small = { id: "3", workArea: { x: 0, y: 0, width: 300, height: 200 } };
  assert.deepEqual(placeBubble({ x: 0, y: 0, size: 480 }, [small]), {
    x: 0,
    y: 0,
    size: 200,
    displayId: "3",
  });
});

test("a resize keeps the bubble center", () => {
  assert.deepEqual(
    placeBubble({ x: 500, y: 500, size: 200, resizeFrom: 100 }, [primary]),
    { x: 450, y: 450, size: 200, displayId: "1" },
  );
});

test("bubble sizes are whole pixels in the permitted range", () => {
  assert.equal(bubbleSize(BUBBLE_SIZES.small), 160);
  assert.equal(bubbleSize(250.6), 251);
  assert.throws(() => bubbleSize(MIN_BUBBLE_SIZE - 1), /between/);
  assert.throws(() => bubbleSize(MAX_BUBBLE_SIZE + 1), /between/);
  assert.ok(
    Object.values(BUBBLE_SIZES).every(
      (size) => size >= MIN_BUBBLE_SIZE && size <= MAX_BUBBLE_SIZE,
    ),
  );
});

test("the camera plan puts the camera in a bubble only for screen recordings", () => {
  assert.equal(cameraPlan({ sourceId: "screen:1:0" }), "none");
  assert.equal(
    cameraPlan({ sourceId: "screen:1:0", cameraId: "default" }),
    "bubble",
  );
  assert.equal(
    cameraPlan({ sourceId: "window:5:0", cameraId: "default" }),
    "overlay",
  );
  assert.equal(cameraPlan({ cameraOnly: true }), "camera-only");
  assert.equal(
    cameraPlan({ cameraOnly: true, cameraId: "cam", sourceId: "screen:1:0" }),
    "camera-only",
  );
});
