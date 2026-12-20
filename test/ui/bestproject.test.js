'use strict';
// The main tab opens on the project with the most ideas to reopen, so old test data elsewhere doesn't swell the figures.
const path = require('path');
const Module = require('module');
const { esbuild } = require('../esbuild');
if (!esbuild) require('../esbuild').skip('bestproject.test.js');
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/react') return require('./forge-react-mock');
  if (req === '@forge/bridge') return require('./bridge-mock');
  return origLoad.call(this, req, ...rest);
};
const out = path.join(__dirname, '.secondlook-under-test.js');
esbuild.buildSync({ entryPoints: [path.join(__dirname, '../../src/frontend/secondlook.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
const { bestProject } = require(out);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const row = (key, state, resolved) => ({ key, state, evidence: resolved ? { resolved } : null });
ok(bestProject([row('A-1', 'blocker-may-be-gone', '2026-01-01')]) === null, 'one project: no switch');
ok(bestProject([row('A-1', 'blocker-may-be-gone', '2026-01-01'), row('B-1', 'blocker-may-be-gone', '2026-01-01'), row('B-2', 'blocker-may-be-gone', '2026-01-01')]) === 'B', 'picks the project with the most ideas to reopen');
ok(bestProject([row('OLD-1', 'blocker-may-be-gone', '2026-12-15'), row('SLS-1', 'blocker-may-be-gone', '2026-12-16'), row('AAA-1', 'still-applies')]) === 'SLS', 'on a tie, picks the newest proof');
ok(bestProject([]) === null && bestProject(null) === null, 'no rows: no switch');
console.log(`Best project: ${fails ? 'FAIL' : 'PASS'}`);
process.exit(fails ? 1 : 0);
