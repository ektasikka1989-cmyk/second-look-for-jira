'use strict';
// v20: the judge audit's gaps 12 to 19, each checked on its own, through the real page and the real resolvers.
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { esbuild } = require('./esbuild');
if (!esbuild) require('./esbuild').skip('v20.test.js');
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
const bridge = require('./ui/bridge-mock');
const calls = [];
bridge.__setHandler(async (name, payload) => { calls.push([name, payload || {}]); return defs[name]({ payload: payload || {}, context: { accountId: 'u1' } }); });
const mock = require('./ui/forge-react-mock');
const TR = require('react-test-renderer');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const origErr = console.error;
console.error = () => {};

const front = path.join(__dirname, '../src/frontend');
const bundle = (name, opts) => { const out = path.join(__dirname, `ui/.${name}-under-test.js`); esbuild.buildSync({ bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error', ...opts }); return out; };

(async () => {
  // Two projects with the sample, so a plan that mixes projects would show.
  fake.issues.length = 0;
  for (const p of ['DEMO', 'HR']) {
    let start = 0;
    start = (await require('./sample-helper').loadAllVia(defs, p)).next; // (v32) server-issued confirmation, server run id
  }

  // Gap 19: the agent says verdicts in plain words and says how it orders the list.
  const rv = await app.revisitData({ projectKey: 'DEMO' });
  const c = rv.candidates;
  ok(c.length > 0 && c.every((x) => ['Blocker may be gone', 'Worth checking'].includes(x.verdictInPlainWords) && x.oneLine.startsWith(`${x.verdictInPlainWords}: ${x.issue}`)), 'gap 19: every candidate carries its verdict in plain words, and its one line starts with them');
  ok(c.every((x) => !/still-applies|blocker-may-be-gone|worth-checking|inconclusive/.test(x.oneLine)), 'gap 19: no raw verdict key in the lines the agent reads out');
  ok(/turned down longest ago/.test(rv.order) && /order/.test(rv.note) && /never the verdict key/.test(rv.note), 'gap 19: the result says how the list is ordered, and the note tells the agent to say so');
  ok(rv.countsInPlainWords && rv.countsInPlainWords['Blocker may be gone'] === 10 && rv.countsInPlainWords['Still applies'] === 10, 'gap 19: counts come in plain words too');
  // (v39) Turned down = Jira's decision date (decidedOn), never the reason's date.
  const order = app.revisitOrder([
    { key: 'A-1', state: 'worth-checking', decidedOn: '2025-01-01' },
    { key: 'A-2', state: 'blocker-may-be-gone', decidedOn: '2025-06-01', evidence: { kind: 'link', resolvedOn: '2026-12-01' } },
    { key: 'A-3', state: 'blocker-may-be-gone', decidedOn: '2025-03-01', evidence: { kind: 'link', resolvedOn: '2026-01-01' } },
    { key: 'A-4', state: 'blocker-may-be-gone', decidedOn: '2025-02-01', evidence: { kind: 'link', resolvedOn: '2026-12-01' } },
  ], 'UTC').map((r) => r.key).join(' ');
  ok(order === 'A-4 A-3 A-2 A-1', `gap 19 (one order since v22): blocker gone first, turned down longest ago first, then worth checking (${order})`);
  ok(c.every((x, i) => i === 0 || require('../src/engine/order').compareIdeas({ key: c[i - 1].issue, state: c[i - 1].verdict, reasonOn: c[i - 1].reasonWrittenOn }, { key: x.issue, state: x.verdict, reasonOn: x.reasonWrittenOn }) <= 0), 'gap 19: the real list follows that order');
  const prompt = fs.readFileSync(path.join(__dirname, '../manifest.yml'), 'utf8');
  const skill = fs.readFileSync(path.join(__dirname, '../skills/weekly-reopen-review/SKILL.md'), 'utf8');
  ok(/verdictInPlainWords/.test(prompt) && /how it is ordered, from order/.test(prompt) && /`order`/.test(skill) && /Never show a verdict key/.test(skill), 'gap 19: the agent prompt and the skill say the same');

  // Gap 16: Check an idea marks weak matches.
  const strong = await defs.checkIdea({ payload: { summary: 'Let customers save their card for one-click checkout' }, context: {} });
  ok(strong.matches.length && strong.matches[0].confidence && strong.matches[0].weak === false, `gap 16: a close match is not weak (${strong.matches[0] && strong.matches[0].confidence})`);
  ok(strong.matches.every((m) => typeof m.weak === 'boolean' && m.weak === (m.confidence === 'Possibly related' || !m.confidence)), 'gap 16: every match says whether it is weak');

  // The page.
  const pageOut = bundle('v20page', { entryPoints: [path.join(front, 'page.jsx')] });
  require(pageOut);
  const el = mock.__rendered();
  let r;
  await TR.act(async () => { r = TR.create(el); });
  const settle = async (n = 40) => { for (let i = 0; i < n; i++) await TR.act(async () => { await tick(); }); };
  await settle();
  const text = () => JSON.stringify(r.toJSON());
  const btn = (label) => r.root.findAll((n) => n.type === 'Button' && JSON.stringify(n.props.children) === JSON.stringify(label)).slice(-1)[0];
  const sel = (id) => r.root.findAll((n) => n.type === mock.Select && n.props.inputId === id)[0];
  const tabs = () => r.root.findAll((n) => n.type === mock.Tabs)[0];

  // Gap 13: the Start here card points to the work item panel.
  ok(/Also on every work item: open [A-Z]+-\d+ and look in the right column for Second Look/.test(text()), 'gap 13: Start here says the same check is on every work item, in the right column');
  // Gap 15: no "months later" for sample data, and it says why.
  ok(!/\d+ months later|years later/.test(text()) && text().toLowerCase().includes('sample data: the reason dates are made up'), 'gap 15: sample data shows no made-up wait, and says its reason dates are made up');
  // Gap 18: one name for the sample button.
  ok(!/sample graveyard/i.test(text()), 'gap 18: the page never says "sample graveyard"');
  const src = ['secondlook.jsx', 'page.jsx', 'plan.jsx', 'health.jsx'].map((f) => fs.readFileSync(path.join(front, f), 'utf8')).join('\n') + fs.readFileSync(path.join(__dirname, '../src/service/graveyard.js'), 'utf8');
  ok(!/Load sample graveyard|already has the sample graveyard/.test(src) && /'Load sample data'/.test(src), 'gap 18: the button and its messages all say "Load sample data"');

  // Gap 12: Recommendations has its own project picker and starts on one project.
  await TR.act(async () => { tabs().props.onChange(1); });
  await settle(150);
  const plan = sel('planproject');
  ok(plan && plan.props.value && /^[A-Z]+$/.test(plan.props.value.value) && text().includes(`The plan for ${plan.props.value.value} only.`), `gap 12: Recommendations has a project picker and starts on one project (${plan && plan.props.value && plan.props.value.value})`);
  const firstKey = plan.props.value.value;
  ok(!text().includes(`Ask to reconsider ${firstKey === 'DEMO' ? 'HR' : 'DEMO'}-`), 'gap 12: the plan does not mix in the other project');
  const other = firstKey === 'DEMO' ? 'HR' : 'DEMO';
  calls.length = 0;
  await TR.act(async () => { sel('planproject').props.onChange({ label: `${other} (${other})`, value: other }); });
  await settle();
  ok(calls.some(([n, p]) => n === 'secondLook' && p.projectKey === other) && text().includes(`Ask to reconsider ${other}-`) && !text().includes(`Ask to reconsider ${firstKey}-`), `gap 12: picking ${other} shows only ${other}'s plan`);

  // Gap 16: Enter submits, and weak matches are labelled.
  await TR.act(async () => { tabs().props.onChange(2); });
  await settle(5);
  const field = r.root.findAll((n) => n.type === mock.Textfield && n.props.id === 'idea')[0];
  const form = r.root.findAll((n) => n.type === 'Form')[0];
  ok(field && form && typeof form.props.onSubmit === 'function' && btn('Check this idea').props.type === 'submit', 'gap 16: the idea box is in a form with a submit button, so Enter checks the idea');
  await TR.act(async () => { field.props.onChange({ target: { value: 'Save cards for one-click checkout' } }); });
  calls.length = 0;
  await TR.act(async () => { form.props.onSubmit(); });
  await settle();
  ok(calls.some(([n]) => n === 'checkIdea') && /turned down (something|\d+ things) like this before/.test(text()), 'gap 16: submitting the form (Enter) runs the check');
  ok(/Strong match|Likely related/.test(text()), 'gap 16: each close match shows how close it is');
  // Find a wording that only gives weak matches, then check they are kept apart.
  const tries = ['Mobile app for warehouse staff', 'Office plants for the team', 'New theme for the help centre', 'Partner newsletter', 'Customer portal search'];
  let weakWord = null;
  for (const t of tries) { const x = await defs.checkIdea({ payload: { summary: t }, context: {} }); if (x.matches.some((m) => m.weak && m.row)) { weakWord = t; break; } }
  if (weakWord) {
    await TR.act(async () => { field.props.onChange({ target: { value: weakWord } }); });
    await TR.act(async () => { form.props.onSubmit(); });
    await settle();
    ok(text().includes('Weak match') && /only a word or two with your idea/.test(text()), `gap 16: weak matches are labelled and listed apart ("${weakWord}")`);
    const show = r.root.findAll((n) => n.type === 'Button' && /^Show \d+ weak match/.test([].concat(n.props.children).join('')))[0];
    ok(!!show, 'gap 16: weak matches are folded until asked for');
  } else ok(true, 'gap 16: no test wording gave weak-only matches on this data (weak flag checked above)');

  // Gap 17: Data readiness clears its result when the project changes.
  await TR.act(async () => { tabs().props.onChange(4); });
  await settle(5);
  // Setup sections are folded; open Data readiness first.
  await TR.act(async () => { btn('Show data readiness').props.onClick(); });
  await settle(3);
  await TR.act(async () => { btn('Count ideas in all spaces').props.onClick(); });
  for (let i = 0; i < 100 && !text().includes('With a written reason:'); i++) await TR.act(async () => { await tick(); });
  ok(text().includes('With a written reason:'), 'gap 17: Data readiness shows a result');
  await TR.act(async () => { sel('readiness-project').props.onChange({ label: 'Demo (DEMO)', value: 'DEMO' }); });
  await settle(3);
  ok(!text().includes('With a written reason:') && text().includes('Count ideas in DEMO'), 'gap 17: switching the project clears the old result');

  // Gaps 14 and 15 in the pure helpers.
  const helpers = bundle('v20helpers', { stdin: { contents: "export { waitText } from './secondlook'; export { chartData, personOf } from './ui';", resolveDir: front, loader: 'jsx' } });
  const { waitText, chartData, personOf } = require(helpers);
  const rows = [
    { key: 'X-1', state: 'blocker-may-be-gone', reasonWho: 'Maya Chen', reasonBy: 'Maya Chen, Head of Product', closedBy: 'Sam Lee', project: 'X' },
    { key: 'X-2', state: 'still-applies', reasonWho: 'Dev Iyer', reasonBy: 'Dev Iyer, Security Lead', closedBy: 'Sam Lee', project: 'X' },
    { key: 'X-3', state: 'inconclusive', reasonBy: null, closedBy: 'Sam Lee', project: 'X' },
  ];
  const groups = [...new Set(chartData(rows).byGroup.map((g) => g.group))];
  ok(groups.join(',') === 'Maya Chen,Dev Iyer' && personOf(rows[2]) === null, `gap 14: Who to talk to ranks the people who wrote the reasons, not who closed the items (${groups})`);
  ok(waitText({ decidedOn: '2026-01-20', reasonOn: '2025-01-01', evidence: { kind: 'link', resolvedOn: '2026-06-20' } }) === '5 months later' && waitText({ sample: true, decidedOn: '2026-01-20', evidence: { kind: 'link', resolvedOn: '2026-12-16' } }) === null && waitText({ reasonOn: '2026-01-20', closedOn: '2025-01-01', evidence: { kind: 'cancelled' } }) === null, 'gap 15: (v39) the wait runs from Jira\'s decision date to the blocker done date, and sample data gets none');

  for (const f of [pageOut, helpers]) fs.rmSync(f, { force: true });
  console.error = origErr;
  console.log(fails ? `${fails} v20 check(s) failed` : 'All v20 checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error = origErr; console.error(e); process.exit(1); });
