'use strict';
// v40 (C-01): when the person switches project while a slow read is still running, the slow answer must never be
// shown under the new project's name. Project AAA answers slowly, BBB quickly; AAA is picked, then BBB at once.
const path = require('path');
const Module = require('module');
const { esbuild } = require('../esbuild');
if (!esbuild) require('../esbuild').skip('v40race.test.js');
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/react') return require('./forge-react-mock');
  if (req === '@forge/bridge') return require('./bridge-mock');
  return origLoad.call(this, req, ...rest);
};
const bridge = require('./bridge-mock');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const row = (p) => ({ key: `${p}-1`, project: p, summary: `Idea in project ${p}`, state: 'blocker-may-be-gone', reason: 'Blocked until the gateway ships.', decidedOn: '2026-01-05', evidence: null });
bridge.__setHandler(async (name, payload) => {
  const p = (payload && payload.projectKey) || '';
  if (name === 'projects') return [{ key: 'AAA', name: 'Alpha' }, { key: 'BBB', name: 'Beta' }];
  if (name === 'activity') return { entries: [], outcomes: {} };
  if (name === 'secondLook') {
    await wait(p === 'AAA' ? 400 : 20);
    return { rows: p ? [row(p)] : [row('BBB')], scanned: 1, checkedAt: new Date().toISOString(), timeZone: 'UTC', scan: {} };
  }
  return {};
});
const out = path.join(__dirname, '.v40race-under-test.js');
esbuild.buildSync({ entryPoints: [path.join(__dirname, '../../src/frontend/page.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
const TR = require('react-test-renderer');
require(out);
const mock = require('./forge-react-mock');
const el = mock.__rendered();
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await TR.act(async () => { await wait(20); }); };
console.error = () => {};
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
(async () => {
  let r;
  await TR.act(async () => { r = TR.create(el); });
  await settle();
  const pick = () => r.root.findAll((n) => n.type === mock.Select && n.props.inputId === 'slproject')[0];
  ok(!!pick(), 'the project picker is on the page');
  await TR.act(async () => { pick().props.onChange({ label: 'Alpha (AAA)', value: 'AAA' }); });
  await TR.act(async () => { await wait(5); });
  await TR.act(async () => { pick().props.onChange({ label: 'Beta (BBB)', value: 'BBB' }); });
  await settle(40); // long enough for AAA's slow answer to arrive after BBB's
  const text = JSON.stringify(r.toJSON());
  ok(pick().props.value.value === 'BBB', 'the picker shows BBB, the last project chosen');
  ok(text.includes('Idea in project BBB') && !text.includes('Idea in project AAA'), "only BBB's ideas are shown; AAA's late answer is dropped");
  console.log(fails ? `v40 race: ${fails} FAILED` : 'v40 race: all passed');
  process.exit(fails ? 1 : 0);
})();
