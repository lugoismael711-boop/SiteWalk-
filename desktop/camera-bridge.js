/* ============================================================
   camera-bridge.js — Insta360 over Wi-Fi, from the desktop app
   ------------------------------------------------------------
   Insta360 cameras (ONE X2, ONE RS, X3, X4, X5…) run a small web
   server on their own Wi-Fi hotspot that speaks the open OSC
   (Open Spherical Camera) API at http://192.168.42.1.

   A web page can't reach it: the camera is plain HTTP on a local
   address, so browsers block the request (mixed content + CORS).
   The desktop app's main process is Node, which has no such wall,
   so this module makes those requests on the page's behalf.

   It is deliberately narrow, so a page can't turn it into a
   general-purpose network tool:
     • only private-network IPv4 addresses (the camera's LAN);
     • only the OSC endpoints for commands;
     • file downloads only from a host that has already answered
       /osc/info like a camera during this session.

   Pure Node (no Electron import) so it can be tested directly.
   ============================================================ */
'use strict';

const http = require('http');

const DEFAULT_HOST = '192.168.42.1';
const OSC_PATHS = new Set([
  '/osc/info',
  '/osc/state',
  '/osc/checkForUpdates',
  '/osc/commands/execute',
  '/osc/commands/status',
]);
const MAX_JSON_BYTES = 16 * 1024 * 1024;   // listFiles with thumbnails can run a few MB
const MAX_FILE_BYTES = 600 * 1024 * 1024;  // largest 360 photo we'll accept
const MAX_BODY_BYTES = 64 * 1024;
const NETWORK_ERRORS = new Set([
  'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'ECONNRESET',
  'EHOSTDOWN', 'EADDRNOTAVAIL', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNABORTED',
]);

