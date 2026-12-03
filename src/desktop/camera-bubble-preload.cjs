const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("cameraBubble", {
  drag: (x, y) => ipcRenderer.send("bubble:drag", { x, y }),
  drop: () => ipcRenderer.send("bubble:drop"),
  ended: () => ipcRenderer.send("bubble:ended"),
  resize: (size) => ipcRenderer.send("bubble:size", size),
  listen: (callback) =>
    ipcRenderer.on("bubble:state", (_, state) => callback(state)),
});
