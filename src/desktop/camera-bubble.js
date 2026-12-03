import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const CAMERA_TIMEOUT_MS = 15000;
const SCREEN_EVENTS = [
  "display-added",
  "display-removed",
  "display-metrics-changed",
];
const MESSAGES = ["bubble:drag", "bubble:drop", "bubble:size", "bubble:ended"];

// This adapter owns only the native bubble window. The service owns the
// bubble state. User drags and size changes go back through the service.
// onGone tells about a bubble that stopped without a service command.
export class CameraBubble {
  constructor({
    BrowserWindow,
    screen,
    ipcMain,
    onChange,
    onDisplays,
    onGone,
  }) {
    Object.assign(this, {
      BrowserWindow,
      screen,
      ipcMain,
      onChange,
      onDisplays,
      onGone,
    });
    this.win = null;
    this.cameraId = undefined;
    this.size = 0;
    const mine = (event) =>
      this.win &&
      !this.win.isDestroyed() &&
      event.sender === this.win.webContents;
    this.handlers = {
      "bubble:drag": (event, point) => {
        const { x, y } = point ?? {};
        if (!mine(event) || !Number.isFinite(x) || !Number.isFinite(y)) return;
        // The stored size keeps the window square on displays with a
        // different scale.
        this.win.setBounds({
          x: Math.round(x),
          y: Math.round(y),
          width: this.size,
          height: this.size,
        });
      },
      "bubble:drop": (event) => {
        if (!mine(event)) return;
        const { x, y } = this.win.getBounds();
        this.onChange({ x, y });
      },
      "bubble:size": (event, size) => {
        if (mine(event) && Number.isFinite(size)) this.onChange({ size });
      },
      "bubble:ended": (event) => {
        if (!mine(event)) return;
        this.close();
        this.onGone("The camera stopped. The camera bubble is closed.");
      },
    };
    for (const name of MESSAGES) ipcMain.on(name, this.handlers[name]);
    this.onScreen = () => {
      if (this.win) this.onDisplays();
    };
    for (const event of SCREEN_EVENTS) screen.on(event, this.onScreen);
  }

  owns(contents) {
    return (
      !!this.win && !this.win.isDestroyed() && contents === this.win.webContents
    );
  }

  displays() {
    const primary = this.screen.getPrimaryDisplay().id;
    return this.screen.getAllDisplays().map((d) => ({
      id: String(d.id),
      primary: d.id === primary,
      workArea: d.workArea,
    }));
  }

  async open() {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const win = new this.BrowserWindow({
      width: 240,
      height: 240,
      title: "Midnight camera bubble",
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      thickFrame: false,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      fullscreenable: false,
      minimizable: false,
      maximizable: false,
      webPreferences: {
        preload: path.join(here, "camera-bubble-preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    this.win = win;
    this.cameraId = undefined;
    // A screen recording must include the bubble, so it has no content protection.
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    // close() clears this.win first, so these events are only for a window
    // that stopped without a service command.
    win.on("closed", () => {
      if (this.win !== win) return;
      this.win = null;
      this.cameraId = undefined;
      this.onGone("The camera bubble closed.");
    });
    win.webContents.on("render-process-gone", () => {
      if (this.win !== win) return;
      this.close();
      this.onGone("The camera bubble stopped.");
    });
    try {
      await win.loadFile(path.join(here, "camera-bubble.html"));
    } catch (error) {
      this.close(win);
      throw error;
    }
    return win;
  }

  async show({ cameraId, x, y, size }) {
    const win = await this.open();
    this.size = size;
    win.setBounds({ x, y, width: size, height: size });
    if (this.cameraId !== cameraId) {
      let timer;
      try {
        // The page returns an error message. A thrown page error loses it.
        const result = await Promise.race([
          win.webContents.executeJavaScript(
            `window.startCamera(${JSON.stringify(cameraId)})`,
          ),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("The camera did not start.")),
              CAMERA_TIMEOUT_MS,
            );
          }),
        ]);
        if (result?.error) throw new Error(result.error);
      } catch (error) {
        this.close(win);
        throw new Error(`Could not show the camera bubble. ${error.message}`);
      } finally {
        clearTimeout(timer);
      }
      if (this.win !== win || win.isDestroyed())
        throw new Error("The camera bubble closed.");
      this.cameraId = cameraId;
    }
    win.webContents.send("bubble:state", { size });
    if (!win.isVisible()) win.showInactive();
  }

  // A closed window releases the camera.
  hide() {
    this.close();
  }

  close(win = this.win) {
    if (this.win === win) {
      this.win = null;
      this.cameraId = undefined;
    }
    if (win && !win.isDestroyed()) win.destroy();
  }

  dispose() {
    this.close();
    for (const name of MESSAGES)
      this.ipcMain.removeListener(name, this.handlers[name]);
    for (const event of SCREEN_EVENTS)
      this.screen.removeListener(event, this.onScreen);
  }
}
