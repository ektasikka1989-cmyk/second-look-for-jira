'use strict';
// v32: the corrective points from the independent audit of v31.
//   P1  the sample loader's confirmation is a one-time record the server issues and uses up
//   P1  every sample batch is checked against the run's owner, from Forge's trusted context only
//   P1  generations fence a stale worker: it can never overwrite the progress of the worker that took over
//   P2  the panel's Link button: confirmed, from the panel's own work item, recorded in Activity
//   P2  two link requests for the same pair make one link; a delayed or lost link never makes a second task
// Every case checks what actually happens in (fake) Jira and (fake) Forge storage. Interleavings are driven by
// hooks that hold one request at a known point, never by sleeping and hoping. What a fake can't prove is printed
// at the end of the run.
const Module = require('module');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  return origLoad.call(this, req, ...rest);
};
require('../src/index.js');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const api = require('@forge/api');
const jira = require('../src/service/jira');
const sampleload = require('../src/service/sampleload');
const { loadDemoBatch, confirmDemo } = require('../src/service/demo');

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const call = (name, payload = {}, who = 'u1') => defs[name]({ payload, context: { accountId: who } });
const tryCall = (...a) => call(...a).then((v) => ({ v }), (e) => ({ e }));
const tryCtx = (name, payload, context) => defs[name]({ payload, context }).then((v) => ({ v }), (e) => ({ e }));
const who = () => api.asUser();
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const creates = () => fake.issueCreates || 0;
const posts = () => fake.linkPosts || 0;
const issue = (k) => fake.issues.find((i) => i.key === k);
const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const st = { done: { name: 'Done', statusCategory: { key: 'done' } }, wont: { name: "Won't do", statusCategory: { key: 'done' } }, todo: { name: 'To Do', statusCategory: { key: 'new' } } };
const fakeId = () => crypto.randomBytes(16).toString('hex');
/** A gate: `wait` resolves only when `open()` is called. */
const gate = () => { let open; const wait = new Promise((r) => { open = r; }); return { wait, open }; };
const flush = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

const proj = (k, n = 0, from = 1) => { for (let i = from; i < from + n; i++) fake.issues.push({ key: `${k}-${900 + i}`, fields: { summary: `Real work ${i}`, project: { key: k }, labels: [], issuetype: { name: 'Task' }, status: st.todo, resolution: null, created: '2026-01-01T00:00:00.000Z', issuelinks: [], comment: { comments: [] } } }); };
const inProject = (k) => fake.issues.filter((i) => i.fields.project && i.fields.project.key === k);
const sampleIn = (k) => inProject(k).filter((i) => (i.fields.labels || []).includes('second-look-demo'));
const noCopies = (k) => new Set(sampleIn(k).map((i) => i.fields.summary)).size === sampleIn(k).length;
const confirmFor = async (k, o = {}, u = 'u1') => (await call('sampleTarget', { projectKey: k, ...o }, u)).confirmId;
const head = (k) => fake.store.get(`sample-run:${k}`);
const runOn = async (k, r, u = 'u1') => { for (let i = 0; i < 40 && r.next !== null; i++) r = await call('loadGraveyard', { projectKey: k, start: r.next, runId: r.runId }, u); return r; };

