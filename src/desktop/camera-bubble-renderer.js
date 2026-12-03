import { BUBBLE_SIZES } from "../domain/camera-bubble.js";

const bubble = document.querySelector("#bubble");
const video = document.querySelector("#camera");
let stream;

// The main process calls this function. It returns an error message because a
// thrown page error loses its message.
window.startCamera = async (cameraId) => {
  try {
    const next = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video:
        cameraId === "default"
          ? { width: { ideal: 1280 }, height: { ideal: 720 } }
          : {
              deviceId: { exact: cameraId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
    });
    stream?.getTracks().forEach((track) => track.stop());
    stream = next;
    // An unplugged camera ends its track. The main process then closes the
    // bubble and tells the user.
    for (const track of next.getVideoTracks())
      track.addEventListener("ended", () => {
        if (stream === next) window.cameraBubble.ended();
      });
    video.srcObject = next;
    await video.play();
    return {};
  } catch (error) {
    return { error: `Could not open the selected camera. ${error.message}` };
  }
};

// The window follows the pointer. The drop reports the end position to the
// shared command service.
let grab, frame, last;
bubble.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || event.target.closest("button")) return;
  grab = { x: event.clientX, y: event.clientY };
  bubble.setPointerCapture(event.pointerId);
  bubble.classList.add("dragging");
});
bubble.addEventListener("pointermove", (event) => {
  if (!grab) return;
  last = { x: event.screenX - grab.x, y: event.screenY - grab.y };
  frame ??= requestAnimationFrame(() => {
    frame = undefined;
    window.cameraBubble.drag(last.x, last.y);
  });
});
const drop = () => {
  if (!grab) return;
  grab = undefined;
  bubble.classList.remove("dragging");
  if (frame) {
    cancelAnimationFrame(frame);
    frame = undefined;
    window.cameraBubble.drag(last.x, last.y);
  }
  window.cameraBubble.drop();
};
bubble.addEventListener("pointerup", drop);
bubble.addEventListener("pointercancel", drop);

for (const button of document.querySelectorAll("[data-size]"))
  button.addEventListener("click", () =>
    window.cameraBubble.resize(BUBBLE_SIZES[button.dataset.size]),
  );
window.cameraBubble.listen(({ size }) => {
  for (const button of document.querySelectorAll("[data-size]"))
    button.setAttribute(
      "aria-pressed",
      String(BUBBLE_SIZES[button.dataset.size] === size),
    );
});
