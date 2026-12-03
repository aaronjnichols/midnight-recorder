// The result of a command for an agent (CLI and MCP). A timeline keeps up to
// 100 full snapshots for undo and redo. An agent needs only their counts, and
// the snapshots can make one result many megabytes. The CLI and MCP client
// applies this function. The server and the editor window keep the full
// timeline.
//
// An object with a `past` array and a `future` array is a timeline. In the
// result, these arrays change to `history: { undo, redo }`. The input does not
// change.
export function agentResult(value) {
  if (Array.isArray(value)) return value.map(agentResult);
  if (!value || typeof value !== "object" || value.constructor !== Object)
    return value;
  const timeline = Array.isArray(value.past) && Array.isArray(value.future);
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (timeline && (key === "past" || key === "future")) continue;
    result[key] = agentResult(item);
  }
  if (timeline)
    result.history = { undo: value.past.length, redo: value.future.length };
  return result;
}
