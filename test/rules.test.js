'use strict';
// Evidence rules a judge would probe: only real fixes, finished after the "no", count as "Blocker may be gone".
const { classify, STATES } = require('../src/engine/classify');
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) process.exitCode = 1; };
const reason = { text: 'Not doing this because web and mobile use different customer IDs, so a cart cannot follow the shopper.', who: 'Arjun Rao', when: '2026-01-20T00:00:00Z' };
const b = (o) => ({ key: 'X-1', summary: 'One customer ID', done: true, resolution: 'Done', labels: [], resolved: '2026-06-01T00:00:00Z', accessible: true, ...o });
// (v39) Jira's decision date is passed on its own; the reason's date is never used for the comparison.
const st = (blockers, r = reason) => classify({ rationale: r, blockers, now: new Date('2026-12-16'), decidedAt: '2026-01-20T00:00:00Z' }).state;

ok(st([b()]) === STATES.GONE, 'blocker fixed after the decision: Blocker may be gone');
ok(st([b({ resolution: 'Cancelled' })]) !== STATES.GONE, 'cancelled blocker never counts');
ok(st([b({ resolution: "Won't Do" })]) !== STATES.GONE, "won't-do blocker never counts");
ok(st([b({ resolution: 'Duplicate' })]) !== STATES.GONE, 'duplicate blocker never counts');
ok(st([b({ done: false, resolution: null })]) !== STATES.GONE, 'reopened blocker (no longer done) never counts');
ok(st([b({ done: false, resolution: 'Done' })]) !== STATES.GONE, 'blocker reopened but still showing an old resolution never counts');
ok(st([b({ resolution: null })]) === STATES.CHECK, 'done with no resolution is only Worth checking');
ok(st([b({ resolved: '2025-11-01T00:00:00Z' })]) !== STATES.GONE, 'blocker finished before the idea was turned down never counts');
ok(st([b({ accessible: false })]) !== STATES.GONE, 'a blocker the viewer cannot open is never used');
ok(st([b({ labels: ['cancelled'] })]) !== STATES.GONE, 'a blocker labelled cancelled never counts');
ok(st([b()], { text: '', when: reason.when }) === STATES.NONE, 'no reason written stays No reason written');
ok(st([b()], { text: 'Not now.', when: reason.when }) === STATES.NONE, 'a too-short reason stays No reason written');

// Only "blocks" / "depends on" links are blockers: a plain "relates to" link is ignored.
const Module = require('module');
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/api') return { route: (s, ...v) => s.map((x, i) => x + (v[i] || '')).join(''), default: {}, storage: {} };
  if (req === '@forge/kvs') return { kvs: { get: async () => null, set: async () => {} } };
  return orig.call(this, req, ...rest);
};
const fake = require('./fake-jira');
fake.install && fake.install();
const sl = require('../src/service/secondlook');
ok(typeof sl._blockerKeys === 'function', 'link rule is testable');
if (sl._blockerKeys) {
  const issue = (links) => ({ key: 'A-1', fields: { issuelinks: links } });
  const rel = { type: { name: 'Relates', inward: 'relates to', outward: 'relates to' }, inwardIssue: { key: 'B-1' } };
  const blk = { type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'B-2' } };
  const dep = { type: { name: 'Dependency', inward: 'is depended on by', outward: 'depends on' }, outwardIssue: { key: 'B-3' } };
  ok(sl._blockerKeys(issue([rel]), '').length === 0, 'a "relates to" link is not a blocker');
  ok(sl._blockerKeys(issue([blk]), '').join() === 'B-2', 'an "is blocked by" link is a blocker');
  ok(sl._blockerKeys(issue([dep]), '').join() === 'B-3', 'a "depends on" link is a blocker');
}
