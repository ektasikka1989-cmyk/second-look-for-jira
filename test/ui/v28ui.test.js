'use strict';
// v28 on the real page: the possible-duplicate line, the decision timeline, the tick box before writing on weak
// evidence, and the "What counts as turned down" box on Setup. Each one sits inside what was already there.
const path = require('path');
const Module = require('module');
const { esbuild } = require('../esbuild');
if (!esbuild) require('../esbuild').skip('v28ui.test.js');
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
fake.issues.length = 0;

const out = path.join(__dirname, '.v28-under-test.js');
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
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

(async () => {
  let r;
  await TR.act(async () => { r = TR.create(el); });
  await settle();
  const titles = () => r.root.findAll((n) => n.type === mock.SectionMessage).map((n) => n.props.title || '').join(' | ');
  const text = () => JSON.stringify(r.toJSON()) + titles();
  const buttons = (label) => r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('') === label);
  const pick = r.root.findAll((n) => n.type === mock.Select && n.props.inputId === 'sampleproject-empty')[0];
  await TR.act(async () => { pick.props.onChange({ label: 'Demo (DEMO)', value: 'DEMO' }); });
  // v31: the person sees what will be added to the project and ticks that this is a sample-data load.
  for (let i = 0; i < 10; i++) await TR.act(async () => { await new Promise((r) => setImmediate(r)); });
  { const cb = r.root.findAll((n) => n.props && n.props.id === 'sample-confirm')[0]; if (cb) await TR.act(async () => { cb.props.onChange({ target: { checked: true } }); }); }
  await TR.act(async () => { buttons('Load sample data')[0].props.onClick(); });
  await settle(80);

  // Setup: one sentence for everyone; the Change button only for a Jira admin. The section starts folded.
  ok(!text().includes('Using the built-in list only.'), 'the turned-down rules section starts folded on Setup');
  if (buttons('Show what counts as turned down').length) await TR.act(async () => { buttons('Show what counts as turned down')[0].props.onClick(); });
  ok(text().includes('What counts as turned down') && text().includes('Using the built-in list only.') && text().includes('Only a Jira admin can change this.') && !buttons('Change the rules').length, 'Setup shows what counts as turned down, and no Change button for a non-admin');

  // Possible duplicate: one line on the card, with links, never merged.
  ok(/May be the same idea as/.test(text()) && /Check before reopening both\./.test(text()), 'the Shared cart card says it may be the same idea as the newer item, in one line');
  const dupLinks = r.root.findAll((n) => n.type === mock.Link && /^DEMO-\d+,?$/.test([].concat(n.props.children).join('')) && /browse\/DEMO-/.test(n.props.href || ''));
  ok(dupLinks.length >= 1, 'the possible duplicate is a link to open it');

  // Decision timeline under Review evidence.
  await TR.act(async () => { buttons('Review evidence')[0].props.onClick(); });
  ok(text().includes('Decision timeline') && text().includes('Second Look checked it') && /Reason written by|Reason dated in the comment text/.test(text()), 'How I checked now ends with the decision timeline, oldest first, ending with today\'s check');

  // Weak evidence: one tick box above the Post button.
  await TR.act(async () => { buttons('Show 2 more')[0].props.onClick(); });
  const drafts = buttons('Prepare a reconsideration note');
  await TR.act(async () => { drafts[drafts.length - 1].props.onClick(); });
  await settle(5);
  const area = r.root.findAll((n) => n.type === 'TextArea')[0];
  const key = area.props.id.replace('draft-', '');
  ok(!r.root.findAll((n) => n.type === mock.Checkbox).length, 'before Prepare, there is no Post button and no tick box');
  await TR.act(async () => { buttons('Prepare to post')[0].props.onClick(); });
  await settle(10);
  const box = r.root.findAll((n) => n.type === mock.Checkbox)[0];
  const post = () => r.root.findAll((n) => n.type === 'Button' && [].concat(n.props.children).join('').startsWith('Post as comment on'))[0];
  ok(!!box && titles().includes('Check this in Jira first') && post().props.isDisabled === true, `a worth-checking draft (${key}) shows "Check this in Jira first", and Post waits for the tick`);
  const before = fake.issues.find((i) => i.key === key).fields.comment.comments.length;
  await TR.act(async () => { box.props.onChange({ target: { checked: true } }); });
  ok(post().props.isDisabled === false, 'after the tick, Post is ready');
  await TR.act(async () => { post().props.onClick(); });
  await settle(10);
  ok(fake.issues.find((i) => i.key === key).fields.comment.comments.length === before + 1 && text().includes(`Note posted on ${key}`), 'the note is posted once');

  // A strong card has no tick box at all: the usual two presses.
  const strongDraft = buttons('Prepare a reconsideration note')[0];
  await TR.act(async () => { strongDraft.props.onClick(); });
  await settle(5);
  await TR.act(async () => { buttons('Prepare to post')[0].props.onClick(); });
  await settle(10);
  ok(r.root.findAll((n) => n.type === mock.Checkbox).length === 0, 'a card whose blocker is a finished fix shows no extra step');

  console.error = origErr;
  const real = errors.filter((e) => !/act\(|not wrapped/.test(e));
  if (real.length) console.log('React errors:\n' + real.slice(0, 5).join('\n'));
  ok(!real.length, 'no React errors');
  try { require('fs').unlinkSync(out); } catch (e) { /* ignore */ }
  console.log(fails ? `v28 page: ${fails} FAILED of ${count}` : `v28 page: all passed (${count} checks)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error = origErr; console.error(e); process.exit(1); });
