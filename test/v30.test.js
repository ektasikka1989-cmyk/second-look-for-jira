'use strict';
// v30: the points from the outside audit of v29. Every write path goes through prepare, approve and write; the
// user comes only from Jira's trusted context; an approval is bound to the exact evidence it was shown; a slow
// first try can't cause a second post; follow-up recovery adopts only its own marked task; two rules saves can't
// overwrite each other; and a name or date written inside a comment is never shown as Jira's own record.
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
const writes = require('../src/service/writes');
const { decisionTimeline } = require('../src/engine/timeline');
const { titleMatch, markPossibleDuplicates, MIN_SHARED, MIN_OVERLAP } = require('../src/engine/similar');
let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const call = (name, payload = {}, who = 'u1') => defs[name]({ payload, context: { accountId: who } });
const tryCall = (...a) => call(...a).then((v) => ({ v }), (e) => ({ e }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, max = 3000) => { const t = Date.now(); while (!fn() && Date.now() - t < max) await sleep(5); return fn(); };

const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const st = { done: { name: 'Done', statusCategory: { key: 'done' } }, wont: { name: "Won't do", statusCategory: { key: 'done' } } };
const blocks = (other, dir) => ({ id: `l-${other}-${dir}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, [dir]: { key: other } });
function strong(project, n, idea, reasonText) {
  const b = `${project}-${100 + n}`;
  const k = `${project}-${200 + n}`;
  fake.issues.push({ key: b, fields: { summary: `Platform piece ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.done, resolution: { name: 'Done' }, resolutiondate: '2026-11-01T10:00:00.000Z', created: '2026-02-01T10:00:00.000Z', updated: '2026-11-01T10:00:00.000Z', issuelinks: [blocks(k, 'outwardIssue')], comment: { comments: [] } } });
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: idea, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', created: '2025-12-01T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [blocks(b, 'inwardIssue')], comment: { comments: [{ id: `c${k}`, author: { displayName: 'Maya Chen', accountId: 'm1' }, created: '2026-01-09T10:00:00.000Z', body: doc(reasonText || `Not doing this until ${b} "Platform piece ${n}" is done.`) }] } } });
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
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

