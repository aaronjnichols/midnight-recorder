import { test } from "node:test";
import assert from "node:assert/strict";
import { agentResult } from "../src/application/agent-result.js";

const timeline = (past, future) => ({
  segments: [{ start: 0, end: 4 }],
  speed: 1,
  past: Array.from({ length: past }, () => ({ segments: [], big: "x" })),
  future: Array.from({ length: future }, () => ({ segments: [] })),
});

test("agent results give history counts in place of history snapshots", () => {
  const video = { id: "a", title: "A", timeline: timeline(3, 1) };
  const input = {
    video,
    videos: [video, { id: "b", timeline: timeline(0, 0) }],
    count: 2,
    nothing: null,
    text: "past",
  };
  const result = agentResult(input);
  assert.deepEqual(result.video.timeline, {
    segments: [{ start: 0, end: 4 }],
    speed: 1,
    history: { undo: 3, redo: 1 },
  });
  assert.deepEqual(result.videos[1].timeline.history, { undo: 0, redo: 0 });
  assert.equal(result.count, 2);
  assert.equal(result.nothing, null);
  assert.equal(result.text, "past");
  // The input does not change, so the caller can keep the full timeline.
  assert.equal(video.timeline.past.length, 3);
  assert.equal(input.videos[1].timeline.future.length, 0);
});

test("agent results keep objects that are not timelines", () => {
  // Only an object with both arrays is a timeline.
  const value = { past: [1], other: { future: [2] }, list: [1, "a", true] };
  assert.deepEqual(agentResult(value), value);
  assert.equal(agentResult(undefined), undefined);
  assert.equal(agentResult(5), 5);
  assert.deepEqual(agentResult([timeline(1, 0)]), [
    {
      segments: [{ start: 0, end: 4 }],
      speed: 1,
      history: { undo: 1, redo: 0 },
    },
  ]);
});
