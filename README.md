# SiteWalk — 360° site tours on your phone

Build a walkable, Matterport-style tour of a job site from the 360° photos you
shoot with an **Insta360** (or any equirectangular 360 camera). Import the shots,
drop navigation arrows to connect them, lay them out on a floor plan, and tag
notes on walls or equipment. It all runs in your phone's browser, installs to
your home screen, and works **offline** — no account, no server, nothing leaves
your phone.

![Walk view](docs/screenshot-tour.png)

## What it does

- **Import 360° photos** — export equirectangular (2:1) stills from the Insta360
  app to your camera roll, then pick them here (multiple at once).
- **True 360° viewing** — drag, pinch-to-zoom, or use your phone's motion sensor
  (gyro) to look around each spot.
- **Walk the space, both ways** — drop a **floor target** (➤) toward a doorway
  and pick the shot through it. A Street-View-style **round reticle appears on
  the ground**; tap it to **glide forward** into that spot (smooth zoom + fade,
  not a hard jump). SiteWalk creates the forward path **and a matching path
  back**, so you're never stuck, and a **Back** button (↩) steps through your
  history anytime.
- **Choose the arrival view** — when you link two shots you set the exact
  direction you'll be facing when you arrive (and when you come back), so the
  walk flows naturally.
- **Priority notes** — pin note tags (📌) and flag them **High / Medium / Low**;
  the pin is colored red / amber / green to match.
- **Measurements** — mark two points with the measure tool (📏) and log the
  distance you measured (with your tape/laser) plus a label. Stored on the shot
  as a labeled line.
- **Delete paths** — long-press a floor target to remove it (this direction or
  both), or manage everything from the ☰ panel.
- **Manage any stop** — the ☰ panel lists every arrow, note and measurement on a
  shot so you can edit, delete, or re-set an arrow's arrival view.
- **Revise a photo** — replace a shot's image while keeping all its arrows,
  notes and floor-plan position.
