const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { version: appVersion } = require('../package.json');

const app = express();
const port = process.env.PORT || 80;
const displays = new Map();
const timeoutMs = 20000;
const publicDirectory = path.join(__dirname, '..', 'public');
const indexTemplate = fs.readFileSync(path.join(publicDirectory, 'index.html'), 'utf8');
const iconsDirectory = path.join(path.dirname(require.resolve('lucide-static/package.json')), 'icons');
const trophyIcon = fs.readFileSync(path.join(iconsDirectory, 'trophy.svg'), 'utf8')
  .replace('fill="none"', 'fill="currentColor"');

app.use(express.json({ limit: '1kb' }));

app.get('/display/status', (_req, res) => {
  const now = Date.now();
  for (const [id, seen] of displays) {
    if (now - seen > timeoutMs) displays.delete(id);
  }
  res.set('Cache-Control', 'no-store').json({ active: displays.size > 0 });
});

app.post('/display/heartbeat', (req, res) => {
  const { id, leaving } = req.body || {};
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)
    || (leaving !== undefined && typeof leaving !== 'boolean')) {
    return res.status(400).json({ message: 'Invalid display heartbeat' });
  }
  if (leaving) displays.delete(id);
  else displays.set(id, Date.now());
  return res.status(204).end();
});

app.get(['/display', '/display/index.html'], (_req, res) => {
  res.type('html').send(indexTemplate.replaceAll('__APP_VERSION__', appVersion));
});

app.get('/display/icons/trophy-filled.svg', (_req, res) => {
  res.type('svg').send(trophyIcon);
});

app.get(['/display/icons/arrow-up.svg', '/display/icons/crosshair.svg'], (req, res) => {
  res.sendFile(path.join(iconsDirectory, path.basename(req.path)));
});

app.use('/display', express.static(publicDirectory, {
  index: false,
  fallthrough: true,
}));

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Broadcasting listening on port ${port}`);
  });
}

module.exports = app;
