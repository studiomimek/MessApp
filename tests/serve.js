#!/usr/bin/env node
// Serves the app for local development: `npm start`, then open http://localhost:8765/
// Desktop Chrome and Edge support Web Bluetooth on localhost; the iPad needs HTTPS (e.g. GitHub Pages).
const path = require('path');
const {serve} = require('./lib/server');
const port = +(process.env.PORT || 8765);
serve(path.resolve(__dirname, '..'), port, process.env.HOST || '127.0.0.1')
  .then(() => console.log(`MessApp: http://localhost:${port}/  (Ctrl+C to stop)`))
  .catch(e => { console.error(`Cannot listen on port ${port}:`, e.message); process.exit(1); });
