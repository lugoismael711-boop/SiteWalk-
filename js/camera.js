/* ============================================================
   camera.js — Insta360 direct connection (OSC over the camera's Wi-Fi)
   ------------------------------------------------------------
   Insta360 X-series / ONE cameras run the open OSC API on their own
   Wi-Fi hotspot (http://192.168.42.1). A web page can't call it
   (browsers block an HTTPS page from talking to a plain-HTTP local
   device, and iPhone web apps have no Bluetooth), so requests go
   through a native "transport":

     • SiteWalk desktop app  → window.sitewalkDesktop.camera
       (Electron main process; see desktop/camera-bridge.js)

   Photos taken from SiteWalk are stitched inside the camera when the
   model supports it over Wi-Fi, so they arrive as normal 2:1 360° JPGs.
   ============================================================ */

export const DEFAULT_ADDRESS = '192.168.42.1';
const ADDRESS_KEY = 'sw_camera_address';

function transport() {
  const d = window.sitewalkDesktop;
  return d && d.camera ? d.camera : null;
}
/** True when this build of SiteWalk can talk to a camera (the desktop app). */
export function available() { return !!transport(); }
export function platform() { return (window.sitewalkDesktop && window.sitewalkDesktop.platform) || ''; }

export function getAddress() {
  try { return localStorage.getItem(ADDRESS_KEY) || DEFAULT_ADDRESS; } catch (_) { return DEFAULT_ADDRESS; }
}
export function setAddress(a) {
  try {
    const v = String(a || '').trim();
    if (!v || v === DEFAULT_ADDRESS) localStorage.removeItem(ADDRESS_KEY); else localStorage.setItem(ADDRESS_KEY, v);
  } catch (_) { /* private mode */ }
}
function target() {
  const [host, port] = getAddress().split(':');
  return { host, port: port ? Number(port) : 80 };
}

export class CameraError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* Friendly text for transport + OSC error codes. */
function friendly(code, fallback) {
  switch (code) {
    case 'unreachable': return `Can't reach the camera at ${target().host}. Is this computer joined to the camera's Wi-Fi?`;
    case 'not-connected': return 'Connect to the camera first.';
    case 'bad-host': return fallback || 'That camera address is not allowed.';
    case 'unactivated': return 'This camera hasn\'t been activated yet. Connect it once to the Insta360 app to activate it, then try again.';
    case 'disabledCommand': return 'The camera is busy or not in photo mode. Switch it to Photo mode and try again.';
    case 'cameraInExclusiveUse': return 'The camera is in use by another app (e.g. the Insta360 app). Close that connection and try again.';
    case 'timeout': return 'The camera took too long to answer. Try again.';
    case 'too-large': return 'That photo is too large to import.';
    case 'no-transport': return 'Direct camera connection needs the SiteWalk desktop app.';
    default: return fallback || 'The camera reported an error.';
  }
}

/* Insta360: never send an OSC command before the previous one has answered,
   so every call goes through this one-at-a-time queue. */
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function rawCall(method, path, body, timeoutMs) {
  const t = transport();
  if (!t) throw new CameraError('no-transport', friendly('no-transport'));
  const { host, port } = target();
  const r = await t.request({ host, port, method, path, body, timeoutMs });
  if (!r || !r.ok) {
    const code = (r && r.code) || 'error';
    throw new CameraError(code, friendly(code, r && r.message));
  }
  const j = r.json;
  if (j && (j.state === 'error' || j.error)) {
    const e = j.error || {};
    throw new CameraError(e.code || 'error', friendly(e.code, e.message ? `The camera says: ${e.message}` : null));
  }
  if (r.status >= 400) throw new CameraError('http-' + r.status, friendly('http', `The camera answered with an error (HTTP ${r.status}).`));
  if (!j) throw new CameraError('bad-response', 'The camera sent an unexpected answer.');
  return j;
}
const call = (method, path, body, timeoutMs) => serial(() => rawCall(method, path, body, timeoutMs));
const execute = (name, parameters, timeoutMs) =>
  call('POST', '/osc/commands/execute', parameters ? { name, parameters } : { name }, timeoutMs);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Wait for a long-running command (e.g. takePicture) to finish. */
