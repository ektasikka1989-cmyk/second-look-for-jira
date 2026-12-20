'use strict';
// v35: fixes from the live check of v34 on 18 Dec 2026.
//   T  text boxes are uncontrolled (defaultValue): a controlled UI Kit Textfield dropped letters live
//   M  Activity marks (Reopened, Turned down again): the suggested card, the health check and the agent skip them, like the plan
//   N  after a note went out, the card and the plan follow up instead of offering the same note again
//   C  the "Who wrote the reasons" chart has room on the right for its last axis label
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { esbuild } = require('./esbuild');
if (!esbuild) require('./esbuild').skip('v35.test.js');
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

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const build = (name) => {
  const out = path.join(__dirname, `ui/.v35${name}-under-test.js`);
  esbuild.buildSync({ entryPoints: [path.join(__dirname, `../src/frontend/${name}.jsx`)], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
  return require(out);
};

(async () => {
  // T: no Textfield is controlled any more.
  const src = ['page.jsx', 'secondlook.jsx', 'panel.jsx', 'plan.jsx', 'health.jsx', 'ui.jsx', 'common.jsx'].map((f) => read('src/frontend', f)).join('\n');
  const fields = src.match(/<Textfield[^>]*>/g) || [];
  ok(fields.length === 3 && fields.every((f) => /defaultValue=/.test(f) && !/\svalue=/.test(f) && /key=\{/.test(f)), `typing: all ${fields.length} text boxes use defaultValue with a key, none use value`);
  ok(/setBoxKey\(\(n\) => n \+ 1\)/.test(read('src/frontend/page.jsx')), 'typing: pressing an example remounts the idea box with the example text');
  ok((src.match(/setSearchKey\(\(n\) => n \+ 1\)/g) || []).length === 2, 'typing: both Reset filters buttons clear the search box');

  // M: the suggested card skips marked ideas.
  const sl = build('secondlook');
  const plan = build('plan');
  const health = build('health');
  const rows = [
    { key: 'X-1', state: 'blocker-may-be-gone', reasonOn: '2025-01-01', summary: 'One' },
    { key: 'X-2', state: 'blocker-may-be-gone', reasonOn: '2025-03-01', summary: 'Two' },
    { key: 'X-3', state: 'blocker-may-be-gone', reasonOn: '2025-05-01', summary: 'Three' },
    { key: 'X-4', state: 'worth-checking', reasonOn: '2025-02-01', summary: 'Four' },
  ];
  const marks = { 'X-1': 'reopened' };
  ok(sl.startHere(rows).key === 'X-1' && sl.startHere(rows, marks).key === 'X-2', 'marks: the suggested idea skips one marked Reopened');
  ok(sl.startHere(rows, { 'X-1': 'later' }).key === 'X-1', 'marks: "Later" stays in, as in the plan');
  const first = plan.recommend(rows, marks).find((r) => r.key);
  ok(first.key === sl.startHere(rows, marks).key && /also the suggested idea on the Ideas to reopen tab/.test(first.rank), 'marks: Recommendations #1 is the suggested idea, so its claim is true');
  ok(/Left out because you marked it in Activity: X-1/.test(sl.whyThisOne(sl.startHere(rows, marks), rows, marks)), 'marks: the suggested card says which idea it left out');
  ok(sl.markedDone({ key: 'X-9', copyOf: 'X-1' }, marks), 'marks: a copy of a marked idea counts as marked');
  const checks = health.pageChecks(rows, 'X-2', marks);
  const rec = checks.find((c) => c.name === 'Recommendations (this week’s plan)');
  const pick = checks.find((c) => c.name === 'Start here pick on the page');
  ok(rec.pass && rec.output.join(' ').includes('2 High') && rec.output.join(' ').includes('Left out because they are marked in Activity: X-1'), `health: counts the plan with marks (${rec.output[0]})`);
  ok(pick.pass && pick.output.join(' ').includes('Recommendations #1 is X-2: the same idea'), 'health: the page pick and plan #1 agree once marks are read');
  ok(/call\('activity'\)/.test(read('src/frontend/health.jsx')), 'health: reads the Activity marks (read-only)');

  // M: the agent puts marked ideas last.
  await require('./sample-helper').loadAllVia(defs, 'DEMO');
  const before = await app.revisitData({ projectKey: 'DEMO' });
  const firstKey = before.candidates[0].issue;
  // Activity lists only items with an entry, so post a note on it first, as on the live site.
  { const q = await defs.prepareReconsider({ payload: { key: firstKey, text: 'Taking a second look at this: the blocker is done.' }, context: { accountId: 'u1' } });
    await defs.postReconsider({ payload: { key: firstKey, text: q.text, proposalId: q.proposalId }, context: { accountId: 'u1' } }); }
  await defs.setOutcome({ payload: { key: firstKey, outcome: 'reopened' }, context: { accountId: 'u1' } });
  const after = await app.revisitData({ projectKey: 'DEMO' });
  // (v38) One revisit rule everywhere (engine/eligibility.js): a marked idea is no longer a candidate at all, as on the
  // page and in Recommendations; the agent lists it apart, under alreadyMarked, instead of putting it last.
  ok(after.candidates[0].issue !== firstKey && !after.candidates.some((c) => c.issue === firstKey) && after.alreadyMarked.some((m) => m.issue === firstKey && m.markedInActivity === 'Reopened'), `agent: an idea marked Reopened is left out and listed as already marked (${after.candidates[0].issue} first now)`);
  ok(/alreadyMarked/.test(after.note), 'agent: told marked ideas are not candidates');
  const page = await defs.secondLook({ payload: { projectKey: 'DEMO' }, context: { accountId: 'u1' } });
  const act = await defs.activity({ context: { accountId: 'u1' } });
  ok(sl.startHere(sl.distinctIdeas(page.rows), act.outcomes).key === after.candidates[0].issue, 'one order again: the page card, the plan and the agent pick the same idea');

  // N: a note already sent.
  ok(/noteSentOn \? 'Prepare another note' : 'Prepare a reconsideration note'/.test(read('src/frontend/secondlook.jsx')), 'notes: the card offers "Prepare another note" once a note went out');
  const sentRows = plan.recommend(rows, {}, { 'X-1': '2026-12-18T09:00:00Z' }, 'UTC');
  ok(/Has anyone answered on X-1/.test(sentRows[0].ai) && !/Draft a short/.test(sentRows[0].ai), 'notes: the plan asks Rovo for an answer, not a second note');
  ok(/Draft a short/.test(sentRows[1].ai), 'notes: ideas with no note still get the draft prompt');
  ok(sl.noteTimes([{ type: 'note', key: 'A-1', at: '2026-12-01' }, { type: 'note', key: 'A-1', at: '2026-12-05' }, { type: 'link', key: 'A-1', at: '2026-12-09' }])['A-1'] === '2026-12-05', 'notes: newest note per item, links ignored');
  const key = page.rows.find((r) => r.state === 'blocker-may-be-gone').key;
  const p = await defs.prepareReconsider({ payload: { key, text: 'Taking a second look at this: the blocker is done.' }, context: { accountId: 'me-1' } });
  await defs.postReconsider({ payload: { key, text: p.text, proposalId: p.proposalId }, context: { accountId: 'me-1' } });
  const pd = defs.panel ? await defs.panel({ context: { accountId: 'me-1', extension: { issue: { key }, project: { key: 'DEMO' } } } }) : null;
  ok(!pd || (pd.mode === 'closed' && pd.row && /^\d{4}-\d{2}-\d{2}$/.test(pd.row.noteSentOn || '')), `notes: the panel card knows a note went on ${key} (${pd && pd.row && pd.row.noteSentOn})`);

  // C: room for the last axis label.
  ok(/plotMarginRight="space\.300"/.test(read('src/frontend/ui.jsx')), 'chart: the people chart has a right margin for its last label');
  ok(read('src/version.js').includes("'2.31.0'"), 'version 2.31.0');

  console.log(`\n${count - fails} of ${count} v35 checks passed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
