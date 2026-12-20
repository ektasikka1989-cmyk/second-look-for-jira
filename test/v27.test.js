'use strict';
// v27: evidence freshness and scan summary, the evidence-quality label (not a score), dates the team waited for
// versus dates mentioned in passing, negated later comments, Jira errors, and 200+ candidates.
const Module = require('module');
const fs = require('fs');
const path = require('path');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const { classify, evidenceQuality } = require('../src/engine/classify');
let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const status = { done: { name: 'Done', statusCategory: { key: 'done' } }, wont: { name: "Won't do", statusCategory: { key: 'done' } } };
function pair(project, n, { idea = `Idea ${n}`, reasonBy = 'Maya Chen', closer = 'u1' } = {}) {
  const b = `${project}-${1000 + n}`;
  const k = `${project}-${2000 + n}`;
  fake.issues.push({ key: b, fields: { summary: `Platform piece ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: status.done, resolution: { name: 'Done' }, resolutiondate: '2026-12-01T10:00:00.000Z', updated: '2026-12-01T10:00:00.000Z', issuelinks: [{ id: `${project}l${n}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, outwardIssue: { key: k } }], comment: { comments: [] } } });
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: idea, project: { key: project }, labels: ['wont-do'], issuetype: { name: 'Task' }, status: status.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [{ id: `${project}l${n}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: b } }], comment: { comments: [{ id: `c${k}`, author: { displayName: reasonBy, accountId: 'm1' }, created: '2026-01-09T10:00:00.000Z', body: doc(`Not doing this until ${b} "Platform piece ${n}" is done.`) }] } } });
  return { idea: k, blocker: b };
}
const NOW = new Date('2026-12-18T00:00:00Z');
const reason = (text) => ({ text, who: 'Priya Nair', when: '2026-01-10T00:00:00Z' });

(async () => {
  /* ---------- dates the team waited for, and dates mentioned in passing ---------- */
  const waited = classify({ rationale: reason('Not doing this until Q2 2026, when the new budget starts.'), now: NOW });
  ok(waited.state === 'worth-checking' && waited.evidence.kind === 'date' && /until Q2 2026/.test(waited.evidence.phrase), `a date the team waited for, now passed, is Worth checking and shows the phrase ("${waited.evidence && waited.evidence.phrase}")`);
  const passing = classify({ rationale: reason('We shipped the old export in March 2025, but the vendor contract is too expensive to extend.'), now: NOW });
  ok(passing.state === 'still-applies' && passing.steps.some((s) => /mentioned in passing/.test(s)), 'a date mentioned in passing is not evidence: the reason still applies, and How I checked says why');
  const bad = classify({ rationale: reason('Revisit after 2026-02-30, because the security review is still open.'), now: NOW });
  ok(bad.state === 'still-applies', 'an impossible date (30 February) is ignored, never treated as passed');
  const leap = classify({ rationale: reason('Revisit after 2028-02-29, because the security review is still open.'), now: NOW });
  ok(leap.state === 'still-applies', 'a real future date (29 Feb 2028) has not passed yet');
  const leapPast = classify({ rationale: reason('Revisit after 2028-02-29, because the security review is still open.'), now: new Date('2028-03-02T00:00:00Z') });
  ok(leapPast.state === 'worth-checking' && /29 Feb 2028/.test(leapPast.why), 'the leap day counts once it has passed');
  const sameDay = classify({ rationale: reason('Wait until 2026-12-18 because the legal review is pending.'), now: new Date('2026-12-18T12:00:00Z') });
  ok(sameDay.state === 'still-applies', 'a date is not passed until the whole day is over');
  const quarter = classify({ rationale: reason('Postponed to Q4 2026 because the team has no capacity.'), now: new Date('2026-12-31T12:00:00Z') });
  ok(quarter.state === 'still-applies', 'a quarter has not passed until its last day is over');

  /* ---------- later comments ---------- */
  const base = 'Rejected because the export times out on large accounts and nobody owns the fix.';
  const neg = classify({ rationale: reason(base), laterComments: [{ text: 'Checked again: the export timeout is still not fixed.', who: 'Arjun Rao', when: '2026-06-01T00:00:00Z', id: '91' }], now: NOW });
  ok(neg.state === 'still-applies' && neg.steps.some((s) => /only to say it hasn't happened/.test(s)), 'a later comment saying it is NOT fixed is not evidence');
  const neg2 = classify({ rationale: reason(base), laterComments: [{ text: "The blocker isn't resolved yet.", who: 'Arjun Rao', id: '92' }], now: NOW });
  ok(neg2.state === 'still-applies', '"isn\'t resolved yet" is not evidence');
  const pos = classify({ rationale: reason(base), laterComments: [{ text: "Still not sure about pricing. But the export timeout was fixed in the November release.", who: 'Arjun Rao', when: '2026-11-20T00:00:00Z', id: '93' }], now: NOW });
  ok(pos.state === 'worth-checking' && /was fixed in the November release/.test(pos.why) && !/not sure/.test(pos.evidence.sentence) && pos.evidence.commentId === '93', 'a positive later comment is a weak signal, quoted, with a link to that comment');

  /* ---------- the evidence-quality label: words, never a number ---------- */
  const labels = [
    evidenceQuality({ state: 'blocker-may-be-gone', evidence: { kind: 'link' } }),
    evidenceQuality({ state: 'worth-checking', evidence: { kind: 'link-no-resolution' } }),
    evidenceQuality({ state: 'worth-checking', evidence: { kind: 'comment' } }),
    evidenceQuality({ state: 'worth-checking', evidence: { kind: 'date' } }),
    evidenceQuality({ state: 'still-applies', evidence: { kind: 'cancelled' } }),
    evidenceQuality({ state: 'inconclusive' }),
    evidenceQuality({ state: 'blocker-may-be-gone', evidence: { kind: 'link' }, historyPartial: true }),
  ];
  ok(labels[0] === 'Jira link to a finished fix' && labels[1] === 'Jira status only' && labels[2] === 'Written comment only' && labels[3] === 'Date or condition only', `quality labels: ${labels.slice(0, 4).join(' / ')}`);
  ok(/closed without a fix/.test(labels[4]) && labels[5] === 'No reason to check' && /partly read/.test(labels[6]), 'cancelled, no reason, and partial history each say so');
  ok(labels.every((l) => !/\d/.test(l)), 'no label has a number in it: it is not a score');

  /* ---------- the agent and the page show freshness, scope and evidence ---------- */
  fake.issues.length = 0;
  for (let n = 1; n <= 3; n++) pair('SLJD', n, { idea: `Ready idea ${n}`, reasonBy: 'Maya Chen' });
  pair('FOA', 1, { idea: 'Other project idea' });
  const r = await app.revisitData({ scope: 'project', projectKey: 'SLJD' });
  ok(r.checkedLive && r.checkedAt && r.candidates.every((c) => c.evidenceQuality === 'Jira link to a finished fix'), 'agent answer: checked live, and every candidate carries its evidence quality');
  const text = await app.revisitAction({ scope: 'project', projectKey: 'SLJD' });
  ok(/Checked live in Jira just now\./.test(text) && /Evidence: Jira link to a finished fix/.test(text), 'readable answer says it was checked live, and the evidence for each idea');
  ok(r.candidates.every((c) => c.reasonWrittenBy === 'Maya Chen' && c.closedInJiraBy !== 'Maya Chen'), 'reason author and the person who closed it are told apart');
  const sl = fs.readFileSync(path.join(__dirname, '..', 'src', 'frontend', 'secondlook.jsx'), 'utf8');
  ok(/Saved copy; Refresh reads Jira again/.test(sl) && /live from Jira/.test(sl) && /scanSummary\(data\.scan\)/.test(sl) && /Evidence: \$\{row\.evidenceQuality\}/.test(sl) && /Open the comment in Jira/.test(sl), 'the page shows saved copy or live, the scan summary, the evidence quality and a link to the comment');
  const plan = fs.readFileSync(path.join(__dirname, '..', 'src', 'frontend', 'plan.jsx'), 'utf8');
  ok(/label="Who should I talk to first\?" prompt=\{`[^`]*\$\{scopeWords\}/.test(plan) && /label="Plan my week" prompt=\{`[^`]*\$\{scopeWords\}/.test(plan), '"Plan my week" and "Who should I talk to first?" both carry the chosen project');

  /* ---------- Jira errors never crash and never widen ---------- */
  for (const st of [401, 403, 404, 429, 500, 503, 'timeout']) {
    fake.failAll = st;
    const e = await app.revisitData({ scope: 'project', projectKey: 'SLJD' });
    const rec = await app.decisionReceiptData({ issueKey: 'SLJD-2001' });
    fake.failAll = null;
    ok(e.error && !e.candidates && rec.error && !/Jira \d{3}|fake failure|\{/.test(`${e.error} ${rec.error}`), `Jira ${st}: a plain error, no candidates, no raw Jira text ("${rec.error}")`);
  }
  // A failure during a write: nothing posted, and the same approval works once Jira is back.
  const p = await app.prepareChangeData({ issueKey: 'SLJD-2001', change: 'note', text: 'Taking a second look: SLJD-1001 is done now. Worth reopening?' }, { principal: { accountId: 'u1' } });
  await app.approveChangeData({ issueKey: 'SLJD-2001', proposalId: p.proposalId, checkedInJira: true }, { principal: { accountId: 'u1' } });
  const before = fake.issues.find((i) => i.key === 'SLJD-2001').fields.comment.comments.length;
  fake.failAll = 503;
  const w = await app.postNoteData({ issueKey: 'SLJD-2001', text: 'Taking a second look: SLJD-1001 is done now. Worth reopening?', proposalId: p.proposalId }, { principal: { accountId: 'u1' } });
  fake.failAll = null;
  const after = fake.issues.find((i) => i.key === 'SLJD-2001').fields.comment.comments.length;
  ok(w.error && after === before, 'Jira down during a write: nothing is posted');
  const w2 = await app.postNoteData({ issueKey: 'SLJD-2001', text: 'Taking a second look: SLJD-1001 is done now. Worth reopening?', proposalId: p.proposalId }, { principal: { accountId: 'u1' } });
  ok(w2.posted && fake.issues.find((i) => i.key === 'SLJD-2001').fields.comment.comments.length === before + 1, 'once Jira is back, the same approval posts it once');

  /* ---------- more than 200 candidates ---------- */
  fake.issues.length = 0;
  for (let n = 1; n <= 230; n++) pair('BIG', n, { idea: `Big idea ${n}` });
  const big = await app.revisitData({ scope: 'project', projectKey: 'BIG' });
  const bigText = await app.revisitAction({ scope: 'project', projectKey: 'BIG' });
  ok(big.scan && big.scan.turnedDownFound === 230 && big.scan.checked === 200 && big.scan.notChecked === 30 && big.scan.searchLimitReached, `230 found, 200 checked (the scan limit), 30 counted as not checked (${big.scan && big.scan.checked})`);
  ok(/30 more turned-down items not checked \(scan limit\)/.test(bigText), 'the readable answer says 30 were not checked, instead of hiding them');
  ok(big.candidates.length === 15 && big.moreInTheApp === big.distinctIdeasToRevisit - 15, 'the agent gets the top 15 and the count of the rest, which the page lists');
  ok(big.scan.historyPartial === 80 && /80 checked without full change history/.test(bigText), `ideas past the history limit are counted and said (${big.scan.historyPartial})`);
  ok(big.candidates.every((c) => c.verdict === 'blocker-may-be-gone'), 'without the change history, the linked-blocker evidence still holds');

  console.log(`v27: ${fails ? `${fails} FAILED` : 'all passed'} (${count} checks)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
