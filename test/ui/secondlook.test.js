'use strict';
// Second Look tab, end to end in Node: empty state, one-click sample load (pressed twice on purpose),
// the queue's four sections, then "Draft reconsideration note" and "Post as comment" on the old work item.
const path = require('path');
const Module = require('module');
const { esbuild } = require('../esbuild');
if (!esbuild) require('../esbuild').skip('secondlook.test.js');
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
bridge.__setHandler(async (name, payload) => defs[name]({ payload: payload || {}, context: { accountId: 'u1' } }));
// Start from a site with no turned-down work, like a judge's fresh site.
fake.issues.length = 0;

const out = path.join(__dirname, '.page-under-test.js');
esbuild.buildSync({ entryPoints: [path.join(__dirname, '../../src/frontend/page.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
const TR = require('react-test-renderer');
require(out);
const mock = require('./forge-react-mock');
const el = mock.__rendered();
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await TR.act(async () => { await tick(); }); };
const origErr = console.error;
const errors = [];
console.error = (...a) => errors.push(a.map(String).join(' ').slice(0, 300));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

(async () => {
  let r;
  await TR.act(async () => { r = TR.create(el); });
  await settle();
  const titles = () => r.root.findAll((n) => n.type === mock.SectionMessage).map((n) => n.props.title || '').join(' | ');
  const text = () => JSON.stringify(r.toJSON()) + titles();
  const buttons = (label) => r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('') === label);
  ok(text().includes('No turned-down ideas here yet') && text().includes('Load sample data'), 'empty site shows the empty state with a loader');
  const pick = r.root.findAll((n) => n.type === mock.Select && n.props.inputId === 'sampleproject-empty')[0];
  ok(!!pick, 'empty state has its own project picker');
  await TR.act(async () => { pick.props.onChange({ label: 'Demo (DEMO)', value: 'DEMO' }); });
  for (let i = 0; i < 10; i++) await TR.act(async () => { await new Promise((r) => setImmediate(r)); });
  ok(buttons('Load sample data')[0].props.isDisabled === true && text().includes('DEMO has 0 work items of its own') && text().includes('Loading adds 41 work items'), 'v31: before the tick, Load is off and the page says what will be added to DEMO');
  // v31: the person sees what will be added to the project and ticks that this is a sample-data load.
  for (let i = 0; i < 10; i++) await TR.act(async () => { await new Promise((r) => setImmediate(r)); });
  { const cb = r.root.findAll((n) => n.props && n.props.id === 'sample-confirm')[0]; if (cb) await TR.act(async () => { cb.props.onChange({ target: { checked: true } }); }); }
  const load = buttons('Load sample data')[0];
  await TR.act(async () => { load.props.onClick(); load.props.onClick(); }); // pressed twice
  await settle(80);
  const demoItems = fake.issues.filter((i) => (i.fields.labels || []).includes('second-look-demo'));
  ok(demoItems.length === 41, `pressing load twice adds each item once: ${demoItems.length} of 41`);
  const summaries = new Set(demoItems.map((i) => i.fields.summary));
  ok(summaries.size === demoItems.length, 'no duplicate summaries');
  // v33: the card's parts are labelled by source, and the counts use the exact state names.
  ok(text().includes('Blocker may be gone') && text().includes('WHAT HAPPENED AFTERWARDS · FROM JIRA') && text().includes('ORIGINAL DECISION · FROM JIRA') && text().includes('Suggested first: Blocker may be gone, waited longest') && text().includes('13 of 28 ideas match these filters: the suggested one above and the list below'), 'queue leads with the ideas worth reopening, with evidence');
  ok(!r.root.findAll((n) => n.type === mock.PieChart).length && buttons('Show charts').length === 1, 'charts start folded, one press away');
  await TR.act(async () => { buttons('Show charts')[0].props.onClick(); });
  const donut = r.root.findAll((n) => n.type === mock.PieChart)[0];
  ok(!!donut && donut.props.data.find((x) => x.label === 'Blocker may be gone').count === 10, 'overview donut counts 10 ideas whose blocker may be gone');
  const bars = r.root.findAll((n) => n.type === mock.StackBarChart)[0];
  // (v39) Months come from Jira's decision dates; freshly loaded sample data was all decided on the day it was loaded.
  // The chart is drawn only when the decisions span more than one month (unchanged rule), so here it is left out.
  ok(!bars || (bars.props.data.length > 1 && bars.props.data.every((x) => x.month && x.count > 0 && x.status)), 'turned-down-by-month chart uses Jira decision dates, and is left out when they all fall in one month');
  const who = r.root.findAll((n) => n.type === mock.HorizontalStackBarChart)[0];
  ok(!!who && who.props.title === 'Who wrote the reasons' && who.props.data[0].status === 'Blocker may be gone', 'one project: the bar chart shows who to talk to, most ready first');
  ok(text().includes('Turned down ') && text().includes('Blocker done '), 'cards show the turned-down-to-done timeline');
  const primaries = r.root.findAll((n) => n.type === mock.Button && n.props.appearance === 'primary');
    ok(buttons('Review evidence').length === 11 && text().includes('Why it qualifies: ') && primaries.filter((n) => [].concat(n.props.children).join('') === 'Prepare a reconsideration note').length === 11 && !primaries.some((n) => [].concat(n.props.children).join('') === 'Review evidence'), 'the suggested card says why it qualifies, and every card has exactly one main button');
  await TR.act(async () => { buttons('Review evidence')[0].props.onClick(); });
  ok(text().includes('How the rules reached this state'), 'reviewing shows how it was checked');
  let drafts = buttons('Prepare a reconsideration note');
  ok(drafts.length === 11 && buttons('Show 2 more').length === 1, `the queue opens on the suggested idea plus a page of 10, with the rest one press away: ${drafts.length}`);
  await TR.act(async () => { buttons('Show 2 more')[0].props.onClick(); });
  drafts = buttons('Prepare a reconsideration note');
  ok(drafts.length === 13, `every "Blocker may be gone" and "Worth checking" card offers a draft note: ${drafts.length}`);
  ok(text().includes('Show all 15') && !text().includes('Accept crypto payments at checkout'), 'still-applies and inconclusive items fold behind one Show all');
  const stepsShown = () => r.root.findAll((n) => n.type === mock.Text && n.props.weight === 'semibold' && n.props.children === 'How the rules reached this state').length;
  ok(stepsShown() === 1, 'only the reviewed Start here card shows its steps; other cards start short, with how it was checked folded away');
  const det = buttons('Review evidence')[0];
  await TR.act(async () => { det.props.onClick(); });
  ok(stepsShown() === 2, 'Review evidence shows the steps');
  await TR.act(async () => { drafts[0].props.onClick(); });
  await settle(5);
  const area = r.root.findAll((n) => n.type === 'TextArea')[0];
  ok(area && /Taking a second look/.test(area.props.value) && /Since then:/.test(area.props.value), 'draft is filled from Jira data');
  const key = area.props.id.replace('draft-', '');
  const before = fake.issues.find((i) => i.key === key).fields.comment.comments.length;
  await TR.act(async () => { area.props.onChange({ target: { value: area.props.value + '\n\nAdded by me.' } }); });
  ok(!r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('').startsWith('Post as comment on')).length, 'the draft has no Post button: it must be prepared first');
  await TR.act(async () => { buttons('Prepare to post')[0].props.onClick(); });
  await settle(10);
  ok(fake.issues.find((i) => i.key === key).fields.comment.comments.length === before && text().includes(`This exact note will be posted on ${key}, as you`) && text().includes('Added by me.'), 'Prepare shows the exact note and posts nothing');
  const post = r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('').startsWith('Post as comment on'))[0];
  await TR.act(async () => { post.props.onClick(); });
  await settle(10);
  const after = fake.issues.find((i) => i.key === key).fields.comment.comments;
  ok(after.length === before + 1, `comment posted on the old item ${key}`);
  ok(JSON.stringify(after[after.length - 1].body).includes('Added by me.'), 'the posted note is the edited text');
  ok(text().includes(`Note posted on ${key}`), 'card confirms the post');
  ok(r.root.findAll((n) => n.type === mock.Link && /focusedCommentId=/.test(String(n.props.href)) && [].concat(n.props.children).join('') === 'Open the comment in Jira').length >= 1, 'v33: the confirmation links to the posted comment');
  const fu = r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('') === 'Create a follow-up task')[0];
  ok(!!fu, 'after posting, it offers a follow-up task');
  const n0 = fake.issues.length;
  await TR.act(async () => { fu.props.onClick(); });
  await settle(10);
  ok(fake.issues.length === n0 && text().includes('creates a new work item in project') && text().includes(`Link: ${key} relates to the new item`), 'the first press shows what will be created and creates nothing');
  ok(text().includes('Work type: ') && text().includes('Summary: ') && text().includes('Label: second-look') && text().includes('Description'), 'v33: the preview shows the work type, summary, description and label before anything is created');
  const confirm = r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('') === 'Create this task')[0];
  await TR.act(async () => { confirm.props.onClick(); });
  await settle(10);
  ok(fake.issues.length === n0 + 1 && /Follow-up task [A-Z]+-\d+ created/.test(text()), 'the follow-up task is created and shown');
  const act = await defs.activity({ payload: {}, context: { accountId: 'u1' } });
  const types = act.entries.map((e) => e.type);
  ok(types[0] === 'followup' && types[1] === 'note' && act.entries[1].key === key && act.entries[0].by === 'u1' && act.entries[0].summary, `activity log lists the follow-up then the note, newest first: ${types.join(',')}`);
  const fakeIssue = fake.issues.find((i) => i.key === key);
  const saved = fakeIssue.key; fakeIssue.key = 'HIDDEN-999';
  const act2 = await defs.activity({ payload: {}, context: { accountId: 'u1' } });
  ok(!act2.entries.some((e) => e.key === key), 'activity hides entries about work the viewer can no longer open');
  fakeIssue.key = saved;
  // The cache: a second read within 30 minutes comes from storage; Refresh reads Jira again.
  const c1 = await defs.secondLook({ payload: { projectKey: 'DEMO' }, context: { accountId: 'u1' } });
  ok(c1.fromCache === true, 'second read within 30 minutes uses the cache');
  const c2 = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  ok(c2.fromCache === false, 'Refresh reads Jira again');
  const c3 = await defs.secondLook({ payload: { projectKey: 'DEMO' }, context: { accountId: 'someone-else' } });
  ok(c3.fromCache === false, 'the cache is per person, so nobody sees another person\'s results');
  const counts = c2.counts;
  // v19: the blockers are left out, and an idea loaded twice by an older version is counted once.
  // v29: these figures sit behind Scan details.
  ok(!text().includes('28 distinct ideas') && buttons('Scan details').length === 1, 'scan figures start folded behind Scan details');
  await TR.act(async () => { buttons('Scan details')[0].props.onClick(); });
  ok(text().includes('Not counted as ideas: 3 items that block another idea') && text().includes('28 distinct ideas'), 'the page says the 3 blockers are not counted as ideas');
  const blockerNames = ['Licence offline map tiles from a map vendor', 'Contract with a speech-to-text vendor', 'Courier partnership in Pune'];
  let nk = 700;
  for (const i of fake.issues.filter((x) => x.key.startsWith('DEMO-') && !blockerNames.includes(x.fields.summary) && /wont|declin|cancel|reject/.test((x.fields.labels || []).join(' '))).slice()) fake.issues.push({ ...JSON.parse(JSON.stringify(i)), key: `DEMO-${nk++}` });
  await TR.act(async () => { r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('') === 'Refresh')[0].props.onClick(); });
  await settle(60);
  const donut2 = r.root.findAll((n) => n.type === mock.PieChart)[0];
  const pie = donut2 ? donut2.props.data.map((x) => `${x.label} ${x.count}`).join(', ') : 'none';
  ok(text().includes('28 copies of an idea filed twice') && text().includes('28 distinct ideas') && donut2 && donut2.props.data.reduce((n, x) => n + x.count, 0) === 28, `an idea filed twice is counted once on the page: ${pie}`);
  ok(text().includes('13 of 28 ideas match these filters') && !text().includes('of 56 ideas') && buttons('Prepare a reconsideration note').length <= 13, 'the list shows each ready idea once');
  // v19: a blocker closed with a won't-do label never reads as finished.
  const slOut = path.join(__dirname, '.sl-under-test.js');
  esbuild.buildSync({ entryPoints: [path.join(__dirname, '../../src/frontend/secondlook.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: slOut, logLevel: 'error' });
  const { nowLine } = require(slOut);
  ok(nowLine({ kind: 'cancelled', key: 'SLD-20', how: 'closed with the label "wont-do"' }) === 'Closed without being done (label "wont-do")' && nowLine({ kind: 'cancelled', how: "closed as Won't Do" }) === "Closed without being done (closed as Won't Do)" && nowLine({ kind: 'link', resolvedOn: '2026-12-16' }) === 'Finished on 16 Dec 2026' && nowLine({ kind: 'open-link' }) === 'Not done yet', 'the NOW box says "Closed without being done" for a blocker that was not a fix, and the day it was finished otherwise');
  try { require('fs').unlinkSync(slOut); } catch (e) { /* ignore */ }
  ok(counts['blocker-may-be-gone'] === 10 && counts['still-applies'] === 10 && counts.inconclusive === 5, `queue counts (the 3 cancelled blockers are not ideas) ${JSON.stringify(counts)}`);
  console.error = origErr;
  const real = errors.filter((e) => !/act\(|not wrapped/.test(e));
  if (real.length) console.log('React errors:\n' + real.slice(0, 5).join('\n'));
  ok(!real.length, 'no React errors');
  console.log(`Second Look page: ${fails ? 'FAIL' : 'PASS'}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error = origErr; console.log('FAIL crashed:', e.stack); process.exit(1); });
