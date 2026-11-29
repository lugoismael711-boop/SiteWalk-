/* ============================================================
   camera-panel.js — the 📷 panel: connect to an Insta360 over its
   Wi-Fi, capture 360° shots straight into the tour, or import
   photos already on the camera.
   ============================================================ */

import * as Cam from './camera.js';
import * as UI from './ui.js';

const esc = UI.escapeHtml;

/**
 * ctx = {
 *   floors(): [{id, name}], currentFloorId(): id,
 *   isImported(cameraFileName): bool, nextShotName(): string,
 *   importFiles([{file, name?, source?}], floorId): Promise<scene[]>,
 * }
 */
export function openCameraPanel(ctx) {
  if (!Cam.available()) { explainer(); return; }
  panel(ctx);
}

/* Browsers / iPhone web app: explain what works today and why. */
function explainer() {
  const m = UI.customModal(`
    <h2>📷 Get photos from your Insta360</h2>
    <div class="help-body">
      <p><strong>No app needed: use the camera's memory card.</strong></p>
      <ol>
        <li>On the camera, turn on <em>In-camera stitching</em> (swipe down → Settings → Image settings). It then saves finished 360° photos.</li>
        <li>After the walk, put its microSD card in a card reader on your iPhone.</li>
        <li>Here: <em>Shots</em> → <strong>+</strong> → <em>Choose File</em> → the card → <em>DCIM</em> → <em>Camera01</em> → pick photos.</li>
      </ol>
      <p><strong>On a computer:</strong> the SiteWalk <em>desktop app</em> connects over the camera's Wi-Fi.</p>
      <p><strong>Or:</strong> Insta360 app → <em>Export</em> → <em>Shots</em> → <strong>+</strong> here.</p>
      <p class="muted tiny">Why not Bluetooth? The camera's Bluetooth only takes Insta360's private commands and is far too slow for photos (even Insta360's app uses Wi-Fi for them). A memory card is plug-and-play, like a speaker: iPhone reads it on its own.</p>
    </div>
    <div class="row"><button class="btn primary" data-a="ok">Got it</button></div>`);
  m.q('[data-a=ok]').onclick = m.close;
}

