'use strict';
// v29: preparing is not consent. Every write needs a separate approval recorded by the server, the weak-evidence
// check is recorded on the server for the AI too, a retry posts once, locks are safe for two at once, and the
// AI and MCP can never change the team's rules.
const Module = require('module');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const fs = require('fs');
const path = require('path');
const teamRules = require('../src/service/teamrules');
let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const call = (name, payload = {}, who = 'u1') => defs[name]({ payload, context: { accountId: who } });
const tryCall = (...a) => call(...a).then((v) => ({ v }), (e) => ({ e }));

const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const st = { done: { name: 'Done', statusCategory: { key: 'done' } }, wont: { name: "Won't do", statusCategory: { key: 'done' } }, closed: { name: 'Closed', statusCategory: { key: 'done' } } };
const blocks = (other, dir) => ({ id: `l-${other}-${dir}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, [dir]: { key: other } });
function strong(project, n, idea) {
  const b = `${project}-${100 + n}`;
  const k = `${project}-${200 + n}`;
  fake.issues.push({ key: b, fields: { summary: `Platform piece ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.done, resolution: { name: 'Done' }, resolutiondate: '2026-11-01T10:00:00.000Z', created: '2026-02-01T10:00:00.000Z', updated: '2026-11-01T10:00:00.000Z', issuelinks: [blocks(k, 'outwardIssue')], comment: { comments: [] } } });
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: idea, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', created: '2025-12-01T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [blocks(b, 'inwardIssue')], comment: { comments: [{ id: `c${k}`, author: { displayName: 'Maya Chen', accountId: 'm1' }, created: '2026-01-09T10:00:00.000Z', body: doc(`Not doing this until ${b} "Platform piece ${n}" is done.`) }] } } });
  return { idea: k, blocker: b };
}
function weak(project, n, idea) {
  const k = `${project}-${300 + n}`;
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: idea, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', created: '2025-12-01T10:00:00.000Z', updated: '2026-06-01T10:00:00.000Z', issuelinks: [], comment: { comments: [
    { id: `r${k}`, author: { displayName: 'Arjun Rao', accountId: 'm2' }, created: '2026-01-09T10:00:00.000Z', body: doc('Rejected because the export times out on large accounts and nobody owns the fix.') },
    { id: `w${k}`, author: { displayName: 'Arjun Rao', accountId: 'm2' }, created: '2026-06-01T10:00:00.000Z', body: doc('Good news: the export timeout was fixed in the May release.') },
  ] } } });
  return k;
}

const as = (who) => ({ principal: { accountId: who } });
const comments = (k) => fake.issues.find((i) => i.key === k).fields.comment.comments;
const prep = (k, text, who = 'u1') => app.prepareChangeData({ issueKey: k, change: 'note', text }, as(who));
const approve = (k, id, who = 'u1', extra = {}) => app.approveChangeData({ issueKey: k, proposalId: id, ...extra }, as(who));
const post = (k, text, id, who = 'u1') => app.postNoteData({ issueKey: k, text, proposalId: id }, as(who));
const code = (r) => (r && r.approvalError) || '';

