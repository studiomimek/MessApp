// Shared settings for all browser tests.
// Every test is a standalone Node script: `node tests/e2e/01-laser-sketch-measure.js`
// (the app must be served at MESSAPP_URL, see tests/run.js which does that for you).
const fs = require('fs');
const path = require('path');

const TESTS = path.resolve(__dirname, '..');
const OUT = path.resolve(process.env.MESSAPP_OUT || path.join(TESTS, 'output')) + path.sep;
const SHOTS = OUT + 'shots' + path.sep;
fs.mkdirSync(SHOTS, {recursive: true});

// Browser: an explicit CHROME_PATH wins, otherwise Playwright looks for the
// installed Google Chrome (stable channel) on Windows, macOS and Linux.
const browser = process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'};

module.exports = {
  URL: process.env.MESSAPP_URL || 'http://127.0.0.1:8765/index.html',
  browser,                                            // spread into chromium.launch({...env.browser, ...})
  MOCK: path.join(__dirname, 'mock-laser.js'),         // simulated Bosch laser (navigator.bluetooth)
  FIXTURES: path.join(TESTS, 'fixtures') + path.sep,  // test inputs (photos, old project files)
  RHINO3DM: path.resolve(TESTS, '..', 'rhino3dm') + path.sep,
  OUT,                                                // exported files (.3dm, .pdf, .messapp.json)
  SHOTS,                                              // screenshots for manual review

  // Ends a test: prints the collected problems and sets the exit code.
  // tests/run.js treats a test as passed only if it exits with 0 after printing "RESULT: passed".
  finish(errs) {
    const list = (errs || []).filter(Boolean);
    console.log('ERRORS:' + (list.length ? '\n' + list.join('\n') : ' none'));
    console.log('RESULT: ' + (list.length ? 'failed' : 'passed'));
    process.exitCode = list.length ? 1 : 0;
  },

  // Small assertion helpers. They never throw, so one test run reports all problems at once.
  check(errs, cond, msg) {
    if (!cond) errs.push('check failed: ' + msg);
    return !!cond;
  },
  near(errs, actual, expected, tol, msg) {
    const ok = typeof actual === 'number' && Math.abs(actual - expected) <= tol;
    if (!ok) errs.push(`check failed: ${msg}: expected ${expected} ± ${tol}, got ${JSON.stringify(actual)}`);
    return ok;
  },
};
