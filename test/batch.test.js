import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";
import { Service, commands } from "../src/application/service.js";
import { Library } from "../src/adapters/library.js";
import {
  createTimeline,
  cut,
  undo,
  redo,
  asOneStep,
} from "../src/domain/timeline.js";

async function setup() {
  await mkdir(".local/claude-editing", { recursive: true });
  const root = await mkdtemp(path.resolve(".local/claude-editing", "batch-"));
  const source = path.join(root, "input.webm");
  await writeFile(source, "video");
  const service = new Service({
    library: new Library(path.join(root, "data")),
    media: { probe: async () => ({ duration: 20, width: 640, height: 360 }) },
  });
  const video = await service.execute("library.import", { path: source });
  return { service, video };
}

test("many changes become one history step", () => {
  const before = cut(createTimeline(10), 1, 2);
  const after = cut(cut(before, 5, 6), 2, 3);
  const one = asOneStep(before, after);
  assert.deepEqual(one.segments, after.segments);
  assert.equal(one.past.length, before.past.length + 1);
  assert.deepEqual(one.future, []);
  assert.deepEqual(undo(one).segments, before.segments);
  assert.deepEqual(redo(undo(one)).segments, after.segments);
  // No change adds no step.
  assert.equal(asOneStep(before, before), before);
});

test("edit.batch is in the shared catalog with a step list", () => {
  const command = commands.find((c) => c.name === "edit.batch");
  assert.ok(command);
  assert.deepEqual(command.inputSchema.required, ["id", "steps"]);
  const steps = command.inputSchema.properties.steps;
  assert.equal(steps.type, "array");
  assert.ok(steps.maxItems >= 100);
  for (const name of [
    "edit.cut",
    "element.add",
    "element.update",
    "captions.update",
    "captions.delete",
  ])
    assert.ok(steps.items.properties.command.enum.includes(name), name);
  assert.ok(!steps.items.properties.command.enum.includes("edit.batch"));
  assert.ok(!steps.items.properties.command.enum.includes("edit.undo"));
});

test("edit.batch applies cuts, elements, and captions as one undo step", async () => {
  const { service, video } = await setup();
  await service.execute("captions.add", {
    id: video.id,
    text: "Old text",
    start: 12,
    end: 14,
  });
  const before = await service.execute("library.get", { id: video.id });
  const [cue] = before.timeline.captions.cues;
  const { revision } = await service.execute("element.list", { id: video.id });
  const result = await service.execute("edit.batch", {
    id: video.id,
    revision,
    steps: [
      // Later cuts first, so the earlier times stay correct.
      { command: "edit.cut", args: { start: 8, end: 9 } },
      { command: "edit.cut", args: { start: 2, end: 3 } },
      {
        command: "element.add",
        args: { type: "text", text: "Step 1", start: 0, end: 3 },
      },
      {
        command: "element.add",
        args: {
          type: "rectangle",
          start: 1,
          end: 4,
          x: 0.1,
          y: 0.1,
          width: 0.2,
          height: 0.2,
        },
      },
      { command: "captions.update", args: { cueId: cue.id, text: "New" } },
      { command: "captions.add", args: { text: "Added", start: 1, end: 2 } },
    ],
  });
  assert.deepEqual(result.timeline.segments, [
    { start: 0, end: 2 },
    { start: 3, end: 8 },
    { start: 9, end: 20 },
  ]);
  assert.equal(result.timeline.elements.length, 2);
  assert.equal(result.timeline.captions.cues.length, 2);
  assert.equal(result.timeline.past.length, before.timeline.past.length + 1);
  assert.deepEqual(
    result.steps.map((s) => s.command),
    [
      "edit.cut",
      "edit.cut",
      "element.add",
      "element.add",
      "captions.update",
      "captions.add",
    ],
  );
  assert.equal(result.steps[2].elementId, result.timeline.elements[0].id);
  assert.equal(result.steps[3].elementId, result.timeline.elements[1].id);
  assert.ok(
    result.timeline.captions.cues.some((c) => c.id === result.steps[5].cueId),
  );
  assert.ok(result.revision);
  assert.ok(Array.isArray(result.elementPlacement));
  // One undo returns to the state before the batch.
  const undone = await service.execute("edit.undo", { id: video.id });
  assert.deepEqual(undone.timeline.segments, before.timeline.segments);
  assert.deepEqual(undone.timeline.elements ?? [], []);
  assert.deepEqual(
    undone.timeline.captions.cues.map((c) => c.text),
    ["Old text"],
  );
});

test("a failed step or an old revision saves nothing", async () => {
  const { service, video } = await setup();
  const before = await service.execute("library.get", { id: video.id });
  await assert.rejects(
    service.execute("edit.batch", {
      id: video.id,
      steps: [
        { command: "edit.cut", args: { start: 2, end: 3 } },
        { command: "element.update", args: { elementId: "missing", x: 0.2 } },
      ],
    }),
    /Step 2 \(element\.update\).*Nothing was saved/,
  );
  await assert.rejects(
    service.execute("edit.batch", {
      id: video.id,
      steps: [{ command: "edit.cut", args: { start: "2", end: 3 } }],
    }),
    /Step 1 \(edit\.cut\): Invalid start/,
  );
  await assert.rejects(
    service.execute("edit.batch", {
      id: video.id,
      steps: [{ command: "edit.undo", args: {} }],
    }),
    /Step 1: .*edit\.undo/,
  );
  await assert.rejects(
    service.execute("edit.batch", {
      id: video.id,
      steps: [{ command: "edit.cut", args: { id: "other", start: 2, end: 3 } }],
    }),
    /Step 1 \(edit\.cut\): .*id/,
  );
  await assert.rejects(
    service.execute("edit.batch", { id: video.id, steps: [] }),
    /at least one step/,
  );
  const { revision } = await service.execute("element.list", { id: video.id });
  await service.execute("edit.cut", { id: video.id, start: 5, end: 6 });
  await assert.rejects(
    service.execute("edit.batch", {
      id: video.id,
      revision,
      steps: [{ command: "edit.cut", args: { start: 2, end: 3 } }],
    }),
    /changed/,
  );
  const after = await service.execute("library.get", { id: video.id });
  assert.equal(after.timeline.past.length, before.timeline.past.length + 1);
  assert.deepEqual(after.timeline.segments, [
    { start: 0, end: 5 },
    { start: 6, end: 20 },
  ]);
});