- **Multiple floors** — organize a building into floors (bookmarks). Each floor
  has its own floor-plan image and its own shots. When you have more than one
  floor, importing **prompts which floor** to drop the photos on (defaulting to
  the one you're viewing), so levels never get mixed up.
- **Floor plan** — set each floor's plan image, then place its shots as numbered
  dots. Tap a dot to jump there; links between shots are drawn for you.
- **Punch-list PDF** — export every pinned task to a PDF, each with a photo of
  the exact spot (rendered from the 360°), its priority and its location.
- **Backup & share** — export a whole tour as a single `.sitewalk` file and
  import it on another device.
- **Insta360 direct (desktop app)** — join the camera's Wi-Fi and press 📷:
  **Capture 360°** fires the camera from SiteWalk (it stitches the photo itself)
  and drops the shot onto the floor you pick, or tick photos already on the
  camera to import them. Unstitched originals (`.insp`) are flagged instead of
  being imported as a broken picture. See
  [Connecting an Insta360](#connecting-an-insta360).

## How to use it

1. **Shoot** each spot with the Insta360 app (one capture every few metres).
2. **Export** each as a flat **equirectangular** photo to your phone's photos.
3. Open SiteWalk → **New tour** → **Shots** tab → **+** → pick your photos.
4. Open a shot, tap **➤**, tap the floor toward a doorway, pick the shot through
   it, then turn to the arrival view and tap **✓ Set view**. Repeat to build the
   walk. Tap a floor arrow to move; tap **↩** to go back.
5. Tap **📌** for a priority note, or **📏** to record a measurement.
6. Tap **☰** to review/edit everything on the current stop.
7. On the **Floor plan** tab, place each shot as a dot.

Tap **?** in the app anytime for these steps.

### A note on measurements

A single 360° photo has no depth data, so distances can't be computed
automatically. The measure tool stores the value **you** record with a tape or
laser, tied to the two points you tap and to that shot — a reliable field log,
not a guess.

## Running it

It's a static web app — no build step.

**On your phone (recommended):** host the folder over HTTPS and open it in
Safari/Chrome, then "Add to Home Screen" to install it as an app. Two easy hosts:

- **GitHub Pages:** push this repo, then enable Pages (Settings → Pages → deploy
  from branch, root). Your app will be at
  `https://<user>.github.io/<repo>/`.
- **Any static host** (Netlify, Vercel, Cloudflare Pages): point it at this
  folder.

> A service worker + camera-roll access require **HTTPS** (or `localhost`), so
> open the hosted URL rather than a `file://` path on your phone.

**On a computer (desktop):** open the same hosted URL in **Chrome or Edge** and
click **Install app** in the top bar for a standalone desktop window. On desktop
you can **drag & drop** exported photos onto the window to import them, walk with
the **mouse** (drag to look, scroll to zoom, click the floor target to move) or
the **keyboard** (arrow keys look, `+`/`-` zoom, Backspace to go back). The
layout widens to use the screen, and the phone-only motion (gyro) control is
hidden.

**Locally, to try it on a computer:**

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Connecting an Insta360

| Where | Direct to camera? | How |
|---|---|---|
| **SiteWalk desktop app** (Windows/Mac) | ✅ Over the camera's Wi-Fi | 📷 → Capture 360° or import from the camera |
| **iPhone, memory card** | ✅ No app at all | Camera: turn on *In-camera stitching* → after the walk, microSD card in a card reader on the iPhone → SiteWalk *Shots* → **+** → *Choose File* → card → `DCIM/Camera01` |
| **iPhone, Insta360 app** | Via Insta360's app | Insta360 app → Export as 360° photo → SiteWalk *Shots* → **+** |
| **Native iPhone app** (not built yet) | Wi-Fi + Bluetooth | Needs Insta360's official SDK (see below) |

**Desktop, step by step**

1. On the camera, swipe down and turn **Wi-Fi** on.
2. On the computer, join the camera's Wi-Fi (named like `X4 1A2B3C.OSC`). The
   password is on the camera under *Settings → Wi-Fi* (some models use
   `88888888`).
3. In a tour, click **📷**. SiteWalk shows the model and battery.
4. **Capture 360°**: set the camera on its stand, step out of view, click. The
   camera shoots, stitches in-camera, and the shot lands on the chosen floor.
   Or tick photos under **On the camera** → **Import**.

Works with Insta360 cameras that support the OSC Wi-Fi API (ONE X2, ONE RS,
X3, X4, X5). The camera must have been activated once in the Insta360 app.
While the computer is on the camera's Wi-Fi it has no internet: tours keep
working and sync catches up later.

**Why the memory card?** It's the one connection iPhone handles on its own
(like a Bluetooth speaker: a standard device type, no app needed). With
*In-camera stitching* on (X4/X5: swipe down → Settings → Image settings), the
card already holds finished 360° JPGs, so SiteWalk imports them as-is. Keep the
camera about 3 ft (0.8 m) from walls and objects for clean in-camera seams.

**Why not straight from the iPhone web app over the air?** iPhone web apps can't use
Bluetooth, and browsers block a web page from talking to the camera's local
Wi-Fi server. The desktop app gets around that by making the requests from its
native side (`desktop/camera-bridge.js`). Doing the same on iPhone (including
Bluetooth pairing, wake-up and remote shutter) needs a native iPhone build of
SiteWalk using Insta360's official iOS SDK, which means an Insta360 SDK
application and an Apple Developer account. Even then, the photos themselves
move over Wi-Fi; Bluetooth only finds the camera and turns its Wi-Fi on.

## What this is (and isn't)

SiteWalk builds a fast, connected **360° photo walkthrough** — the part of
Matterport people use most. It intentionally does **not**:

- stitch raw dual-fisheye `.insp` originals itself (the camera does that when
  you capture from the desktop app; otherwise export from the Insta360 app), or
- generate an automatic 3D mesh / "dollhouse" view, which needs depth data or
  heavy photogrammetry a phone browser can't do from flat photos alone.

If you later want the dollhouse/measurement features, the natural next step is a
server-side photogrammetry pipeline; the tour data here is structured to grow
into that.

## Tech

- Vanilla JS ES modules, no framework
- [Three.js](https://threejs.org/) (vendored in `js/vendor/`) for the WebGL
  panorama sphere, and to render task photos for the PDF
- [jsPDF](https://github.com/parallax/jsPDF) (vendored, lazy-loaded) for the
  punch-list export
- IndexedDB for offline storage of photos and tour data
- A service worker + web manifest make it an installable, offline PWA

## Project layout

```
index.html              app shell
css/styles.css          styles
js/app.js               controller / routing / flows
js/db.js                IndexedDB storage + export/import
js/image.js             photo decode, downscale, thumbnails
js/viewer.js            WebGL 360° panorama viewer + hotspots + gyro
js/map.js               floor-plan canvas (place/drag/link dots)
js/export.js            offscreen render + jsPDF punch-list export
js/ui.js                modals, prompts, toasts, help
js/vendor/              Three.js + jsPDF (bundled for offline use)
service-worker.js       offline cache
manifest.webmanifest    installable PWA metadata
icons/                  app icons
```

## Privacy

Everything stays on your device in the browser's storage. There is no backend
and no analytics. Use **Export** to make your own backups.
