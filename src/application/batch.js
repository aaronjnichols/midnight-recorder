// Many edits in one command, saved as one history step. Agents use this to
// make a planned set of cuts, elements, and caption changes without a command
// and an undo step for each change.
import { randomUUID } from "node:crypto";
import * as timeline from "../domain/timeline.js";
import { editRevision, revisionMatches } from "../domain/inspection.js";
import {
  addElement,
  updateElement,
  removeElement,
  orderElement,
} from "../domain/elements.js";
import {
  addCue,
  updateCue,
  deleteCue,
  configureCaptions,
} from "../domain/captions.js";
import { checkExpectedText, elementPlacement } from "./elements.js";

export const BATCH_LIMIT = 200;

// The commands that a batch step can use. Each step has the same arguments
// as the command, without id.
export const BATCH_STEPS = [
  "edit.trim",
  "edit.cut",
  "edit.configure",
  "element.add",
  "element.update",
  "element.remove",
  "element.order",
  "captions.add",
  "captions.update",
  "captions.delete",
  "captions.configure",
];

export const batchCommands = [
  {
    name: "edit.batch",
    description: `Apply many edits in one command. All steps save as one history step, so one edit.undo removes all of them. Each step has a command and its arguments, without id. Each step sees the result of the steps before it. Times of edit.trim and edit.cut are edited times, so give cuts from the end of the video to the start. If a step fails, nothing is saved, and the error gives the step number. At most ${BATCH_LIMIT} steps. The result gives the video, the revision, and for each step the new elementId or cueId.`,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Video ID." },
        revision: {
          type: "string",
          description:
            "Optional revision from element.list, captions.list, or library.revision. Reject the batch if the edits changed. A transcript revision rejects only a changed trim, cut, speed, or mute.",
        },
        steps: {
          type: "array",
          description: "The edits, in order.",
          minItems: 1,
          maxItems: BATCH_LIMIT,
          items: {
            type: "object",
            properties: {
              command: {
                type: "string",
                enum: BATCH_STEPS,
                description: "The command of this step.",
              },
              args: {
                type: "object",
                description:
                  "The arguments of the command, without id. See the schema of the command.",
              },
            },
            required: ["command"],
            additionalProperties: false,
          },
        },
      },
      required: ["id", "steps"],
      additionalProperties: false,
    },
  },
];

// One step on the timeline. Returns the new timeline and the step result.
function applyStep(current, sourceDuration, command, args) {
  const { id: _, ...values } = args;
  switch (command) {
    case "edit.trim":
    case "edit.cut":
      return {
        timeline: timeline[command.slice(5)](current, args.start, args.end),
      };
    case "edit.configure":
      return { timeline: timeline.configure(current, values) };
    case "element.add": {
      const elementId = randomUUID();
      return {
        timeline: addElement(current, sourceDuration, elementId, values),
        elementId,
      };
    }
    case "element.update": {
      const { elementId, expectedText, ...change } = values;
      checkExpectedText(current, elementId, expectedText);
      return {
        timeline: updateElement(current, sourceDuration, elementId, change),
        elementId,
      };
    }
    case "element.remove":
      return {
        timeline: removeElement(current, values.elementId),
        elementId: values.elementId,
      };
    case "element.order":
      return {
        timeline: orderElement(current, values.elementId, values.index),
        elementId: values.elementId,
      };
    case "captions.add": {
      const cueId = randomUUID();
      return {
        timeline: addCue(current, sourceDuration, cueId, values),
        cueId,
      };
    }
    case "captions.update": {
      const { cueId, ...change } = values;
      return {
        timeline: updateCue(current, sourceDuration, cueId, change),
        cueId,
      };
    }
    case "captions.delete":
      return { timeline: deleteCue(current, values.cueId), cueId: values.cueId };
    case "captions.configure":
      return { timeline: configureCaptions(current, values) };
  }
  throw new Error(`Command has no batch handler: ${command}.`);
}

// `check(command, args)` validates the arguments of one step against the
// schema of its command.
export async function executeBatch(service, args, check) {
  const { library } = service;
  const video = await library.get(args.id);
  if (args.revision && !revisionMatches(video, args.revision))
    throw new Error(
      "The video edits changed. Read element.list or library.revision again.",
    );
  if (!args.steps.length) throw new Error("Give at least one step.");
  if (args.steps.length > BATCH_LIMIT)
    throw new Error(`A batch can have at most ${BATCH_LIMIT} steps.`);
  let current = video.timeline;
  const results = [];
  args.steps.forEach((step, index) => {
    const number = index + 1;
    if (!step || typeof step !== "object" || Array.isArray(step))
      throw new Error(`Step ${number}: a step must be an object.`);
    const { command, args: stepArgs = {}, ...extra } = step;
    if (Object.keys(extra).length)
      throw new Error(
        `Step ${number}: unknown key ${Object.keys(extra)[0]}. A step has command and args.`,
      );
    if (!BATCH_STEPS.includes(command))
      throw new Error(
        `Step ${number}: ${command} cannot be in a batch. Use one of: ${BATCH_STEPS.join(", ")}.`,
      );
    try {
      if (!stepArgs || typeof stepArgs !== "object" || Array.isArray(stepArgs))
        throw new Error("args must be an object.");
      if ("id" in stepArgs)
        throw new Error("Do not give id in a step. The batch id names the video.");
      const full = { ...stepArgs, id: video.id };
      check(command, full);
      const { timeline: next, ...result } = applyStep(
        current,
        video.metadata.duration,
        command,
        full,
      );
      current = next;
      results.push({ command, ...result });
    } catch (error) {
      throw new Error(
        `Step ${number} (${command}): ${error.message} Nothing was saved.`,
      );
    }
  });
  const edited = timeline.asOneStep(video.timeline, current);
  const saved =
    edited === video.timeline
      ? video
      : await library.update(video.id, { timeline: edited });
  return {
    ...saved,
    revision: editRevision(saved),
    steps: results,
    elementPlacement: elementPlacement(saved),
    videoFades: timeline.videoFades(saved.timeline),
  };
}
