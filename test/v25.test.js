'use strict';
// v25: three leftovers from the live check of v24.
// 1) The timeline's "Turned down" mark is neutral, not red. 2) "has passed" dates read "27 Nov 2026" everywhere.
// 3) "Who wrote the reasons" never credits an idea with no written reason to anyone.
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { esbuild } = require('./esbuild');
if (!esbuild) require('./esbuild').skip('v25.test.js');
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
const present = require('../src/service/present');
const { classify } = require('../src/engine/classify');
const build = (name) => {
  const out = path.join(__dirname, `ui/.v25${name}-under-test.js`);
  esbuild.buildSync({ entryPoints: [path.join(__dirname, `../src/frontend/${name}.jsx`)], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
  const m = require(out);
  fs.unlinkSync(out);
  return m;
};

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ISO = /\b20\d\d-\d\d-\d\d\b/;

(async () => {
  // 1) Red means failure only: the timeline's start mark is a neutral calendar.
  const sl = fs.readFileSync(path.join(__dirname, '../src/frontend/secondlook.jsx'), 'utf8');
  const timeline = sl.slice(sl.indexOf('const Timeline'), sl.indexOf('const BeforeNow'));
  ok(timeline && !/color\.icon\.danger|color\.text\.danger/.test(timeline) && /glyph="calendar" label="" color="color.icon.subtle"/.test(timeline), 'timeline: "Turned down" has a neutral calendar mark, no red, on the page and the panel');

  // 2) The engine says a passed ISO date the way people read it.
  const r = classify({ rationale: { text: 'Not doing this until 2026-11-27, when the supplier contract is renewed.', who: 'Priya Nair', when: '2026-01-10T00:00:00Z' }, blockers: [], now: new Date('2026-12-17T00:00:00Z') });
  ok(r.state === 'worth-checking' && r.why === 'The reason mentions 27 Nov 2026, and that date has passed.' && r.evidence.sentence === '27 Nov 2026 has passed.', `engine: "${r.why}" / "${r.evidence && r.evidence.sentence}"`);
  ok((r.steps || []).filter((s) => !/^Reason: "/.test(s)).every((s) => !ISO.test(s)) && (r.steps || []).some((s) => /^Reason: "[^"]*2026-11-27/.test(s)), 'engine: How I checked says the date the same way, and still quotes the reason exactly as written');
  const words = classify({ rationale: { text: 'Not doing this until March 2026, when the new budget starts.', who: 'A', when: '2025-12-01T00:00:00Z' }, blockers: [], now: new Date('2026-12-17T00:00:00Z') });
  ok(/March 2026/.test(words.why), 'engine: a date already in words stays as written');

  let start = 0;
  start = (await require('./sample-helper').loadAllVia(defs, 'DEMO')).next; // (v32) server-issued confirmation, server run id
  const page = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  const dated = page.rows.filter((x) => x.evidence && x.evidence.kind === 'date');
  ok(dated.length >= 2 && dated.every((x) => !ISO.test(x.why || '') && !ISO.test(x.evidence.sentence || '')), `page: the Worth checking cards say the passed date in words (${dated.map((x) => x.evidence.sentence).join(' / ')})`);
  const rv = await app.revisitData({ projectKey: 'DEMO' });
  const rvDated = rv.candidates.filter((c) => /has passed/.test(c.whatChanged || ''));
  ok(rvDated.length >= 2 && rvDated.every((c) => !ISO.test(`${c.whatChanged} ${c.questionToAsk} ${c.oneLine}`)), 'find-revisit-candidates: whatChanged, questionToAsk and oneLine say the date in words, for Rovo and MCP');
  const rc = await app.decisionReceiptData({ issueKey: dated[0].key });
  ok(rc.secondLook && !ISO.test(`${rc.secondLook.whatChanged} ${rc.secondLook.questionToAsk}`), 'get-decision-receipt: the verdict fields say the date in words');
  const text = present.readableOf(await app.revisitAction({ projectKey: 'DEMO' }));
  ok(/the reason mentions \d{1,2} [A-Z][a-z]{2} 20\d\d, and that date has passed/.test(text) && !ISO.test(text), 'the readable answer says the date in words');

  // 3) The people chart and its label count the same thing: ideas with a written reason.
  const ui = build('ui');
  const rows = page.rows.filter((x) => !x.copyOf);
  const d = ui.chartData(rows);
  const none = rows.filter((x) => x.state === 'inconclusive');
  ok(d.groupBy === 'person' && none.length > 0, `chart: one project, so the chart is by person (${none.length} ideas with no reason written)`);
  ok(d.byGroup.every((b) => b.status !== 'No reason written'), 'chart: no bar counts an idea with no reason written');
  const withReason = rows.filter((x) => x.state !== 'inconclusive');
  const people = new Set(withReason.map(ui.personOf).filter(Boolean));
  ok(d.groupCount === people.size, `chart: "people who wrote a reason" is ${d.groupCount}, the people behind ideas with a written reason (${people.size})`);
  const total = d.byGroup.reduce((a, b) => a + b.count, 0);
  const shownPeople = new Set(d.groupNames);
  const expected = withReason.filter((x) => shownPeople.has(ui.personOf(x))).length;
  ok(total === expected, `chart: the bars add up to the ideas with a written reason by the people shown (${total} of ${expected})`);
  const onlyNone = { key: 'DEMO-990', summary: 'x', state: 'inconclusive', reasonBy: 'Nobody Else', project: 'DEMO' };
  ok(!ui.chartData([...rows, onlyNone]).groupNames.includes('Nobody Else'), 'chart: someone whose only idea has no written reason is not listed as a reason-giver');
  ok(/Ideas with no reason written are not counted\./.test(fs.readFileSync(path.join(__dirname, '../src/frontend/ui.jsx'), 'utf8')), 'chart: its subtitle says ideas with no reason written are not counted');

  console.log(fails ? `v25: ${fails} FAILED` : 'v25: all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
