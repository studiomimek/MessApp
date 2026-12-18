#!/usr/bin/env node
// Test runner: serves the app on a local port and runs the browser tests in tests/e2e/.
//
//   npm test                      run all tests
//   npm test -- 01 13             run only tests whose file name contains "01" or "13"
//   npm test -- --jobs 3          run three tests at a time
//   npm test -- --keep-going=no   stop after the first failure
//
// A test passes when it exits with code 0 and prints "RESULT: passed" (see tests/lib/env.js).
// Logs of every test go to tests/output/logs/, screenshots to tests/output/shots/.
const fs = require('fs');
const path = require('path');
const {spawn} = require('child_process');
const {serve} = require('./lib/server');

const ROOT = path.resolve(__dirname, '..');
const E2E = path.join(__dirname, 'e2e');
const OUT = path.resolve(process.env.MESSAPP_OUT || path.join(__dirname, 'output'));
const LOGS = path.join(OUT, 'logs');
const PORT = +(process.env.MESSAPP_PORT || 8765);
const TIMEOUT_MS = +(process.env.MESSAPP_TEST_TIMEOUT || 300000);

const args = process.argv.slice(2);
let jobs = 1, keepGoing = true;
const filters = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--jobs' || a === '-j') jobs = Math.max(1, +args[++i] || 1);
  else if (a.startsWith('--jobs=')) jobs = Math.max(1, +a.slice(7) || 1);
  else if (a === '--keep-going=no') keepGoing = false;
  else filters.push(a);
}

function runOne(file) {
  return new Promise(resolve => {
    const name = path.basename(file, '.js');
    const t0 = Date.now();
    const child = spawn(process.execPath, [file], {
      env: {...process.env, MESSAPP_URL: `http://127.0.0.1:${PORT}/index.html`, MESSAPP_OUT: OUT},
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    child.stdout.on('data', d => { log += d; });
    child.stderr.on('data', d => { log += d; });
    const timer = setTimeout(() => { log += `\n[runner] timeout after ${TIMEOUT_MS / 1000} s\n`; child.kill('SIGKILL'); }, TIMEOUT_MS);
    child.on('close', code => {
      clearTimeout(timer);
      fs.writeFileSync(path.join(LOGS, name + '.log'), log);
      const passed = code === 0 && /RESULT: passed\s*$/.test(log.trim().split('\n').slice(-3).join('\n'));
      resolve({name, passed, code, secs: (Date.now() - t0) / 1000, log});
    });
  });
}

(async () => {
  fs.mkdirSync(LOGS, {recursive: true});
  let files = fs.readdirSync(E2E).filter(f => f.endsWith('.js') && !f.startsWith('_')).sort();
  if (filters.length) files = files.filter(f => filters.some(x => f.includes(x)));
  if (!files.length) { console.error('No tests match', filters.join(' ')); process.exit(2); }

  const server = await serve(ROOT, PORT).catch(e => { console.error(`Cannot start the test server on port ${PORT}:`, e.message); process.exit(2); });
  console.log(`Serving ${ROOT} on http://127.0.0.1:${PORT}/ · ${files.length} test(s) · ${jobs} at a time\n`);

  const results = [];
  const queue = files.slice();
  let stop = false;
  async function worker() {
    while (queue.length && !stop) {
      const f = queue.shift();
      const r = await runOne(path.join(E2E, f));
      results.push(r);
      console.log(`${r.passed ? 'PASS' : 'FAIL'}  ${r.name}  (${r.secs.toFixed(1)} s)`);
      if (!r.passed) {
        const tail = r.log.trim().split('\n').slice(-25).join('\n');
        console.log(tail.replace(/^/gm, '      | '));
        if (!keepGoing) stop = true;
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(jobs, files.length)}, worker));
  server.close();

  const failed = results.filter(r => !r.passed);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed` + (failed.length ? ': ' + failed.map(r => r.name).join(', ') : ''));
  console.log(`Logs: ${path.relative(process.cwd(), LOGS) || LOGS}`);
  process.exit(failed.length || results.length < files.length ? 1 : 0);
})();