async function waitDone(first, onProgress, timeoutMs = 150000) {
  let r = first;
  const id = first && first.id; // some firmware omits the id in progress replies
  const t0 = Date.now();
  while (r && r.state === 'inProgress') {
    if (Date.now() - t0 > timeoutMs) throw new CameraError('timeout', friendly('timeout'));
    await sleep(1000);
    r = await call('POST', '/osc/commands/status', { id });
    const c = r && r.progress && typeof r.progress.completion === 'number' ? r.progress.completion : null;
    if (onProgress && c != null) onProgress(c > 1 ? c / 100 : c);
  }
  if (!r || r.state !== 'done') throw new CameraError('error', 'The camera didn\'t finish the photo.');
  return r;
}

/* ---------------- public API ---------------- */

/**
 * Connect: read camera info, battery and whether it can stitch photos
 * itself over Wi-Fi. Throws CameraError('unreachable') when not on its Wi-Fi.
 */
export async function connect() {
  let info;
  try {
    info = await call('GET', '/osc/info', undefined, 6000);
  } catch (e) {
    // Something answered, but not like a camera (wrong network, a router, a captive portal…).
    if (/^http-|^bad-response$/.test(e.code)) {
      throw new CameraError('not-camera', `Something answered at ${target().host}, but it isn't an Insta360 camera. Make sure this computer is joined to the camera's Wi-Fi.`);
    }
    throw e;
  }
  if (!info || typeof info !== 'object' || !(info.model || info.manufacturer || info.apiLevel)) {
    throw new CameraError('not-camera', `Something answered at ${target().host}, but it isn't an Insta360 camera. Make sure this computer is joined to the camera's Wi-Fi.`);
  }
  let battery = null;
  try {
    const st = await call('POST', '/osc/state', {}, 6000);
    const b = st && st.state ? st.state.batteryLevel : null;
    if (typeof b === 'number') battery = Math.round(b > 1 ? b : b * 100);
  } catch (_) { /* optional */ }

  let stitching = 'unknown';
  try {
    const o = await execute('camera.getOptions', { optionNames: ['photoStitchingSupport', 'photoStitching'] }, 8000);
    const opts = (o.results && o.results.options) || {};
    const sup = opts.photoStitchingSupport;
    stitching = Array.isArray(sup) ? (sup.includes('ondevice') ? 'ondevice' : 'none') : 'unknown';
  } catch (e) {
    if (e.code === 'unreachable') throw e;
  }
  return {
    model: [info.model].filter(Boolean).join(' ') || 'Insta360 camera',
    manufacturer: info.manufacturer || '',
    firmware: info.firmwareVersion || '',
    serial: info.serialNumber || '',
    battery,
    stitching,
  };
}

/**
 * Take a 360° photo from SiteWalk. Uses in-camera stitching when the camera
 * supports it, so the result is a ready-to-walk 2:1 photo.
 * onStage(text, fraction|null) reports progress. → { fileUrl, name }
 */
