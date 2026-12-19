// Smoke test run before every build (npm test): every script parses, and the server starts on a spare port
// and serves the app pages and the API.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const js = ['main.js', 'preload.js', 'server.js', 'updater.js', 'update-install.js', 'gizmo-agent.js', 'gizmoweb-driver.js'].map((f) => path.join(root, f))
  .concat(walk(path.join(root, 'public')).filter((f) => f.endsWith('.js')));
let bad = 0;
for (const f of js) { try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { bad++; console.log(String(e.stderr || e.message)); } }
ok(bad === 0, `${js.length} scripts parse`);

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gizsmart-test-'));
  const free = await new Promise((r) => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const { start } = require(path.join(root, 'server.js'));
  const { port } = await start({ dataDir, port: free, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${port}`;
  const v = await (await fetch(base + '/api/version')).json();
  ok(v.version === require(path.join(root, 'package.json')).version, `version ${v.version}`);
  for (const p of ['/v2', '/output.html', '/wait']) { const r = await fetch(base + p); ok(r.ok && (await r.text()).includes('<html'), `page ${p}`); }
  const st = await (await fetch(base + '/api/state')).json();
  ok(st && typeof st === 'object', 'state API answers');
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL', e); process.exit(1); });
