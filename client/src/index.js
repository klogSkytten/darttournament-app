const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');

const app = express();
const port = process.env.PORT || 80;
const publicDirectory = path.join(__dirname, '..', 'public');
const indexTemplate = fs.readFileSync(path.join(publicDirectory, 'index.html'), 'utf8');

app.get(['/client', '/client/'], (_req, res) => {
  res.type('html').send(indexTemplate.replaceAll('__APP_VERSION__', version));
});
app.use('/client', express.static(publicDirectory, { index: false }));

app.listen(port, () => {
  console.log(`Client listening on port ${port}`);
});
