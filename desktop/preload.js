/* ============================================================
   preload.js — the small, safe API the desktop app adds to the
   SiteWalk page: window.sitewalkDesktop.
   The page uses it to reach the Insta360 camera over Wi-Fi
   (see camera-bridge.js). Nothing else from Node is exposed.
   ============================================================ */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sitewalkDesktop', {
  platform: process.platform,
  camera: {
    /* { host, port, method, path, body, timeoutMs } → { ok, status, json } | { ok:false, code, message } */
    request: (opts) => ipcRenderer.invoke('camera:request', opts),
    /* { url, id, timeoutMs } → { ok, contentType, bytes:Uint8Array } | { ok:false, code, message } */
    download: (opts) => ipcRenderer.invoke('camera:download', opts),
    /* cb({ id, loaded, total }) while a download runs; returns an unsubscribe function. */
    onProgress: (cb) => {
      const h = (_e, p) => cb(p);
      ipcRenderer.on('camera:progress', h);
      return () => ipcRenderer.removeListener('camera:progress', h);
    },
  },
});
