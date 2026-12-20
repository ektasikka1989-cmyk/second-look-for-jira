'use strict';
// v31: the points from the independent audit of v30, each checked by what actually happens in (fake) Jira:
// counts of work items, comments and links, the exact links left, properties, approval records and replays.
// What a fake Jira can't prove is listed at the end of the run.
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
const api = require('@forge/api');
const jira = require('../src/service/jira');
const followup = require('../src/service/followup');
const proposals = require('../src/service/proposals');
const teamrules = require('../src/service/teamrules');
const sampleload = require('../src/service/sampleload');
const { loadGraveyardBatch, loader: graveLoader } = require('../src/service/graveyard');
const { loadDemoBatch } = require('../src/service/demo');
const { evidenceFingerprint, evidenceFacts, followUpPayload, payloadFingerprint } = require('../src/engine/fingerprint');

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const call = (name, payload = {}, who = 'u1') => defs[name]({ payload, context: { accountId: who } });
const tryCall = (...a) => call(...a).then((v) => ({ v }), (e) => ({ e }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const who = () => api.asUser();

const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const st = { done: { name: 'Done', statusCategory: { key: 'done' } }, wont: { name: "Won't do", statusCategory: { key: 'done' } }, todo: { name: 'To Do', statusCategory: { key: 'new' } } };
const blocksLink = (id, other, dir) => ({ id, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, [dir]: { key: other } });
const issue = (k) => fake.issues.find((i) => i.key === k);
const comments = (k) => issue(k).fields.comment.comments;
const as = (w) => ({ principal: { accountId: w } });
const code = (r) => (r && r.approvalError) || '';

/** A turned-down idea whose linked blocker is now done (strong evidence). The reason names no key, so the link is the only source. */
function strongIdea(project, n) {
  const b = `${project}-${100 + n}`;
  const k = `${project}-${200 + n}`;
  fake.issues.push({ key: b, fields: { summary: `Platform piece ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.done, resolution: { name: 'Done' }, resolutiondate: '2026-11-01T10:00:00.000Z', created: '2026-02-01T10:00:00.000Z', updated: '2026-11-01T10:00:00.000Z', issuelinks: [blocksLink(`L${b}`, k, 'outwardIssue')], comment: { comments: [] } } });
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: `Idea ${project} ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', created: '2025-12-01T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [blocksLink(`L${k}`, b, 'inwardIssue')], comment: { comments: [{ id: `r${k}`, author: { displayName: 'Maya Chen', accountId: 'm1' }, created: '2026-01-09T10:00:00.000Z', body: doc('Not doing this until the platform piece it is blocked by is finished.') }] } } });
  return { idea: k, blocker: b };
}
/** A turned-down idea with only a later comment as evidence (weak: Worth checking). */
function weakIdea(project, n) {
  const k = `${project}-${300 + n}`;
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: `Weak idea ${project} ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', created: '2025-12-01T10:00:00.000Z', updated: '2026-06-01T10:00:00.000Z', issuelinks: [], comment: { comments: [
    { id: `r${k}`, author: { displayName: 'Arjun Rao', accountId: 'm2' }, created: '2026-01-09T10:00:00.000Z', body: doc('Rejected because the export times out on large accounts and nobody owns the fix.') },
    { id: `w${k}`, author: { displayName: 'Arjun Rao', accountId: 'm2' }, created: '2026-06-01T10:00:00.000Z', body: doc('Good news: the export timeout was fixed in the May release.') },
  ] } } });
  return k;
}
const doneIssue = (key, project, summary, resolution = 'Done', when = '2026-11-01T10:00:00.000Z') => fake.issues.push({ key, fields: { summary, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.done, resolution: { name: resolution }, resolutiondate: when, created: '2026-02-01T10:00:00.000Z', updated: when, issuelinks: [], comment: { comments: [] } } });
const relink = (idea, from, to) => { // move the idea's blocker link from one item to another
  issue(idea).fields.issuelinks = issue(idea).fields.issuelinks.filter((l) => !(l.inwardIssue && l.inwardIssue.key === from)).concat([blocksLink(`L${idea}-${to}`, to, 'inwardIssue')]);
  issue(from).fields.issuelinks = (issue(from).fields.issuelinks || []).filter((l) => !(l.outwardIssue && l.outwardIssue.key === idea));
  (issue(to).fields.issuelinks = issue(to).fields.issuelinks || []).push(blocksLink(`L${to}-${idea}`, idea, 'outwardIssue'));
};

const T = 'Taking a second look at this: the platform piece is finished now.';
const T2 = 'Taking a second look at this: a different note entirely, never approved.';
const prep = (k, text, w = 'u1') => app.prepareChangeData({ issueKey: k, change: 'note', text }, as(w));
const approve = (k, id, w = 'u1', extra = {}) => app.approveChangeData({ issueKey: k, proposalId: id, ...extra }, as(w));
const post = (k, text, id, w = 'u1') => app.postNoteData({ issueKey: k, text, proposalId: id }, as(w));
const prepTask = (k, w = 'u1') => app.prepareChangeData({ issueKey: k, change: 'follow-up-task' }, as(w));
const makeTask = (k, id, w = 'u1') => app.followUpData({ issueKey: k, proposalId: id }, as(w));
const creates = () => fake.issueCreates || 0;
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

(async () => {
  /* ================= P0-1: the approval is bound to the exact evidence ================= */
  {
    // (a) The blocker changes but the evidence quality stays "Jira link to a finished fix": its resolution goes from Done to Fixed.
    const a = strongIdea('EV', 1);
    const p = await prep(a.idea, T);
    await approve(a.idea, p.proposalId);
    issue(a.blocker).fields.resolution = { name: 'Fixed' };
    const r = await post(a.idea, T, p.proposalId);
    ok(!r.posted && code(r) === 'evidence-changed' && comments(a.idea).length === 1, `evidence: the blocker's resolution changes (Done to Fixed), same quality: refused, no comment (${code(r)})`);

    // (b) The same blocker, its resolution date changes.
    const b = strongIdea('EV', 2);
    const pb = await prep(b.idea, T);
    await approve(b.idea, pb.proposalId);
    issue(b.blocker).fields.resolutiondate = '2026-11-20T10:00:00.000Z';
    const rb = await post(b.idea, T, pb.proposalId);
    ok(!rb.posted && code(rb) === 'evidence-changed' && comments(b.idea).length === 1, `evidence: same blocker, its resolution date changes: refused, no comment (${code(rb)})`);

    // (c) Same verdict and same quality, but from a different source item.
    const c = strongIdea('EV', 3);
    doneIssue('EV-150', 'EV', 'Platform piece 3');
    const pc = await prep(c.idea, T);
    await approve(c.idea, pc.proposalId);
    relink(c.idea, c.blocker, 'EV-150');
    const rc = await post(c.idea, T, pc.proposalId);
    ok(!rc.posted && code(rc) === 'evidence-changed' && comments(c.idea).length === 1, `evidence: same verdict and quality from a different source item: refused, no comment (${code(rc)})`);

    // (d) Comment evidence: same verdict, the comment that is the evidence is a different comment (new id, same words).
    const w = weakIdea('EV', 1);
    const pw = await prep(w, T);
    const aw = await approve(w, pw.proposalId, 'u1', { checkedInJira: true });
    const recW = fake.store.get(`proposal:${pw.proposalId}`);
    ok(aw.approved && recW.checkFirstAckFor && recW.checkFirstAckFor.evidence === recW.evidence && /^ev1:/.test(recW.evidence), 'evidence: the "I checked this in Jira" answer is bound to the full evidence fingerprint');
    const later = comments(w).find((x) => x.id === `w${w}`);
    later.id = `w2${w}`;
    const rw = await post(w, T, pw.proposalId);
    ok(!rw.posted && code(rw) === 'evidence-changed' && comments(w).length === 2, `evidence: the comment id changes, same verdict and words: refused, no comment, and the earlier check answer doesn't carry over (${code(rw)})`);

    // (e) Changed between prepare and approve: no approval is recorded.
    const e = strongIdea('EV', 4);
    const pe = await prep(e.idea, T);
    issue(e.blocker).fields.resolutiondate = '2026-11-21T10:00:00.000Z';
    const ae = await approve(e.idea, pe.proposalId);
    ok(!ae.approved && code(ae) === 'evidence-changed' && !fake.store.get(`proposal:${pe.proposalId}`).confirmedAt, `evidence: a change between prepare and approve: no approval is recorded (${code(ae)})`);

    // (f) Unchanged evidence: approved and posted exactly once.
    const f = strongIdea('EV', 5);
    const pf = await prep(f.idea, T);
    await approve(f.idea, pf.proposalId);
    const rf = await post(f.idea, T, pf.proposalId);
    ok(rf.posted && !rf.alreadyPosted && comments(f.idea).length === 2, 'evidence: unchanged evidence: approved and posted once');

    // Irrelevant metadata is not fingerprinted: the idea's own "updated" time and the blocker's display summary-free fields.
    const row = { state: 'may-be-gone', evidenceQuality: 'Jira link to a finished fix', reason: 'x', reasonCommentId: 'c1', evidence: { kind: 'link', key: 'A-1', resolved: '2026-01-01', resolution: 'Done', sentence: 's', resolvedOn: '1 Jan 2026' }, updated: '2026-01-01', steps: ['a'] };
    const fp = evidenceFingerprint(row);
    ok(evidenceFingerprint({ ...row, updated: '2027-01-01', steps: ['b'], evidence: { ...row.evidence, resolvedOn: '2 Jan 2026' } }) === fp, 'evidence: display-only details (updated time, scan steps, a date formatted for a time zone) do not change the fingerprint');
    const fields = ['kind', 'key', 'commentId', 'resolved', 'resolution', 'sentence', 'phrase', 'condition'];
    ok(fields.every((f2) => evidenceFingerprint({ ...row, evidence: { ...row.evidence, [f2]: 'changed' } }) !== fp)
      && evidenceFingerprint({ ...row, state: 'worth-checking' }) !== fp && evidenceFingerprint({ ...row, evidenceQuality: 'q' }) !== fp
      && evidenceFingerprint({ ...row, reasonCommentId: 'c2' }) !== fp && evidenceFingerprint({ ...row, reason: 'y' }) !== fp, 'evidence: each fact (verdict, quality, kind, source item, comment id, resolution and its date, sentence, phrase, condition, reason comment and text) changes the fingerprint');
    ok(Object.keys(evidenceFacts(row)).length === 12, 'evidence: the fingerprint covers exactly 12 named facts');
  }

  /* ================= P0-2: the follow-up approval covers the whole task ================= */
  {
    const k = (n) => strongIdea('FU', n);
    const setup = async (n) => { const x = k(n); const p = await prepTask(x.idea); const a = await approve(x.idea, p.proposalId); return { ...x, p, a }; };
    // Unchanged: created once, exactly as previewed.
    const u = await setup(1);
    const c0 = creates();
    const ru = await makeTask(u.idea, u.p.proposalId);
    const made = issue(ru.key);
    const pv = u.p.preview;
    const desc = made && made.fields.description.content.map((pp) => pp.content[0].text);
    const rel = (made && made.fields.issuelinks || []).filter((l) => l.type.name === 'Relates' && ((l.outwardIssue && l.outwardIssue.key === u.idea) || (l.inwardIssue && l.inwardIssue.key === u.idea)));
    ok(ru.created && creates() - c0 === 1 && made.fields.project.key === pv.project && made.fields.issuetype.id === '2' && pv.issueType === 'Task' && made.fields.summary === pv.title && JSON.stringify(desc) === JSON.stringify(pv.description) && JSON.stringify(made.fields.labels) === '["second-look"]' && rel.length === 1, 'follow-up: unchanged preview: one task, and its project, work type, title, description, label and Relates link are exactly the preview');
    ok(/^pl1:[0-9a-f]{64}$/.test(u.p.preview.payloadHash) && fake.store.get(`proposal:${u.p.proposalId}`).hash === u.p.preview.payloadHash, 'follow-up: the approval stores the preview\'s payload fingerprint');

    // Each change after approval: refused, no task created.
    const refusedAfter = async (n, label, change) => {
      const s = await setup(n);
      const before = creates();
      change(s);
      const r = await makeTask(s.idea, s.p.proposalId);
      const noTask = creates() === before;
      ok(!r.created && !r.key && noTask && ['preview-changed', 'evidence-changed'].includes(code(r)), `follow-up: ${label} after approval: nothing created (${code(r)})`);
      return s;
    };
    await refusedAfter(2, 'the description changes (it was closed as Declined, not Won\'t Do)', (s) => { issue(s.idea).fields.resolution = { name: 'Declined' }; });
    await refusedAfter(3, 'the work type changes (the project no longer offers Task)', () => { fake.issueTypes = [{ id: '7', name: 'Story', subtask: false }]; });
    fake.issueTypes = null;
    await refusedAfter(4, 'the work type id changes (same name, new id)', () => { fake.issueTypes = [{ id: '9', name: 'Task', subtask: false }]; });
    fake.issueTypes = null;
    await refusedAfter(5, 'the project changes (the item moved)', (s) => { issue(s.idea).fields.project = { key: 'FX' }; });
    await refusedAfter(6, 'the title changes (the item was renamed)', (s) => { issue(s.idea).fields.summary = 'Idea renamed'; });
    await refusedAfter(7, 'the evidence-derived wording changes (the blocker was renamed)', (s) => { issue(s.blocker).fields.summary = 'Platform piece renamed'; });
    // Link target and link type can't change through Jira data (always the old item, always Relates), so the
    // approved fingerprint is swapped for one with a different link, which is what a tampered or stale approval is.
    for (const [n, label, patch] of [[8, 'link target', { link: { type: 'Relates', to: 'FU-999' } }], [9, 'link type', { link: { type: 'Blocks', to: null } }]]) {
      const s = await setup(n);
      const rec = fake.store.get(`proposal:${s.p.proposalId}`);
      const cur = await followup.currentPayload(who(), s.idea);
      const other = payloadFingerprint({ ...cur.payload, ...patch, link: { ...cur.payload.link, ...patch.link, to: patch.link.to || cur.payload.link.to } });
      fake.store.set(`proposal:${s.p.proposalId}`, { ...rec, hash: other });
      const before = creates();
      const r = await makeTask(s.idea, s.p.proposalId);
      ok(!r.created && creates() === before && code(r) === 'preview-changed', `follow-up: an approval for a different ${label}: nothing created (${code(r)})`);
    }
    const base = followUpPayload({ projectKey: 'P', issueType: { id: '2', name: 'Task' }, title: 't', descriptionLines: ['a'], sourceKey: 'P-1' });
    const fp = payloadFingerprint(base);
    const variants = [{ project: 'Q' }, { issueType: { id: '3', name: 'Task' } }, { issueType: { id: '2', name: 'Story' } }, { summary: 'u' }, { description: ['b'] }, { labels: ['x'] }, { source: 'P-2' }, { link: { type: 'Relates', to: 'P-2' } }, { link: { type: 'Blocks', to: 'P-1' } }];
    ok(variants.every((v) => payloadFingerprint({ ...base, ...v }) !== fp) && payloadFingerprint(followUpPayload({ projectKey: 'P', issueType: { id: '2', name: 'Task' }, title: 't', descriptionLines: ['a'], sourceKey: 'P-1' })) === fp, 'follow-up: every field of the task (project, work type id and name, title, description, label, source, link target, link type) is in the fingerprint, and the same task gives the same fingerprint');
    // The page path sends the preview fingerprint back; a different one is refused before anything happens.
    const pg = strongIdea('FU', 10);
    const pp = await call('followUpPreview', { key: pg.idea });
    const before = creates();
    const bad = await tryCall('followUp', { key: pg.idea, proposalId: pp.proposalId, payloadHash: `pl1:${'0'.repeat(64)}` });
    ok(bad.e && bad.e.code === 'changed' && creates() === before, `follow-up (page): a press carrying another preview's fingerprint is refused (${bad.e && bad.e.code})`);
    const good = await call('followUp', { key: pg.idea, proposalId: pp.proposalId, payloadHash: pp.payloadHash });
    ok(good.created && creates() === before + 1, 'follow-up (page): the press carrying the shown preview creates it once');
  }

  /* ================= P0-3: a used approval sent with different text ================= */
  {
    const a = strongIdea('RP', 1);
    const p = await prep(a.idea, T);
    await approve(a.idea, p.proposalId);
    const first = await post(a.idea, T, p.proposalId);
    const replay = await post(a.idea, T, p.proposalId);
    ok(first.posted && replay.posted && replay.alreadyPosted && comments(a.idea).length === 2, 'replay: note A posted, then A again answers "already posted", one comment');
    const changed = await post(a.idea, T2, p.proposalId);
    ok(!changed.posted && !changed.alreadyPosted && code(changed) === 'changed' && comments(a.idea).length === 2 && !comments(a.idea).some((c) => JSON.stringify(c.body).includes('different note')), `replay: the same approval with note B is refused, no second comment, and B is never called posted (${code(changed)})`);
    const pageB = await tryCall('postReconsider', { key: a.idea, text: T2, proposalId: p.proposalId });
    ok(pageB.e && pageB.e.code === 'changed' && comments(a.idea).length === 2, 'replay (page): the same, through the Post button');
    const apB = await approve(a.idea, p.proposalId);
    ok(apB.alreadyDone && fake.store.get(`proposal:${p.proposalId}`).result, 'replay: approving a used approval again says it was already done and writes nothing');
    // An unused approval sent with different text.
    const b = strongIdea('RP', 2);
    const pb = await prep(b.idea, T);
    await approve(b.idea, pb.proposalId);
    const rb = await post(b.idea, T2, pb.proposalId);
    const rec = fake.store.get(`proposal:${pb.proposalId}`);
    ok(!rb.posted && code(rb) === 'changed' && comments(b.idea).length === 1 && rec.status === 'open' && !rec.result && !fake.store.has(`proposal-claim:${pb.proposalId}`), 'replay: an unused approval with changed text is refused before it is claimed; it stays unused');
    const rb2 = await post(b.idea, T, pb.proposalId);
    ok(rb2.posted && comments(b.idea).length === 2, 'replay: the approved text still posts once afterwards');
  }

  /* ================= P0-4: the sample loader deletes only its own wrong-way Blocks link ================= */
  {
    const mk = (k) => fake.issues.push({ key: k, fields: { summary: k, project: { key: 'LK' }, labels: [], issuetype: { name: 'Task' }, status: st.todo, resolution: null, created: '2026-01-01T00:00:00.000Z', issuelinks: [], comment: { comments: [] } } });
    const linksBetween = (x, y) => (issue(y).fields.issuelinks || []).filter((l) => (l.inwardIssue && l.inwardIssue.key === x) || (l.outwardIssue && l.outwardIssue.key === x));
    const addLink = (id, typeName, a, b) => { const t = { name: typeName, inward: typeName, outward: typeName }; issue(a).fields.issuelinks.push({ id, type: t, outwardIssue: { key: b } }); issue(b).fields.issuelinks.push({ id, type: t, inwardIssue: { key: a } }); };
    const right = (x, y) => linksBetween(x, y).filter((l) => l.type.name === 'Blocks' && l.inwardIssue && l.inwardIssue.key === x).length;
    // 1. A wrong-way link: exactly that one is deleted.
    mk('LK-1'); mk('LK-2');
    fake.linkDeletes = [];
    fake.flipNextLink = 2; // this Jira reads the request the other way round, so the corrected request lands right
    const r1 = await sampleload.ensureBlocks(who(), 'LK-1', 'LK-2');
    ok(r1.linked && r1.deleted.length === 1 && fake.linkDeletes.length === 1 && fake.linkDeletes[0] === r1.deleted[0] && right('LK-1', 'LK-2') === 1 && linksBetween('LK-1', 'LK-2').length === 1, 'sample links: the one wrong-way Blocks link the loader made is the only link deleted; one correct link is left');
    // 2. A Relates link that was already there stays.
    mk('LK-3'); mk('LK-4');
    addLink('pre-rel', 'Relates', 'LK-4', 'LK-3');
    fake.linkDeletes = [];
    fake.flipNextLink = 2;
    const r2 = await sampleload.ensureBlocks(who(), 'LK-3', 'LK-4');
    ok(r2.linked && !fake.linkDeletes.includes('pre-rel') && linksBetween('LK-3', 'LK-4').some((l) => l.id === 'pre-rel') && fake.linkDeletes.length === 1, 'sample links: an existing Relates link between the same two items is kept');
    // 3. A "Depends" link stays.
    mk('LK-5'); mk('LK-6');
    addLink('pre-dep', 'Depends', 'LK-6', 'LK-5');
    fake.linkDeletes = [];
    fake.flipNextLink = 2;
    const r3 = await sampleload.ensureBlocks(who(), 'LK-5', 'LK-6');
    ok(r3.linked && !fake.linkDeletes.includes('pre-dep') && linksBetween('LK-5', 'LK-6').some((l) => l.id === 'pre-dep'), 'sample links: an existing Depends link is kept');
    // 4. A correct Blocks link already there: nothing is added, nothing deleted.
    mk('LK-7'); mk('LK-8');
    addLink('pre-ok', 'Blocks', 'LK-7', 'LK-8');
    fake.linkDeletes = [];
    const posts4 = fake.linkPosts || 0;
    const r4 = await sampleload.ensureBlocks(who(), 'LK-7', 'LK-8');
    ok(r4.linked && r4.existed && (fake.linkPosts || 0) === posts4 && fake.linkDeletes.length === 0 && linksBetween('LK-7', 'LK-8').length === 1, 'sample links: a correct Blocks link already there: no new link, no delete');
    // 5. Several links between the same pair, including an older wrong-way Blocks link someone else made.
    mk('LK-9'); mk('LK-10');
    addLink('old-wrong', 'Blocks', 'LK-10', 'LK-9');
    addLink('old-rel', 'Relates', 'LK-9', 'LK-10');
    fake.linkDeletes = [];
    fake.flipNextLink = true; // Jira would make the same wrong-way link, which already exists, so nothing new appears
    const r5 = await sampleload.ensureBlocks(who(), 'LK-9', 'LK-10');
    fake.flipNextLink = false;
    ok(!r5.linked && fake.linkDeletes.length === 0 && ['old-wrong', 'old-rel'].every((id) => linksBetween('LK-9', 'LK-10').some((l) => l.id === id)) && /left every link as it is/.test(r5.note), 'sample links: when the new link can\'t be told apart from older ones, nothing is deleted and it is reported');
    // 5b. Older Relates and Depends links plus a fresh wrong-way link: only the fresh one goes.
    mk('LK-11'); mk('LK-12');
    addLink('b-rel', 'Relates', 'LK-11', 'LK-12');
    addLink('b-dep', 'Depends', 'LK-12', 'LK-11');
    fake.linkDeletes = [];
    fake.flipNextLink = 2;
    const r6 = await sampleload.ensureBlocks(who(), 'LK-11', 'LK-12');
    ok(r6.linked && fake.linkDeletes.length === 1 && !['b-rel', 'b-dep'].includes(fake.linkDeletes[0]) && ['b-rel', 'b-dep'].every((id) => linksBetween('LK-11', 'LK-12').some((l) => l.id === id)) && right('LK-11', 'LK-12') === 1, 'sample links: with several links between the pair, only the fresh wrong-way Blocks link is deleted');
    const src = read('src', 'service', 'sampleload.js');
    ok(!/issuelinks[^\n]*find\(\(l\) => l\.outwardIssue && l\.outwardIssue\.key === block/.test(src + read('src', 'service', 'demo.js') + read('src', 'service', 'graveyard.js')), 'sample links: the old "any link pointing at the blocker" delete is gone from both loaders');
  }

  /* ================= P0-5: sample data needs the person's confirmation and a safe project ================= */
  // (v32) The confirmation is now a one-time record the server issues (sampleTarget) for the trusted person, the
  // project and the loader; the first batch brings its id, later batches bring the server's run id. Each check
  // below keeps its v31 meaning, moved to that model.
  const proj = (k, n = 0) => { for (let i = 1; i <= n; i++) fake.issues.push({ key: `${k}-${900 + i}`, fields: { summary: `Real work ${i}`, project: { key: k }, labels: [], issuetype: { name: 'Task' }, status: st.todo, resolution: null, created: '2026-01-01T00:00:00.000Z', issuelinks: [], comment: { comments: [{ id: `real-${k}-${i}`, author: { accountId: 'x' }, created: '2026-01-01T00:00:00.000Z', body: doc('real comment') }] } } }); };
  const inProject = (k) => fake.issues.filter((i) => i.fields.project && i.fields.project.key === k);
  const sampleIn = (k) => inProject(k).filter((i) => (i.fields.labels || []).includes('second-look-demo'));
  const confirmFor = async (k, o = {}, u = 'u1') => (await call('sampleTarget', { projectKey: k, ...o }, u)).confirmId;
  const fakeId = () => require('crypto').randomBytes(16).toString('hex');
  /** The whole load: the first batch with a fresh confirmation, then the server's run id. Returns null when finished. */
  const runAll = async (k, o = {}, u = 'u1') => {
    const confirmId = o.confirmId || (await confirmFor(k, o, u));
    let r = await call('loadGraveyard', { projectKey: k, start: 0, confirmId }, u);
    for (let i = 0; i < 40 && r.next !== null; i++) r = await call('loadGraveyard', { projectKey: k, start: r.next, runId: r.runId }, u);
    return r.next;
  };
  /** Carries an existing run on from `start`, as its owner. */
  const runOn = async (k, start, runId, u = 'u1') => { let r = { next: start, runId }; for (let i = 0; i < 40 && r.next !== null; i++) r = await call('loadGraveyard', { projectKey: k, start: r.next, runId: r.runId }, u); return r.next; };
  const headOf = (k) => fake.store.get(`sample-run:${k}`);
  {
    proj('SA');
    const facts = await call('sampleTarget', { projectKey: 'SA' });
    ok(facts.project === 'SA' && facts.otherItems === 0 && facts.adds.items === 41 && facts.adds.comments > 0 && facts.adds.links > 0 && inProject('SA').length === 0, `sample safety: the read-only check shows what will be added (${facts.adds.items} items, ${facts.adds.comments} comments, ${facts.adds.links} links) and creates nothing`);
    ok(/^[0-9a-f]{32}$/.test(facts.confirmId || '') && !headOf('SA'), 'sample safety (v32): the check hands back only an opaque confirmation id; no run exists yet');
    const c0 = creates();
    const noConfirm = await tryCall('loadGraveyard', { projectKey: 'SA', start: 0 });
    const otherProject = await tryCall('loadGraveyard', { projectKey: 'SA', start: 0, confirmId: await confirmFor('SB0') });
    const notSample = await tryCall('loadGraveyard', { projectKey: 'SA', start: 0, confirmId: fakeId() });
    const oldShape = await tryCall('loadGraveyard', { projectKey: 'SA', start: 0, confirm: { sample: true, project: 'SA' } });
    ok([noConfirm, otherProject, notSample, oldShape].every((x) => x.e && x.e.code === 'confirm') && creates() === c0, 'sample safety: without the confirmation the server issued for this exact project, nothing is created (none, another project\'s, a made-up one, or the old client-side flag)');
    proj('SN', 3);
    const otherBefore = JSON.stringify(inProject('SN'));
    const plain = await call('sampleTarget', { projectKey: 'SN' });
    const refusedNonEmpty = await tryCall('loadGraveyard', { projectKey: 'SN', start: 0, confirmId: plain.confirmId });
    const id3 = await confirmFor('SN', { includeExisting: true });
    proj('SN', 4); // a fourth work item appears after the person confirmed three (SN-901..903 are re-added copies; drop them)
    for (let i = 1; i <= 3; i++) { const at = fake.issues.map((x) => x.key).lastIndexOf(`SN-90${i}`); fake.issues.splice(at, 1); }
    const wrongCount = await tryCall('loadGraveyard', { projectKey: 'SN', start: 0, confirmId: id3 });
    fake.issues.splice(fake.issues.findIndex((x) => x.key === 'SN-904'), 1);
    ok(plain.needsExistingConfirm && plain.confirmId === null && refusedNonEmpty.e && refusedNonEmpty.e.code === 'confirm' && wrongCount.e && wrongCount.e.code === 'confirm-stale' && creates() === c0 && !headOf('SN'), 'sample safety: a project with its own work is refused, also when the count confirmed is not what the server sees');
    await runAll('SN', { includeExisting: true });
    ok(sampleIn('SN').length === 41 && JSON.stringify(inProject('SN').filter((i) => !(i.fields.labels || []).includes('second-look-demo'))) === otherBefore, 'sample safety: with the deliberate confirmation for the exact count, it loads, and the 3 existing work items are untouched (fields, comments, links)');
    ok(sampleIn('SN').every((i) => i._props && i._props['second-look-sample'] && i._props['second-look-sample'].project === 'SN'), 'sample safety: every sample work item carries the label and its own property');
    fake.failSearchIf = 'project = "SC"';
    const unreadable = await tryCall('sampleTarget', { projectKey: 'SC' });
    fake.failSearchIf = null;
    const idSC = await confirmFor('SC');
    fake.failSearchIf = 'project = "SC"';
    const unreadable2 = await tryCall('loadGraveyard', { projectKey: 'SC', start: 0, confirmId: idSC });
    fake.failSearchIf = null;
    ok(unreadable.e && unreadable.e.code === 'project-unreadable' && unreadable2.e && unreadable2.e.code === 'project-unreadable' && inProject('SC').length === 0, 'sample safety: a project that can\'t be checked is refused, nothing created');
    proj('SD');
    const first = await call('loadGraveyard', { projectKey: 'SD', start: 0, confirmId: await confirmFor('SD') });
    const contNoRun = await tryCall('loadGraveyard', { projectKey: 'SD', start: 4 });
    const contOther = await tryCall('loadGraveyard', { projectKey: 'SD', start: 4, runId: first.runId }, 'u2');
    ok(contNoRun.e && contNoRun.e.code === 'no-run-id' && contOther.e && contOther.e.code === 'not-owner' && sampleIn('SD').length === 4, 'sample safety: a later batch without the run, or from another person, is refused too');
    ok(defs.loadDemo === undefined, 'sample safety: the unused loadDemo resolver is gone; the page has one sample loader');
  }

  /* ================= P1-6 / P1-7: one run per project, safe to retry ================= */
  {
    // Two initial loads at once, each with its own confirmation.
    proj('CA');
    const [ia, ib] = [await confirmFor('CA'), await confirmFor('CA')];
    const both = await Promise.all([ia, ib].map((id) => runAll('CA', { confirmId: id }).then(() => 'finished', (e) => e.code)));
    ok(both.filter((x) => x === 'finished').length === 1 && both.some((x) => ['busy', 'confirm-stale'].includes(x)) && sampleIn('CA').length === 41 && new Set(sampleIn('CA').map((i) => i.fields.summary)).size === 41, `concurrency: two initial loads at once: one finishes, one is refused (${both.join(', ')}), 41 items, no copies`);
    // The same first batch (one confirmation) twice at once.
    proj('CB');
    const idCB = await confirmFor('CB');
    const twin = await Promise.all([0, 1].map(() => call('loadGraveyard', { projectKey: 'CB', start: 0, confirmId: idCB }).then((r) => r, (e) => ({ err: e.code }))));
    ok(twin.filter((r) => r.err === 'confirm-used' || r.err === 'busy').length === 1 && sampleIn('CB').length === 4, `concurrency: the same run's first batch twice at once: one runs, the other is refused, 4 items (${twin.map((r) => r.err || 'ran').join(', ')})`);
    const runCB = twin.find((r) => !r.err).runId;
    // Same run, same continuation batch twice at once.
    const twin2 = await Promise.all([0, 1].map(() => call('loadGraveyard', { projectKey: 'CB', start: 4, runId: runCB }).then((r) => r, (e) => ({ err: e.code }))));
    ok(twin2.filter((r) => r.err === 'busy').length === 1 && sampleIn('CB').length === 8, `concurrency: the same continuation batch twice at once: one runs, 8 items (${twin2.map((r) => r.err || 'ran').join(', ')})`);
    // The same batch again, one after the other: the recorded answer, nothing new.
    const c1 = creates();
    const again = await call('loadGraveyard', { projectKey: 'CB', start: 4, runId: runCB });
    ok(again.replayed && again.next === 8 && creates() === c1 && sampleIn('CB').length === 8, 'concurrency: the same batch again returns its recorded answer and creates nothing');
    // Another person, or a made-up run id, asking for a continuation batch.
    const intruder = await tryCall('loadGraveyard', { projectKey: 'CB', start: 8, runId: runCB }, 'u2');
    const wrongRun = await tryCall('loadGraveyard', { projectKey: 'CB', start: 8, runId: 'cb-other' });
    const skipAhead = await tryCall('loadGraveyard', { projectKey: 'CB', start: 16, runId: runCB });
    ok(intruder.e && intruder.e.code === 'not-owner' && wrongRun.e && wrongRun.e.code === 'bad-run' && skipAhead.e && skipAhead.e.code === 'bad-start' && sampleIn('CB').length === 8, 'concurrency: another run can\'t continue this run, and no run can skip past its recorded progress');
    // Another person asking for the first batch while this run is alive.
    const otherFacts = await call('sampleTarget', { projectKey: 'CB' }, 'u2');
    const otherInitial = await tryCall('loadGraveyard', { projectKey: 'CB', start: 0, confirmId: otherFacts.confirmId }, 'u2');
    const otherForged = await tryCall('loadGraveyard', { projectKey: 'CB', start: 0, confirmId: idCB }, 'u2');
    ok(otherFacts.blocked === 'other-run' && !otherFacts.confirmId && otherInitial.e && otherInitial.e.code === 'confirm' && otherForged.e && otherForged.e.code === 'confirm' && sampleIn('CB').length === 8, 'concurrency: a different run\'s first batch is refused while this run is alive');
    // This run's worker stops part way (no progress for longer than the lock time); exactly one new worker takes over and finishes without copies.
    const gen = sampleload.currentGen ? await sampleload.currentGen('CB') : 1;
    const stK = sampleload.stateKey('CB', gen);
    fake.store.set(stK, { ...fake.store.get(stK), status: 'running', at: Date.now() - 10 * 60 * 1000 });
    const stranger = await tryCall('loadGraveyard', { projectKey: 'CB', start: 8, runId: runCB }, 'u2');
    const [t1, t2] = await Promise.all([0, 1].map(() => runOn('CB', 8, runCB).then(() => 'finished', (e) => e.code)));
    ok(stranger.e && stranger.e.code === 'not-owner' && [t1, t2].filter((x) => x === 'finished').length === 1 && sampleIn('CB').length === 41 && new Set(sampleIn('CB').map((i) => i.fields.summary)).size === 41, `concurrency: a stopped run is taken over by exactly one new run, which finishes with 41 items and no copies (${t1}, ${t2})`);
    // A second attempt after completion.
    const c2 = creates();
    const doneFacts = await call('sampleTarget', { projectKey: 'CB' });
    const after = await tryCall('loadGraveyard', { projectKey: 'CB', start: 0, confirmId: fakeId() });
    ok(doneFacts.blocked === 'already-loaded' && after.e && after.e.code === 'already-loaded' && creates() === c2, 'concurrency: after the load finished, a new load is refused and creates nothing');
    // Two different projects at once.
    proj('CC'); proj('CD');
    const two = await Promise.all([runAll('CC'), runAll('CD')]);
    ok(two.every((x) => x === null) && sampleIn('CC').length === 41 && sampleIn('CD').length === 41, 'concurrency: two different projects load at the same time, 41 each');

    // A lost create answer: the retry finds the item by its property and makes no copy.
    proj('CE');
    const ce = (await call('loadGraveyard', { projectKey: 'CE', start: 0, confirmId: await confirmFor('CE') })).runId;
    fake.loseNextCreateAnswer = true;
    const lost = await tryCall('loadGraveyard', { projectKey: 'CE', start: 4, runId: ce });
    const n1 = sampleIn('CE').length;
    const retry = await call('loadGraveyard', { projectKey: 'CE', start: 4, runId: ce });
    ok(lost.e && n1 === 5 && retry.adopted === 1 && sampleIn('CE').length === 8 && new Set(sampleIn('CE').map((i) => i.fields.summary)).size === 8, `retry: a lost create answer: the retry adopts the item it made (adopted ${retry.adopted}) and makes no copy`);
    // Delayed search: the item isn't searchable yet, so nothing is created until it shows up.
    fake.loseNextCreateAnswer = true;
    const lost2 = await tryCall('loadGraveyard', { projectKey: 'CE', start: 8, runId: ce });
    fake.searchLagMs = 60 * 60 * 1000;
    const c3 = creates();
    const early = await tryCall('loadGraveyard', { projectKey: 'CE', start: 8, runId: ce });
    ok(lost2.e && early.e && early.e.code === 'unsure' && creates() === c3 && sampleIn('CE').length === 9, `retry: while search hasn't caught up, nothing new is created (${early.e && early.e.code})`);
    fake.searchLagMs = 0;
    const later = await call('loadGraveyard', { projectKey: 'CE', start: 8, runId: ce });
    ok(later.adopted === 1 && sampleIn('CE').length === 12 && new Set(sampleIn('CE').map((i) => i.fields.summary)).size === 12, 'retry: once search shows it, it is adopted, no copy');
    // Interrupted part way (a comment fails), then a lost comment answer: no comment is posted twice.
    fake.failNextComment = 500;
    const broke = await tryCall('loadGraveyard', { projectKey: 'CE', start: 12, runId: ce });
    fake.loseNextCommentAnswer = true;
    const broke2 = await tryCall('loadGraveyard', { projectKey: 'CE', start: 12, runId: ce });
    let fin = null;
    for (let i = 0; i < 3 && !fin; i++) fin = await call('loadGraveyard', { projectKey: 'CE', start: 12, runId: ce }).catch(() => null);
    const planned = graveLoader.plan().slice(12, 16);
    const expected = planned.map((p) => (p.comments || []).length + (p.after || []).length);
    const got = planned.map((p) => { const it = sampleIn('CE').find((i) => i.fields.summary === p.summary); return it ? it.fields.comment.comments.length : -1; });
    ok(broke.e && broke2.e && fin && JSON.stringify(got) === JSON.stringify(expected), `retry: after a failed comment and a lost comment answer, each item has exactly its planned comments (${got.join(',')} vs ${expected.join(',')})`);
    await runOn('CE', 16, ce);
    ok(sampleIn('CE').length === 41 && new Set(sampleIn('CE').map((i) => i.fields.summary)).size === 41 && sampleIn('CE').every((i) => i.fields.status.statusCategory.key === 'done'), 'retry: the load then finishes: 41 items, each closed once');

    // Storage failures stop the load; they are never read as "nothing there".
    proj('CF');
    const idCF = await confirmFor('CF');
    fake.kvsFailGet = (k) => k.startsWith('sample-run:CF');
    const rf = await tryCall('loadGraveyard', { projectKey: 'CF', start: 0, confirmId: idCF });
    fake.kvsFailGet = null;
    ok(rf.e && rf.e.code === 'storage' && inProject('CF').length === 0, 'storage: a failed read stops the load before anything is created');
    fake.kvsFailSet = (k) => k.startsWith('sample-item:CF');
    const wf = await tryCall('loadGraveyard', { projectKey: 'CF', start: 0, confirmId: idCF });
    fake.kvsFailSet = null;
    ok(wf.e && wf.e.code === 'storage' && inProject('CF').length === 0, 'storage: a failed write stops the load before an item is created');
    const resumeFacts = await call('sampleTarget', { projectKey: 'CF' });
    const okAfter = await call('loadGraveyard', { projectKey: 'CF', start: 0, confirmId: resumeFacts.confirmId });
    ok(resumeFacts.resume === true && okAfter.next === 4 && sampleIn('CF').length === 4 && okAfter.runId === headOf('CF').runId, 'storage: once storage works, the same run carries on');
    const src = read('src', 'service', 'graveyard.js') + read('src', 'service', 'sampleload.js');
    ok(!/pause\(400\)/.test(src) && /FAIL_IF_EXISTS/.test(read('src', 'service', 'sampleload.js')), 'locks: the old write, wait and read-back lock is gone; run, batch and item claims are create-only writes');

    // The older demo loader runs on the same engine.
    proj('DM');
    const { confirmDemo } = require('../src/service/demo');
    const dmId = (await confirmDemo(who(), { projectKey: 'DM', accountId: 'u1' })).confirmId;
    let r = await loadDemoBatch(who(), { projectKey: 'DM', start: 0, confirmId: dmId, accountId: 'u1' });
    while (r.next !== null) r = await loadDemoBatch(who(), { projectKey: 'DM', start: r.next, runId: r.runId, accountId: 'u1' });
    const dm = inProject('DM').filter((i) => (i.fields.labels || []).includes('prior-art-demo'));
    const noConf = await loadDemoBatch(who(), { projectKey: 'DQ', start: 0, accountId: 'u1' }).then(() => null, (e) => e.code);
    ok(dm.length === 33 && noConf === 'confirm' && dm.every((i) => i._props && i._props['second-look-sample']), `demo loader: same checks, ${dm.length} items, each with its property`);
  }

  /* ================= P1-8: finding an interrupted follow-up task ================= */
  {
    const T0 = Date.now();
    const stale = T0 - 15 * 60 * 1000;
    const recent = T0 - 3 * 60 * 1000;
    const task = (key, project, title, props, created = new Date().toISOString()) => fake.issues.push({ key, _props: props, fields: { summary: title, project: { key: project }, labels: ['second-look'], issuetype: { name: 'Task' }, status: st.todo, resolution: null, created, issuelinks: [], comment: { comments: [] } } });
    const setupLock = async (n, at) => {
      const x = strongIdea('OR', n);
      const p = await prepTask(x.idea);
      await approve(x.idea, p.proposalId);
      const title = p.preview.title;
      fake.store.set(`followup-lock:${x.idea}`, { at, title, op: `op-${n}` });
      return { ...x, p, title, run: () => makeTask(x.idea, p.proposalId) };
    };
    // A match on the first page.
    const a = await setupLock(1, stale);
    task('OR-5001', 'OR', a.title, { 'second-look-followup': { source: a.idea, op: 'op-1' } });
    const c0 = creates();
    const ra = await a.run();
    ok(!ra.created && ra.key === 'OR-5001' && creates() === c0, 'orphan: a marked task on the first page of results is adopted, nothing new created');
    // A match beyond the first 50 results.
    const b = await setupLock(2, stale);
    for (let i = 0; i < 120; i++) task(`OR-${6000 + i}`, 'OR', b.title, i % 2 ? { 'second-look-followup': { source: 'OR-1', op: 'op-2' } } : undefined);
    task('OR-6999', 'OR', b.title, { 'second-look-followup': { source: b.idea, op: 'op-2' } });
    const rb = await b.run();
    ok(!rb.created && rb.key === 'OR-6999' && creates() === c0, 'orphan: a marked task beyond the first 50 results is found and adopted');
    // Similar task without the property; correct property but other source; other op.
    const c = await setupLock(3, stale);
    task('OR-7001', 'OR', c.title, undefined);
    task('OR-7002', 'OR', c.title, { 'second-look-followup': { source: 'OR-1', op: 'op-3' } });
    task('OR-7003', 'OR', c.title, { 'second-look-followup': { source: c.idea, op: 'op-x' } });
    const rc = await c.run();
    ok(!rc.created && code(rc) === 'unsure' && creates() === c0 && !(fake.store.get(`followup:${c.idea}`) || {}).key, 'orphan: a same-title task with no property, another source or another op is not adopted, and nothing is created');
    const rc2 = await c.run();
    ok(rc2.created && creates() === c0 + 1, 'orphan: after that, the next press creates one task');
    // Search fails / a property can't be read: nothing created.
    const d = await setupLock(4, stale);
    task('OR-7101', 'OR', d.title, { 'second-look-followup': { source: d.idea, op: 'op-4' } });
    fake.failSearchIf = 'labels = "second-look"';
    const rd = await d.run();
    fake.failSearchIf = null;
    fake.failPropGet = 500;
    const rd2 = await d.run();
    fake.failPropGet = 0;
    ok(!rd.created && !rd2.created && creates() === c0 + 1 && /made nothing/.test(rd.error || '') && /made nothing/.test(rd2.error || ''), 'orphan: if Jira can\'t be searched, or a property can\'t be read, nothing is created');
    const rd3 = await d.run();
    ok(!rd3.created && rd3.key === 'OR-7101', 'orphan: once Jira answers, the marked task is adopted');
    // Property not visible yet / a commit that lands after the lock went stale: nothing new while it may still appear.
    const e = await setupLock(5, recent);
    const re1 = await e.run();
    ok(!re1.created && code(re1) === 'unsure' && creates() === c0 + 1 && fake.store.has(`followup-lock:${e.idea}`), 'orphan: a recent interrupted try that isn\'t visible yet: nothing created and the lock is kept');
    task('OR-7201', 'OR', e.title, { 'second-look-followup': { source: e.idea, op: 'op-5' } });
    const re2 = await e.run();
    ok(!re2.created && re2.key === 'OR-7201' && creates() === c0 + 1, 'orphan: when the delayed task shows up after the lock went stale, it is adopted, no second task');
    // Visible task but its property not readable yet (Jira returns "not set"): not adopted, nothing created while recent.
    const f = await setupLock(6, recent);
    task('OR-7301', 'OR', f.title, undefined);
    const rf = await f.run();
    ok(!rf.created && code(rf) === 'unsure' && creates() === c0 + 1, 'orphan: a task whose property isn\'t visible yet is not adopted, and nothing new is created');
    issue('OR-7301')._props = { 'second-look-followup': { source: f.idea, op: 'op-6' } };
    const rf2 = await f.run();
    ok(!rf2.created && rf2.key === 'OR-7301', 'orphan: once the property is visible, that task is adopted');
  }

  /* ================= P1-9: linking is safe to repeat ================= */
  {
    const relates = (x, y) => (issue(x).fields.issuelinks || []).filter((l) => l.type.name === 'Relates' && ((l.outwardIssue && l.outwardIssue.key === y) || (l.inwardIssue && l.inwardIssue.key === y)));
    // Already linked: nothing posted.
    const a = strongIdea('LN', 1);
    await jira.linkRelated(who(), a.blocker, a.idea);
    const p0 = fake.linkPosts || 0;
    const again = await jira.linkRelated(who(), a.blocker, a.idea);
    ok(again.existed && (fake.linkPosts || 0) === p0 && relates(a.blocker, a.idea).length === 1, 'links: an existing link counts as done; nothing new is posted');
    // Lost answer: read back, one link.
    const b = strongIdea('LN', 2);
    fake.loseNextLinkAnswer = true;
    const lost = await jira.linkRelated(who(), b.blocker, b.idea);
    ok(lost.recovered && relates(b.blocker, b.idea).length === 1, 'links: a link made with a lost answer is found on read-back, one link');
    // Duplicate answer (Jira says it exists): treated as done.
    const c = strongIdea('LN', 3);
    await jira.linkRelated(who(), c.blocker, c.idea);
    const twice = await Promise.all([jira.linkRelated(who(), c.blocker, c.idea), jira.linkRelated(who(), c.blocker, c.idea)]);
    ok(twice.every((r) => r.linked) && relates(c.blocker, c.idea).length === 1, 'links: repeated link requests leave exactly one link');
    // The follow-up: link fails before anything is made; then the Retry the link button.
    const d = strongIdea('LN', 4);
    const pd = await call('followUpPreview', { key: d.idea });
    fake.failNextLink = 500;
    const made = await call('followUp', { key: d.idea, proposalId: pd.proposalId, payloadHash: pd.payloadHash });
    ok(made.created && made.linked === false && /Retry the link/.test(made.note) && relates(made.key, d.idea).length === 0 && fake.store.get(`followup:${d.idea}`).state === 'link-failed', 'links: a failed link is reported with a real Retry the link step');
    const tasks0 = creates();
    const retry = await call('retryFollowUpLink', { key: d.idea });
    const retry2 = await call('retryFollowUpLink', { key: d.idea });
    ok(retry.linked && retry2.linked && relates(made.key, d.idea).length === 1 && creates() === tasks0 && fake.store.get(`followup:${d.idea}`).state === 'linked', 'links: Retry the link links the same task once; pressing it again changes nothing');
    const noTask = await tryCall('retryFollowUpLink', { key: 'LN-999' });
    ok(noTask.e && /no follow-up task on record/.test(noTask.e.message), 'links: Retry the link only works for a task Second Look made');
    // The link is made but saving the record fails: the next press finds the task and the link, no second task.
    const e = strongIdea('LN', 5);
    const pe = await call('followUpPreview', { key: e.idea });
    const linkPostsBefore = fake.linkPosts || 0;
    fake.kvsFailSet = (k) => k === `followup:${e.idea}` && (fake.linkPosts || 0) > linkPostsBefore;
    const c0 = creates();
    const first = await tryCall('followUp', { key: e.idea, proposalId: pe.proposalId, payloadHash: pe.payloadHash });
    fake.kvsFailSet = null;
    const second = await call('followUp', { key: e.idea, proposalId: pe.proposalId, payloadHash: pe.payloadHash });
    ok(first.e && !second.created && second.linked && creates() === c0 + 1 && relates(second.key, e.idea).length === 1, 'links: a lost record after the link was made: the next press returns the same task and link, no second task or link');
    // A lost link answer during the follow-up: reported linked, one link.
    const f = strongIdea('LN', 6);
    const pf = await call('followUpPreview', { key: f.idea });
    fake.loseNextLinkAnswer = true;
    const mf = await call('followUp', { key: f.idea, proposalId: pf.proposalId, payloadHash: pf.payloadHash });
    ok(mf.created && mf.linked && relates(mf.key, f.idea).length === 1, 'links: a lost link answer during the follow-up: one link, reported as linked');
    ok(!/press again to retry the link/.test(read('src', 'frontend', 'secondlook.jsx')) && /retryFollowUpLink/.test(read('src', 'frontend', 'secondlook.jsx')), 'links: the page no longer says "press again" without a button; it has a Retry the link button');
  }

  /* ================= P1-10: rules storage errors ================= */
  {
    fake.store.delete(teamrules.KEY);
    const none = await teamrules.load();
    ok(none.state === 'none', 'rules: nothing configured reads as "none" (the built-in list, as documented)');
    fake.isAdmin = true;
    const saved = await teamrules.save(who(), { baseUpdatedAt: null, resolutions: ['Parked'], labels: [], statuses: [] });
    const loaded = await teamrules.load();
    ok(saved.ok && loaded.state === 'loaded' && JSON.stringify(loaded.rules).includes('Parked'), 'rules: saved rules read as "loaded"');
    fake.kvsFailGet = (k) => k === teamrules.KEY;
    const un = await teamrules.load().then(() => null, (e) => e.code);
    const page = await tryCall('secondLook', { projectKey: 'EV', refresh: true });
    const rovo = await app.findPriorArtAction({ idea: 'platform piece' }, as('u1'));
    fake.kvsFailGet = null;
    const rovoText = JSON.stringify(rovo);
    ok(un === 'rules-unavailable' && page.e && page.e.code === 'rules-unavailable' && /couldn't read your team's rules/.test(rovoText), 'rules: storage that can\'t be read stops the page and the AI tools with a plain message; the built-in list is not used instead');
    // A save that fails after taking the version key gives the key back, so saving isn't blocked.
    const base = (await teamrules.load()).updatedAt;
    fake.kvsFailSet = (k) => k === teamrules.KEY;
    const failedSave = await teamrules.save(who(), { baseUpdatedAt: base, resolutions: ['Shelved'], labels: [], statuses: [] }).then(() => null, (e) => e.code);
    fake.kvsFailSet = null;
    ok(failedSave === 'rules-storage' && !fake.store.has(`${teamrules.KEY}:after:${base}`) && JSON.stringify((await teamrules.load()).rules).includes('Parked'), 'rules: a save that fails after taking the version key gives it back; the old rules stay');
    const nextSave = await teamrules.save(who(), { baseUpdatedAt: base, resolutions: ['Shelved'], labels: [], statuses: [] });
    ok(nextSave.ok && JSON.stringify((await teamrules.load()).rules).includes('Shelved'), 'rules: the next save works');
    // A version key left behind (its delete failed too): refused while fresh, taken over once after a short wait.
    const base2 = (await teamrules.load()).updatedAt;
    fake.store.set(`${teamrules.KEY}:after:${base2}`, { at: Date.now() });
    const blocked = await teamrules.save(who(), { baseUpdatedAt: base2, resolutions: ['Iced'], labels: [], statuses: [] }).then(() => null, (e) => e.code);
    fake.store.set(`${teamrules.KEY}:after:${base2}`, { at: Date.now() - 10 * 60 * 1000 });
    const recovered = await teamrules.save(who(), { baseUpdatedAt: base2, resolutions: ['Iced'], labels: [], statuses: [] });
    ok(blocked === 'rules-changed' && recovered.ok && JSON.stringify((await teamrules.load()).rules).includes('Iced'), 'rules: a left-behind version key blocks only while it is fresh; then one save takes it over');
    fake.isAdmin = false;
    const notAdmin = await teamrules.save(who(), { baseUpdatedAt: (await teamrules.load()).updatedAt, resolutions: ['X'], labels: [], statuses: [] }).then(() => null, (e) => e.message);
    ok(/Only a Jira admin/.test(notAdmin || ''), 'rules: still only a Jira admin can save');
    fake.isAdmin = true;
    await teamrules.save(who(), { baseUpdatedAt: (await teamrules.load()).updatedAt, resolutions: [], labels: [], statuses: [] });
    fake.isAdmin = false;
  }

  /* ================= P2-11: personal settings ================= */
  {
    await call('setSettings', { scope: 'site' }, 'u1');
    const s1 = await call('getSettings', {}, 'u1');
    const s2 = await call('getSettings', {}, 'u2');
    ok(s1.scope === 'site' && s1.personal && s2.scope === 'project' && fake.store.get('settings:scope:u1') === 'site' && !fake.store.has('settings:scope'), 'settings: the panel scope is personal: one person\'s choice doesn\'t change anyone else\'s');
    await call('hide', { issueKey: 'EV-201', match: 'EV-202' }, 'u1');
    ok(JSON.stringify(fake.store.get('hidden:u1:EV-201')) === '["EV-202"]' && !fake.store.has('hidden:u2:EV-201') && !fake.store.has('hidden:EV-201'), 'settings: a hidden match is hidden for that person only');
    const anon = await defs.hide({ payload: { issueKey: 'EV-201', match: 'EV-203' }, context: {} }).then(() => null, (e) => e.message);
    ok(/couldn't tell who is asking/.test(anon || ''), 'settings: with no trusted user, nothing is saved');
  }

  /* ================= Manifest, version and scope ================= */
  {
    const m = read('manifest.yml');
    const scopes = (m.match(/scopes:\n((?:\s+- .*\n)+)/) || [])[1] || '';
    ok(scopes.split('\n').filter((l) => l.trim()).map((l) => l.replace(/[-\s]/g, '')).sort().join(',') === 'read:jirauser,read:jirawork,storage:app,write:jirawork', 'manifest: still exactly the four scopes');
    ok(!/scheduledTrigger|app\.rovo|llm/i.test(m) && (m.match(/- key: /g) || []).length > 0, 'manifest: no scheduled jobs, no app.rovo, no LLM');
    ok(/^2\.(2[3-9]|[3-9]\d)\.\d+$/.test(require('../src/version').APP_VERSION) && require('../src/version').APP_VERSION === require('../package.json').version, `version 2.23.0 or a later release that carries these checks (${require('../src/version').APP_VERSION}; v32 checks 2.24.0 exactly)`);
  }

  console.log(`
What these tests can't prove (fake Jira): real Jira's search delay and paging limits, how real Jira answers a
duplicate link, real Forge storage errors and timing, two real Forge functions racing on the same key, and
whether a real create whose answer was lost later appears. Each is handled in code and covered here with a
simulated case only.`);
  console.log(fails ? `v31: ${fails} FAILED of ${count}` : `v31: all passed (${count} checks)`);
  if (fails) process.exit(1);
})().catch((e) => { console.log('FAIL crashed: ' + (e && e.stack)); process.exit(1); });
