'use strict';
// v36: fixes from the final release audit of v35 on 18 Dec 2026.
//   A/B the health check counts ideas by the app's one rule (same wording in the same project), not across projects
//   C   the list footer says the suggested idea sits above the list, so 1 + 12 = 13 reads right
//   D   Activity says it covers every project, and each entry names its project
//   S   the sample note shows whenever any idea is sample data, with a count
//   H   the server health check's sample skips ideas marked in Activity, like the agent
//   R   the agent notes keep decision, evidence, rule conclusion and unknowns apart
//   E   the health sample never falls back to a marked idea or a copy; with none eligible, the checks say Not checked
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { esbuild } = require('./esbuild');
if (!esbuild) require('./esbuild').skip('v36.test.js');
require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  if (req === '@forge/react') return require('./ui/forge-react-mock');
  if (req === '@forge/bridge') return require('./ui/bridge-mock');
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const { markCopies } = require('../src/engine/copies');

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const build = (name) => {
  const out = path.join(__dirname, `ui/.v36${name}-under-test.js`);
  esbuild.buildSync({ entryPoints: [path.join(__dirname, `../src/frontend/${name}.jsx`)], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
  return require(out);
};

(async () => {
  const sl = build('secondlook');
  const health = build('health');
  // A/B: the same sample wording loaded into three projects, plus one real copy inside project A.
  const base = [
    { key: 'A-1', state: 'blocker-may-be-gone', reasonOn: '2025-01-01', summary: 'Dark mode' },
    { key: 'A-2', state: 'worth-checking', reasonOn: '2025-02-01', summary: 'CSV export' },
    { key: 'A-9', state: 'blocker-may-be-gone', reasonOn: '2025-03-01', summary: 'Dark mode' },
    { key: 'B-1', state: 'blocker-may-be-gone', reasonOn: '2025-01-01', summary: 'Dark mode' },
    { key: 'B-2', state: 'still-applies', reasonOn: '2025-02-01', summary: 'CSV export' },
    { key: 'C-1', state: 'inconclusive', reasonOn: '2025-01-01', summary: 'Dark mode' },
  ];
  const rows = markCopies ? markCopies(base.map((r) => ({ ...r }))) : base;
  const copies = rows.filter((r) => r.copyOf).map((r) => r.key);
  ok(copies.length === 1 && copies[0] === 'A-9', `canonical rule: only A-9 is a copy (same words, same project); got ${copies.join(',') || 'none'}`);
  const ideas = sl.distinctIdeas(rows).length;
  const checks = health.pageChecks(rows, 'A-1', {});
  const tiles = checks.find((c) => c.name === 'Ideas tab tiles count each idea once');
  ok(ideas === 5 && tiles.pass && /Distinct ideas: 5\b/.test(tiles.output[0]), `health tiles agree with the page: 5 ideas, not 2 (${tiles.output[0]})`);
  const rec = checks.find((c) => c.name === 'Recommendations (this week’s plan)');
  ok(rec && rec.pass && !/more than once/.test(rec.output.join(' ')), `health Recommendations check passes when the same words sit in other projects (${rec && rec.output[0]})`);
  ok(!/const same = /.test(read('src/frontend/health.jsx')), 'health.jsx no longer compares summaries across projects');

  // C
  const slSrc = read('src/frontend/secondlook.jsx');
  ok(/below the suggested idea/.test(slSrc) && /<Cards rows=\{listed\} belowTop=/.test(slSrc), 'list footer says the suggested idea is above the list');
  // D
  const planSrc = read('src/frontend/plan.jsx');
  ok(/covers every project on this site/.test(planSrc) && /`Project \$\{String\(e\.key/.test(planSrc), 'Activity says it is site-wide and names each entry’s project');
  // S
  ok(/rows\.some\(\(r\) => r\.sample\)/.test(slSrc) && /of the \$\{rows\.length\} ideas here were made by Load sample data/.test(slSrc), 'sample note shows a count when only some ideas are sample data');
  // R
  const idx = read('src/index.js');
  ok((idx.match(/Keep four things apart/g) || []).length === 3, 'all three agent notes keep decision, evidence, rule conclusion and unknowns apart');

  // H: the server health check samples the same idea the agent puts first.
  await require('./sample-helper').loadAllVia(defs, 'DEMO');
  const before = await app.revisitData({ projectKey: 'DEMO' });
  const firstKey = before.candidates[0].issue;
  { const q = await defs.prepareReconsider({ payload: { key: firstKey, text: 'Taking a second look at this: the blocker is done.' }, context: { accountId: 'u1' } });
    await defs.postReconsider({ payload: { key: firstKey, text: q.text, proposalId: q.proposalId }, context: { accountId: 'u1' } }); }
  await defs.setOutcome({ payload: { key: firstKey, outcome: 'reopened' }, context: { accountId: 'u1' } });
  const after = await app.revisitData({ projectKey: 'DEMO' });
  const r = await defs.healthCheck({ payload: { projectKey: 'DEMO' }, context: { accountId: 'u1' } });
  const sampleKey = r.sample && (r.sample.key || r.sample.issue || r.sample);
  ok(sampleKey !== firstKey, `health sample skips the idea marked Reopened (${firstKey}); sample is ${sampleKey}`);
  const acts = await defs.healthCheck({ payload: { part: 'actions', sample: r.sample }, context: { accountId: 'u1' } });
  const feats = [...asArr(r.features), ...asArr(acts && acts.features)];
  const frc = feats.find((f) => f.name === 'Rovo action and MCP tool: find-revisit-candidates');
  ok(frc && frc.pass !== false && frc.ok !== false, `health: find-revisit-candidates passes after a mark (agent first: ${after.candidates[0].issue})`);
  const bad = feats.filter((f) => f.pass === false || f.ok === false).map((f) => f.name);
  ok(!bad.length, `health: every feature check passes after a mark${bad.length ? ` (failed: ${bad.join(', ')})` : ''}`);

  // E: the health sample never falls back to a marked idea or a copy.
  const svc = require('../src/service/health');
  const tried = [];
  const deps = (marks) => ({ activityRead: async () => ({ outcomes: marks }), panel: async (w, k) => { tried.push(k); return {}; }, similar: async (w, q) => { tried.push(q.summary); return {}; } });
  const one = (key, extra = {}) => ({ key, project: 'Z', summary: `Idea ${key}`, state: 'blocker-may-be-gone', reasonOn: '2025-01-01', steps: ['x'], evidence: { key: 'Z-99' }, ...extra });
  {
    const f = await svc.featureChecks('u1', { rows: [one('Z-1'), one('Z-2')] }, deps({ 'Z-1': 'reopened', 'Z-2': 'turned-down-again' }));
    ok(f.sample === null && f.features.length === 1 && f.features[0].notChecked === true && f.features[0].pass === null && !tried.length, `edge: all ideas marked gives no sample and Not checked, nothing tried (${f.features[0].output[0].slice(0, 60)})`);
  }
  {
    const f = await svc.featureChecks('u1', { rows: [one('Z-3', { copyOf: 'Z-1' }), one('Z-4', { copyOf: 'Z-2' })] }, deps({}));
    ok(f.sample === null && f.features[0].notChecked === true && !tried.length, 'edge: only copies left gives no sample and Not checked, nothing tried');
  }
  {
    const f = await svc.featureChecks('u1', { rows: [one('Z-1'), one('Z-5', { copyOf: 'Z-1' }), one('Z-6', { state: 'still-applies' })] }, deps({ 'Z-1': 'reopened' }));
    ok(f.sample && f.sample.key === 'Z-6', `edge: with one eligible idea left, it is the sample (${f.sample && f.sample.key}), never the marked idea or its copy`);
  }
  {
    const a = await svc.actionChecks('u1', null, {});
    ok(a.features[0].notChecked === true && a.features[0].pass === null, 'edge: Rovo and MCP checks report Not checked with no eligible sample');
    const b = await svc.actionChecks('u1', { key: 'bad key', project: 'Z' }, {});
    ok(b.features[0].pass === false && !b.features[0].notChecked, 'edge: a malformed sample still fails, it is not hidden as Not checked');
  }
  {
    const f = await svc.featureChecks('u1', { rows: [] }, deps({}));
    ok(f.features[0].pass === false && !f.features[0].notChecked, 'edge: no ideas at all still fails, as before');
  }

  console.log(`\n${count - fails}/${count} v36 checks passed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
function asArr(x) { return Array.isArray(x) ? x : []; }