(async () => {
  for (let n = 1; n <= 9; n++) strong('CS', n, `Strong idea number ${n}`);
  for (let n = 1; n <= 3; n++) weak('CS', n, `Weak idea number ${n}`);
  const T = 'Taking a second look at this: the platform piece is finished now.';

  /* ---------- P0-1: preparing is not consent ---------- */
  const k1 = 'CS-201';
  const none = await post(k1, T, '');
  ok(!none.posted && code(none) === 'no-approval' && comments(k1).length === 1, 'hole 1a: a post with no proposal is refused, nothing posted');
  const p1 = await prep(k1, T);
  ok(p1.prepared && p1.proposalId && comments(k1).length === 1, 'preparing writes nothing to Jira');
  const only = await post(k1, T, p1.proposalId);
  ok(!only.posted && code(only) === 'not-confirmed' && comments(k1).length === 1, 'hole 1b: prepared but not approved is refused (prepare is not consent)');
  const rec0 = fake.store.get(`proposal:${p1.proposalId}`);
  ok(rec0 && rec0.preparedAt && rec0.confirmedAt === null && rec0.opId && /^sl-[0-9a-f]{32}$/.test(rec0.opId) && rec0.expiresAt > rec0.preparedAt, 'the proposal records preparedAt, expiry and an operation id, and no approval yet');
  const wrongUser = await approve(k1, p1.proposalId, 'u2');
  ok(!wrongUser.approved && code(wrongUser) === 'wrong-user', 'hole 1c: someone else cannot approve it');
  const wrongIssue = await approve('CS-202', p1.proposalId);
  ok(!wrongIssue.approved && code(wrongIssue) === 'wrong-issue', 'hole 1d: it cannot be approved for another work item');
  const made = await approve(k1, 'made-up-proposal-id-123');
  ok(!made.approved && code(made) === 'no-approval', 'approving a made-up id is refused');
  const a1 = await approve(k1, p1.proposalId);
  ok(a1.approved && !a1.alreadyDone, 'the owner approves it in a separate step');
  const rec1 = fake.store.get(`proposal:${p1.proposalId}`);
  ok(rec1.confirmedAt && rec1.confirmedBy === 'u1' && rec1.confirmedVia === 'ai' && comments(k1).length === 1, 'the approval records confirmedAt, confirmedBy and how, and still writes nothing');
  const otherPost = await post(k1, T, p1.proposalId, 'u2');
  ok(!otherPost.posted && code(otherPost) === 'wrong-user' && comments(k1).length === 1, 'someone else cannot use the approval to post');
  const changed = await post(k1, `${T} And one more line.`, p1.proposalId);
  ok(!changed.posted && code(changed) === 'changed' && comments(k1).length === 1, 'hole 1e: changed text is refused');
  const done1 = await post(k1, T, p1.proposalId);
  ok(done1.posted && !done1.alreadyPosted && comments(k1).length === 2, 'the approved exact text posts once');
  const rec2 = fake.store.get(`proposal:${p1.proposalId}`);
  ok(rec2.consumedAt && rec2.jiraResultId && rec2.status === 'used', 'the proposal records consumedAt and the Jira comment id');
  const props = comments(k1)[1].properties || [];
  ok(props.some((p) => p.key === 'second-look-op' && p.value && p.value.op === rec2.opId), 'the comment carries the operation id as a Jira comment property');
  const again = await post(k1, T, p1.proposalId);
  ok(again.posted && again.alreadyPosted && comments(k1).length === 2, 'hole 1f: reusing a used approval returns the first result and posts nothing');

  const k3 = 'CS-203';
  const p3 = await prep(k3, T);
  const r3 = fake.store.get(`proposal:${p3.proposalId}`);
  fake.store.set(`proposal:${p3.proposalId}`, { ...r3, expiresAt: Date.now() - 1000 });
  const exA = await approve(k3, p3.proposalId);
  ok(!exA.approved && code(exA) === 'expired', 'hole 1g: an expired proposal cannot be approved');
  const p3b = await prep(k3, T);
  await approve(k3, p3b.proposalId);
  const r3b = fake.store.get(`proposal:${p3b.proposalId}`);
  fake.store.set(`proposal:${p3b.proposalId}`, { ...r3b, expiresAt: Date.now() - 1000 });
  const exP = await post(k3, T, p3b.proposalId);
  ok(!exP.posted && code(exP) === 'expired' && comments(k3).length === 1, 'an approval that expired before the post is refused');

  const k4 = 'CS-204';
  const p4 = await prep(k4, T);
  await approve(k4, p4.proposalId);
  const many = await Promise.all([1, 2, 3, 4, 5].map(() => post(k4, T, p4.proposalId)));
  ok(many.filter((m) => m.posted).length >= 1 && comments(k4).length === 2, `hole 1h: five posts at the same moment make one comment (${comments(k4).length - 1})`);

  // The page: Post without Prepare is refused; the press of Post is the approval of the prepared text.
  const k5 = 'CS-205';
  const pageNo = await tryCall('postReconsider', { key: k5, text: T });
  ok(pageNo.e && comments(k5).length === 1, 'the page cannot post without Prepare first');
  const pp = await call('prepareReconsider', { key: k5, text: T });
  ok(pp.proposalId && comments(k5).length === 1, 'Prepare on the page writes nothing');
  const pageOther = await tryCall('postReconsider', { key: k5, text: T, proposalId: pp.proposalId }, 'u2');
  ok(pageOther.e && comments(k5).length === 1, 'someone else pressing Post on that prepared note is refused');
  const pagePost = await call('postReconsider', { key: k5, text: T, proposalId: pp.proposalId });
  ok(pagePost.ok && comments(k5).length === 2, 'Post after Prepare posts once');

  /* ---------- P0-2: weak evidence for the AI is recorded on the server ---------- */
  const wA = 'CS-301'; const wB = 'CS-302';
  const WT = 'Taking a second look: has the export timeout really been fixed?';
  const pa = await prep(wA, WT);
  ok(pa.requiresCheckFirst === true && /Written comment only/.test(pa.checkFirst || ''), 'weak evidence: the proposal says requiresCheckFirst');
  const noCheck = await approve(wA, pa.proposalId);
  ok(!noCheck.approved && code(noCheck) === 'check-first', 'hole 2a: the AI cannot approve weak evidence without checkedInJira');
  const falseCheck = await approve(wA, pa.proposalId, 'u1', { checkedInJira: 'no' });
  ok(!falseCheck.approved, 'checkedInJira "no" is not a check');
  const pb = await prep(wB, WT);
  const aA = await approve(wA, pa.proposalId, 'u1', { checkedInJira: true });
  ok(aA.approved && aA.checkedInJira === true, 'with checkedInJira, the approval records the check');
  const recA = fake.store.get(`proposal:${pa.proposalId}`);
  ok(recA.checkFirstAckAt && recA.checkFirstAckBy === 'u1', 'the check is stored on the proposal (checkFirstAckAt, checkFirstAckBy)');
  const bPost = await post(wB, WT, pb.proposalId);
  ok(!bPost.posted && code(bPost) === 'not-confirmed' && comments(wB).length === 2, 'hole 2b: the check on one item does not approve another');
  const aPost = await post(wA, WT, pa.proposalId);
  ok(aPost.posted && comments(wA).length === 3, 'the checked, approved weak note posts once');

  const kS = 'CS-206'; const blS = fake.issues.find((i) => i.key === 'CS-106');
  const ps = await prep(kS, T);
  ok(!ps.requiresCheckFirst, 'a strong item is prepared with no check step');
  await approve(kS, ps.proposalId);
  blS.fields.resolution = null; // the evidence turns weak after it was approved
  const lateS = await post(kS, T, ps.proposalId);
  ok(!lateS.posted && /prepare it again/i.test(lateS.error || '') && comments(kS).length === 1, 'hole 2c: evidence that turned weak after approval blocks the post until prepared again');
  const ps2 = await prep(kS, T);
  ok(ps2.requiresCheckFirst === true, 'prepared again, it now asks for the check');
  await approve(kS, ps2.proposalId, 'u1', { checkedInJira: true });
  const ok2 = await post(kS, T, ps2.proposalId);
  ok(ok2.posted && comments(kS).length === 2, 'after the new check and approval it posts once');
  blS.fields.resolution = { name: 'Done' };

  /* ---------- P0-3: a retry posts once, even with a new approval ---------- */
  const kR = 'CS-207';
  const pr = await prep(kR, T);
  await approve(kR, pr.proposalId);
  fake.loseNextCommentAnswer = true;
  const lost = await post(kR, T, pr.proposalId);
  ok(!lost.posted && comments(kR).length === 2, 'Jira stored the note but the answer was lost: the app does not claim success');
  const pr2 = await prep(kR, T);
  await approve(kR, pr2.proposalId);
  const retry = await post(kR, T, pr2.proposalId);
  ok(retry.posted && retry.alreadyPosted && comments(kR).length === 2, 'hole 3a: a new approval for the same note finds the stored comment and posts nothing');
  const rr = fake.store.get(`proposal:${pr2.proposalId}`);
  ok(rr.opId === fake.store.get(`proposal:${pr.proposalId}`).opId, 'both approvals share one operation id');

  const kR2 = 'CS-208';
  const pq = await prep(kR2, T);
  await approve(kR2, pq.proposalId);
  fake.loseNextCommentAnswer = true;
  await post(kR2, T, pq.proposalId);
  const busy = await post(kR2, T, pq.proposalId);
  ok(!busy.posted && comments(kR2).length === 2, 'a retry while the first try may still be running is refused');
  const claimK = `proposal-claim:${pq.proposalId}`;
  fake.store.set(claimK, { at: Date.now() - 10 * 60 * 1000 });
  const rec3 = await post(kR2, T, pq.proposalId);
  ok(rec3.posted && rec3.alreadyPosted && comments(kR2).length === 2, 'hole 3b: once that try is stale, the retry finds the comment and posts nothing');

  /* ---------- P0-4: claims and follow-up locks for two at once ---------- */
  const kC = 'CS-209';
  const pc = await prep(kC, T);
  await approve(kC, pc.proposalId);
  fake.store.set(`proposal-claim:${pc.proposalId}`, { at: Date.now() - 10 * 60 * 1000 });
  const two = await Promise.all([post(kC, T, pc.proposalId), post(kC, T, pc.proposalId)]);
  ok(comments(kC).length === 1 && two.every((t) => !t.posted) && two.some((t) => code(t) === 'unsure'), `hole 4a (v30): a stale claim with no note on the item posts nothing and says it is unsure (${two.map(code).join(',')})`);
  const c4again = await post(kC, T, pc.proposalId);
  const c4again2 = await post(kC, T, pc.proposalId);
  ok(c4again.posted && !c4again.alreadyPosted && c4again2.alreadyPosted && comments(kC).length === 2, 'hole 4a (v30): a fresh press after that posts the note once');

  const kF = 'CS-202';
  const fp1 = await app.prepareChangeData({ issueKey: kF, change: 'follow-up-task' }, as('u1'));
  const fp2 = await app.prepareChangeData({ issueKey: kF, change: 'follow-up-task' }, as('u1'));
  const fOnly = await app.followUpData({ issueKey: kF, proposalId: fp1.proposalId }, as('u1'));
  ok(!fOnly.created && code(fOnly) === 'not-confirmed', 'a prepared follow-up that was not approved is refused');
  await approve(kF, fp1.proposalId); await approve(kF, fp2.proposalId);
  const c0 = fake.issueCreates || 0;
  fake.createDelayMs = 30;
  const both = await Promise.all([app.followUpData({ issueKey: kF, proposalId: fp1.proposalId }, as('u1')), app.followUpData({ issueKey: kF, proposalId: fp2.proposalId }, as('u1'))]);
  fake.createDelayMs = 0;
  ok((fake.issueCreates || 0) - c0 === 1 && both.some((b) => b.created), `hole 4b: two approved follow-ups at once create one task (${(fake.issueCreates || 0) - c0})`);

  const kL = 'CS-203';
  const lp1 = await app.prepareChangeData({ issueKey: kL, change: 'follow-up-task' }, as('u1'));
  const lp2 = await app.prepareChangeData({ issueKey: kL, change: 'follow-up-task' }, as('u1'));
  await approve(kL, lp1.proposalId); await approve(kL, lp2.proposalId);
  fake.store.set(`followup-lock:${kL}`, { at: Date.now() - 10 * 60 * 1000, title: 'old' });
  const c1 = fake.issueCreates || 0;
  fake.createDelayMs = 30;
  const fl = await Promise.all([app.followUpData({ issueKey: kL, proposalId: lp1.proposalId }, as('u1')), app.followUpData({ issueKey: kL, proposalId: lp2.proposalId }, as('u1'))]);
  fake.createDelayMs = 0;
  ok((fake.issueCreates || 0) - c1 === 0 && fl.some((r) => code(r) === 'unsure'), `hole 4c (v30): a stale follow-up lock with no marked task creates nothing and says it is unsure (${(fake.issueCreates || 0) - c1}; ${fl.map(code).join(',')})`);
  const fl2 = await app.followUpData({ issueKey: kL, proposalId: lp1.proposalId }, as('u1'));
  const fl3 = await app.followUpData({ issueKey: kL, proposalId: lp2.proposalId }, as('u1'));
  ok((fake.issueCreates || 0) - c1 === 1 && fl2.created && !fl3.created, `hole 4c (v30): a fresh press after that creates exactly one task (${(fake.issueCreates || 0) - c1})`);

  /* ---------- P0-5: team rules ---------- */
  const before = JSON.stringify(fake.store.get(teamRules.KEY) || null);
  const sneaky = { rules: { resolutions: ['Done'], labels: ['x'] }, resolutions: ['Done'], labels: ['x'], issueKey: 'CS-201', change: 'note', text: T, scope: 'project', projectKey: 'CS' };
  for (const name of ['findPriorArtData', 'revisitData', 'decisionReceiptData', 'prepareChangeData', 'approveChangeData', 'postNoteData', 'followUpData', 'findPriorArtAction', 'revisitAction', 'decisionReceiptAction', 'prepareChangeAction', 'approveChangeAction', 'postNoteAction', 'followUpAction']) {
    await Promise.resolve(app[name](sneaky, as('u1'))).catch(() => null);
  }
  ok(JSON.stringify(fake.store.get(teamRules.KEY) || null) === before, 'hole 5a: no Rovo or MCP action changes the team rules, whatever it is sent');
  const man = fs.readFileSync(path.join(__dirname, '..', 'manifest.yml'), 'utf8');
  const idx = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  ok(!/key:\s*\S*rule/i.test(man) && (idx.match(/teamRules\.save\(/g) || []).length === 1 && /resolver\.define\('setTurnedDownRules'/.test(idx), 'the manifest has no rules action, and only the admin page resolver can save rules');
  fake.isAdmin = false;
  const nonAdmin = await tryCall('setTurnedDownRules', { resolutions: ['Done'] });
  ok(nonAdmin.e && JSON.stringify(fake.store.get(teamRules.KEY) || null) === before, 'a non-admin save is refused and nothing changes');
  fake.isAdmin = 'error';
  const errAdmin = await tryCall('setTurnedDownRules', { resolutions: ['Done'] });
  ok(errAdmin.e && JSON.stringify(fake.store.get(teamRules.KEY) || null) === before, 'when Jira cannot say who is an admin, nothing is saved (fail closed)');
  fake.isAdmin = true;
  const saved = await tryCall('setTurnedDownRules', { resolutions: ['Obsolete'], labels: ['parked'] });
  const stored = JSON.stringify(fake.store.get(teamRules.KEY) || {});
  ok(saved.v && saved.v.ok && !/accountId|"u1"/.test(stored), 'an admin can save, and the stored rules hold no account id');
  fake.isAdmin = false;

  /* ---------- Health check and UI defaults ---------- */
  const health = fs.readFileSync(path.join(__dirname, '..', 'src', 'service', 'health.js'), 'utf8');
  ok(/Not checked from inside the app/.test(health) && /health-check-made-up-id/.test(health), 'Health check: MCP is "Not checked from inside the app", and approving a made-up id must refuse');
  const pageSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'frontend', 'page.jsx'), 'utf8');
  const slSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'frontend', 'secondlook.jsx'), 'utf8');
  ok(/function SetupSection\(\{[^}]*startOpen = false/.test(pageSrc) || /startOpen\s*=\s*false/.test(pageSrc), 'Setup sections start folded');
  ok(/Prepare to post/.test(slSrc) && /prepareReconsider/.test(slSrc) && /This exact note will be posted on/.test(slSrc), 'the page shows Prepare, then the exact note, then Post');

  console.log(fails ? `v29: ${fails} FAILED of ${count}` : `v29: all passed (${count} checks)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
