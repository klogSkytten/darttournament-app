const express = require('express');
const path = require('node:path');

const app = express();
const port = process.env.PORT || 80;
const publicDirectory = path.join(__dirname, '..', 'public');

app.get(['/client', '/client/'], (_req, res) => {
  res.sendFile(path.join(publicDirectory, 'index.html'));
});
app.use('/client', express.static(publicDirectory, { index: false }));

app.listen(port, () => {
  console.log(`Client listening on port ${port}`);
});
