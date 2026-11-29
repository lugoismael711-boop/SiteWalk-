/* ============================================================
   image.js — decode, validate and downscale imported photos
   ============================================================ */

// Max texture edge. Most phones/GPUs handle 4096 safely; Insta360 stills are
// often 5760×2880 or larger, which can blow past WebGL limits, so we cap.
const MAX_EDGE = 4096;
const THUMB_W = 480;

function loadImageBitmap(blob) {
  if (window.createImageBitmap) {
    return createImageBitmap(blob).catch(() => loadImageEl(blob));
  }
  return loadImageEl(blob);
}
function loadImageEl(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

function drawToBlob(src, w, h, quality = 0.9) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(src, 0, 0, w, h);
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
  });
}

/** Insta360's own unstitched originals (two fisheye images in one file). */
export function isInsp(file) { return /\.insp$/i.test((file && file.name) || ''); }

/* An unstitched 360 photo is two round fisheye images side by side. It's also
   2:1, so the ratio check can't catch it. Tell-tale signs: the corners of each
   half (outside the circles) are black, while points just inside the top,
   bottom, left and right edges of each circle are lit. A real equirectangular
   photo can't do both, because its top and bottom rows are all zenith/nadir. */
function looksDualFisheye(src) {
  const W = 128, H = 64; // each half: 64×64 with a circle of radius ≈ 32
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const lum = (x0, y0, w, h) => {
    let s = 0;
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * W + x) * 4;
        s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      }
    }
    return s / (w * h);
  };
  const p = 5;
  const corners = [];
  const edges = [];
  for (const ox of [0, 64]) {
    corners.push(lum(ox, 0, p, p), lum(ox + 64 - p, 0, p, p), lum(ox, H - p, p, p), lum(ox + 64 - p, H - p, p, p));
    const cx = ox + 32;
    edges.push(lum(cx - 2, 4, 4, 4), lum(cx - 2, H - 8, 4, 4), lum(ox + 4, 30, 4, 4), lum(ox + 56, 30, 4, 4));
  }
  const maxCorner = Math.max(...corners);
  const meanCorner = corners.reduce((a, b) => a + b, 0) / corners.length;
  const meanEdge = edges.reduce((a, b) => a + b, 0) / edges.length;
  const litEdges = edges.filter((v) => v > 15).length;
  return maxCorner < 20 && meanCorner < 10 && litEdges >= 6 && meanEdge > 30 && meanEdge > meanCorner * 3 + 10;
}

/**
 * Process a user-picked file into a panorama blob + thumbnail blob.
 * Returns { full, thumb, width, height, equirect, dualFisheye }.
 */
export async function processPanorama(file) {
  const src = await loadImageBitmap(file);
  const width = src.width;
  const height = src.height;
  // Equirectangular panoramas are 2:1. Warn (not block) otherwise.
  const ratio = width / height;
  const equirect = ratio > 1.85 && ratio < 2.15;
  let dualFisheye = false;
  try { dualFisheye = equirect && looksDualFisheye(src); } catch (_) { /* best effort */ }

  // Downscale the full image if needed (keeps 2:1 or original ratio).
  let fw = width, fh = height;
  if (Math.max(fw, fh) > MAX_EDGE) {
    const scale = MAX_EDGE / Math.max(fw, fh);
    fw = Math.round(fw * scale);
    fh = Math.round(fh * scale);
  }
  const full = (fw === width && fh === height && file.type === 'image/jpeg')
    ? file
    : await drawToBlob(src, fw, fh, 0.92);

  const th = Math.round(THUMB_W * (height / width));
  const thumb = await drawToBlob(src, THUMB_W, th, 0.8);

  if (src.close) src.close();
  return { full, thumb, width, height, equirect, dualFisheye };
}

/** Process an arbitrary image (floor plan) — just cap size. */
export async function processImage(file, maxEdge = 2048) {
  const src = await loadImageBitmap(file);
  let w = src.width, h = src.height;
  if (Math.max(w, h) > maxEdge) {
    const scale = maxEdge / Math.max(w, h);
    w = Math.round(w * scale); h = Math.round(h * scale);
  }
  const blob = await drawToBlob(src, w, h, 0.9);
  if (src.close) src.close();
  return { blob, width: w, height: h };
}
