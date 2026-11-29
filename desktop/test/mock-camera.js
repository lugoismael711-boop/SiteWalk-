/* A tiny fake Insta360 camera for tests: speaks the OSC endpoints the
   bridge allows and serves one photo. Run standalone to poke at it:
     node test/mock-camera.js 8123
   then start the app with SITEWALK_CAMERA_LOOPBACK=1 and set the camera
   address to 127.0.0.1:8123 (📷 → Camera address). */
'use strict';
const http = require('http');

const PHOTO = Buffer.from('/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCkgJRz/9k=', 'base64');

function startMockCamera(port = 0) {
  let inflight = 0;
  let maxInflight = 0;
  const log = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const osc = req.url.startsWith('/osc/');
      if (osc) { inflight++; maxInflight = Math.max(maxInflight, inflight); }
      log.push({ method: req.method, url: req.url, headers: req.headers, body });
      const json = (status, obj) => setTimeout(() => {
        if (osc) inflight--;
        const s = JSON.stringify(obj);
        res.writeHead(status, { 'Content-Type': 'application/json;charset=utf-8', 'Content-Length': Buffer.byteLength(s) });
        res.end(s);
      }, 10);
      const base = `http://${req.headers.host}`;
      if (req.url === '/osc/info' && req.method === 'GET') {
        return json(200, { manufacturer: 'Arashi Vision', model: 'Insta360 X4', firmwareVersion: 'v1.0.0', apiLevel: [2] });
      }
      if (req.url === '/osc/state' && req.method === 'POST') {
        return json(200, { fingerprint: 'F1', state: { batteryLevel: 0.8 } });
      }
      if (req.url === '/osc/commands/execute' && req.method === 'POST') {
        const cmd = JSON.parse(body || '{}');
        if (cmd.name === 'camera.listFiles') {
          return json(200, { name: cmd.name, state: 'done', results: { totalEntries: 1, entries: [
            { name: 'IMG_1.jpg', fileUrl: `${base}/DCIM/Camera01/IMG_1.jpg`, size: PHOTO.length, width: 16, height: 8 },
          ] } });
        }
        return json(200, { name: cmd.name, state: 'done', results: {} });
      }
      if (req.url === '/DCIM/Camera01/IMG_1.jpg' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': PHOTO.length });
        return res.end(PHOTO);
      }
      if (osc) inflight--;
      res.writeHead(404); res.end();
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({
    port: server.address().port,
    photo: PHOTO,
    log,
    maxInflight: () => maxInflight,
    close: () => new Promise((r) => server.close(r)),
  })));
}

module.exports = { startMockCamera };

if (require.main === module) {
  startMockCamera(Number(process.argv[2] || 8123)).then((m) => console.log(`Mock Insta360 on 127.0.0.1:${m.port}`));
}
