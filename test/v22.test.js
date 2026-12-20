'use strict';
// v22: one order, a named time zone, and an Insights line that matches its chart.
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { esbuild } = require('./esbuild');
if (!esbuild) require('./esbuild').skip('v22.test.js');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  if (req === '@forge/react') return require('./ui/forge-react-mock');
  if (req === '@forge/bridge') return require('./ui/bridge-mock');
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const { reopenOrder, ORDER_TEXT } = require('../src/engine/order');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const build = (name) => {
  const out = path.join(__dirname, `ui/.v22${name}-under-test.js`);
  esbuild.buildSync({ entryPoints: [path.join(__dirname, `../src/frontend/${name}.jsx`)], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
  return require(out);
};

(async () => {
  // The shared order on its own.
  // (v39) Turned down = Jira's decision date (decidedOn), never the reason's date.
  const order = reopenOrder([
    { key: 'X-9', state: 'still-applies', decidedOn: '2020-01-01' },
    { key: 'X-5', state: 'worth-checking', decidedOn: '2024-01-01' },
    { key: 'X-3', state: 'blocker-may-be-gone', decidedOn: '2025-06-01' },
    { key: 'X-7', state: 'blocker-may-be-gone', decidedOn: '2025-02-01' },
    { key: 'X-2', state: 'blocker-may-be-gone', decidedOn: '2025-02-01' },
  ]).map((r) => r.key).join(' ');
  ok(order === 'X-2 X-7 X-3 X-5 X-9', `order: ready first, turned down longest ago first, ties to the item filed first (${order})`);
  ok(/turned down longest ago/.test(ORDER_TEXT), 'order: the agent is told the same rule in plain words');

  let start = 0;
  start = (await require('./sample-helper').loadAllVia(defs, 'DEMO')).next; // (v32) server-issued confirmation, server run id
  const page = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  ok(page.timeZone && page.rows.every((r) => r.timeZone === page.timeZone), `time zone: the page data and every row carry the Jira time zone (${page.timeZone})`);

  const sl = build('secondlook');
  const plan = build('plan');
  const ideas = sl.distinctIdeas(page.rows);
  const top = sl.startHere(ideas);
  const recs = plan.recommend(ideas);
  const first = recs.find((r) => r.key);
  ok(top && first && top.key === first.key, `one order: Start here (${top && top.key}) is Recommendations #1 (${first && first.key})`);
  ok(/turned down longest ago/.test(sl.whyThisOne(top, ideas)) && /same order/.test(sl.whyThisOne(top, ideas)), 'Start here says why it picked this idea, and that Recommendations uses the same order');
  ok(/also the suggested idea on the Ideas to reopen tab/.test(first.rank), 'Recommendations #1 says it is the Start here idea');
  const rv = await app.revisitData({ projectKey: 'DEMO' });
  ok(rv.candidates[0] && rv.candidates[0].issue === top.key, `one order: the agent's first idea (${rv.candidates[0] && rv.candidates[0].issue}) is the Start here idea`);
  ok(rv.timeZone === page.timeZone, 'the agent is told which time zone its dates use');

  // Time zone in plain words.
  ok(sl.zoneLabel('America/New_York') === 'New York time (America/New_York)' && sl.zoneLabel('UTC') === 'UTC', 'time zone: named in plain words');
  ok(sl.dayInZone('2026-12-17T02:00:00Z', 'America/New_York') === '2026-12-16' && sl.dayInZone('2026-12-17T02:00:00Z', 'Asia/Kolkata') === '2026-12-17', 'time zone: Activity dates use the Jira time zone, not UTC');
  ok(/Jira time zone/.test(sl.zoneNote('America/New_York')), 'time zone: the note says whose time zone it is');
  const act = await defs.activity({ context: { accountId: 'u1' } });
  ok(act && act.timeZone, 'Activity data carries the time zone');

  // Insights line and chart name the same people.
  const ui = build('ui');
  const cd = ui.chartData(ideas);
  const people = plan.talkTo(recs);
  ok(cd.groupBy === 'person' && cd.groupNames.length === new Set(cd.byGroup.map((g) => g.group)).size, `insights: groupNames are exactly the people in the chart (${cd.groupNames.length})`);
  ok(people.length === cd.groupsWithReady.length && people.every((p) => cd.groupsWithReady.includes(p)), `insights: "people to talk to" (${people.length}) are the chart's people with an idea ready`);
  // v23: with more people than bars, the chart and the Health line say how many are shown, of how many.
  const nine = Array.from({ length: 9 }, (_, i) => ({ key: `N-${i + 1}`, state: i < 3 ? 'blocker-may-be-gone' : 'still-applies', reasonWho: `Person ${i + 1}`, reasonOn: '2025-01-01' }));
  const cd9 = ui.chartData(nine);
  ok(cd9.groupCount === 9 && cd9.groupNames.length === 8 && new Set(cd9.byGroup.map((g) => g.group)).size === 8, 'v23: 9 people, 8 bars, and the data says so');
  const h9 = build('health').pageChecks(nine, 'N-1').find((c) => c.name === 'Insights charts');
  ok(h9 && h9.output.some((l) => /9 people wrote a reason, and the chart shows the 8 with the most ideas ready/.test(l)), 'v23: the Health line says the chart shows 8 of 9');
  const uiSrc = fs.readFileSync(path.join(__dirname, '../src/frontend/ui.jsx'), 'utf8');
  ok(/The \$\{d\.groupNames\.length\} people with the most Blocker may be gone, of \$\{d\.groupCount\}/.test(uiSrc), 'v23: the chart subtitle says how many it shows, of how many');
  const slSrc = fs.readFileSync(path.join(__dirname, '../src/frontend/secondlook.jsx'), 'utf8');
  ok(!/\(\$\{zoneLabel/.test(slSrc) && !/\(\(/.test(sl.zoneLabel('America/New_York')), 'v23: the time zone reads once, with no doubled brackets');
  const health = build('health');
  const checks = health.pageChecks(page.rows, top.key);
  const ins = checks.find((c) => c.name === 'Insights charts');
  ok(ins && ins.pass && ins.output.some((l) => l.includes(`all ${cd.groupCount} people`) || l.includes(`${cd.groupCount} people wrote a reason, and the chart shows the ${cd.groupNames.length}`)) && cd.groupNames.every((n) => ins.output.join(' ').includes(n)), 'health: the Insights line names everyone the chart shows');
  const sh = checks.find((c) => c.name === 'Start here pick on the page');
  ok(sh && sh.pass && sh.output.some((l) => /the same idea, because both use one order/.test(l)), 'health: Start here and Recommendations #1 are checked to agree');

  for (const f of fs.readdirSync(path.join(__dirname, 'ui')).filter((x) => x.startsWith('.v22'))) fs.unlinkSync(path.join(__dirname, 'ui', f));
  console.log(fails ? `v22: ${fails} FAILED` : 'v22: all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
