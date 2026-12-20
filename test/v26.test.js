'use strict';
// v26: the review's P0 and P1 fixes. Scope never widens, every write needs a one-time approval checked by the app,
// one eligibility rule for writes, no duplicate notes or follow-ups, and full comment and history reading.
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
const { isEligibleForWrite } = require('../src/engine/eligibility');
const { reviewScope } = require('../src/service/scope');
let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const status = { done: { name: 'Done', statusCategory: { key: 'done' } }, todo: { name: 'To Do', statusCategory: { key: 'new' } }, wont: { name: "Won't do", statusCategory: { key: 'done' } } };
/** A turned-down idea in `project`, blocked by `blocker` (done or not), with its reason written before closing. */
function pair(project, n, { blockerDone = true, cancelled = false, idea = `Idea ${n}` } = {}) {
  const b = `${project}-${100 + n}`;
  const k = `${project}-${200 + n}`;
  fake.issues.push({ key: b, fields: { summary: `Platform piece ${n}`, description: null, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: blockerDone || cancelled ? status.done : status.todo, resolution: cancelled ? { name: "Won't Do" } : blockerDone ? { name: 'Done' } : null, resolutiondate: blockerDone ? '2026-12-01T10:00:00.000Z' : null, updated: '2026-12-01T10:00:00.000Z', issuelinks: [{ id: `${project}l${n}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, outwardIssue: { key: k } }], comment: { comments: [] } } });
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: idea, description: null, project: { key: project }, labels: ['wont-do'], issuetype: { name: 'Task' }, status: status.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [{ id: `${project}l${n}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: b } }], comment: { comments: [{ id: `c${k}`, author: { displayName: 'Maya Chen', accountId: 'm1' }, created: '2026-01-09T10:00:00.000Z', body: doc(`Not doing this until ${b} "Platform piece ${n}" is done.`) }] } } });
  return { idea: k, blocker: b };
}
const ME = { principal: { accountId: 'u1' } };
const OTHER = { principal: { accountId: 'u2' } };
const comments = (k) => fake.issues.find((i) => i.key === k).fields.comment.comments.length;