(async () => {
  for (let n = 1; n <= 9; n++) strong('CS', n, `Strong idea number ${n}`);
  for (let n = 1; n <= 3; n++) weak('CS', n, `Weak idea number ${n}`);
  const T = 'Taking a second look at this: the platform piece is finished now.';

  /* ---------- 1. Every write path ---------- */
  const idx = read('src', 'index.js');
  const idx0 = idx;
  ok(defs.postNote === undefined, 'write map: the old one-click postNote resolver is gone');
  const srcFiles = (dir) => fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? srcFiles(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  const all = srcFiles('src').filter((f) => /\.jsx?$/.test(f)).map((f) => [f.replace(/\\/g, '/'), read(f)]);
  const where = (re) => all.filter(([, s]) => re.test(s)).map(([f]) => f).sort().join(',');
  ok(where(/svc\.postComment\(/) === 'src/service/writes.js', `write map: notes on existing items are posted only in writes.js (${where(/svc\.postComment\(/)})`);
  const rawComments = all.filter(([, s]) => /\/comment`, \{ method: 'POST'/.test(s));
  // v31: both sample loaders run on sampleload.js; its one comment post is in ensureComments, on the item it created or adopted by its own property.
  const sl = read('src', 'service/sampleload.js');
  ok(rawComments.map(([f]) => f).sort().join() === 'src/service/jira.js,src/service/sampleload.js' && (sl.match(/\/comment`, \{ method: 'POST'/g) || []).length === 1 && /async function ensureComments[\s\S]*\/comment`, \{ method: 'POST'[\s\S]*PROPERTY/.test(sl) && /ensureComments\(who, got\.key/.test(sl), 'write map: the sample loaders comment only on the items they just created');
  ok(where(/route`\/rest\/api\/3\/issue`/) === 'src/service/followup.js,src/service/sampleload.js', `write map: work items are created only by the follow-up task and the two sample-data loaders (${where(/route`\/rest\/api\/3\/issue`/)})`);
  const loaders = idx0.split('\n').filter((l) => /loadDemoBatch\(|loadGraveyardBatch\(/.test(l));
  ok(loaders.length === 1 && defs.loadDemo === undefined && loaders.every((l) => /resolver\.define\('load(Demo|Graveyard)'|loadGraveyardBatch\(asUser/.test(l)) && !/loadDemoBatch|loadGraveyardBatch/.test(idx0.slice(idx0.indexOf('exports.findPriorArtData'))), 'write map: the sample-data loaders are reachable only from page buttons, never from Rovo or MCP');
  ok(where(/linkRelated\(/) === 'src/index.js,src/service/followup.js,src/service/jira.js', `write map: links are made only by the page's Link press and the follow-up task (${where(/linkRelated\(/)})`);
  ok(!/linkRelated/.test(read('src', 'index.js').split("resolver.define('link'")[0].split('exports.')[1] || '') && !/linkRelated/.test(read('src', 'index.js').slice(read('src', 'index.js').indexOf('exports.prepareChangeData'))), 'write map: no Rovo or MCP action can make a link');
  ok(!/method:\s*'PUT'/.test(all.map(([, s]) => s).join('\n')) && where(/method:\s*'DELETE'/) === 'src/service/sampleload.js' && all.filter(([, s]) => /method:\s*'DELETE'/.test(s)).every(([, s]) => (s.match(/route`[^`]*`, \{ method: 'DELETE'/g) || []).every((m) => /issueLink\//.test(m))), 'write map: nothing edits anything in Jira; the only delete is a sample loader removing a link it just made the wrong way round');
  ok(/^\s*actionVerb: UPDATE/m.test(read('manifest.yml').split('approve-jira-change')[1].split('- key:')[0]), 'the approve action is an UPDATE action, so Rovo shows its confirm card before it runs');

  /* ---------- 2. Only Jira's trusted identity ---------- */
  const k1 = 'CS-201';
  const forged = await app.prepareChangeData({ issueKey: k1, change: 'note', text: T, context: { accountId: 'u1' } }, {});
  ok(!forged.prepared && forged.error, `identity: with no trusted user, a user id inside the request is ignored and nothing is prepared (${code(forged) || forged.error})`);
  const p2 = await app.prepareChangeData({ issueKey: k1, change: 'note', text: T, context: { accountId: 'u1' } }, as('u2'));
  ok(p2.prepared && fake.store.get(`proposal:${p2.proposalId}`).owner === 'u2', 'identity: the owner is the trusted user, not the id sent in the request');
  const p1 = await prep(k1, T, 'u1');
  const stolen = await approve(k1, p1.proposalId, 'u2', { context: { accountId: 'u1' } });
  ok(!stolen.approved && code(stolen) === 'wrong-user', `identity: another user can't approve someone else's change, whatever id they send (${code(stolen)})`);
  await approve(k1, p1.proposalId, 'u1');
  const stolenPost = await app.postNoteData({ issueKey: k1, text: T, proposalId: p1.proposalId, context: { accountId: 'u1' } }, as('u2'));
  ok(!stolenPost.posted && code(stolenPost) === 'wrong-user' && comments(k1).length === 1, `identity: or post it (${code(stolenPost)})`);

  /* ---------- 3. Replay after a post ---------- */
  const done1 = await post(k1, T, p1.proposalId, 'u1');
  ok(done1.posted && comments(k1).length === 2, 'the owner posts the approved note once');
  const replayU2 = await approve(k1, p1.proposalId, 'u2');
  ok(!replayU2.approved && !replayU2.alreadyDone && code(replayU2) === 'wrong-user', `replay: another user approving a used change gets a refusal, not "already done" (${code(replayU2)})`);
  const replayIssue = await approve('CS-202', p1.proposalId, 'u1');
  ok(!replayIssue.approved && !replayIssue.alreadyDone && code(replayIssue) === 'wrong-issue', `replay: the same change on another item is refused (${code(replayIssue)})`);
  const replayOwn = await approve(k1, p1.proposalId, 'u1');
  ok(replayOwn.approved && replayOwn.alreadyDone, 'replay: only the owner, on the same item, hears "already done"');

  /* ---------- 4. The weak-evidence answer is bound to what was shown ---------- */
  const kw = 'CS-301';
  const wp = await prep(kw, T);
  ok(wp.prepared && wp.checkFirst, 'a weak-evidence note asks the person to check first');
  const wrec = fake.store.get(`proposal:${wp.proposalId}`);
  ok(/^ev1:[0-9a-f]{64}$/.test(wrec.evidence || ''), `the change records the evidence it was prepared on (${wrec.evidence})`);
  // The evidence changes after it was prepared (the "fixed" comment is removed).
  const wIssue = fake.issues.find((i) => i.key === kw);
  const keep = wIssue.fields.comment.comments.slice();
  wIssue.fields.comment.comments = keep.slice(0, 1);
  const changed = await approve(kw, wp.proposalId, 'u1', { checkedInJira: true });
  ok(!changed.approved && ['evidence-changed', 'not-eligible'].includes(code(changed)) || /changed|no longer|can't/i.test(changed.error || ''), `ack binding: if the evidence changed after it was prepared, the approval is refused (${code(changed) || changed.error})`);
  wIssue.fields.comment.comments = keep;
  let gateCode = '';
  try { writes.weakGate({ verdict: 'worth-checking', allowed: true }, { evidence: 'blocker-may-be-gone|Linked work item', weak: false }, { evidenceQuality: 'Written comment only' }); } catch (e) { gateCode = e.code; }
  ok(gateCode === 'evidence-changed', `ack binding: an approval shown other evidence than Jira has now is refused (${gateCode})`);
  const wp2 = await prep(kw, T);
  const wOk = await approve(kw, wp2.proposalId, 'u1', { checkedInJira: true });
  ok(wOk.approved && wOk.checkedInJira, 'the same evidence, approved with the check answer, is accepted');
  const r2 = fake.store.get(`proposal:${wp2.proposalId}`);
  ok(r2.checkFirstAckBy === 'u1' && r2.checkFirstAckFor && r2.checkFirstAckFor.hash === r2.hash && r2.checkFirstAckFor.evidence === r2.evidence, 'the answer is stored with the user, the exact text and the exact evidence it covered');
  fake.store.set(`proposal:${wp2.proposalId}`, { ...r2, checkFirstAckFor: { ...r2.checkFirstAckFor, hash: 'tampered' } });
  const tampered = await post(kw, T, wp2.proposalId);
  ok(!tampered.posted && comments(kw).length === 2, `ack binding: an answer recorded for other text doesn't count (${code(tampered)})`);
  fake.store.set(`proposal:${wp2.proposalId}`, r2);
  wIssue.fields.comment.comments = keep.slice(0, 1);
  const late = await post(kw, T, wp2.proposalId);
  ok(!late.posted && comments(kw).length === 1, `ack binding: if the evidence changes between approval and post, nothing is posted (${code(late) || late.error})`);
  wIssue.fields.comment.comments = keep;
  ok(/can't prove|cannot prove/i.test(read('src', 'service', 'proposals.js')) && /checkedInJira/.test(read('manifest.yml')), 'the code says the answer records what the person said and cannot prove they looked; Rovo shows it on the confirm card');

  /* ---------- 5. A slow first try ---------- */
  writes._setStaleMs(50);
  // (a) Jira stores the comment at once but answers slowly. A second press after the claim goes stale finds it.
  const kS = 'CS-203';
  const ps = await prep(kS, T); await approve(kS, ps.proposalId);
  const before = fake.commentPosts || 0;
  fake.holdNextCommentMs = 400;
  const aP = post(kS, T, ps.proposalId);
  await until(() => (fake.commentPosts || 0) > before);
  await sleep(80);
  const bR = await post(kS, T, ps.proposalId);
  const aR = await aP;
  ok(aR.posted && bR.posted && bR.alreadyPosted && comments(kS).length === 2, `slow answer: the first try posts, the second press finds that comment and posts nothing (comments added: ${comments(kS).length - 1})`);
  const cR = await post(kS, T, ps.proposalId);
  ok(cR.alreadyPosted && comments(kS).length === 2 && fake.store.get(`proposal:${ps.proposalId}`).status === 'used', 'slow answer: a later press says it was already posted; the change is used');
  // (b) Worst case: Jira stores the comment only after the second press looked. The second press refuses.
  const kS2 = 'CS-204';
  const ps2 = await prep(kS2, T); await approve(kS2, ps2.proposalId);
  fake.storeLateMs = 400;
  const a2 = post(kS2, T, ps2.proposalId);
  await until(() => !fake.storeLateMs);
  await sleep(80);
  const b2 = await post(kS2, T, ps2.proposalId);
  ok(!b2.posted && code(b2) === 'unsure' && /Nothing was posted now/.test(b2.error || ''), `slow store: the second press posts nothing and says it is unsure (${code(b2)})`);
  const a2r = await a2;
  const c2 = await post(kS2, T, ps2.proposalId);
  ok(a2r.posted && c2.alreadyPosted && comments(kS2).length === 2, `slow store: the first try's comment is the only one, and a later press says so (comments added: ${comments(kS2).length - 1})`);
  writes._setStaleMs(5 * 60 * 1000);

  /* ---------- 6. Follow-up recovery adopts only its own marked task ---------- */
  const fu = async (k, who = 'u1') => { const p = await app.prepareChangeData({ issueKey: k, change: 'follow-up-task' }, as(who)); await approve(k, p.proposalId, who); return { p, run: () => app.followUpData({ issueKey: k, proposalId: p.proposalId }, as(who)) }; };
  const kF = 'CS-205';
  const f1 = await fu(kF);
  const title = fake.store.get(`proposal:${f1.p.proposalId}`).summary;
  // An unrelated task with the same title and label, made by hand, with no marker.
  fake.issues.push({ key: 'CS-990', fields: { summary: title, project: { key: 'CS' }, labels: ['second-look'], issuetype: { name: 'Task' }, status: { name: 'To Do', statusCategory: { key: 'new' } }, resolution: null, created: new Date().toISOString(), comment: { comments: [] } } });
  fake.store.set(`followup-lock:${kF}`, { at: Date.now() - 10 * 60 * 1000, title, op: 'other-op' });
  const c0 = fake.issueCreates || 0;
  const fr1 = await f1.run();
  ok(!fr1.created && code(fr1) === 'unsure' && !(fake.store.get(`followup:${kF}`) || {}).key, `follow-up: a same-title, same-label task without the marker is not adopted (${code(fr1)})`);
  const fr1b = await f1.run();
  ok(fr1b.created && fr1b.key !== 'CS-990' && (fake.issueCreates || 0) - c0 === 1, `follow-up: the next press creates its own task (${fr1b.key})`);

  // A lost create answer: the task exists in Jira, the answer never came back. Later it is adopted by its marker.
  const kG = 'CS-206';
  const g1 = await fu(kG);
  fake.loseNextCreateAnswer = true;
  const gLost = await g1.run();
  ok(!gLost.created, 'follow-up: a lost answer is reported as a failure, not as created');
  const lock = fake.store.get(`followup-lock:${kG}`);
  ok(lock && lock.op, 'follow-up: the lock stays, holding the try\'s own operation id');
  const g2 = await fu(kG);
  const gBusy = await g2.run();
  ok(!gBusy.created && /being created right now/.test(gBusy.error || ''), 'follow-up: while the lock is fresh, a new press waits');
  fake.store.set(`followup-lock:${kG}`, { ...lock, at: Date.now() - 10 * 60 * 1000 });
  const c1 = fake.issueCreates || 0;
  const gAdopt = await g2.run();
  ok(!gAdopt.created && gAdopt.key && (fake.issueCreates || 0) === c1 && gAdopt.linked, `follow-up: once stale, the marked task is adopted and linked, and no second task is made (${gAdopt.key})`);

  // Search fails: nothing is made on a guess.
  const kH = 'CS-207';
  const h1 = await fu(kH);
  fake.store.set(`followup-lock:${kH}`, { at: Date.now() - 10 * 60 * 1000, title: 'x', op: 'op-h' });
  fake.failSearchIf = 'labels = "second-look"';
  const c2b = fake.issueCreates || 0;
  const hR = await h1.run();
  fake.failSearchIf = null;
  ok(!hR.created && (fake.issueCreates || 0) === c2b && /made nothing/.test(hR.error || ''), 'follow-up: if Jira cannot be searched, nothing is made');

  // A marked task from another project, or for another old item, is not adopted.
  const kJ = 'CS-208';
  const j1 = await fu(kJ);
  const jTitle = fake.store.get(`proposal:${j1.p.proposalId}`).summary;
  fake.issues.push({ key: 'OT-1', _props: { 'second-look-followup': { source: kJ, op: 'op-j' } }, fields: { summary: jTitle, project: { key: 'OT' }, labels: ['second-look'], issuetype: { name: 'Task' }, status: { name: 'To Do', statusCategory: { key: 'new' } }, resolution: null, created: new Date().toISOString(), comment: { comments: [] } } });
  fake.issues.push({ key: 'CS-991', _props: { 'second-look-followup': { source: 'CS-209', op: 'op-j' } }, fields: { summary: jTitle, project: { key: 'CS' }, labels: ['second-look'], issuetype: { name: 'Task' }, status: { name: 'To Do', statusCategory: { key: 'new' } }, resolution: null, created: new Date().toISOString(), comment: { comments: [] } } });
  fake.store.set(`followup-lock:${kJ}`, { at: Date.now() - 10 * 60 * 1000, title: jTitle, op: 'op-j' });
  const jR = await j1.run();
  ok(!jR.created && code(jR) === 'unsure' && !(fake.store.get(`followup:${kJ}`) || {}).key, 'follow-up: a marked task in another project, or for another old item, is not adopted');

  // Another user, and an expired change.
  const kK = 'CS-209';
  const k9 = await fu(kK, 'u1');
  const otherUser = await app.followUpData({ issueKey: kK, proposalId: k9.p.proposalId }, as('u2'));
  ok(!otherUser.created && code(otherUser) === 'wrong-user', `follow-up: another user can't use the change (${code(otherUser)})`);
  const recK = fake.store.get(`proposal:${k9.p.proposalId}`);
  fake.store.set(`proposal:${k9.p.proposalId}`, { ...recK, expiresAt: Date.now() - 1000 });
  const expired = await k9.run();
  ok(!expired.created && code(expired) === 'expired', `follow-up: an expired change is refused (${code(expired)})`);

  /* ---------- 7. Team rules: two saves can't overwrite each other ---------- */
  fake.isAdmin = true;
  const cur = await call('getTurnedDownRules');
  const base = (cur && cur.updatedAt) || null;
  const both = await Promise.all([tryCall('setTurnedDownRules', { resolutions: 'Parked', labels: '', ignoreResolutions: '', baseUpdatedAt: base }), tryCall('setTurnedDownRules', { resolutions: 'Shelved', labels: '', ignoreResolutions: '', baseUpdatedAt: base })]);
  const savedOnes = both.filter((b) => b.v && b.v.ok);
  const refused = both.filter((b) => b.e && /changed|someone|again/i.test(b.e.message));
  ok(savedOnes.length === 1 && refused.length === 1, `rules: two saves from the same starting point: one is saved, the other is told the rules changed (${savedOnes.length} saved, ${refused.length} refused)`);
  const stale = await tryCall('setTurnedDownRules', { resolutions: 'Iced', labels: '', ignoreResolutions: '', baseUpdatedAt: base });
  ok(stale.e && !/Iced/.test(JSON.stringify((await call('getTurnedDownRules')))), 'rules: a save from an old copy is refused and changes nothing');
  fake.isAdmin = false;
  const nonAdmin = await tryCall('setTurnedDownRules', { resolutions: 'Iced', labels: '', ignoreResolutions: '', baseUpdatedAt: savedOnes[0].v.updatedAt });
  ok(nonAdmin.e && !/Iced/.test(JSON.stringify((await call('getTurnedDownRules')))), 'rules: a non-admin is refused on the server');
  fake.isAdmin = 'error';
  const unsureAdmin = await tryCall('setTurnedDownRules', { resolutions: 'Iced', labels: '', ignoreResolutions: '', baseUpdatedAt: savedOnes[0].v.updatedAt });
  ok(unsureAdmin.e, 'rules: if the admin check fails, the save is refused');
  fake.isAdmin = true;
  ok(/hit\.rh === rulesMod\.rulesHash\(\)/.test(idx), 'rules: a saved scan made under other rules is never shown as current');
  await call('setTurnedDownRules', { resolutions: '', labels: '', ignoreResolutions: '', baseUpdatedAt: savedOnes[0].v.updatedAt });
  fake.isAdmin = false;

  /* ---------- 8. Where a reason's name and date come from ---------- */
  fake.issues.length = 0;
  strong('PV', 1, 'Offline mode for field staff', 'Priya Nair (PM), 2025-12-20: Not doing this until PV-101 "Platform piece 1" is done.');
  strong('PV', 2, 'Bulk export of invoices');
  const scan = await call('secondLook', { projectKey: 'PV', refresh: true });
  const tx = scan.rows.find((r) => r.key === 'PV-201');
  const jr = scan.rows.find((r) => r.key === 'PV-202');
  ok(tx && tx.reasonSource === 'text' && tx.reasonBy === 'Priya Nair, PM' && tx.reasonPostedBy === 'Maya Chen', `provenance: a name written in the comment is marked as from the text, and Jira's author is kept (${tx && tx.reasonSource}, ${tx && tx.reasonPostedBy})`);
  ok(jr && jr.reasonSource === 'jira', 'provenance: a plain comment is marked as Jira\'s record');
  const ev = decisionTimeline(tx);
  ok(ev.some((e) => e.kind === 'reason' && /dated in the comment text/.test(e.text)) && ev.some((e) => e.kind === 'posted' && /posted in Jira by Maya Chen/.test(e.text)), 'provenance: the timeline shows the text date and, separately, when Jira says it was posted');
  const receipt = JSON.stringify(await app.decisionReceiptAction({ issueKey: 'PV-201' }));
  ok(/names Priya Nair, PM and the date 20 Dec 2025 in its own text/.test(receipt) && /Jira's record: posted by Maya Chen on 9 Jan 2026/.test(receipt) && /dated 20 December 2025 in its own text and names Priya Nair/.test(receipt) && !/turned down on 20 December/.test(receipt), 'provenance: the AI answer and the draft note say which is the text and which is Jira\'s record');
  const out = await app.decisionReceiptData({ issueKey: 'PV-201' });
  ok(out.reasonWhoAndWhenFrom === 'stated in the comment text' && out.reasonCommentPostedInJiraBy === 'Maya Chen', 'provenance: the data for the AI carries the same split');

  /* ---------- 9. "Likely related" shows what it matched on ---------- */
  ok(/Matched on: \$\{matchedOn\(m\)\}/.test(read('src', 'frontend', 'page.jsx')) && /Matched on/.test(read('src', 'frontend', 'common.jsx')), 'matching: each match on Check an idea shows the words it matched on');
  fake.issues.length = 0;
  strong('MX', 1, 'Offline mode for the field staff mobile app');
  strong('MX', 2, 'Dark theme for the admin console');
  const idea = await call('checkIdea', { summary: 'Offline mode for field staff', projectKey: 'MX' });
  const m1 = (idea.matches || [])[0];
  ok(m1 && m1.key === 'MX-201' && Array.isArray(m1.why) && m1.why.length > 0, `matching: a related idea comes with its reasons (${m1 && (m1.why || []).map((w) => w.label || w).join(', ')})`);
  const generic = await call('checkIdea', { summary: 'app', projectKey: 'MX' });
  ok(!(generic.matches || []).length, 'matching: one generic word matches nothing');

  /* ---------- 10. Possible duplicates at the edges ---------- */
  ok(MIN_SHARED === 2 && MIN_OVERLAP === 0.5, 'duplicates: the rule is two shared words and half of all title words');
  ok(!!titleMatch('Bulk invoice export', 'Bulk invoice download'), 'duplicates: exactly at the line (2 shared of 4 words) is suggested');
  ok(!titleMatch('Bulk invoice export tool', 'Bulk invoice download page'), 'duplicates: just under the line (2 shared of 6 words) is not');
  const many = markPossibleDuplicates([1, 2, 3, 4, 5].map((n) => ({ key: `D-${n}`, project: 'D', summary: `Shared cart web app v${n}` })).concat([{ key: 'E-1', project: 'E', summary: 'Shared cart web app v1' }]));
  ok(many[0].possibleDuplicates.length === 3 && !many[0].possibleDuplicates.some((d) => d.key === 'E-1'), 'duplicates: at most three are shown, and never from another project');
  ok(!titleMatch('Let customers pay later', 'Buy now, settle the bill next month'), 'duplicates: a paraphrase with different words is missed (a known limit, written in the docs)');

  /* ---------- 11. Health shows Forge's version number too ---------- */
  ok(/Forge deployment version/.test(read('src', 'service', 'health.js')) && /forgeVersion/.test(idx), 'health: the report shows Forge\'s deployment number beside the build number');

  /* ---------- 12. Manifest ---------- */
  const man = read('manifest.yml');
  ok(/id: ari:cloud:ecosystem::app\/3a4c46bc-382e-4283-bae3-59522d6749f2/.test(man) && !/REPLACE-WITH/.test(man), 'manifest: the real app id, no placeholder');
  const scopes = (man.match(/scopes:\n((?:\s+- .+\n)+)/) || [])[1] || '';
  ok(scopes.trim().split('\n').map((s) => s.replace(/[-\s]/g, '')).sort().join() === 'read:jirauser,read:jirawork,storage:app,write:jirawork', `manifest: the same four scopes (${scopes.replace(/\s+/g, ' ').trim()})`);
  ok(!/scheduledTrigger|app\.rovo|llm/i.test(man), 'manifest: no scheduled jobs, no app.rovo, no LLM');

  console.log(fails ? `v30: ${fails} FAILED of ${count}` : `v30: all passed (${count} checks)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
