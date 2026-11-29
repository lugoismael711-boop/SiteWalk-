/* Tests for camera-bridge.js (run: npm test). Uses a mock camera on
   127.0.0.1, so no real Insta360 is needed. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBridge, isPrivateIPv4 } = require('../camera-bridge');
const { startMockCamera } = require('./mock-camera');

test('only private-network IPv4 addresses count as camera addresses', () => {
  for (const ok of ['192.168.42.1', '10.0.0.5', '172.16.1.1', '172.31.255.1', '169.254.1.1']) assert.ok(isPrivateIPv4(ok), ok);
  for (const bad of ['8.8.8.8', '172.32.0.1', '192.169.0.1', 'localhost', 'camera.local', '192.168.42.1.evil.com', '300.1.1.1', '']) {
    assert.ok(!isPrivateIPv4(bad), bad);
  }
});

test('guard rails', async (t) => {
  const cam = await startMockCamera();
  t.after(() => cam.close());
  const strict = createBridge();
  const dev = createBridge({ allowLoopback: true });

  let r = await strict.safeRequest({ host: '127.0.0.1', port: cam.port, method: 'GET', path: '/osc/info' });
  assert.equal(r.code, 'bad-host', 'loopback is off unless enabled');
  r = await strict.safeRequest({ host: '8.8.8.8', method: 'GET', path: '/osc/info' });
  assert.equal(r.code, 'bad-host');
  r = await dev.safeRequest({ host: '127.0.0.1', port: cam.port, method: 'GET', path: '/DCIM/Camera01/IMG_1.jpg' });
  assert.equal(r.code, 'bad-path', 'commands are limited to OSC endpoints');
  r = await dev.safeDownload({ url: `http://127.0.0.1:${cam.port}/DCIM/Camera01/IMG_1.jpg` });
  assert.equal(r.code, 'not-connected', 'no downloads before the device answered /osc/info');
  r = await dev.safeDownload({ url: `https://127.0.0.1:${cam.port}/x` });
  assert.equal(r.code, 'bad-url');
  r = await dev.safeDownload({ url: `http://u:p@127.0.0.1:${cam.port}/x` });
  assert.equal(r.code, 'bad-url');
});

test('info → list → download, with the headers Insta360 expects', async (t) => {
  const cam = await startMockCamera();
  t.after(() => cam.close());
  const b = createBridge({ allowLoopback: true });

  let r = await b.safeRequest({ host: '127.0.0.1', port: cam.port, method: 'GET', path: '/osc/info' });
  assert.ok(r.ok && r.status === 200 && r.json.model === 'Insta360 X4');
  assert.equal(cam.log.at(-1).headers['x-xsrf-protected'], '1');

  r = await b.safeRequest({
    host: '127.0.0.1', port: cam.port, method: 'POST', path: '/osc/commands/execute',
    body: { name: 'camera.listFiles', parameters: { fileType: 'image', entryCount: 10, maxThumbSize: 100 } },
  });
  assert.ok(r.ok);
  assert.match(cam.log.at(-1).headers['content-type'], /^application\/json;charset=utf-8$/i);
  const entry = r.json.results.entries[0];

  const progress = [];
  r = await b.safeDownload({ url: entry.fileUrl, onProgress: (loaded) => progress.push(loaded) });
  assert.ok(r.ok);
  assert.deepEqual(Buffer.from(r.bytes), cam.photo);
  assert.equal(progress.at(-1), cam.photo.length);

  r = await b.safeDownload({ url: `http://127.0.0.1:${cam.port}/DCIM/Camera01/missing.jpg` });
  assert.equal(r.code, 'http-404');
  r = await b.safeDownload({ url: `http://127.0.0.1:${cam.port + 1}/x.jpg` });
  assert.equal(r.code, 'not-connected', 'another port is another device');
});

test('nothing listening → "unreachable"', async () => {
  const b = createBridge({ allowLoopback: true });
  const r = await b.safeRequest({ host: '127.0.0.1', port: 1, method: 'GET', path: '/osc/info', timeoutMs: 2000 });
  assert.equal(r.code, 'unreachable');
});