export async function capture({ stitching = 'unknown', onStage = () => {} } = {}) {
  onStage('Preparing camera…', null);
  try {
    await execute('camera.setOptions', { options: { captureMode: 'image' } });
  } catch (e) {
    if (e.code === 'unreachable' || e.code === 'unactivated') throw e;
    // Some models reject re-setting the current mode — carry on.
  }
  if (stitching !== 'none') {
    try { await execute('camera.setOptions', { options: { photoStitching: 'ondevice' } }); }
    catch (e) { if (e.code === 'unreachable') throw e; }
  }

  onStage('Taking the photo — stand clear of the camera…', null);
  const first = await execute('camera.takePicture', undefined, 60000);
  const done = await waitDone(first, (c) => onStage(c < 1 ? 'Stitching in the camera…' : 'Finishing…', c));
  const res = done.results || {};
  const fileUrl = res.fileUrl
    || (Array.isArray(res._fileGroup) && res._fileGroup[0])
    || (Array.isArray(res.fileUrls) && res.fileUrls[0])
    || null;
  if (!fileUrl) throw new CameraError('no-file', 'The camera took the photo but didn\'t say where it saved it.');
  return { fileUrl: absoluteUrl(fileUrl), name: fileName(fileUrl) };
}

/** Photos on the camera, newest first. → [{ name, fileUrl, size, width, height, date, thumb, kind }] */
export async function listPhotos({ count = 60 } = {}) {
  let r;
  try {
    r = await execute('camera.listFiles', { fileType: 'image', entryCount: count, maxThumbSize: 240 }, 30000);
  } catch (e) {
    if (e.code === 'unreachable') throw e;
    // Older firmware can be picky about the thumbnail size.
    r = await execute('camera.listFiles', { fileType: 'image', entryCount: count, maxThumbSize: 100 }, 30000);
  }
  const entries = (r.results && r.results.entries) || [];
  return entries.map((e) => {
    const url = absoluteUrl(e.fileUrl || e._localFileUrl || '');
    const name = e.name || fileName(url);
    return {
      name,
      fileUrl: url,
      size: e.size || 0,
      width: e.width || 0,
      height: e.height || 0,
      date: e.dateTimeZone || e.dateTime || '',
      thumb: thumbDataUrl(e.thumbnail),
      kind: photoKind(name),
    };
  }).sort((a, b) => (b.date || b.name).localeCompare(a.date || a.name));
}

/** Download one photo as a File. onProgress(fraction|null). */
export async function downloadPhoto(fileUrl, onProgress) {
  const t = transport();
  if (!t) throw new CameraError('no-transport', friendly('no-transport'));
  const id = Math.random().toString(36).slice(2);
  const off = t.onProgress
    ? t.onProgress((p) => { if (p && p.id === id && onProgress) onProgress(p.total ? p.loaded / p.total : null); })
    : null;
  try {
    const r = await serial(() => t.download({ url: fileUrl, id, timeoutMs: 45000 }));
    if (!r || !r.ok) {
      const code = (r && r.code) || 'error';
      throw new CameraError(code, friendly(code, r && r.message));
    }
    return new File([r.bytes], fileName(fileUrl), { type: 'image/jpeg' });
  } finally {
    if (off) off();
  }
}

/* 'photo' = stitched 360 JPG we can use, 'insp' = unstitched Insta360 original, 'raw' = DNG. */
export function photoKind(name) {
  if (/\.insp$/i.test(name)) return 'insp';
  if (/\.dng$/i.test(name)) return 'raw';
  return 'photo';
}

/* Camera thumbnails arrive as base64. Only accept plain base64 image data so
   nothing odd can end up inside the page's CSS. */
function thumbDataUrl(t) {
  if (!t) return null;
  const s = String(t).replace(/\s+/g, '');
  const m = /^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/]+=*)$/.exec(s);
  if (m) return `data:image/${m[1] === 'png' ? 'png' : 'jpeg'};base64,${m[2]}`;
  return /^[A-Za-z0-9+/]+=*$/.test(s) ? `data:image/jpeg;base64,${s}` : null;
}

function fileName(url) {
  const last = String(url).split('?')[0].split('/').pop() || 'insta360.jpg';
  try { return decodeURIComponent(last); } catch (_) { return last; }
}
function absoluteUrl(u) {
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  const { host, port } = target();
  return `http://${host}${port && port !== 80 ? ':' + port : ''}${u.startsWith('/') ? '' : '/'}${u}`;
}
