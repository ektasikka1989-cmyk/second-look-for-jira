'use strict';
// Renders the real Second Look page (every tab mounts, as in UI Kit) with the real resolvers on a fake Jira,
// then presses the demo and graveyard buttons. Fails on any render error.
const path = require('path');
const Module = require('module');
const { esbuild } = require('../esbuild');
if (!esbuild) require('../esbuild').skip('page.test.js');
const fake = require('../fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  if (req === '@forge/react') return require('./forge-react-mock');
  if (req === '@forge/bridge') return require('./bridge-mock');
  return origLoad.call(this, req, ...rest);
};
require('../../src/index.js');
const bridge = require('./bridge-mock');
const variant = process.argv[2] || 'normal';
bridge.__setHandler(async (name, payload) => {
  if (!defs[name]) throw new Error(`no resolver ${name}`);
  if (variant === 'odd' && name === 'projects') return { message: 'odd' };        // a resolver that answers in the wrong shape
  if (variant === 'odd' && name === 'library') return { rows: null, stats: null };
  return defs[name]({ payload: payload || {}, context: { accountId: 'me-1' } }); // v32: Forge always sends the signed-in person's account id
});

const out = path.join(__dirname, '.page-under-test.js');
esbuild.buildSync({ entryPoints: [path.join(__dirname, '../../src/frontend/page.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
const React = require('react');
const TR = require('react-test-renderer');
require(out);
const el = require('./forge-react-mock').__rendered();
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const origErr = console.error;
console.error = (...a) => { errors.push(a.map(String).join(' ').slice(0, 300)); };

(async () => {
  let r;
  await TR.act(async () => { r = TR.create(el); });
  for (let i = 0; i < 20; i++) await TR.act(async () => { await tick(); });
  const text = () => JSON.stringify(r.toJSON());
  const textOf = (n) => (typeof n === 'string' || typeof n === 'number' ? String(n) : n && n.children ? n.children.map(textOf).join(' ') : '');
  const boundary = () => r.root.findAll((n) => n.type === 'SectionMessage').map((n) => textOf(n).slice(0, 200));
  const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) process.exitCode = 1; };
  if (variant === 'odd') {
    ok(text().includes('Check an idea') && text().includes('Second Look'), 'page still shows its tabs when two resolvers answer in the wrong shape');
    ok(boundary().length > 0, `an error note is shown instead: ${boundary()[0] || ''}`);
    console.error = origErr;
    process.exit(process.exitCode || 0);
  }
  ok(text().includes('Second Look') && text().includes('Check an idea') && text().includes('Sample data'), 'page renders all five tabs');
  ok(!text().includes('is not a function'), 'no render error on load');
  // v33: a plain header, with no marketing tagline or decorative badges.
  ok(text().includes('Second Look') && text().includes('Four states from fixed rules') && !text().includes('Rovo AI built in') && !text().includes("isn't a graveyard"), 'header says what the app does, with no marketing badges');
  const mockR = require('./forge-react-mock');
  const tabs = r.root.findAll((n) => n.type === mockR.Tabs)[0];
  ok(tabs && tabs.props.selected === 0 && typeof tabs.props.onChange === 'function', 'tabs are controlled, starting on Ideas to reopen');
  const howBtns = r.root.findAll((n) => n.type === 'Button' && n.props.children === 'How it works');
  for (const b of howBtns) await TR.act(async () => { b.props.onClick(); });
  const tx = text();
  ok(['Finds turned-down ideas', 'You describe the idea', 'Every change to Jira is logged', 'Load the sample'].every((t) => tx.includes(t)), `each tab explains its own steps (${howBtns.length} banners; missing: ${['Finds turned-down ideas', 'You describe the idea', 'Every change to Jira is logged', 'Load the sample'].filter((t) => !tx.includes(t))})`);
  ok(tx.includes('No activity yet') && tx.includes('Go to Ideas to reopen'), 'empty activity log offers a way to try it');
  // The Activity tab's button and the sample loader's button share one name, so press them until the page moves to Setup.
  for (const go of r.root.findAll((n) => n.type === 'Button' && n.props.children === 'Load sample data')) {
    if (r.root.findAll((n) => n.type === mockR.Tabs)[0].props.selected === 4) break;
    await TR.act(async () => { go.props.onClick(); });
  }
  ok(r.root.findAll((n) => n.type === mockR.Tabs)[0].props.selected === 4, 'Load sample data jumps to the Setup tab');
  // Press "Load sample data" needs a chosen project; set it through the Select's onChange.
  const selects = r.root.findAll((n) => n.type === require('./forge-react-mock').Select);
  ok(selects.length >= 3, `found ${selects.length} project pickers`);
  const grave = selects.find((s) => s.props.inputId === 'sampleproject');
  await TR.act(async () => { grave.props.onChange({ label: 'Demo (DEMO)', value: 'DEMO' }); });
  // v31: the person sees what will be added to the project and ticks that this is a sample-data load.
  for (let i = 0; i < 10; i++) await TR.act(async () => { await new Promise((r) => setImmediate(r)); });
  { const cb = r.root.findAll((n) => n.props && n.props.id === 'sample-confirm')[0]; if (cb) await TR.act(async () => { cb.props.onChange({ target: { checked: true } }); }); }
  const btn = (label) => r.root.findAll((n) => n.type === 'Button' && JSON.stringify(n.props.children) === JSON.stringify(label)).slice(-1)[0];
  await TR.act(async () => { btn('Load sample data').props.onClick(); });
  for (let i = 0; i < 200 && !text().includes("It loads only once per project, so this project won't get a second copy"); i++) await TR.act(async () => { await tick(); });
  ok(text().includes("It loads only once per project, so this project won't get a second copy"), 'sample graveyard finished loading');
  ok(r.root.findAll((n) => n.type === require('./forge-react-mock').Tabs)[0].props.selected === 0, 'after loading the sample, the page jumps to Ideas to reopen');
  // Setup sections are folded, each with one Show button; open them all.
  ok(!text().includes('https://mcp.atlassian.com/forge/'), 'Setup sections start folded');
  for (const label of ['Show data readiness', 'Show where the work item panel looks', 'Show what counts as turned down', 'Show MCP setup', 'Show health check']) {
    const b = r.root.findAll((n) => n.type === 'Button' && n.props.children === label)[0];
    ok(!!b, `Setup has a folded section: ${label}`);
    if (b) await TR.act(async () => { b.props.onClick(); });
  }
  ok(text().includes('https://mcp.atlassian.com/forge/3a4c46bc-382e-4283-bae3-59522d6749f2') && text().includes('Connected apps'), 'Setup shows the MCP address for this app and the admin switch');
  ok(text().includes('Re-checks the reasons your team gave for turning work down'), 'the header says what makes it different');
  await TR.act(async () => { btn('Refresh').props.onClick(); });
  for (let i = 0; i < 40; i++) await TR.act(async () => { await tick(); });
  ok(text().includes('Blocker may be gone') && text().includes('WHAT HAPPENED AFTERWARDS · FROM JIRA'), 'Second Look queue shows the loaded sample after Refresh');
  ok(boundary().every((b) => !b.includes('not a function')), 'no error notes after loading and running');
  ok(text().includes('Sample data loaded. The idea below has waited longest.') && text().indexOf('Suggested first: Blocker may be gone, waited longest') > -1 && text().indexOf('Suggested first: Blocker may be gone, waited longest') < text().indexOf('Reset filters'), 'after loading the sample, the Start here card comes first');
  ok(text().includes('Sample data') && text().includes("They are not your team's real history."), 'sample ideas are labelled as sample data');
  ok((text().includes('Reason written by') || text().includes('The reason names')) && !/decided by/i.test(text()), 'cards say who wrote or is named in the reason, not who decided');
  await TR.act(async () => { btn('Update plan').props.onClick(); });
  for (let i = 0; i < 40; i++) await TR.act(async () => { await tick(); });
  ok(text().includes("This week's plan") && text().includes('High priority') && text().includes('Ask to reconsider DEMO-'), 'Recommendations ranks ideas to reopen first');
  { const hw = r.root.findAll((n) => n.type === 'Button' && n.props.children === 'How it works'); for (const b of hw) await TR.act(async () => { b.props.onClick(); }); ok(text().includes('Blocker may be gone comes first') && text().includes('not an AI score'), 'Recommendations explains how ideas are ranked'); }
  const showAll = r.root.findAll((n) => n.type === 'Button' && /^Show all \d+$/.test([].concat(n.props.children).join(''))).slice(-1)[0];
  if (showAll) await TR.act(async () => { showAll.props.onClick(); });
  ok(/Add a reason to \d+ closed idea/.test(text()) && /Keep \d+ ideas? parked/.test(text()), 'Recommendations includes the tidy-up step for ideas with no reason');
  ok(text().includes('Why this rank: High because it is Blocker may be gone: what blocked it is finished') && text().includes('Why this rank: Low because'), 'every recommendation says why it has its rank');
  // Data readiness on the Setup tab.
  ok(text().includes('Data readiness') && text().includes('This counts how much of your history it can check'), 'Setup has a Data readiness section');
  await TR.act(async () => { btn('Count ideas in all spaces').props.onClick(); });
  for (let i = 0; i < 100 && !text().includes('With a written reason:'); i++) await TR.act(async () => { await tick(); });
  ok(/Ideas closed without being done: \d+/.test(text()) && /With a blocker Second Look can check: \d+ \(\d+%\)/.test(text()) && text().includes('not proof the idea should be built'), 'Data readiness shows real counts and what they mean');
  // Health check on the Setup tab.
  const hp = r.root.findAll((n) => n.type === mockR.Select && n.props.inputId === 'health-project')[0];
  await TR.act(async () => { hp.props.onChange({ label: 'Demo (DEMO)', value: 'DEMO' }); });
  ok(text().includes('Will check: Demo (DEMO)'), 'the health check shows which space it will check');
  await TR.act(async () => { btn('Step 2: Run health check on DEMO').props.onClick(); });
  for (let i = 0; i < 200 && !text().includes('checks passed'); i++) await TR.act(async () => { await tick(); });
  const report = r.root.findAll((n) => n.type === 'TextArea' && n.props.id === 'health-report')[0];
  ok(report && /Version: 2\.31\.0/.test(report.props.value) && report.props.value.includes('Rovo on this site: yes') && report.props.value.includes('Errors: none'), 'health check gives a copyable report with version, Rovo and errors');
  ok(report && !/^FAIL/m.test(report.props.value) && text().includes('All good'), `health check passes every check on the sample data${report ? '' : ' (no report)'}${report ? (report.props.value.match(/^FAIL.*$/gm) || []).join(' | ') : ''}`);
  ok(report && report.props.value.includes('Space: DEMO'), 'the space picked reaches the health check');
  ok(report && ['Start here card', 'Work item panel', 'Check an idea', 'Activity and outcome storage', 'find-prior-art', 'get-decision-receipt', 'find-revisit-candidates', 'MCP server', 'Write actions: approval required', 'Recommendations', 'Insights charts', 'Start here pick on the page', 'Why this rank:', 'Pie: '].every((t) => report.props.value.includes(t)) && !report.props.value.includes('[MORE FEATURES]'), 'the report covers every feature with its output');
  ok(report && /Result: (\d+) of \1 checks passed/.test(report.props.value), 'the report result counts every check');
  ok(report && report.props.value.includes('Data readiness (how much of this history Second Look can check):'), 'the report includes Data readiness');
  // Outcome marking in Activity.
  const goneKey = (await defs.secondLook({ payload: { projectKey: 'DEMO' }, context: {} })).rows.find((x) => x.state === 'blocker-may-be-gone').key;
  { const p = await defs.prepareReconsider({ payload: { key: goneKey, text: 'Taking a second look at this: the blocker is done.' }, context: { accountId: 'me-1' } });
    await defs.postReconsider({ payload: { key: goneKey, text: p.text, proposalId: p.proposalId, confirmedWeak: true }, context: { accountId: 'me-1' } }); }
  const reload = r.root.findAll((n) => n.type === 'Button' && n.props.children === 'Reload')[0];
  await TR.act(async () => { reload.props.onClick(); });
  for (let i = 0; i < 40; i++) await TR.act(async () => { await tick(); });
  ok(text().includes(`What happened to ${goneKey} afterwards?`), 'Activity asks what happened to the idea');
  await TR.act(async () => { btn('Reopened').props.onClick(); });
  for (let i = 0; i < 20; i++) await TR.act(async () => { await tick(); });
  const marked = await defs.activity({ payload: {}, context: {} });
  ok(marked.outcomes[goneKey] === 'reopened' && text().includes('ideas marked Reopened'), 'marking an idea Reopened is saved and counted');
  await TR.act(async () => { btn('Shared cart between web and app').props.onClick(); });
  for (let i = 0; i < 40; i++) await TR.act(async () => { await tick(); });
  ok(text().includes('like this before') && text().includes('Shared cart between web and app'), 'Check an idea finds the old idea and shows it as a Second Look card');
  console.error = origErr;
  if (errors.length) console.log('React errors:\n' + errors.slice(0, 5).join('\n'));
  process.exit(process.exitCode || 0); // the page's own time-out timers would otherwise keep Node waiting
})().catch((e) => { console.error = origErr; console.log('FAIL crashed:', e.message); process.exit(1); });
