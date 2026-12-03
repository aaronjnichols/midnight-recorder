// The camera bubble is a round camera view on the desktop. A screen recording
// captures it at the position where the user puts it.

export const BUBBLE_SIZES = { small: 160, medium: 240, large: 360 };
export const MIN_BUBBLE_SIZE = 120;
export const MAX_BUBBLE_SIZE = 480;
export const BUBBLE_MARGIN = 24;

export function bubbleSize(size) {
  if (
    !Number.isFinite(size) ||
    size < MIN_BUBBLE_SIZE ||
    size > MAX_BUBBLE_SIZE
  )
    throw new Error(
      `Bubble size must be between ${MIN_BUBBLE_SIZE} and ${MAX_BUBBLE_SIZE} pixels.`,
    );
  return Math.round(size);
}

// How a recording shows the camera:
// bubble: the screen capture includes the desktop bubble.
// overlay: the app draws a fixed circle, because a window capture does not
// include other windows.
export function cameraPlan(options) {
  if (options.cameraOnly) return "camera-only";
  if (!options.cameraId) return "none";
  return options.sourceId?.startsWith("screen:") ? "bubble" : "overlay";
}

const distance = ({ x, y, width, height }, px, py) =>
  Math.hypot(
    Math.max(x - px, 0, px - (x + width)),
    Math.max(y - py, 0, py - (y + height)),
  );

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

// Displays are { id, primary, workArea: { x, y, width, height } }.
// resizeFrom is the previous size. A resize keeps the center of the bubble.
export function placeBubble({ x, y, size, resizeFrom }, displays) {
  if (!displays.length) throw new Error("No display is available.");
  if (x === undefined || y === undefined) {
    const display = displays.find((d) => d.primary) || displays[0];
    const area = display.workArea;
    const side = Math.min(size, area.width, area.height);
    return placeBubble(
      {
        x: area.x + BUBBLE_MARGIN,
        y: area.y + area.height - side - BUBBLE_MARGIN,
        size: side,
      },
      [display],
    );
  }
  if (resizeFrom !== undefined) {
    x += (resizeFrom - size) / 2;
    y += (resizeFrom - size) / 2;
  }
  const cx = x + size / 2,
    cy = y + size / 2;
  const display = displays.reduce((best, d) =>
    distance(d.workArea, cx, cy) < distance(best.workArea, cx, cy) ? d : best,
  );
  const area = display.workArea;
  const side = Math.min(size, area.width, area.height);
  return {
    x: Math.round(clamp(x, area.x, area.x + area.width - side)),
    y: Math.round(clamp(y, area.y, area.y + area.height - side)),
    size: side,
    displayId: display.id,
  };
}