(async () => {
  fake.issues.length = 0;
  for (let n = 1; n <= 4; n++) pair('SLJD', n, { idea: `Shared cart ${n}` });
  for (let n = 1; n <= 3; n++) pair('FOA', n, { idea: `Shared cart ${n}` });
  for (let n = 1; n <= 2; n++) pair('SLS', n, { idea: `Shared cart ${n}` });
  const still = pair('SLJD', 9, { cancelled: true, idea: 'Offline maps' });

  /* ---------- P0-1: scope ---------- */
  const r1 = await app.revisitData({ scope: 'project', projectKey: 'SLJD' });
  const keys1 = (r1.candidates || []).map((c) => c.issue);
  ok(['SLJD-201','SLJD-202','SLJD-203','SLJD-204'].every((k) => keys1.includes(k)) && keys1.every((k) => k.startsWith('SLJD-')), `scoped SLJD review returns only SLJD ideas (${keys1.join(', ')})`);
  ok(r1.scope === 'project' && r1.projectKey === 'SLJD' && /project SLJD only/.test(r1.scopeInPlainWords), 'the answer names the scope it used');
  ok(/Scope: project SLJD only\./.test(await app.revisitAction({ scope: 'project', projectKey: 'SLJD' })), 'the readable answer shows the scope');
  fake.leakScope = true; // Jira ignores the project clause: the app must still filter
  const r2 = await app.revisitData({ scope: 'project', projectKey: 'SLJD' });
  fake.leakScope = false;
  ok((r2.candidates || []).every((c) => c.issue.startsWith('SLJD-')) && !(r2.candidates || []).some((c) => /^(FOA|SLS)-/.test(c.issue)), 'even when the search leaks other projects, no FOA or SLS idea comes back');
  const none = await app.revisitData({});
  ok(none.error && none.scopeError === 'no-key' && !none.candidates, 'no project and no scope fails closed and asks which project');
  const bad = await app.revisitData({ scope: 'project', projectKey: 'sl jd' });
  ok(bad.error && bad.scopeError === 'bad-key' && !bad.candidates, 'a malformed project key fails closed instead of widening');
  const noKey = await app.revisitData({ scope: 'project' });
  ok(noKey.error && !noKey.candidates, 'scope project without a key fails closed');
  const ctx = await app.revisitData({ context: { jira: { projectKey: 'FOA' } } });
  ok((ctx.candidates || []).length === 3 && ctx.candidates.every((c) => c.issue.startsWith('FOA-')), 'the Jira context project is used when no key is typed');
  const hidden = await app.revisitData({ scope: 'project', projectKey: 'NOPE' });
  ok(hidden.error && hidden.scopeError === 'not-visible', 'a project the person cannot see is a clear error');
  const all = await app.revisitData({ scope: 'all_accessible_projects' });
  const projs = new Set((all.candidates || []).map((c) => c.issue.split('-')[0]));
  ok(all.scope === 'all_accessible_projects' && projs.has('SLJD') && projs.has('FOA') && projs.has('SLS'), 'all projects only when asked for explicitly');
  ok(reviewScope({ scope: 'all_accessible_projects', projectKey: 'SLJD' }).error, 'asking for one project and all projects at once is an error');
  ok(reviewScope({ scope: 'everything' }).error, 'an unknown scope is an error');
  const fpBad = await app.findPriorArtData({ idea: 'Shared cart', projectKey: 'bad key' });
  ok(fpBad.error && !fpBad.matches, 'find-prior-art: a malformed key fails instead of searching every project');
  const fpS = await app.findPriorArtData({ idea: 'Shared cart', projectKey: 'SLJD' });
  ok((fpS.matches || []).every((m) => m.issue.startsWith('SLJD-')) && fpS.scope === 'project', 'find-prior-art: similar summaries in other projects do not bleed into a scoped search');
  const blockerCross = await app.decisionReceiptData({ issueKey: 'SLJD-201' });
  ok(blockerCross.secondLook && blockerCross.secondLook.verdict === 'blocker-may-be-gone', 'linked blocker evidence still counts');

  /* ---------- P0-3: one eligibility rule ---------- */
  ok(isEligibleForWrite({ state: 'blocker-may-be-gone' }).ok && isEligibleForWrite({ state: 'worth-checking' }).ok && isEligibleForWrite({ state: 'worth-checking' }).asQuestion, 'eligible: Blocker may be gone, and Worth checking as a question');
  ok(!isEligibleForWrite({ state: 'still-applies' }).ok && !isEligibleForWrite({ state: 'inconclusive' }).ok && !isEligibleForWrite(null).ok, 'not eligible: Still applies, No reason written, unreadable');
  const sp = await app.prepareChangeData({ issueKey: still.idea, change: 'note', text: 'Taking a second look at this one, please reopen.' }, ME);
  ok(sp.error && sp.verdictInPlainWords === 'Still applies' && !sp.proposalId, 'a note on a Still applies idea is refused, with its current verdict');
  const before0 = comments(still.idea);
  const ui = await defs.prepareReconsider({ payload: { key: still.idea, text: 'Taking a second look at this one, please reopen.' }, context: { accountId: 'u1' } }).catch((e) => ({ error: e.message }));
  ok(ui.error && /Still applies/.test(ui.error) && comments(still.idea) === before0, 'the page button uses the same rule: no note on a Still applies idea');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'service', 'writes.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'src', 'service', 'followup.js'), 'utf8');
  ok((src.match(/isEligibleForWrite\(/g) || []).length >= 2, 'both write paths call the one shared rule');

  /* ---------- P0-2: backend approval ---------- */
  const K = 'SLJD-201';
  const text = 'Taking a second look at this one.\n\nSLJD-101 is done now. Is this worth reopening?';
  const c0 = comments(K);
  const direct = await app.postNoteData({ issueKey: K, text }, ME);
  ok(direct.error && direct.approvalError === 'no-approval' && comments(K) === c0, 'a direct write with no approval fails: "No approved proposal"');
  const fakeId = await app.postNoteData({ issueKey: K, text, proposalId: 'made-up-id-123' }, ME);
  ok(fakeId.error && comments(K) === c0, 'a made-up approval id fails');
  const pA = await app.prepareChangeData({ issueKey: K, change: 'note', text }, ME);
  ok(pA.proposalId && comments(K) === c0, 'preparing writes nothing to Jira');
  // v29: the person's yes is its own step. These older checks approve first, then test the write.
  const approve = (key, pr, who = ME) => app.approveChangeData({ issueKey: key, proposalId: pr.proposalId, checkedInJira: true }, who);
  await approve(K, pA);
  const wrongUser = await app.postNoteData({ issueKey: K, text, proposalId: pA.proposalId }, OTHER);
  ok(wrongUser.error && wrongUser.approvalError === 'wrong-user' && comments(K) === c0, "user B can't use user A's approval");
  const wrongIssue = await app.postNoteData({ issueKey: 'SLJD-202', text, proposalId: pA.proposalId }, ME);
  ok(wrongIssue.error && wrongIssue.approvalError === 'wrong-issue' && comments('SLJD-202') === c0, "issue A's approval can't approve issue B");
  const edited = await app.postNoteData({ issueKey: K, text: `${text} Also, ship it now.`, proposalId: pA.proposalId }, ME);
  ok(edited.error && edited.approvalError === 'changed' && comments(K) === c0, 'edited text invalidates the earlier approval');
  const noUser = await app.prepareChangeData({ issueKey: K, change: 'note', text }, {});
  ok(noUser.error && !noUser.proposalId, 'with no account id, nothing can be prepared');
  const good = await app.postNoteData({ issueKey: K, text, proposalId: pA.proposalId }, ME);
  ok(good.posted && comments(K) === c0 + 1, 'the approved note posts once');
  const replay = await app.postNoteData({ issueKey: K, text, proposalId: pA.proposalId }, ME);
  ok(replay.posted && replay.alreadyPosted && comments(K) === c0 + 1, 'replaying the same approval does not post again');
  const pE = await app.prepareChangeData({ issueKey: K, change: 'note', text }, ME);
  await approve(K, pE);
  const rec = fake.store.get(`proposal:${pE.proposalId}`);
  fake.store.set(`proposal:${pE.proposalId}`, { ...rec, expiresAt: Date.now() - 1 });
  const expired = await app.postNoteData({ issueKey: K, text, proposalId: pE.proposalId }, ME);
  ok(expired.error && expired.approvalError === 'expired' && comments(K) === c0 + 1, 'an expired approval fails');
  // The facts change between the draft and the yes: the blocker is reopened.
  const pC = await app.prepareChangeData({ issueKey: 'SLJD-203', change: 'note', text }, ME);
  await approve('SLJD-203', pC);
  const b3 = fake.issues.find((i) => i.key === 'SLJD-103');
  b3.fields.resolution = { name: "Won't Do" }; // the blocker is now cancelled, so the reason still applies
  const c3 = comments('SLJD-203');
  const changed = await app.postNoteData({ issueKey: 'SLJD-203', text, proposalId: pC.proposalId }, ME);
  ok(changed.error && /Still applies|cancel/i.test(changed.error) && comments('SLJD-203') === c3, 'a change in Jira between draft and yes blocks the write');
  b3.fields.resolution = { name: 'Done' };

  /* ---------- P1-3: retry after an uncertain post ---------- */
  const pU = await app.prepareChangeData({ issueKey: 'SLJD-204', change: 'note', text }, ME);
  await approve('SLJD-204', pU);
  const c4 = comments('SLJD-204');
  fake.loseNextCommentAnswer = true; // Jira posts it, but the answer is lost
  const lost = await app.postNoteData({ issueKey: 'SLJD-204', text, proposalId: pU.proposalId }, ME);
  ok(lost.error && comments('SLJD-204') === c4 + 1, 'the first try posted, but its answer was lost');
  const soon = await app.postNoteData({ issueKey: 'SLJD-204', text, proposalId: pU.proposalId }, ME);
  ok(soon.error && comments('SLJD-204') === c4 + 1, 'an immediate retry does not post a second time');
  const claim = fake.store.get(`proposal-claim:${pU.proposalId}`);
  fake.store.set(`proposal-claim:${pU.proposalId}`, { at: claim.at - 10 * 60 * 1000 });
  const later = await app.postNoteData({ issueKey: 'SLJD-204', text, proposalId: pU.proposalId }, ME);
  ok(later.posted && later.alreadyPosted && comments('SLJD-204') === c4 + 1, 'a later retry finds the note already posted and does not post again');
  // The page button: the same press twice (a slow answer) posts once.
  const c2 = comments('SLJD-202');
  const pp = await defs.prepareReconsider({ payload: { key: 'SLJD-202', text }, context: { accountId: 'u1' } });
  await defs.postReconsider({ payload: { key: 'SLJD-202', text, proposalId: pp.proposalId }, context: { accountId: 'u1' } });
  const second = await defs.postReconsider({ payload: { key: 'SLJD-202', text, proposalId: pp.proposalId }, context: { accountId: 'u1' } });
  ok(comments('SLJD-202') === c2 + 1 && second.alreadyPosted, 'the page button pressed twice for one draft posts once');

  /* ---------- P1-2: follow-ups ---------- */
  const fA = await app.prepareChangeData({ issueKey: 'FOA-201', change: 'follow-up-task' }, ME);
  const fB = await app.prepareChangeData({ issueKey: 'FOA-201', change: 'follow-up-task' }, ME);
  await approve('FOA-201', fA); await approve('FOA-201', fB);
  ok(fA.preview && fA.preview.project === 'FOA' && fA.preview.issueType && fA.preview.title && fA.preview.linkTo === 'FOA-201' && (fA.preview.description || []).length, 'the follow-up preview shows project, work type, title, link and description');
  const n0 = fake.issueCreates || 0;
  fake.createDelayMs = 30;
  const [x, y] = await Promise.all([app.followUpData({ issueKey: 'FOA-201', proposalId: fA.proposalId }, ME), app.followUpData({ issueKey: 'FOA-201', proposalId: fB.proposalId }, ME)]);
  fake.createDelayMs = 0;
  ok((fake.issueCreates || 0) - n0 === 1, `two follow-up requests at once create exactly one task (${(fake.issueCreates || 0) - n0})`);
  ok([x, y].filter((r) => r.created).length <= 1 && [x, y].some((r) => r.key), 'one says created; the other names it or says it is being made');
  const fW = await app.followUpData({ issueKey: 'FOA-202', proposalId: fA.proposalId }, ME);
  ok(fW.error && fW.approvalError === 'wrong-issue', "a follow-up approval for one item can't create one for another");
  fake.failLinks = true;
  const fL = await app.prepareChangeData({ issueKey: 'FOA-202', change: 'follow-up-task' }, ME);
  await approve('FOA-202', fL);
  const linkFail = await app.followUpData({ issueKey: 'FOA-202', proposalId: fL.proposalId }, ME);
  ok(linkFail.created && linkFail.linked === false && /link/i.test(linkFail.note), 'task created but link failed is reported, not hidden');
  ok(/link missing|linking it to FOA-202 failed|failed/i.test(await app.followUpAction({ issueKey: 'FOA-202', proposalId: fL.proposalId }, ME)), 'the readable answer says the link failed');
  fake.failLinks = false;
  const fR = await app.prepareChangeData({ issueKey: 'FOA-202', change: 'follow-up-task' }, ME);
  await approve('FOA-202', fR);
  const relinked = await app.followUpData({ issueKey: 'FOA-202', proposalId: fR.proposalId }, ME);
  const made = fake.issues.find((i) => i.key === linkFail.key);
  ok(!relinked.created && relinked.key === linkFail.key && relinked.relinked && (made.fields.issuelinks || []).some((l) => (l.outwardIssue || l.inwardIssue || {}).key === 'FOA-202'), 'asking again retries the link and makes no second task');

  /* ---------- P1-1: comments and history are read in full ---------- */
  const big = pair('PAG', 1, { idea: 'Paged idea' });
  const it = fake.issues.find((i) => i.key === big.idea);
  const filler = (n, when) => ({ id: `f${n}`, author: { displayName: 'Sam', accountId: 's1' }, created: when, body: doc(`Filler comment number ${n}, nothing to see here at all.`) });
  const many = [];
  for (let n = 0; n < 129; n++) many.push(filler(n, `2025-12-${String(1 + (n % 27)).padStart(2, '0')}T10:00:00.000Z`));
  many.push({ id: 'real', author: { displayName: 'Maya Chen', accountId: 'm1' }, created: '2026-01-09T12:00:00.000Z', body: doc(`Not doing this until ${big.blocker} "Platform piece 1" is done, final word.`) });
  it._allComments = many;
  it.fields.comment = { comments: many.slice(0, 20), total: many.length, maxResults: 20, startAt: 0 };
  const pg = await app.decisionReceiptData({ issueKey: big.idea });
  ok(pg.secondLook && /final word/.test(pg.secondLook.originalReason || ''), 'the reason is found in comment 130 of 130, beyond the first page of 20');
  ok(pg.secondLook && pg.secondLook.verdict === 'blocker-may-be-gone', 'with all comments read, the verdict is the full one');
  const hist = [];
  for (let n = 0; n < 149; n++) hist.push({ author: { displayName: 'Bot', accountId: 'b1', accountType: 'app' }, created: `2025-06-01T10:${String(n % 60).padStart(2, '0')}:00.000Z`, items: [{ field: 'labels', toString: 'x' }] });
  hist.push({ author: { displayName: 'Priya Shah', accountId: 'p1' }, created: '2026-01-10T10:00:00.000Z', items: [{ field: 'resolution', toString: "Won't Do" }] });
  it._history = hist;
  const hrow = (await app.revisitData({ scope: 'project', projectKey: 'PAG' })).candidates[0];
  ok(hrow && hrow.closedInJiraBy === 'Priya Shah', `the closing entry at 150 of 150 history entries is found (${hrow && hrow.closedInJiraBy})`);
  // Over 60 ideas: every one gets its history read (the old limit was 60).
  for (let n = 1; n <= 70; n++) pair('BIG', n, { idea: `Big idea ${n}` });
  const bg = await app.revisitData({ scope: 'project', projectKey: 'BIG' });
  ok(bg.scan && bg.scan.checked === 70 && bg.scan.historyPartial === 0, `70 ideas, all with full history (${bg.scan && bg.scan.historyPartial} partial)`);
  // Over 100 projects: the project list pages.
  fake.projectList = Array.from({ length: 230 }, (_, i) => ({ key: `P${i}`, name: `Project ${i}`, style: 'classic' }));
  const pl = await defs.projects({ payload: {}, context: { accountId: 'u1' } });
  ok(Array.isArray(pl) && pl.length === 230, `all 230 projects are listed, not only the first 100 (${pl.length})`);
  fake.projectList = null;

  /* ---------- the agent and the Health check ---------- */
  const man = fs.readFileSync(path.join(__dirname, '..', 'manifest.yml'), 'utf8');
  ok(/key: prepare-jira-change/.test(man) && /proposalId:\n\s+title: (?:Approval id|Second Look reference \(filled in for you\))\n\s+type: string\n\s+required: true/.test(man), 'manifest: the prepare step exists and both writes require an approval id');
  ok(/scope:\n\s+title: Scope\n\s+type: string\n\s+required: true/.test(man), 'manifest: the weekly review requires a scope');
  ok(/If no project is given, ask which project first/.test(man) && /Never re-rank/.test(man) && /Never say something was posted or created until the action result says so/.test(man), 'agent prompt: ask for the project, never re-rank, never claim a write early');
  ok(['read:jira-work', 'write:jira-work', 'read:jira-user', 'storage:app'].every((s) => man.includes(`- ${s}`)) && (man.match(/^\s+- [a-z]+:[a-z-]+$/gm) || []).length === 4, 'manifest: still exactly the 4 permissions, none added');
  const skill = fs.readFileSync(path.join(__dirname, '..', 'skills', 'weekly-reopen-review', 'SKILL.md'), 'utf8');
  ok(/prepare-jira-change/.test(skill) && /all_accessible_projects/.test(skill), 'the weekly review skill uses the scope and the two-step write');
  const h = await defs.healthCheck({ payload: { part: 'actions', sample: { key: 'SLJD-201', summary: 'Shared cart 1', project: 'SLJD', state: 'blocker-may-be-gone' } }, context: { accountId: 'u1' } });
  const w = (h.features || []).find((f) => f.name === 'Write actions: approval required');
  const mcp = (h.features || []).find((f) => /MCP server/.test(f.name));
  ok(w && w.pass && comments('SLJD-201') === c0 + 1, 'Health check: direct writes without approval are refused, and nothing is written');
  ok(mcp && mcp.pass === null && mcp.notChecked && /Not checked from inside the app/.test(mcp.output[0]), 'Health check: MCP says "Not checked from inside the app"');
  console.log(`v26: ${fails ? `${fails} FAILED` : 'all passed'} (${count} checks)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
