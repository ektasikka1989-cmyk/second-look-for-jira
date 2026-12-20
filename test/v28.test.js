'use strict';
// v28: team rules for what counts as turned down (admin only), possible duplicates, the decision timeline,
// and the extra confirmation before writing on weak evidence (enforced by the server, not just the button).
const Module = require('module');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const rules = require('../src/engine/rules');
const { isDead } = require('../src/engine/decision');
const { titleMatch, markPossibleDuplicates } = require('../src/engine/similar');
const { decisionTimeline } = require('../src/engine/timeline');
const { weakEvidence } = require('../src/engine/eligibility');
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
function plain(project, key, summary, resolution, labels = []) {
  fake.issues.push({ key, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary, project: { key: project }, labels, issuetype: { name: 'Task' }, status: st.closed, resolution: resolution ? { name: resolution } : null, resolutiondate: '2026-01-10T10:00:00.000Z', created: '2025-12-01T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [], comment: { comments: [{ id: `p${key}`, author: { displayName: 'Lena Novak', accountId: 'm3' }, created: '2026-01-09T10:00:00.000Z', body: doc('Parked because the budget for this quarter went to the checkout rebuild.') }] } } });
}

(async () => {
  /* ---------- team rules: tidy input, admin only, applied to every scan ---------- */
  const n = rules.normalizeRules({ resolutions: ' Parked , parked,Not needed', labels: 'not-now, bad label', ignoreResolutions: ['Obsolete'] });
  ok(n.rules.resolutions.join('|') === 'Parked|Not needed' && n.problems.some((p) => /bad label/.test(p)), 'rules are trimmed and de-duplicated, and a label with a space is refused by name');
  ok(!isDead({ resolution: { name: 'Parked' }, status: st.closed, labels: [] }) && rules.run({ resolutions: ['Parked'] }, () => isDead({ resolution: { name: 'Parked' }, status: st.closed, labels: [] })), 'a resolution counts only once your admin adds it');
  ok(isDead({ resolution: { name: 'Obsolete' }, status: st.closed, labels: [] }) && !rules.run({ ignoreResolutions: ['obsolete'] }, () => isDead({ resolution: { name: 'Obsolete' }, status: st.closed, labels: [] })), 'a built-in resolution can be switched off (case does not matter)');
  ok(rules.run({ ignoreResolutions: ['Obsolete'] }, () => isDead({ resolution: { name: 'Obsolete' }, status: st.closed, labels: ['wont-do'] })), 'switching off a resolution never hides an item that a label still marks as turned down');
  ok(rules.run({ resolutions: ['Parked'] }, () => !isDead({ resolution: { name: 'Parked for later review' }, status: st.closed, labels: [] })), 'an added resolution matches its exact name only, never part of a longer one');

  fake.issues.length = 0;
  plain('TR', 'TR-1', 'Gift cards in the app', 'Parked');
  plain('TR', 'TR-2', 'Shipping to Sri Lanka', null, ['not-now']);
  plain('TR', 'TR-3', 'Old reports page', 'Obsolete');
  const before = await call('secondLook', { projectKey: 'TR' });
  ok(before.rows.map((r) => r.key).join() === 'TR-3' && /built-in list only/.test(before.rules.text), 'with no rules, only the built-in list counts, and the scan says so');

  fake.isAdmin = false;
  const view = await call('getTurnedDownRules');
  ok(view.canEdit === false && /built-in list only/.test(view.text), 'everyone can see the rules; a non-admin is told they cannot change them');
  const refused = await tryCall('setTurnedDownRules', { resolutions: 'Parked' });
  ok(refused.e && /Only a Jira admin/.test(refused.e.message) && !fake.store.get('settings:turned-down-rules'), 'a non-admin save is refused and nothing is stored');
  fake.isAdmin = 'error';
  const unsure = await tryCall('setTurnedDownRules', { resolutions: 'Parked' });
  ok(unsure.e && !fake.store.get('settings:turned-down-rules'), "when Jira can't say who is an admin, nothing is saved (fail closed)");
  fake.isAdmin = true;
  const badSave = await tryCall('setTurnedDownRules', { labels: 'two words' });
  ok(badSave.e && /Nothing was saved/.test(badSave.e.message), 'a bad label is refused with the reason, and nothing is saved');
  const saved = await call('setTurnedDownRules', { resolutions: 'Parked', labels: 'not-now', ignoreResolutions: 'Obsolete' });
  ok(saved.ok && /"Parked"/.test(saved.text) && /"not-now"/.test(saved.text) && /no longer counts "Obsolete"/.test(saved.text), `an admin can save, and gets one plain sentence back: ${saved.text}`);
  ok((await call('getTurnedDownRules')).canEdit === true, 'an admin sees the Change button');

  const after = await call('secondLook', { projectKey: 'TR' });
  const keys = after.rows.map((r) => r.key).sort().join();
  ok(keys === 'TR-1,TR-2' && after.fromCache === false, `the next scan uses the new rules at once, not a saved copy made under the old ones (${keys})`);
  ok(after.rows.find((r) => r.key === 'TR-2').closedHow === 'closed with the label "not-now"', 'an added label is named as the way it was closed');
  ok(/Your admin's rules/.test(after.rules.text), 'the scan carries the rules sentence, so the page can show it');
  const agent = await app.revisitAction({ scope: 'project', projectKey: 'TR' });
  const af = require('../src/service/present').fieldsOf(agent);
  ok(af && af.closedItemsRead === 2, `the Rovo and MCP answer uses the same rules as the page (${af && af.closedItemsRead} turned-down items read)`);
  await call('setTurnedDownRules', { resolutions: '', labels: '', ignoreResolutions: '', baseUpdatedAt: saved.updatedAt });

  /* ---------- possible duplicates: suggested, never merged ---------- */
  ok(!!titleMatch('Shared shopping cart for web and app users', 'Shared cart between web and app'), 'near-identical titles are a possible duplicate');
  ok(!titleMatch('Same-day pickup for returns', 'Same-day delivery in Pune') && !titleMatch('Apple Pay at checkout', 'Accept crypto payments at checkout'), 'titles sharing only one or two common words are not');
  const rows = markPossibleDuplicates([
    { key: 'A-1', project: 'A', summary: 'Shared cart between web and app' },
    { key: 'A-2', project: 'A', summary: 'Shared shopping cart for web and app users' },
    { key: 'B-1', project: 'B', summary: 'Shared cart between web and app users' },
    { key: 'A-3', project: 'A', summary: 'Shared cart between web and app', copyOf: 'A-1' },
  ]);
  ok(rows[0].possibleDuplicates.map((d) => d.key).join() === 'A-2' && rows[1].possibleDuplicates.map((d) => d.key).join() === 'A-1', 'it is suggested both ways, only inside the same project');
  ok(rows[3].possibleDuplicates.length === 0 && rows[2].possibleDuplicates.length === 0, 'exact copies (already folded) and other projects are left out');

  fake.issues.length = 0;
  const s1 = strong('DU', 1, 'Shared cart between web and app');
  weak('DU', 1, 'Shared shopping cart for web and app users');
  const du = await call('secondLook', { projectKey: 'DU', refresh: true });
  const r1 = du.rows.find((r) => r.key === s1.idea);
  ok(r1 && r1.possibleDuplicates.length === 1 && r1.possibleDuplicates[0].key === 'DU-301', 'the scan marks the possible duplicate on the card');
  ok(du.rows.length === 2, 'both stay as separate ideas: nothing is merged');
  const dtext = await app.revisitAction({ scope: 'project', projectKey: 'DU' });
  ok(/May be the same idea as DU-301: check before reopening both\./.test(dtext), 'the AI answer says "may be the same idea", never that it is');

  /* ---------- decision timeline ---------- */
  const tl = decisionTimeline({ ...r1, checkedOn: '2026-12-18' }, { checkedOn: '2026-12-18' });
  const kinds = tl.map((e) => e.kind).join(',');
  ok(kinds === 'created,reason,closed,blocker,checked', `timeline in date order: ${kinds}`);
  ok(tl.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.day)) && tl[3].key === 'DU-101', 'every event has a real day, and the finished blocker is linked');
  const wrow = du.rows.find((r) => r.key === 'DU-301');
  const wtl = decisionTimeline(wrow);
  ok(wtl.some((e) => e.kind === 'comment' && /this is the evidence/.test(e.text) && e.commentId === 'wDU-301'), 'the later comment that is the evidence is marked and linked');
  ok(decisionTimeline({ key: 'X-1', reason: 'r', reasonOn: null, closedOn: 'not a day' }).length === 0, 'an event with no real date is left out, never guessed');
  const rec = await app.decisionReceiptAction({ issueKey: s1.idea });
  ok(/\*\*Decision timeline\*\*|Decision timeline/.test(rec) && /Platform piece 1" was finished/.test(rec) && /Second Look checked it/.test(rec), 'the decision receipt answer includes the timeline');

  /* ---------- weak evidence: one tick box, enforced by the server ---------- */
  ok(weakEvidence(r1) === null, 'a Jira link to a finished fix needs no extra check');
  ok(/Written comment only/.test(weakEvidence(wrow)), `a written comment needs the extra check: ${weakEvidence(wrow)}`);
  const commentsBefore = () => fake.issues.find((i) => i.key === 'DU-301').fields.comment.comments.length;
  const c0 = commentsBefore();
  const wtext = 'Taking a second look at this: is the export still a problem?';
  const wp = await call('prepareReconsider', { key: 'DU-301', text: wtext });
  ok(/Written comment only/.test(wp.checkFirst || '') && commentsBefore() === c0, 'preparing on weak evidence shows the warning and posts nothing');
  const noTick = await tryCall('postReconsider', { key: 'DU-301', text: wtext, proposalId: wp.proposalId });
  ok(noTick.e && /I checked this in Jira/.test(noTick.e.message) && commentsBefore() === c0, 'the page button on weak evidence is refused without the tick, and nothing is posted');
  const tick = await call('postReconsider', { key: 'DU-301', text: wtext, proposalId: wp.proposalId, confirmedWeak: true });
  ok(tick.ok && commentsBefore() === c0 + 1, 'with the tick, the same prepared note posts once (the refusal did not use up the approval)');
  const stext = 'Taking a second look at this: the platform piece is done.';
  const sprep = await call('prepareReconsider', { key: s1.idea, text: stext });
  const strongPost = await call('postReconsider', { key: s1.idea, text: stext, proposalId: sprep.proposalId });
  ok(!sprep.checkFirst && strongPost.ok, 'a Jira link to a finished fix posts with no extra tick');

  const prep = await app.prepareChangeData({ issueKey: 'DU-301', change: 'note', text: 'Taking a second look: has the export timeout really been fixed?' }, { principal: { accountId: 'u1' } });
  ok(/Written comment only/.test(prep.checkFirst || '') && prep.checkFirstNote, 'the AI gets the "check first" sentence when it prepares a weak change');
  const ptext = await app.prepareChangeAction({ issueKey: 'DU-301', change: 'note', text: 'Taking a second look: has the export timeout really been fixed?' }, { principal: { accountId: 'u1' } });
  ok(/\*\*Check first:\*\*/.test(ptext), 'and the readable answer the person sees before saying yes shows it');
  const noAck = await app.approveChangeData({ issueKey: 'DU-301', proposalId: prep.proposalId }, { principal: { accountId: 'u1' } });
  ok(!noAck.approved && /I checked this in Jira|checkedInJira/.test(JSON.stringify(noAck)), 'the AI cannot approve a weak change without saying the person checked it in Jira');
  const early = await app.postNoteData({ issueKey: 'DU-301', text: 'Taking a second look: has the export timeout really been fixed?', proposalId: prep.proposalId }, { principal: { accountId: 'u1' } });
  ok(!early.posted, 'and with no approval recorded, the post is refused');
  await app.approveChangeData({ issueKey: 'DU-301', proposalId: prep.proposalId, checkedInJira: true }, { principal: { accountId: 'u1' } });
  const aiPost = await app.postNoteData({ issueKey: 'DU-301', text: 'Taking a second look: has the export timeout really been fixed?', proposalId: prep.proposalId }, { principal: { accountId: 'u1' } });
  ok(aiPost.posted === true, 'after the yes and the check, the AI can post: the warning was part of what was approved');

  const sp = await app.prepareChangeData({ issueKey: s1.idea, change: 'note', text: 'Taking a second look: is it time to reopen this one?' }, { principal: { accountId: 'u1' } });
  ok(!sp.checkFirst, 'a strong item is prepared with no warning');
  const bl = fake.issues.find((i) => i.key === s1.blocker);
  bl.fields.resolution = null; // the blocker is still marked done, but now nothing says it was fixed: weak
  const lateApprove = await app.approveChangeData({ issueKey: s1.idea, proposalId: sp.proposalId, checkedInJira: true }, { principal: { accountId: 'u1' } });
  const late = await app.postNoteData({ issueKey: s1.idea, text: 'Taking a second look: is it time to reopen this one?', proposalId: sp.proposalId }, { principal: { accountId: 'u1' } });
  ok(!lateApprove.approved && !late.posted && /prepare it again/i.test(JSON.stringify(lateApprove)), 'if the evidence turned weak after it was prepared, the AI post is refused until it is prepared again');
  bl.fields.resolution = { name: 'Done' };

  const fp = await call('followUpPreview', { key: 'DU-301' });
  ok(/Written comment only/.test(fp.checkFirst || ''), 'the follow-up preview carries the warning too');
  const creates = fake.issueCreates || 0;
  const fnt = await tryCall('followUp', { key: 'DU-301', proposalId: fp.proposalId });
  ok(fnt.e && (fake.issueCreates || 0) === creates, 'creating the follow-up without the tick is refused, and no task is made');
  const ft = await call('followUp', { key: 'DU-301', proposalId: fp.proposalId, confirmedWeak: true });
  ok(ft.created && ft.key, `with the tick, the task is created once: ${ft.key}`);

  console.log(fails ? `v28: ${fails} FAILED of ${count}` : `v28: all passed (${count} checks)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