function panel(ctx) {
  let busy = false;
  const m = UI.customModal(`
    <div class="cam-head">
      <h2>📷 Insta360 camera</h2>
      <button class="icon-btn" data-a="x" aria-label="Close">×</button>
    </div>
    <div class="cam-status" data-s="connecting"><span class="cam-dot"></span><span class="cam-status-text">Connecting…</span></div>
    <div class="cam-body"></div>`, { wide: true, dismissable: () => !busy });

  const body = m.q('.cam-body');
  const statusEl = m.q('.cam-status');
  const isOpen = () => document.body.contains(m.wrap);
  const close = () => { if (!busy) m.close(); };
  m.q('[data-a=x]').onclick = close;

  let cam = null;            // result of Cam.connect()
  let photos = [];
  const selected = new Set();
  let floorId = ctx.currentFloorId();
  const floorName = (id) => (ctx.floors().find((f) => f.id === id) || {}).name || 'this tour';

  function setStatus(kind, html) {
    statusEl.dataset.s = kind;
    statusEl.querySelector('.cam-status-text').innerHTML = html;
  }

  /* ---------- not connected ---------- */
  function renderOffline(err) {
    cam = null;
    m.q('[data-a=x]').disabled = false;
    setStatus('off', err ? esc(err.message) : 'Not connected');
    const mac = Cam.platform() === 'darwin';
    body.innerHTML = `
      <ol class="cam-steps">
        <li>On the camera, swipe down and turn <strong>Wi-Fi</strong> on.</li>
        <li>On this computer, join the camera's Wi-Fi. It's named after the camera, like <code>X4 1A2B3C.OSC</code>. The password is on the camera under <em>Settings → Wi-Fi</em> (on some models it's <code>88888888</code>).</li>
        ${mac ? '<li>If your Mac asks, allow SiteWalk to find devices on your <strong>local network</strong>.</li>' : ''}
        <li>Click <strong>Connect</strong>.</li>
      </ol>
      <p class="muted tiny">While this computer is on the camera's Wi-Fi it has no internet. Your tours keep working, and sync catches up when you're back online.</p>
      <details class="cam-adv">
        <summary>Camera address</summary>
        <div class="field"><input id="camAddr" type="text" value="${esc(Cam.getAddress())}" spellcheck="false" autocomplete="off" /></div>
        <p class="muted tiny">Leave this as ${esc(Cam.DEFAULT_ADDRESS)} unless your camera is on a different network.</p>
      </details>
      <div class="row">
        <button class="btn" data-a="close">Close</button>
        <button class="btn primary" data-a="connect">Connect</button>
      </div>`;
    body.querySelector('[data-a=close]').onclick = close;
    body.querySelector('[data-a=connect]').onclick = () => {
      const a = body.querySelector('#camAddr');
      if (a) Cam.setAddress(a.value);
      doConnect();
    };
  }

  async function doConnect() {
    setStatus('connecting', 'Connecting…');
    body.innerHTML = '<div class="spinner cam-spin"></div>';
    try {
      cam = await Cam.connect();
      if (!isOpen()) return;
      renderConnected();
      loadPhotos();
    } catch (e) {
      if (isOpen()) renderOffline(e);
    }
  }

  /* ---------- connected ---------- */
  function renderConnected() {
    const bits = [`<strong>${esc(cam.model)}</strong>`];
    if (cam.battery != null) bits.push(`🔋 ${cam.battery}%`);
    setStatus('on', `Connected · ${bits.join(' · ')}`);
    const floors = ctx.floors();
    if (!floors.some((f) => f.id === floorId)) floorId = floors[0] ? floors[0].id : null;
    const floorPick = floors.length > 1
      ? `<label class="cam-floor">Add shots to
           <select id="camFloor">${floors.map((f) => `<option value="${esc(f.id)}"${f.id === floorId ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select>
         </label>`
      : `<div class="muted tiny">Shots go to <strong>${esc(floorName(floorId))}</strong></div>`;
    const stitchNote = cam.stitching === 'none'
      ? `<p class="cam-warn tiny">This camera can't stitch photos itself over Wi-Fi, so captures are saved on the camera unstitched. Export them as 360° photos from the Insta360 app, then import them.</p>`
      : '';
    body.innerHTML = `
      <div class="cam-capture">
        <button class="btn primary cam-shutter" data-a="capture">◉ Capture 360°</button>
        <div class="cam-capture-side">
          ${floorPick}
          <div class="cam-progress tiny" id="camProgress">Set the camera on its stand, step out of view, then capture.</div>
        </div>
      </div>
      ${stitchNote}
      <div class="cam-list-head">
        <div class="section-label">On the camera</div>
        <button class="btn small" data-a="refresh">Refresh</button>
      </div>
      <div class="cam-grid" id="camGrid"><div class="spinner cam-spin"></div></div>
      <div class="row spread cam-foot">
        <span class="muted tiny" id="camSel"></span>
        <div>
          <button class="btn" data-a="close">Close</button>
          <button class="btn primary" data-a="import" disabled>Import</button>
        </div>
      </div>`;
    body.querySelector('[data-a=capture]').onclick = doCapture;
    body.querySelector('[data-a=refresh]').onclick = loadPhotos;
    body.querySelector('[data-a=import]').onclick = doImport;
    body.querySelector('[data-a=close]').onclick = close;
    const sel = body.querySelector('#camFloor');
    if (sel) sel.onchange = () => { floorId = sel.value; };
  }

  function lockUi(on) {
    body.querySelectorAll('button, select, input').forEach((b) => {
      if (on) { b.dataset.wasDisabled = b.disabled ? '1' : ''; b.disabled = true; }
      else { b.disabled = b.dataset.wasDisabled === '1'; delete b.dataset.wasDisabled; }
    });
    m.q('[data-a=x]').disabled = on;
    if (!on) updateSel();
  }

  function progress(text, frac, kind = '') {
    const el = body.querySelector('#camProgress');
    if (!el) return;
    el.className = `cam-progress tiny ${kind}`;
    el.textContent = frac != null ? `${text} ${Math.round(frac * 100)}%` : text;
  }

  /* Remote shutter: shoot → stitch in camera → download → add to the floor. */
  async function doCapture() {
    if (busy || !cam) return;
    busy = true; lockUi(true);
    try {
      const shot = await Cam.capture({ stitching: cam.stitching, onStage: (t, f) => progress(t, f) });
      if (Cam.photoKind(shot.name) !== 'photo') {
        progress(`Saved on the camera as ${shot.name}, but it isn't stitched, so it can't be walked yet. Export it as a 360° photo from the Insta360 app.`, null, 'warn');
      } else {
        progress('Downloading…', 0);
        const file = await Cam.downloadPhoto(shot.fileUrl, (f) => progress('Downloading…', f));
        progress('Adding to the tour…', null);
        const added = await ctx.importFiles([{
          file, name: ctx.nextShotName(),
          source: { kind: 'insta360', file: shot.name, camera: cam.model },
        }], floorId);
        if (!isOpen()) return;
        if (added.length) progress(`✓ Added "${added[0].name}" to ${floorName(floorId)}. Move the camera to the next spot and capture again.`, null, 'ok');
        else progress('The photo was taken but not added.', null, 'warn');
      }
    } catch (e) {
      if (!isOpen()) return;
      if (e.code === 'unreachable') { busy = false; renderOffline(e); return; }
      progress(e.message, null, 'warn');
    } finally {
      busy = false;
      if (isOpen() && cam) lockUi(false);
    }
    if (isOpen() && cam) loadPhotos();
  }

  /* ---------- photos already on the camera ---------- */
  async function loadPhotos() {
    const grid = body.querySelector('#camGrid');
    if (!grid) return;
    grid.innerHTML = '<div class="spinner cam-spin"></div>';
    try {
      const list = await Cam.listPhotos({ count: 60 });
      if (!isOpen() || !cam) return;
      photos = list;
      selected.clear();
      renderPhotos();
    } catch (e) {
      if (!isOpen()) return;
      if (e.code === 'unreachable') { if (!busy) renderOffline(e); return; }
      const g = body.querySelector('#camGrid');
      if (g) g.innerHTML = `<p class="cam-warn tiny">${esc(e.message)}</p>`;
    }
  }

  function renderPhotos() {
    const grid = body.querySelector('#camGrid');
    if (!grid) return;
    if (!photos.length) {
      grid.innerHTML = '<p class="muted tiny cam-empty">No photos on the camera yet.</p>';
      updateSel();
      return;
    }
    grid.innerHTML = photos.map((p, i) => {
      const usable = p.kind === 'photo';
      const inTour = usable && ctx.isImported(p.name);
      const badge = !usable ? (p.kind === 'raw' ? 'RAW' : 'Not stitched') : (inTour ? 'In tour' : '');
      const tip = !usable
        ? (p.kind === 'raw'
          ? 'RAW (DNG) photo: not supported.'
          : 'Unstitched Insta360 original (.insp). Export it as a 360° photo from the Insta360 app or Insta360 Studio, then import it.')
        : (inTour ? 'Already in this tour' : 'Select to import');
      return `
        <label class="cam-cell${usable ? '' : ' off'}" title="${esc(tip)}">
          <input type="checkbox" data-i="${i}"${usable ? '' : ' disabled'} />
          <div class="cam-thumb"${p.thumb ? ` style="background-image:url('${p.thumb}')"` : ''}>${p.thumb ? '' : '🌐'}</div>
          <div class="cam-name">${esc(p.name)}</div>
          ${badge ? `<span class="cam-badge${inTour ? ' ok' : ''}">${badge}</span>` : ''}
        </label>`;
    }).join('');
    grid.querySelectorAll('input[type=checkbox]').forEach((cb) => {
      cb.onchange = () => {
        const i = Number(cb.dataset.i);
        if (cb.checked) selected.add(i); else selected.delete(i);
        cb.closest('.cam-cell').classList.toggle('sel', cb.checked);
        updateSel();
      };
    });
    updateSel();
  }

  function updateSel(text) {
    const s = body.querySelector('#camSel');
    const b = body.querySelector('[data-a=import]');
    if (!s || !b) return;
    const n = selected.size;
    const usable = photos.filter((p) => p.kind === 'photo').length;
    s.textContent = text || (n ? `${n} selected` : (photos.length ? (usable ? 'Pick photos to import' : '') : ''));
    b.disabled = busy || !n;
    b.textContent = n ? `Import ${n}` : 'Import';
  }

  async function doImport() {
    const list = [...selected].sort((a, b) => a - b).map((i) => photos[i]).filter((p) => p && p.kind === 'photo');
    if (!list.length || busy) return;
    busy = true; lockUi(true);
    let ok = 0, failed = 0;
    const s = body.querySelector('#camSel');
    try {
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        const label = `Downloading ${k + 1} of ${list.length}…`;
        if (s) s.textContent = label;
        try {
          const file = await Cam.downloadPhoto(p.fileUrl, (f) => {
            if (s) s.textContent = f != null ? `${label} ${Math.round(f * 100)}%` : label;
          });
          const added = await ctx.importFiles([{ file, source: { kind: 'insta360', file: p.name, camera: cam.model } }], floorId);
          if (added.length) ok++; else failed++;
        } catch (e) {
          if (e.code === 'unreachable') throw e;
          failed++;
        }
      }
    } catch (e) {
      busy = false;
      if (isOpen()) renderOffline(e);
      return;
    }
    busy = false;
    if (!isOpen()) return;
    lockUi(false);
    selected.clear();
    renderPhotos();
    updateSel(`✓ Imported ${ok} photo${ok === 1 ? '' : 's'} to ${floorName(floorId)}${failed ? ` · ${failed} skipped` : ''}`);
  }

  doConnect();
}
