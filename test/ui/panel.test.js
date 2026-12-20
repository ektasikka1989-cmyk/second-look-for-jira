'use strict';
// Issue panel in Node: a turned-down item shows its own verdict and draft note; a new item shows past
// turned-down work like it, each re-checked; an unrelated item and odd answers show plain messages.
const path = require('path');
const Module = require('module');
const { esbuild } = require('../esbuild');
if (!esbuild) require('../esbuild').skip('panel.test.js');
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
fake.issues.length = 0;
let onKey = null;
bridge.__setHandler(async (name, payload) => defs[name]({ payload: payload || {}, context: { accountId: 'u1', extension: { issue: { key: onKey }, project: { key: 'DEMO' } } } }));

const out = path.join(__dirname, '.panel-under-test.js');
esbuild.buildSync({ entryPoints: [path.join(__dirname, '../../src/frontend/panel.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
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
const mount = async () => { let r; await TR.act(async () => { r = TR.create(el); }); await settle(); return r; };
const textOf = (r) => JSON.stringify(r.toJSON()) + r.root.findAll((n) => n.type === mock.SectionMessage).map((n) => n.props.title || '').join(' | ');
const buttons = (r, pred) => r.root.findAll((n) => n.type === 'Button' && pred([].concat(n.props.children).join('')));
const newIssue = (summary) => {
  const key = `DEMO-${900 + fake.issues.length}`;
  fake.issues.push({ key, fields: { summary, description: null, project: { key: 'DEMO' }, labels: [], issuetype: { name: 'Task' }, status: { name: 'To Do', statusCategory: { key: 'new' } }, resolution: null, resolutiondate: null, comment: { comments: [] }, issuelinks: [], updated: new Date().toISOString() } });
  return key;
};

(async () => {
  let start = 0;
  const runId = 'panel-test';
  start = (await require('../sample-helper').loadAllVia(defs, 'DEMO')).next; // (v32) server-issued confirmation, server run id ({runId} kept for the old name)
  const q = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  const gone = q.rows.find((x) => x.state === 'blocker-may-be-gone');
  const still = q.rows.find((x) => x.state === 'still-applies');

  // 1. On a turned-down item whose blocker is done.
  onKey = gone.key;
  let r = await mount();
  ok(textOf(r).includes('Blocker may be gone') && textOf(r).includes('WHAT HAPPENED AFTERWARDS · FROM JIRA'), `closed item ${gone.key} shows its own verdict with evidence`);
  ok(textOf(r).includes('ORIGINAL DECISION · FROM JIRA'), 'the card quotes the original reason');
  await TR.act(async () => { buttons(r, (l) => l === 'Review evidence')[0].props.onClick(); });
  const draft = buttons(r, (l) => l === 'Prepare a reconsideration note')[0];
  ok(!!draft, 'it offers the draft note');
  await TR.act(async () => { draft.props.onClick(); });
  await settle(5);
  const before = fake.issues.find((i) => i.key === gone.key).fields.comment.comments.length;
  await TR.act(async () => { buttons(r, (l) => l === 'Prepare to post')[0].props.onClick(); });
  await settle(10);
  ok(fake.issues.find((i) => i.key === gone.key).fields.comment.comments.length === before, 'Prepare to post shows the note and posts nothing');
  const post = buttons(r, (l) => l.startsWith('Post as comment on'))[0];
  await TR.act(async () => { post.props.onClick(); });
  await settle(10);
  ok(fake.issues.find((i) => i.key === gone.key).fields.comment.comments.length === before + 1, 'Post as comment adds the note to this item');
  ok(textOf(r).includes(`Note posted on ${gone.key}`), 'and confirms it');
  r.unmount();

  // 2. On a turned-down item whose reason still holds: no draft button.
  onKey = still.key;
  r = await mount();
  ok(textOf(r).includes('Still applies') && !buttons(r, (l) => l === 'Prepare a reconsideration note').length, `still-applies item ${still.key} shows the verdict and no draft`);
  r.unmount();

  // 3. On a new, open item that repeats an old idea.
  onKey = newIssue(gone.summary);
  r = await mount();
  const t3 = textOf(r);
  ok(t3.includes('turned down') && t3.includes(gone.key), `new item finds the old idea ${gone.key}`);
  ok(t3.includes('Blocker may be gone'), 'the old idea carries its re-check');
  ok(buttons(r, (l) => l.startsWith('Link to')).length >= 1 && buttons(r, (l) => l === 'Not relevant').length >= 1, 'each match offers Link and Not relevant right away');
  const link = buttons(r, (l) => l.startsWith('Link to'))[0];
  await TR.act(async () => { link.props.onClick(); });
  await settle(10);
  // (v32) Link now asks first: it names both items and the link type, and nothing is linked until Confirm.
  const asked = textOf(r);
  ok(asked.includes("relates to") && asked.includes(` link from ${onKey} to `) && buttons(r, (l) => l === 'Confirm link').length === 1 && !(await defs.panel({ payload: {}, context: { accountId: 'u1', extension: { issue: { key: onKey }, project: { key: 'DEMO' } } } })).matches.some((m) => m.linked), 'v32: Link first shows both items and the link type; nothing is linked before Confirm');
  await TR.act(async () => { buttons(r, (l) => l === 'Confirm link')[0].props.onClick(); });
  await settle(10);
  r.unmount();
  r = await mount();
  ok(buttons(r, (l) => l.startsWith('Already linked to')).length >= 1, 'after linking and reopening, the card says it is already linked');
  const hide = buttons(r, (l) => l === 'Not relevant')[0];
  await TR.act(async () => { hide.props.onClick(); });
  await settle(20);
  const after = await defs.panel({ payload: {}, context: { accountId: 'u1', extension: { issue: { key: onKey }, project: { key: 'DEMO' } } } });
  ok(!after.matches.some((m) => m.key === gone.key), 'Not relevant hides that old idea on this item');
  r.unmount();

  // 4. On an unrelated new item.
  onKey = newIssue('Book the conference room projector for the quarterly fire drill');
  r = await mount();
  ok(textOf(r).includes('Nothing like this was turned down before'), 'unrelated item shows the plain empty message');
  r.unmount();

  // 5. Odd answers from the backend.
  const real = bridge.__getHandler ? bridge.__getHandler() : null;
  bridge.__setHandler(async () => null);
  r = await mount();
  ok(textOf(r).includes("couldn't read this work item"), 'a null answer shows a plain message, not a crash');
  r.unmount();
  bridge.__setHandler(async () => { throw new Error('Jira said 503'); });
  r = await mount();
  ok(textOf(r).includes("Second Look couldn't check this item"), 'an error shows the error note');
  r.unmount();
  bridge.__setHandler(async () => ({ mode: 'open', matches: 'oops' }));
  r = await mount();
  ok(textOf(r).includes('Nothing like this was turned down before'), 'a wrong shape falls back to the empty message');
  r.unmount();

  console.error = origErr;
  const realErrs = errors.filter((e) => !/act\(|not wrapped/.test(e));
  if (realErrs.length) console.log('React errors:\n' + realErrs.slice(0, 5).join('\n'));
  ok(!realErrs.length, 'no React errors');
  console.log(`Issue panel: ${fails ? 'FAIL' : 'PASS'}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error = origErr; console.log('FAIL crashed:', e.stack); process.exit(1); });
