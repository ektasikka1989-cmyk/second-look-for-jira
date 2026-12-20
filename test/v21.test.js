'use strict';
// v21: fixes from the live check of v20 on the production site, each checked on its own.
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { esbuild } = require('./esbuild');
if (!esbuild) require('./esbuild').skip('v21.test.js');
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
const { groupCopies, markCopies } = require('../src/engine/copies');
const { howNotFixed, LABEL } = require('../src/engine/classify');
const { failedLine, reportText } = require('../src/service/health');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

(async () => {
  // One copy rule: same wording in the same project; the item filed first is the idea.
  const list = [{ key: 'SLD-44', s: 'Shared cart' }, { key: 'SLS-23', s: 'Shared cart' }, { key: 'SLD-43', s: 'shared cart!' }, { key: 'SLD-50', s: 'Other' }];
  const g = groupCopies(list, (x) => x.s, (x) => x.key);
  ok(g.length === 3 && g[0].key === 'SLD-43' && g[0].copies.join() === 'SLD-44' && g[1].key === 'SLS-23' && !g[1].copies.length, 'copies: the first-filed item is the idea, and another project keeps its own idea');
  const rows = list.map((x) => ({ key: x.key, summary: x.s }));
  markCopies(rows);
  ok(rows.map((r) => r.copyOf).join() === 'SLD-43,,,', 'copies: the page marks the same idea as find-prior-art leads with');

  // The sample now shows all four states in one project.
  let start = 0;
  start = (await require('./sample-helper').loadAllVia(defs, 'DEMO')).next; // (v32) server-issued confirmation, server run id
  const page = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  ok(page.counts['worth-checking'] === 3 && page.counts['blocker-may-be-gone'] === 10 && page.counts['still-applies'] === 10 && page.counts.inconclusive === 5, `sample: all four states in one project, 10/3/10/5 (${JSON.stringify(page.counts)})`);
  const check = page.rows.filter((r) => r.state === 'worth-checking');
  ok(check.some((r) => r.evidence && r.evidence.kind === 'date') && check.some((r) => r.evidence && r.evidence.kind === 'comment'), 'sample: Worth checking comes from a passed date and from a comment after closing');

  // Load the sample a second time under new keys, the way the live site had it, and check find-prior-art and the page agree.
  const blockers = ['Licence offline map tiles from a map vendor', 'Contract with a speech-to-text vendor', 'Courier partnership in Pune'];
  let n = 800;
  for (const i of fake.issues.filter((x) => x.key.startsWith('DEMO-') && !blockers.includes(x.fields.summary) && /wont|declin|cancel|reject/.test((x.fields.labels || []).join(' '))).slice()) fake.issues.push({ ...JSON.parse(JSON.stringify(i)), key: `DEMO-${n++}` });
  const two = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  const cart = two.rows.find((r) => r.summary === 'Shared cart between web and app' && !r.copyOf);
  const found = await app.findPriorArtData({ idea: 'Shared cart between web and app', projectKey: 'DEMO' });
  ok(cart && found.matches[0] && found.matches[0].issue === cart.key && (found.matches[0].copies || []).length === 1, `find-prior-art leads with the same item the page shows (${found.matches[0] && found.matches[0].issue} and ${cart && cart.key})`);

  // Health check: every Fail is named, the action lines show the verdict once, and the counts read clearly.
  const core = await defs.healthCheck({ payload: { projectKey: 'DEMO' }, context: {} });
  const acts = await defs.healthCheck({ payload: { part: 'actions', sample: core.sample }, context: {} });
  const find = acts.features.find((f) => /find-prior-art/.test(f.name));
  ok(find && find.pass === true, `health: the find-prior-art check passes when the sample is found (${find && find.output.join(' / ')})`);
  const revisit = acts.features.find((f) => /find-revisit-candidates/.test(f.name));
  ok(revisit && revisit.output.some((l) => /^Blocker may be gone: DEMO-\d+/.test(l)) && !revisit.output.some((l) => /(Blocker may be gone: ){2}/.test(l)), 'health: each candidate line says "Blocker may be gone" once');
  ok(/^Failed: none$/m.test(core.text) && /^Turned-down work items read: \d+ \(closed and not finished, before blockers and copies are set aside\)$/m.test(core.text), 'health: the report says "Failed: none" and what the read count counts (v38: turned-down items, not every closed item)');
  const bad = failedLine({ rules: [{ name: 'A', pass: true }], live: [], features: [{ name: 'find-prior-art', pass: false }, { name: 'MCP', pass: null, notChecked: true }] });
  ok(bad === '1 (find-prior-art)', `health: a failed check is named next to the totals (${bad})`);
  ok(/Version: 2\.(1[3-9]|[23][0-9])\.\d+ \(Second Look's own build number/.test(reportText(core)), 'health: the version line says it is the app\'s own build number');
  ok(/No reason written: 5/.test(core.text) && !/Inconclusive/.test(core.text), 'health: the fourth state is called "No reason written", like the tiles');

  // One name for the fourth state, everywhere the user or the agent reads it.
  const rv = await app.revisitData({ projectKey: 'DEMO' });
  ok(LABEL.inconclusive === 'No reason written' && rv.countsInPlainWords['No reason written'] === 5 && rv.countsInPlainWords['Worth checking'] === 3, 'the agent uses the same four names as the page');
  const prompt = fs.readFileSync(path.join(__dirname, '../manifest.yml'), 'utf8');
  ok(!/Inconclusive/.test(prompt) && /do not draft a note to reopen it and do not offer to/.test(prompt), 'the agent prompt uses "No reason written" and never offers a note for a still-blocked idea');

  // A blocker Jira shows as Done but labelled won't do is described as both.
  ok(howNotFixed({ resolution: 'Done', done: true, labels: ['wont-do'] }) === 'marked Done in Jira but carries the label "wont-do", meaning it was closed without being done' && howNotFixed({ resolution: "Won't Do", done: true, labels: [] }) === "closed as Won't Do", 'a Done item with a won\'t-do label says it shows Done and why it is not a fix');

  // The plan leaves out ideas already marked Reopened or Turned down again.
  const out = path.join(__dirname, 'ui/.v21plan-under-test.js');
  esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/frontend/plan.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
  const { recommend, settled } = require(out);
  const top = recommend(two.rows).find((x) => x.priority === 'High');
  const marks = { [top.key]: 'reopened' };
  const after = recommend(two.rows, marks);
  ok(!after.some((x) => x.key === top.key) && settled(two.rows.filter((r) => !r.copyOf), marks).map((r) => r.key).join() === top.key, `the plan leaves out ${top.key} once it is marked Reopened`);
  ok(recommend(two.rows, { [top.key]: 'later' }).some((x) => x.key === top.key), 'an idea marked Later stays in the plan');
  fs.rmSync(out, { force: true });

  console.log(fails ? `${fails} v21 check(s) failed` : 'All v21 checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