/** A turned-down idea whose linked blocker is now done (used for the follow-up task cases). */
function strongIdea(project, n) {
  const b = `${project}-${100 + n}`;
  const k = `${project}-${200 + n}`;
  const blocks = (id, other, dir) => ({ id, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, [dir]: { key: other } });
  fake.issues.push({ key: b, fields: { summary: `Platform piece ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.done, resolution: { name: 'Done' }, resolutiondate: '2026-11-01T10:00:00.000Z', created: '2026-02-01T10:00:00.000Z', updated: '2026-11-01T10:00:00.000Z', issuelinks: [blocks(`L${b}`, k, 'outwardIssue')], comment: { comments: [] } } });
  fake.issues.push({ key: k, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: `Idea ${project} ${n}`, project: { key: project }, labels: [], issuetype: { name: 'Task' }, status: st.wont, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', created: '2025-12-01T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [blocks(`L${k}`, b, 'inwardIssue')], comment: { comments: [{ id: `r${k}`, author: { displayName: 'Reviewer', accountId: 'm1' }, created: '2026-01-09T10:00:00.000Z', body: doc('Not doing this until the platform piece it is blocked by is finished.') }] } } });
  return { idea: k, blocker: b };
}
const relates = (x, y) => ((issue(x) && issue(x).fields.issuelinks) || []).filter((l) => l.type.name === 'Relates' && ((l.outwardIssue && l.outwardIssue.key === y) || (l.inwardIssue && l.inwardIssue.key === y)));

(async () => {
  /* ================= P1: a server-issued, one-time confirmation for the sample loader ================= */
  {
    proj('KA');
    const facts = await call('sampleTarget', { projectKey: 'KA' });
    const rec = fake.store.get(`sample-confirm:${facts.confirmId}`);
    ok(/^[0-9a-f]{32}$/.test(facts.confirmId || '') && !('by' in facts) && rec && rec.by === 'u1' && rec.project === 'KA' && rec.loader === 'graveyard' && rec.otherItems === 0 && rec.expiresAt > Date.now() && rec.expiresAt - Date.now() <= sampleload.CONFIRM_MS, 'confirm: the server keeps who, which project, which loader, the counts and the expiry; the page gets only an opaque id');
    const c0 = creates();
    const nothingMade = () => creates() === c0 && sampleIn('KA').length === 0 && !head('KA');

    const missing = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0 });
    ok(missing.e && missing.e.code === 'confirm' && nothingMade(), 'confirm: missing confirmation id: refused, nothing created, no run record');

    const fabricated = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: fakeId() });
    const garbage = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: '../sample-confirm:x' });
    ok(fabricated.e && fabricated.e.code === 'confirm' && garbage.e && garbage.e.code === 'confirm' && nothingMade(), 'confirm: a made-up id (well formed or not) is refused, nothing created');

    const clientProof = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirm: { sample: true, project: 'KA' }, confirmed: true, otherItems: 0, nonEmpty: true, includeExisting: true });
    ok(clientProof.e && clientProof.e.code === 'confirm' && nothingMade(), 'confirm: booleans and counts sent by the page are never taken as proof');

    const expId = await confirmFor('KA');
    const er = fake.store.get(`sample-confirm:${expId}`);
    fake.store.set(`sample-confirm:${expId}`, { ...er, expiresAt: Date.now() - 1 });
    const expired = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: expId });
    ok(expired.e && expired.e.code === 'confirm-expired' && nothingMade(), 'confirm: an expired confirmation is refused, nothing created');

    const u1Id = await confirmFor('KA');
    const byOther = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: u1Id }, 'u2');
    ok(byOther.e && byOther.e.code === 'confirm' && byOther.e.message === fabricated.e.message && !fake.store.has(`sample-confirm:${u1Id}:used`) && nothingMade(), 'confirm: another person can\'t use it (same answer as a made-up id, and it is not used up)');

    proj('KB');
    const kbId = await confirmFor('KB');
    const otherProject = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: kbId });
    ok(otherProject.e && otherProject.e.code === 'confirm' && nothingMade() && sampleIn('KB').length === 0, 'confirm: a confirmation for another project is refused');

    const demoId = (await confirmDemo(who(), { projectKey: 'KA', accountId: 'u1' })).confirmId;
    const otherLoader = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: demoId });
    const graveIntoDemo = await loadDemoBatch(who(), { projectKey: 'KA', start: 0, confirmId: u1Id, accountId: 'u1' }).then(() => null, (e) => e.code);
    ok(/^[0-9a-f]{32}$/.test(demoId || '') && otherLoader.e && otherLoader.e.code === 'confirm' && graveIntoDemo === 'confirm' && nothingMade(), 'confirm: a confirmation for the other sample loader is refused, both ways');

    const before = await confirmFor('KA');
    proj('KA', 1); // someone adds real work after the person confirmed an empty project
    const changed = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: before });
    ok(changed.e && changed.e.code === 'confirm-stale' && nothingMade(), 'confirm: the project changed after confirming (a work item was added): refused, nothing created');
    fake.issues.splice(fake.issues.findIndex((x) => x.key === 'KA-901'), 1);

    const nonEmptyFacts = await call('sampleTarget', { projectKey: 'KB', otherItems: 0 });
    proj('KN', 2);
    const kn = await call('sampleTarget', { projectKey: 'KN', otherItems: 0, includeExisting: false });
    const kn2 = await call('sampleTarget', { projectKey: 'KN', includeExisting: true });
    ok(nonEmptyFacts.otherItems === 0 && kn.otherItems === 2 && kn.needsExistingConfirm && kn.confirmId === null && kn2.confirmId && fake.store.get(`sample-confirm:${kn2.confirmId}`).otherItems === 2, 'confirm: a project with its own work needs the deliberate "add next to it" step, and the count stored is the server\'s own');

    // Used once: the first batch runs; the same id again is refused.
    const good = await call('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: u1Id });
    const reuse = await tryCall('loadGraveyard', { projectKey: 'KA', start: 0, confirmId: u1Id });
    ok(good.next === 4 && /^r-/.test(good.runId) && reuse.e && reuse.e.code === 'confirm-used' && sampleIn('KA').length === 4, 'confirm: a confirmation is used up by the first batch; using it again is refused');

    // Two simultaneous uses of one confirmation.
    proj('KC');
    const kcId = await confirmFor('KC');
    const pair = await Promise.all([0, 1].map(() => call('loadGraveyard', { projectKey: 'KC', start: 0, confirmId: kcId }).then((r) => ({ r }), (e) => ({ err: e.code }))));
    ok(pair.filter((x) => x.r).length === 1 && pair.filter((x) => x.err === 'confirm-used').length === 1 && sampleIn('KC').length === 4 && noCopies('KC'), `confirm: two uses of one confirmation at once: one runs, the other is refused as used (${pair.map((x) => x.err || 'ran').join(', ')}), 4 items`);

    // The used marker is a create-only write: a stored "used" key blocks it, whatever else is true.
    proj('KD');
    const kdId = await confirmFor('KD');
    fake.store.set(`sample-confirm:${kdId}:used`, { at: Date.now() });
    const preUsed = await tryCall('loadGraveyard', { projectKey: 'KD', start: 0, confirmId: kdId });
    ok(preUsed.e && preUsed.e.code === 'confirm-used' && sampleIn('KD').length === 0, 'confirm: the use is claimed with a create-only write before anything is made');
    ok(/keyPolicy: 'FAIL_IF_EXISTS'/.test(read('src', 'service', 'sampleload.js')) && /:used`/.test(read('src', 'service', 'sampleload.js')), 'confirm: the code uses up the confirmation with a create-only key');
  }

  /* ================= P1: run ownership, from Forge's trusted context only ================= */
  {
    proj('OA');
    const first = await call('loadGraveyard', { projectKey: 'OA', start: 0, confirmId: await confirmFor('OA') });
    const second = await call('loadGraveyard', { projectKey: 'OA', start: 4, runId: first.runId });
    ok(second.next === 8 && second.runId === first.runId && head('OA').by === 'u1', 'owner: the person who started the load carries it on');

    const c0 = creates();
    const intruder = await tryCall('loadGraveyard', { projectKey: 'OA', start: 8, runId: first.runId }, 'u2');
    const guess = await tryCall('loadGraveyard', { projectKey: 'OA', start: 8, runId: 'r-0000000000' }, 'u2');
    const leak = [first.runId, 'u1', head('OA').runId].some((s) => intruder.e && intruder.e.message.includes(s));
    ok(intruder.e && intruder.e.code === 'not-owner' && intruder.e.status === 403 && guess.e && guess.e.message === intruder.e.message && guess.e.code === intruder.e.code && !leak && creates() === c0, 'owner: another person is refused, with the same answer whether or not they know the run id, and the answer names no run or owner');

    const noIdentity = await tryCtx('loadGraveyard', { projectKey: 'OA', start: 8, runId: first.runId }, {});
    const noIdentityT = await tryCtx('sampleTarget', { projectKey: 'OA' }, {});
    const noIdentityT2 = await tryCtx('sampleTarget', { projectKey: 'OA', accountId: 'u1' }, {});
    ok([noIdentity, noIdentityT, noIdentityT2].every((x) => x.e && x.e.code === 'no-user') && creates() === c0, 'owner: with no trusted identity, nothing is checked out or created (an account id in the payload doesn\'t count)');

    const spoof = await tryCall('loadGraveyard', { projectKey: 'OA', start: 8, runId: first.runId, accountId: 'u1', by: 'u1' }, 'u2');
    proj('OB');
    const spoofT = await call('sampleTarget', { projectKey: 'OB', accountId: 'u2' }, 'u1');
    ok(spoof.e && spoof.e.code === 'not-owner' && fake.store.get(`sample-confirm:${spoofT.confirmId}`).by === 'u1' && creates() === c0, 'owner: an account id sent by the page never overrides the trusted one');

    const badShape = await tryCall('loadGraveyard', { projectKey: 'OA', start: 8, runId: '../../etc' });
    const noRunId = await tryCall('loadGraveyard', { projectKey: 'OA', start: 8 });
    const wrongRun = await tryCall('loadGraveyard', { projectKey: 'OA', start: 8, runId: 'r-ffffffffffffffffffff' });
    const noRun = await tryCall('loadGraveyard', { projectKey: 'OB', start: 4, runId: first.runId });
    ok(badShape.e && badShape.e.code === 'no-run-id' && noRunId.e && noRunId.e.code === 'no-run-id' && wrongRun.e && wrongRun.e.code === 'bad-run' && noRun.e && noRun.e.code === 'no-run' && creates() === c0, 'owner: a bad, missing or wrong run id, or one for a project with no run, is refused');

    const loaderMix = await loadDemoBatch(who(), { projectKey: 'OA', start: 8, runId: first.runId, accountId: 'u1' }).then(() => null, (e) => e.code);
    const demoFacts = await confirmDemo(who(), { projectKey: 'OA', accountId: 'u1' });
    ok(loaderMix === 'not-owner' && demoFacts.blocked === 'other-run' && !demoFacts.confirmId && creates() === c0, 'owner: the other sample loader can\'t continue this run, and gets no confirmation for this project');

    // Even when the owner's worker has gone quiet, another person can't take the run over.
    const n = await sampleload.currentGen('OA');
    const sk = sampleload.stateKey('OA', n);
    fake.store.set(sk, { ...fake.store.get(sk), status: 'running', at: Date.now() - 60 * 60 * 1000 });
    const quietTake = await tryCall('loadGraveyard', { projectKey: 'OA', start: 8, runId: first.runId }, 'u2');
    const otherFacts = await call('sampleTarget', { projectKey: 'OA' }, 'u2');
    ok(quietTake.e && quietTake.e.code === 'not-owner' && otherFacts.blocked === 'other-run' && !otherFacts.confirmId && head('OA').by === 'u1' && creates() === c0, 'owner: no silent takeover by another person, even of a run that has gone quiet');
    const last = await runOn('OA', { next: 8, runId: first.runId });
    ok(last.next === null && sampleIn('OA').length === 41 && noCopies('OA'), 'owner: the owner finishes the run: 41 items, no copies');
  }

  /* ================= P1: generations fence a stale worker ================= */
  {
    // Exactly the audit's interleaving: A claims, A pauses, B takes over after the stale period, B updates,
    // A resumes and is refused without overwriting B. The pause is a gate in the batch's item loop.
    proj('FX');
    const r0 = await call('loadGraveyard', { projectKey: 'FX', start: 0, confirmId: await confirmFor('FX') });
    const g = gate();
    const paused = gate();
    let aGen = null;
    let seen = 0;
    sampleload.hooks.beforeItem = async ({ projectKey, gen }) => {
      if (projectKey !== 'FX') return;
      if (aGen === null) aGen = gen;
      if (gen === aGen && ++seen === 2) { paused.open(); await g.wait; } // A has made one item; it stops before the second
    };
    const aRun = call('loadGraveyard', { projectKey: 'FX', start: 4, runId: r0.runId }).then((r) => ({ r }), (e) => ({ e }));
    await paused.wait;
    const itemsWhilePaused = sampleIn('FX').length;
    // While A is alive and recent, B is refused: a lease is respected while it is fresh.
    const early = await tryCall('loadGraveyard', { projectKey: 'FX', start: 4, runId: r0.runId });
    ok(early.e && early.e.code === 'busy' && itemsWhilePaused === 5, `fence: while A holds the batch and was heard from recently, B is refused (${early.e && early.e.code}); A made 1 item so far`);
    // The stale period passes (the lock time is set to zero, not slept through). B takes over and finishes the batch.
    const lockMs = sampleload.timing.LOCK_MS;
    sampleload.timing.LOCK_MS = 0;
    const b = await call('loadGraveyard', { projectKey: 'FX', start: 4, runId: r0.runId });
    sampleload.timing.LOCK_MS = lockMs;
    const bGen = await sampleload.currentGen('FX');
    const bState = JSON.stringify(fake.store.get(sampleload.stateKey('FX', bGen)));
    ok(b.next === 8 && bGen === aGen + 1 && sampleIn('FX').length === 8 && noCopies('FX'), `fence: B claimed generation ${bGen} (A had ${aGen}) and finished the batch: 8 items, no copies`);
    // A wakes up.
    g.open();
    const a = await aRun;
    sampleload.hooks.beforeItem = null;
    ok(a.e && a.e.code === 'fenced' && sampleIn('FX').length === 8 && noCopies('FX'), `fence: A resumes and is stopped before its next item (${a.e && a.e.code}); still 8 items`);
    ok(JSON.stringify(fake.store.get(sampleload.stateKey('FX', bGen))) === bState && (await sampleload.readState('FX')).next === 8, 'fence: B\'s recorded progress is exactly as B left it');
    const direct = await sampleload.writeState('FX', aGen, { next: 0, status: 'running' }).then(() => null, (e) => e.code);
    ok(direct === 'fenced' && JSON.stringify(fake.store.get(sampleload.stateKey('FX', bGen))) === bState, 'fence: a write from the old generation is refused; it never touches the newer generation\'s key');
    const replay = await call('loadGraveyard', { projectKey: 'FX', start: 4, runId: r0.runId });
    ok(replay.replayed && replay.next === 8 && sampleIn('FX').length === 8, 'fence: the fenced worker did not free B\'s finished batch: asking again returns B\'s recorded answer');
    // A duplicate batch at once: one runs, nothing is made twice.
    const twin = await Promise.all([0, 1].map(() => call('loadGraveyard', { projectKey: 'FX', start: 8, runId: r0.runId }).then((r) => r, (e) => ({ err: e.code }))));
    ok(twin.filter((x) => x.err === 'busy').length === 1 && sampleIn('FX').length === 12 && noCopies('FX'), `fence: the same batch twice at once: one runs, 12 items, no copies (${twin.map((x) => x.err || 'ran').join(', ')})`);
    const fin = await runOn('FX', { next: 12, runId: r0.runId });
    ok(fin.next === null && sampleIn('FX').length === 41 && noCopies('FX'), 'fence: the run then finishes: 41 items, no copies');
    const src = read('src', 'service', 'sampleload.js');
    ok(/stillCurrent\(projectKey, gen\)/.test(src) && /genKey\(projectKey, n \+ 1\)/.test(src), 'fence: every item and every progress write checks the generation; each claim is a create-only new generation');
  }

  /* ================= P2: the panel's Link button ================= */
  {
    proj('LB', 3);
    const ctx = (k, u = 'u1') => ({ accountId: u, extension: { issue: { key: k }, project: { key: 'LB' } } });
    const p0 = posts();
    const unconfirmed = await tryCtx('link', { from: 'LB-901', to: 'LB-902' }, ctx('LB-901'));
    const forged = await tryCtx('link', { from: 'LB-903', to: 'LB-902', confirmed: true }, ctx('LB-901'));
    const noPanel = await tryCtx('link', { from: 'LB-901', to: 'LB-902', confirmed: true }, { accountId: 'u1' });
    const noUser = await tryCtx('link', { to: 'LB-902', confirmed: true }, { extension: { issue: { key: 'LB-901' } } });
    const self = await tryCtx('link', { to: 'LB-901', confirmed: true }, ctx('LB-901'));
    const unreadable = await tryCtx('link', { to: 'LB-999', confirmed: true }, ctx('LB-901'));
    ok([unconfirmed, forged, noPanel, noUser, self, unreadable].every((x) => x.e) && posts() === p0 && relates('LB-901', 'LB-902').length === 0 && relates('LB-903', 'LB-902').length === 0, 'link button: nothing is linked without the confirm step, with a work item other than the panel\'s own, outside the panel, without a trusted user, to itself, or to an item the person can\'t open');
    ok(/LB-903/.test(forged.e.message) && /LB-901/.test(forged.e.message), 'link button: a forged "from" is refused and named');
    const log0 = (fake.store.get('activity:log') || []).length;
    const made = await call('link', { from: 'LB-901', to: 'LB-902', confirmed: true }, 'u1').catch(() => null);
    const made2 = await defs.link({ payload: { to: 'LB-902', confirmed: true }, context: ctx('LB-901') });
    const log = fake.store.get('activity:log') || [];
    const entries = log.slice(log0).filter((x) => x.type === 'link');
    ok(made === null && made2.ok && made2.from === 'LB-901' && made2.to === 'LB-902' && made2.type === 'Relates' && relates('LB-901', 'LB-902').length === 1, 'link button: with the panel context and the confirm step, one Relates link from the panel\'s item to the other');
    ok(entries.length === 1 && entries[0].key === 'LB-902' && entries[0].newKey === 'LB-901' && entries[0].by === 'u1' && entries[0].via === 'button', 'link button: the link is recorded in Activity, with who pressed it');
    const again = await defs.link({ payload: { to: 'LB-902', confirmed: true }, context: ctx('LB-901') });
    ok(again.existed && relates('LB-901', 'LB-902').length === 1 && (fake.store.get('activity:log') || []).slice(log0).filter((x) => x.type === 'link').length === 1, 'link button: pressing again makes no second link and no second Activity entry');
    const panel = read('src', 'frontend', 'panel.jsx');
    ok(/Confirm link/.test(panel) && /relates to/.test(panel) && /confirmed: true/.test(panel), 'link button: the panel asks "relates to" with both keys and a Confirm link button before calling the server');
    ok(/separate write path/i.test(read('src', 'index.js')), 'link button: the code documents it as a separate, user-triggered write path');
  }

  /* ================= P2: two link requests for the same pair ================= */
  {
    const save = { ...jira.linkTiming };
    jira.linkTiming.WAIT_MS = 2;
    jira.linkTiming.WAIT_STEPS = 200;
    // Both directions at once. Fake Jira, like real Jira, would accept A->B and B->A as two links, so only the
    // pair lock stops the second one.
    const x = strongIdea('LC', 1);
    const g = gate();
    const held = gate();
    let holds = 0;
    fake.beforeLinkPost = async () => { if (++holds === 1) { held.open(); await g.wait; } };
    const p0 = posts();
    const one = jira.linkRelated(who(), x.blocker, x.idea);
    await held.wait;
    const two = jira.linkRelated(who(), x.idea, x.blocker);
    await flush();
    const postsWhileHeld = holds;
    g.open();
    const [r1, r2] = await Promise.all([one, two]);
    fake.beforeLinkPost = null;
    ok(postsWhileHeld === 1 && r1.linked && r2.linked && r2.existed && posts() === p0 + 1 && relates(x.blocker, x.idea).length === 1, `link lock: two requests for one pair at once (either way round): one post, one link (posts ${posts() - p0})`);
    ok(!fake.store.has(jira.linkLockKey(x.blocker, x.idea)), 'link lock: the lock is freed after the link');

    // The holder doesn't finish while the other waits: the other gives up without posting.
    const y = strongIdea('LC', 2);
    const g2 = gate();
    const held2 = gate();
    fake.beforeLinkPost = async () => { held2.open(); await g2.wait; };
    jira.linkTiming.WAIT_STEPS = 3;
    const slow = jira.linkRelated(who(), y.blocker, y.idea);
    await held2.wait;
    const p1 = posts();
    const busy = await jira.linkRelated(who(), y.idea, y.blocker).then(() => null, (e) => e.code);
    fake.beforeLinkPost = null;
    g2.open();
    await slow;
    ok(busy === 'link-busy' && posts() === p1 + 1 && relates(y.blocker, y.idea).length === 1, 'link lock: a request that can\'t see the other one finish says "busy" and posts nothing; one link');
    jira.linkTiming.WAIT_STEPS = 200;

    // A lock left by a request that stopped: taken over once after LINK_LOCK_MS, one link.
    const z = strongIdea('LC', 3);
    fake.store.set(jira.linkLockKey(z.blocker, z.idea), { at: Date.now() - jira.LINK_LOCK_MS - 1000 });
    const p2 = posts();
    const took = await jira.linkRelated(who(), z.blocker, z.idea);
    ok(took.linked && posts() === p2 + 1 && relates(z.blocker, z.idea).length === 1, 'link lock: a stale lock is taken over once and the link is made once');

    // Storage for the lock fails: nothing is posted.
    const w = strongIdea('LC', 4);
    fake.kvsFailSet = (k) => k.startsWith('link-lock:');
    const p3 = posts();
    const sf = await jira.linkRelated(who(), w.blocker, w.idea).then(() => null, (e) => e.code);
    fake.kvsFailSet = null;
    ok(sf === 'link-storage' && posts() === p3 && relates(w.blocker, w.idea).length === 0, 'link lock: storage that fails stops the link before anything is posted');

    // Ambiguous answers under the lock: lost answer and a "duplicate" error both read back to one link.
    const v = strongIdea('LC', 5);
    fake.loseNextLinkAnswer = true;
    const lost = await jira.linkRelated(who(), v.blocker, v.idea);
    fake.dupLinkAnswer = 400;
    const dup = await jira.linkRelated(who(), v.blocker, v.idea);
    fake.dupLinkAnswer = null;
    ok(lost.recovered && dup && dup.existed && relates(v.blocker, v.idea).length === 1 && !fake.store.has(jira.linkLockKey(v.blocker, v.idea)), 'link lock: a lost answer is read back; a repeat finds the link; one link; the lock is freed after an error too');

    // The follow-up task: its link is delayed by another request holding the lock. One task, then one link.
    const f = strongIdea('LD', 1);
    const pf = await call('followUpPreview', { key: f.idea });
    fake.store.set(jira.linkLockKey(f.idea, 'LD-0'), { at: Date.now() }); // unrelated pair: no effect
    const c0 = creates();
    const g3 = gate();
    const held3 = gate();
    fake.beforeLinkPost = async () => { held3.open(); await g3.wait; };
    const firstPress = call('followUp', { key: f.idea, proposalId: pf.proposalId, payloadHash: pf.payloadHash });
    await held3.wait;
    fake.beforeLinkPost = null;
    const secondPress = call('followUp', { key: f.idea, proposalId: pf.proposalId, payloadHash: pf.payloadHash }).catch((e) => ({ err: e.code || e.message }));
    await flush();
    g3.open();
    const [m1, m2] = await Promise.all([firstPress, secondPress]);
    ok(creates() === c0 + 1 && m1.created && m1.linked && !m2.created && (m2.err === 'busy' || m2.key === m1.key) && relates(m1.key, f.idea).length === 1, `follow-up: a second press while the first one's link is still on its way: one task, one link (tasks ${creates() - c0}; second press: ${m2.err || 'same task'})`);

    // The link can't be made now (another request holds the pair): the task is made once and keeps Retry the link.
    const h = strongIdea('LD', 2);
    const ph = await call('followUpPreview', { key: h.idea });
    jira.linkTiming.WAIT_STEPS = 2;
    const c1 = creates();
    const realKvs = require('@forge/kvs').kvs;
    const origSet = realKvs.set;
    // Hold the pair's lock as soon as the task exists (its key is known only then).
    realKvs.set = async function (k, val, o) { const out = await origSet.call(this, k, val, o); if (k === `followup:${h.idea}` && val && val.key && val.state === 'created') fake.store.set(jira.linkLockKey(val.key, h.idea), { at: Date.now() }); return out; };
    const blocked = await call('followUp', { key: h.idea, proposalId: ph.proposalId, payloadHash: ph.payloadHash });
    realKvs.set = origSet;
    const againPress = await call('followUp', { key: h.idea, proposalId: ph.proposalId, payloadHash: ph.payloadHash }).catch((e) => ({ err: e.message }));
    ok(blocked.created && blocked.linked === false && creates() === c1 + 1 && fake.store.get(`followup:${h.idea}`).state === 'link-failed' && againPress && !againPress.created && creates() === c1 + 1, 'follow-up: when the link is held up, the task is made once and kept as "link failed"; pressing again makes no second task');
    fake.store.delete(jira.linkLockKey(blocked.key, h.idea));
    const retry = await call('retryFollowUpLink', { key: h.idea });
    const retry2 = await call('retryFollowUpLink', { key: h.idea });
    ok(retry.linked && retry2.linked && relates(blocked.key, h.idea).length === 1 && creates() === c1 + 1, 'follow-up: Retry the link then links it once; again changes nothing');
    Object.assign(jira.linkTiming, save);
  }

  /* ================= Regression spot checks ================= */
  {
    ok(defs.postNote === undefined && defs.loadDemo === undefined, 'regression: the one-click postNote resolver and the unused loadDemo resolver stay removed');
    const m = read('manifest.yml');
    const scopes = (m.match(/scopes:\n((?:\s+- .*\n)+)/) || [])[1] || '';
    ok(scopes.split('\n').filter((l) => l.trim()).map((l) => l.replace(/[-\s]/g, '')).sort().join(',') === 'read:jirauser,read:jirawork,storage:app,write:jirawork' && !/scheduledTrigger|app\.rovo|llm|external/i.test(m), 'regression: still exactly the four scopes; no scheduled jobs, external calls, app.rovo or LLM');
    ok(/^2\.(2[4-9]|[3-9]\d)\.\d+$/.test(require('../src/version').APP_VERSION) && require('../src/version').APP_VERSION === require('../package.json').version, `version 2.24.0 or later (now ${require('../src/version').APP_VERSION}), the same in version.js and package.json`);
    const v31 = read('test', 'v31.test.js');
    const v31Before = 89; // ok() calls in test/v31.test.js as delivered in v31 (it ran 95 checks); v32 added one
    ok((v31.match(/\bok\(/g) || []).length >= v31Before, `regression: the v31 test file still has all its checks (${(v31.match(/\bok\(/g) || []).length} ok() calls, at least ${v31Before})`);
    ok(!/require\('node-fetch'|axios|https\.request/.test(read('src', 'service', 'jira.js') + read('src', 'service', 'sampleload.js')), 'regression: no outside network calls were added');
  }

  console.log(`
What these tests can't prove (fake Jira and fake Forge storage), to check on a real staging site:
 - Forge storage: that a create-only set (keyPolicy FAIL_IF_EXISTS) is atomic when two real Forge functions race
   on the same key; and what a real storage outage looks like (here it is a thrown error).
 - Forge's resolver context: that context.accountId and context.extension.issue.key are always present and can't
   be changed by the page (here the test supplies them).
 - Real time: the 10-minute confirmation expiry, the 90-second batch lease and the 60-second link lock under real
   function timeouts (here the clock is moved or the lock time is set, not waited out).
 - Real Jira: how it answers a duplicate Relates link or one made the other way round, how long a new link or work
   item takes to show in search, and whether a create whose answer was lost later appears.
 - The residual window: between a worker's generation check and its own progress write, or between the link
   re-check and the post. Writes go only to the worker's own generation key, and items are create-only, so this
   can't overwrite newer progress or duplicate an item; it is still worth a two-tab staging run.`);
  console.log(fails ? `v32: ${fails} FAILED of ${count}` : `v32: all passed (${count} checks)`);
  if (fails) process.exit(1);
})().catch((e) => { console.log('FAIL crashed: ' + (e && e.stack)); process.exit(1); });