function codedError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function parseIPv4(h) {
  if (typeof h !== 'string' || !/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return null;
  const parts = h.split('.').map(Number);
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}
/* The camera's own hotspot (192.168.42.x) or a site router: private ranges only. */
function isPrivateIPv4(h) {
  const p = parseIPv4(h);
  if (!p) return false;
  return p[0] === 10
    || (p[0] === 172 && p[1] >= 16 && p[1] <= 31)
    || (p[0] === 192 && p[1] === 168)
    || (p[0] === 169 && p[1] === 254);
}
function isLoopback(h) {
  const p = parseIPv4(h);
  return !!p && p[0] === 127;
}

function createBridge({ allowLoopback = false } = {}) {
  /* "host:port" of devices that answered /osc/info like an OSC camera. */
  const cameras = new Set();

  function checkTarget(host, port) {
    if (!(isPrivateIPv4(host) || (allowLoopback && isLoopback(host)))) {
      throw codedError('bad-host', `"${host}" isn't a camera address. Insta360 cameras use ${DEFAULT_HOST}.`);
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw codedError('bad-port', 'Invalid camera port.');
    }
  }

  function send({ host, port, method, path, headers, body, idleMs, maxBytes, onProgress }) {
    return new Promise((resolve, reject) => {
      const req = http.request({ host, port, method, path, headers, agent: false }, (res) => {
        const total = Number(res.headers['content-length']) || 0;
        if (total > maxBytes) {
          res.destroy();
          reject(codedError('too-large', 'That file is too large to import.'));
          return;
        }
        const chunks = [];
        let loaded = 0;
        let lastReport = 0;
        res.on('data', (c) => {
          loaded += c.length;
          if (loaded > maxBytes) {
            res.destroy();
            reject(codedError('too-large', 'That file is too large to import.'));
            return;
          }
          chunks.push(c);
          if (onProgress && loaded - lastReport >= 256 * 1024) { lastReport = loaded; onProgress(loaded, total); }
        });
        res.on('end', () => {
          if (onProgress) onProgress(loaded, total || loaded);
          resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) });
        });
        res.on('error', (e) => reject(mapNetError(e, host)));
      });
      // Inactivity timeout (no bytes for idleMs), not a cap on total time.
      req.setTimeout(idleMs, () => req.destroy(codedError('timeout', 'timeout')));
      req.on('error', (e) => reject(mapNetError(e, host)));
      if (body) req.write(body);
      req.end();
    });
  }

  function mapNetError(e, host) {
    if (e && (e.code === 'timeout' || NETWORK_ERRORS.has(e.code))) {
      return codedError('unreachable', `Can't reach the camera at ${host}.`);
    }
    if (e && e.code === 'too-large') return e;
    return codedError('network', (e && e.message) || 'Network error');
  }

  /* One OSC call. opts: { host, port, method, path, body, timeoutMs } → { status, json } */
  async function request(opts = {}) {
    const host = opts.host || DEFAULT_HOST;
    const port = opts.port == null ? 80 : Number(opts.port);
    const method = opts.method === 'GET' ? 'GET' : 'POST';
    const path = opts.path;
    checkTarget(host, port);
    if (!OSC_PATHS.has(path)) throw codedError('bad-path', 'Only camera (OSC) requests are allowed.');

    let body = null;
    if (method === 'POST') {
      body = JSON.stringify(opts.body == null ? {} : opts.body);
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) throw codedError('bad-body', 'Request too large.');
    }
    // Headers required by Insta360's OSC implementation.
    const headers = { Accept: 'application/json', 'X-XSRF-Protected': '1' };
    if (body != null) {
      headers['Content-Type'] = 'application/json;charset=utf-8';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const idleMs = Math.min(Math.max(Number(opts.timeoutMs) || 15000, 1000), 180000);
    const res = await send({ host, port, method, path, headers, body, idleMs, maxBytes: MAX_JSON_BYTES });

    let json = null;
    try { json = JSON.parse(res.buf.toString('utf8')); } catch (_) { /* not JSON */ }
    if (path === '/osc/info' && res.status === 200 && json && typeof json === 'object'
        && (json.manufacturer || json.model || json.apiLevel)) {
      cameras.add(`${host}:${port}`);
    }
    return { status: res.status, json };
  }

  /* Download a photo from the camera. → { contentType, bytes: Buffer } */
  async function download(opts = {}) {
    let u;
    try { u = new URL(String(opts.url)); } catch (_) { throw codedError('bad-url', 'Bad file address.'); }
    if (u.protocol !== 'http:' || u.username || u.password) throw codedError('bad-url', 'Bad file address.');
    const host = u.hostname;
    const port = u.port ? Number(u.port) : 80;
    checkTarget(host, port);
    if (!cameras.has(`${host}:${port}`)) {
      throw codedError('not-connected', 'Connect to the camera first.');
    }
    const idleMs = Math.min(Math.max(Number(opts.timeoutMs) || 30000, 1000), 180000);
    const res = await send({
      host, port, method: 'GET', path: u.pathname + u.search,
      headers: { Accept: '*/*' }, body: null, idleMs, maxBytes: MAX_FILE_BYTES,
      onProgress: opts.onProgress,
    });
    if (res.status !== 200) throw codedError('http-' + res.status, `The camera couldn't send that file (HTTP ${res.status}).`);
    return { contentType: res.headers['content-type'] || '', bytes: res.buf };
  }

  /* IPC-friendly wrappers: never throw, always { ok, ... } (codes survive IPC). */
  async function safe(fn, opts) {
    try { return { ok: true, ...(await fn(opts || {})) }; }
    catch (e) { return { ok: false, code: (e && e.code) || 'error', message: String((e && e.message) || e) }; }
  }

  return {
    request,
    download,
    safeRequest: (opts) => safe(request, opts),
    safeDownload: (opts) => safe(download, opts),
    knownCameras: () => [...cameras],
  };
}

module.exports = { createBridge, isPrivateIPv4, DEFAULT_HOST };
