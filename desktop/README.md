# SiteWalk Desktop (Electron)

A thin native wrapper that opens the SiteWalk web app in its own window so it can
be installed as a **Windows `.exe`** or **macOS `.dmg`** (and a Linux AppImage).
It loads the hosted PWA, so it stays up to date automatically, works offline
after the first launch (service worker), and — once Firebase sync is configured —
shares one login with the phone.

## Insta360 camera over Wi-Fi

The desktop app can talk to an Insta360 camera directly: join the camera's
Wi-Fi, open a tour and click **📷** to capture 360° shots from SiteWalk or import
photos already on the camera.

How it works: Insta360 cameras serve the open **OSC** (Open Spherical Camera)
HTTP API at `http://192.168.42.1` on their hotspot. A web page can't call it
(HTTPS page → plain-HTTP local device is blocked), so `preload.js` exposes a
small `window.sitewalkDesktop.camera` API and `camera-bridge.js` makes the
requests from the main process. The bridge only accepts private-network IPv4
addresses, only the five OSC endpoints for commands, and only downloads files
from a device that has already answered `/osc/info` like a camera. Requests are
only accepted from SiteWalk's own pages.

On macOS, the app declares `NSLocalNetworkUsageDescription`, so macOS asks once
before allowing access to the camera on the local network.

For development against a fake camera on your own machine, set
`SITEWALK_CAMERA_LOOPBACK=1` to allow `127.0.0.1` as the camera address.

## Download a prebuilt installer

Installers are built by GitHub Actions:

- **On demand:** GitHub → **Actions** → **Build desktop installers** → **Run
  workflow**. When it finishes, download the `sitewalk-win` / `sitewalk-mac`
  artifact (contains the `.exe` / `.dmg`).
- **As a Release:** push a tag like `v1.0.0` and the same workflow attaches the
  installers to a GitHub Release people can download directly.

> The builds are **unsigned** (no paid Apple/Windows code‑signing certificate),
> so the OS shows an "unidentified developer" warning the first time:
> - **Windows:** "More info" → "Run anyway".
> - **macOS:** right‑click the app → "Open" → "Open".
> Add signing certificates later to remove the warning.

## Build it yourself

Requires Node 18+ and the platform you're targeting (you can only build a `.dmg`
on macOS and an `.exe` on Windows):

```bash
cd desktop
npm install
npm start          # run the app in dev
npm run dist:win   # build the Windows installer   (on Windows)
npm run dist:mac   # build the macOS installer      (on macOS)
npm run dist:linux # build the Linux AppImage        (on Linux)
```

Output lands in `desktop/dist/`.

## Point it at a different URL

By default it opens the production site (GitHub Pages, the same address the
phone uses, so local data matches). To run it against a local/staging copy:

```bash
SITEWALK_URL="http://localhost:8000" npm start
```
