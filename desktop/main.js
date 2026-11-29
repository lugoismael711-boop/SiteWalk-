/* ============================================================
   SiteWalk desktop (Electron) — thin native wrapper
   ------------------------------------------------------------
   Loads the hosted SiteWalk PWA in a native window so it can be
   installed as .exe/.dmg. The web app is a service-worker PWA,
   so after the first online launch it also works offline, and
   (once Firebase sync is configured) it shares one login with
   the phone. External links open in the system browser.

   Desktop-only extra: a narrow bridge to an Insta360 camera on
   its Wi-Fi (preload.js → camera-bridge.js), which a browser
   page can't reach on its own.
   ============================================================ */

const { app, BrowserWindow, shell, Menu, ipcMain } = require('electron');
const path = require('path');
const { createBridge } = require('./camera-bridge');

// The same site the phone uses, so local data and sign-in match.
const APP_URL = process.env.SITEWALK_URL || 'https://lugoismael711-boop.github.io/SiteWalk-/';

// Pages allowed to stay in the app window and to use the camera bridge.
const TRUSTED_ORIGINS = new Set([
  new URL(APP_URL).origin,
  'https://lugoismael711-boop.github.io',
  'https://sitewalk-462ee.web.app',
  'https://sitewalk-462ee.firebaseapp.com',
]);
function isTrustedUrl(url) {
  try { return TRUSTED_ORIGINS.has(new URL(url).origin); } catch (_) { return false; }
}

/* ---------- Insta360 camera bridge (main process = Node, no CORS) ---------- */
const camera = createBridge({ allowLoopback: process.env.SITEWALK_CAMERA_LOOPBACK === '1' });

function fromTrustedPage(event) {
  const frame = event.senderFrame;
  return !!frame && isTrustedUrl(frame.url);
}
const FORBIDDEN = { ok: false, code: 'forbidden', message: 'Camera access is only available to SiteWalk.' };

ipcMain.handle('camera:request', (event, opts) => {
  if (!fromTrustedPage(event)) return FORBIDDEN;
  return camera.safeRequest(opts);
});
ipcMain.handle('camera:download', (event, opts) => {
  if (!fromTrustedPage(event)) return FORBIDDEN;
  const o = opts || {};
  return camera.safeDownload({
    url: o.url,
    timeoutMs: o.timeoutMs,
    onProgress: (loaded, total) => {
      if (!event.sender.isDestroyed()) event.sender.send('camera:progress', { id: o.id, loaded, total });
    },
  });
});

/* ---------- window ---------- */
function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0e1116',
    autoHideMenuBar: true,
    title: 'SiteWalk',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.loadURL(APP_URL);

  // Open target=_blank / external links in the user's real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Keep navigation inside SiteWalk's own sites; send anything else outward.
  win.webContents.on('will-navigate', (e, url) => {
    if (!isTrustedUrl(url)) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
}

// A minimal menu (keeps standard shortcuts: copy/paste, reload, devtools, quit).
function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' }, { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
