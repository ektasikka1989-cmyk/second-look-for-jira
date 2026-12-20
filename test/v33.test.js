'use strict';
// v33: the last two concurrency corrections, plus the checks behind the v33 UI pass.
//   C1  the sample loader fences a stale worker at every Jira write, not only before each item
//   C2  the link lock: a token per owner, a new generation per takeover, and only the newest owner may release
//   UI  the four state names, the queue view, the counts and the plain-language errors come from one design module
// Every interleaving here is driven by hooks that hold a worker at a named point (never by sleeping and hoping).
// All of it runs against fake Jira and fake Forge storage. What that can't prove is printed at the end.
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
const api = require('@forge/api');
const jira = require('../src/service/jira');
const sampleload = require('../src/service/sampleload');
const graveLoader = require('../src/service/graveyard').loader;

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const call = (name, payload = {}, who = 'u1') => defs[name]({ payload, context: { accountId: who } });
const tryCall = (...a) => call(...a).then((v) => ({ v }), (e) => ({ e }));
const who = () => api.asUser();
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const issue = (k) => fake.issues.find((i) => i.key === k);
const gate = () => { let open; const wait = new Promise((r) => { open = r; }); return { wait, open }; };
/** A hold point that must be reached: if the code never gets there, the test fails instead of hanging. */
const reached = (g, what) => { let t; const late = new Promise((_, no) => { t = setTimeout(() => no(new Error(`hold point never reached: ${what}`)), 5000); }); return Promise.race([g.wait.then((v) => { clearTimeout(t); return v; }), late]); };
let finished = false;
process.on('exit', () => { if (!finished) { console.log('FAIL v33: the run stopped part way, so not every check ran'); process.exitCode = 1; } });
const flush = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const st = { todo: { name: 'To Do', statusCategory: { key: 'new' } } };
const proj = (k) => fake.issues.push({ key: `${k}-0`, fields: { summary: 'placeholder', project: { key: k }, labels: ['not-sample'], issuetype: { name: 'Task' }, status: st.todo, resolution: null, created: '2026-01-01T00:00:00.000Z', issuelinks: [], comment: { comments: [] } } });
const inProject = (k) => fake.issues.filter((i) => i.fields.project && i.fields.project.key === k);
const sampleIn = (k) => inProject(k).filter((i) => (i.fields.labels || []).includes('second-look-demo'));
const noCopies = (k) => new Set(sampleIn(k).map((i) => i.fields.summary)).size === sampleIn(k).length;
const confirmFor = async (k) => { const f = await call('sampleTarget', { projectKey: k, includeExisting: true }); return f.confirmId; };
const runOn = async (k, r) => { for (let i = 0; i < 40 && r.next !== null; i++) r = await call('loadGraveyard', { projectKey: k, start: r.next, runId: r.runId }); return r; };
const isWrite = (c) => /^(POST|PUT|DELETE) /.test(c) && !/\/search\/jql/.test(c);
const writesSince = (mark) => fake.calls.slice(mark).filter(isWrite);

sampleload.timing.AFTER_CLOSE_MS = 5;
const PLAN = graveLoader.plan();
const ITEM = PLAN[13]; // two comments, closed, and linked to its blocker (PLAN[0]): every kind of write

/** A project with the first three batches loaded (items 0 to 11), so batch 12 has blockers to link to. */
async function setup(P) {
  proj(P);
  let r = await call('loadGraveyard', { projectKey: P, start: 0, confirmId: await confirmFor(P) });
  const runId = r.runId;
  while (r.next !== null && r.next < 12) r = await call('loadGraveyard', { projectKey: P, start: r.next, runId });
  return runId;
}

/** Holds the first worker (generation) to reach `step` for `itemId` in project P. */
function pauseAt(P, step, itemId = ITEM.id) {
  const g = gate();
  const hit = gate();
  let gen = null;
  let done = false;
  sampleload.hooks.at = async (s, info) => {
    if (done || info.projectKey !== P || s !== step || (itemId && info.itemId && info.itemId !== itemId)) return;
    if (gen === null) gen = info.gen;
    if (info.gen !== gen) return;
    done = true;
    hit.open();
    await g.wait;
  };
  return { hit: reached(hit, `${P} ${step}`), release: g.open, gen: () => gen };
}

/** Holds the first Jira request that matches (it has been sent; fake Jira hasn't acted on it yet). */
function holdRequest(match) {
  const g = gate();
  const hit = gate();
  let done = false;
  fake.beforeRequest = async (method, p, body) => {
    if (done || !match(method, p, body)) return;
    done = true;
    hit.open();
    await g.wait;
  };
  return { hit: reached(hit, 'a held Jira request'), release: g.open };
}

/** A newer worker takes the run over: the quiet period is set to zero, not slept through. */
async function takeOver(P, runId, start = 12) {
  const save = sampleload.timing.LOCK_MS;
  sampleload.timing.LOCK_MS = 0;
  try { return await tryCall('loadGraveyard', { projectKey: P, start, runId }); } finally { sampleload.timing.LOCK_MS = save; }
}

const keyOf = (P, item) => { const it = sampleIn(P).find((i) => i.fields.summary === item.summary); return it ? it.key : null; };
const tagsOn = (k) => (issue(k).fields.comment.comments || []).map((c) => ((c.properties || []).find((p) => p.key === sampleload.PROPERTY) || {}).value).filter(Boolean).map((v) => v.n);
const transitionsOn = (k) => fake.calls.filter((c) => c === `POST /rest/api/3/issue/${k}/transitions`).length;
const blocksOn = (blocked, blocker) => (issue(blocked).fields.issuelinks || []).filter((l) => l.type.name === 'Blocks' && l.inwardIssue && l.inwardIssue.key === blocker).length;
const wrongWay = (blocked, blocker) => (issue(blocked).fields.issuelinks || []).filter((l) => l.type.name === 'Blocks' && l.outwardIssue && l.outwardIssue.key === blocker).length;

/** Everything the finished load must hold: 41 items, no copies, each comment once, each item closed once, one link each. */
function wholeAndOnce(P, refused = {}) {
  const problems = [];
  if (sampleIn(P).length !== 41) problems.push(`${sampleIn(P).length} items`);
  if (!noCopies(P)) problems.push('copies');
  for (const item of PLAN) {
    const k = keyOf(P, item);
    if (!k) { problems.push(`missing ${item.id}`); continue; }
    const tags = tagsOn(k);
    const want = (item.comments || []).length + (item.after || []).length;
    if (tags.length !== want || new Set(tags).size !== tags.length) problems.push(`${item.id} comments ${tags.join('|')}`);
    // `refused` counts transition requests Jira answered with an error (nothing changed), which the call log still lists.
    const closes = transitionsOn(k) - (refused[item.id] || 0);
    if (closes !== 1) problems.push(`${item.id} closed ${closes} times`);
    if (item.blockedBy && !item.linkInText) {
      const bk = keyOf(P, PLAN.find((x) => x.id === item.blockedBy));
      if (blocksOn(k, bk) !== 1 || wrongWay(k, bk) !== 0) problems.push(`${item.id} links ${blocksOn(k, bk)}/${wrongWay(k, bk)}`);
    }
  }
  return problems;
}

/**
 * The pattern every case below follows: Worker A runs batch 12 and is held at a point; Worker B takes over;
 * A resumes. Returns what each worker got, the Jira writes A made after it resumed, and the problems (if any)
 * once the load is finished from there.
 */
async function race(P, holdA, { afterB = null } = {}) {
  const runId = await setup(P);
  const h = holdA(P);
  const aRun = tryCall('loadGraveyard', { projectKey: P, start: 12, runId });
  await h.hit;
  const b = await takeOver(P, runId);
  if (afterB) await afterB(b);
  const mark = fake.calls.length;
  h.release();
  const a = await aRun;
  sampleload.hooks.at = null;
  fake.beforeRequest = null;
  const aWrites = writesSince(mark);
  let fin = b.v && b.v.next !== undefined ? b.v : null;
  if (!fin) { const c = await takeOver(P, runId); fin = c.v || null; } // B was told to wait: a later worker carries on
  if (fin && fin.next !== null) fin = await runOn(P, fin);
  return { a, b, aWrites, fin, problems: wholeAndOnce(P) };
}
const codeOf = (x) => x && x.e && x.e.code;

(async () => {
  /* ================= C1: the sample loader, paused at each point ================= */
  {
    // 1. After the per-item generation check (the v32 check alone): A is paused right after it.
    const r1 = await race('PA', (P) => pauseAt(P, 'after-check'));
    ok(r1.b.v && r1.b.v.next === 16 && codeOf(r1.a) === 'fenced' && r1.aWrites.length === 0 && r1.problems.length === 0,
      `fence 1, after the generation check: B finishes the batch, A resumes and is fenced with no Jira write (${codeOf(r1.a)}, ${r1.aWrites.length} writes); load whole, each write once ${r1.problems.join('; ')}`);

    // 2a. Before issue creation (before the item's record is claimed).
    const r2 = await race('PB', (P) => pauseAt(P, 'create'));
    ok(r2.b.v && r2.b.v.next === 16 && codeOf(r2.a) === 'fenced' && r2.aWrites.length === 0 && r2.problems.length === 0,
      `fence 2a, before the create: A makes nothing after resuming (${r2.aWrites.length} writes); one work item each ${r2.problems.join('; ')}`);

    // 2b. Between claiming the item and sending the create: A gives its claim back unsent, so B is not held up.
    const r2b = await race('PC', (P) => pauseAt(P, 'create:send'));
    // B can't tell a paused A from one whose create is on its way, so it waits rather than create; A then wakes,
    // is fenced, gives its claim back unsent, and the next worker creates the item once.
    ok(codeOf(r2b.b) === 'unsure' && codeOf(r2b.a) === 'fenced' && r2b.aWrites.length === 0 && r2b.problems.length === 0 && r2b.fin && r2b.fin.next === null,
      `fence 2b, after claiming the item, before sending: B waits (${codeOf(r2b.b)}); A sends nothing and gives its claim back; the next worker carries on ${r2b.problems.join('; ')}`);

    // 2c. During issue creation: A's create has been sent and Jira hasn't acted on it yet when B takes over.
    let created2c = null;
    const r2c = await race('PD', (P) => holdRequest((m, p, body) => m === 'POST' && p === '/rest/api/3/issue' && body.fields.project.key === P && body.fields.summary === ITEM.summary), {
      afterB: async () => { created2c = sampleIn('PD').filter((i) => i.fields.summary === ITEM.summary).length; },
    });
    const k2c = keyOf('PD', ITEM);
    ok(codeOf(r2c.b) === 'unsure' && created2c === 0 && codeOf(r2c.a) === 'fenced' && r2c.aWrites.length === 0 && r2c.problems.length === 0 && fake.store.get(sampleload.itemKey('PD', 'graveyard', ITEM.id)).key === k2c,
      `fence 2c, create in flight: B sees A's unanswered claim and creates nothing (${codeOf(r2c.b)}); A's create lands, A records its key and stops (${codeOf(r2c.a)}, ${r2c.aWrites.length} more writes); one work item ${r2c.problems.join('; ')}`);

    // 3. Before comment creation.
    const r3 = await race('PE', (P) => pauseAt(P, 'comment'));
    ok(r3.b.v && codeOf(r3.a) === 'fenced' && r3.aWrites.length === 0 && r3.problems.length === 0,
      `fence 3, before a comment: A posts nothing after resuming; each comment once ${r3.problems.join('; ')}`);

    // 3b. A comment in flight: B must not post the same comment again.
    const r3b = await race('PF', (P) => holdRequest((m, p) => m === 'POST' && /\/comment$/.test(p) && (() => { const it = issue(p.split('/')[5]); return it && it.fields.project.key === P && it.fields.summary === ITEM.summary; })()));
    ok(codeOf(r3b.b) === 'unsure' && codeOf(r3b.a) === 'fenced' && r3b.aWrites.length === 0 && r3b.problems.length === 0,
      `fence 3b, comment in flight: B waits instead of posting it again (${codeOf(r3b.b)}); A's comment lands, A posts no second one (${codeOf(r3b.a)}) ${r3b.problems.join('; ')}`);

    // 4. Before the workflow transition (at the claim, and at the re-check inside closeIssue just before the post).
    const r4 = await race('PG', (P) => pauseAt(P, 'transition'));
    const r4b = await race('PH', (P) => pauseAt(P, 'transition:post'));
    ok(r4.b.v && codeOf(r4.a) === 'fenced' && r4.aWrites.length === 0 && r4.problems.length === 0 && codeOf(r4b.a) === 'fenced' && r4b.aWrites.length === 0 && r4b.problems.length === 0,
      `fence 4, before the transition (both checks): A closes nothing after resuming; each item closed once ${[...r4.problems, ...r4b.problems].join('; ')}`);

    // 4c. A transition in flight: B reads the status first and waits on A's claim.
    const r4c = await race('PI', (P) => holdRequest((m, p) => m === 'POST' && /\/transitions$/.test(p) && (() => { const it = issue(p.split('/')[5]); return it && it.fields.project.key === P && it.fields.summary === ITEM.summary; })()));
    ok(codeOf(r4c.b) === 'unsure' && codeOf(r4c.a) === 'fenced' && r4c.aWrites.length === 0 && r4c.problems.length === 0,
      `fence 4c, transition in flight: B doesn't send a second one (${codeOf(r4c.b)}); closed once ${r4c.problems.join('; ')}`);

    // 5. Before Blocks link creation.
    const r5 = await race('PJ', (P) => pauseAt(P, 'link'));
    ok(r5.b.v && codeOf(r5.a) === 'fenced' && r5.aWrites.length === 0 && r5.problems.length === 0,
      `fence 5, before the link: A links nothing after resuming; one Blocks link, none the wrong way ${r5.problems.join('; ')}`);

    // 5b. A link in flight: B waits on A's claim instead of posting its own.
    const r5b = await race('PK', (P) => holdRequest((m, p, body) => m === 'POST' && p === '/rest/api/3/issueLink' && body.type.name === 'Blocks' && (() => { const it = issue(body.outwardIssue.key); return it && it.fields.project.key === P; })()));
    ok(codeOf(r5b.b) === 'unsure' && codeOf(r5b.a) === 'fenced' && r5b.aWrites.length === 0 && r5b.problems.length === 0,
      `fence 5b, link in flight: B posts no second link (${codeOf(r5b.b)}); one link ${r5b.problems.join('; ')}`);

    // 6. Before item completion: A must not write the item's done record over B's.
    let recB = null;
    const r6 = await race('PL', (P) => pauseAt(P, 'item-done'), { afterB: async () => { recB = JSON.stringify(fake.store.get(sampleload.itemKey('PL', 'graveyard', ITEM.id))); } });
    ok(r6.b.v && codeOf(r6.a) === 'fenced' && r6.aWrites.length === 0 && r6.problems.length === 0 && JSON.stringify(fake.store.get(sampleload.itemKey('PL', 'graveyard', ITEM.id))) === recB,
      `fence 6, before item completion: A writes no done record; B's record is exactly as B left it ${r6.problems.join('; ')}`);

    // 7. Before batch completion: A must not write its answer over B's finished batch.
    let batchB = null;
    const runIdOf = (P) => fake.store.get(sampleload.runKey(P)).runId;
    const bk = (P) => `sample-batch:${P}:${runIdOf(P)}:12`;
    const r7 = await race('PM', (P) => pauseAt(P, 'batch-done', null), { afterB: async () => { batchB = JSON.stringify(fake.store.get(bk('PM'))); } });
    ok(r7.b.v && codeOf(r7.a) === 'fenced' && r7.aWrites.length === 0 && JSON.stringify(fake.store.get(bk('PM'))) === batchB && r7.problems.length === 0,
      `fence 7, before batch completion: A's answer never replaces B's recorded batch ${r7.problems.join('; ')}`);

    // 8. A stale worker whose in-flight request fails must not free the newer worker's batch claim.
    {
      const P = 'PN';
      const runId = await setup(P);
      const h = holdRequest((m, p) => m === 'POST' && /\/transitions$/.test(p) && (() => { const it = issue(p.split('/')[5]); return it && it.fields.project.key === P && it.fields.summary === ITEM.summary; })());
      const aRun = tryCall('loadGraveyard', { projectKey: P, start: 12, runId });
      await h.hit;
      const b = await takeOver(P, runId); // waits on A's claim ('unsure') and frees its own claim
      const c = pauseAt(P, 'after-check', PLAN[12].id); // C takes over and is held at its first item
      const save = sampleload.timing.LOCK_MS;
      sampleload.timing.LOCK_MS = 0;
      const cRun = tryCall('loadGraveyard', { projectKey: P, start: 12, runId });
      await c.hit;
      sampleload.timing.LOCK_MS = save;
      const claimC = JSON.stringify(fake.store.get(`sample-batch:${P}:${runId}:12`));
      fake.failAll = 500; // A's held transition now comes back as a Jira error
      h.release();
      const a = await aRun;
      fake.failAll = null;
      fake.beforeRequest = null;
      const claimAfter = JSON.stringify(fake.store.get(`sample-batch:${P}:${runId}:12`));
      c.release();
      const cr = await cRun;
      sampleload.hooks.at = null;
      const fin = cr.v ? await runOn(P, cr.v) : null;
      const problems = wholeAndOnce(P, { [ITEM.id]: 1 }); // A's transition was answered 500: it changed nothing
      ok(codeOf(b) === 'unsure' && a.e && a.e.code !== 'fenced' && claimAfter === claimC && !!claimC && cr.v && fin && fin.next === null && problems.length === 0,
        `fence 8, stale worker's error: A gets Jira's error (${a.e && (a.e.code || a.e.status)}) but leaves C's batch claim alone; C finishes ${problems.join('; ')}`);
    }

    const src = read('src', 'service', 'sampleload.js');
    const guards = ['create', 'create:send', 'comment', 'transition', 'transition:post', 'link', 'item-done', 'batch-done'].filter((s) => src.includes(`'${s}'`) || (s.endsWith(':send') && src.includes('`${step}:send`')));
    ok(guards.length === 8 && /async function guard\(ctx, step/.test(src) && /claimWrite/.test(src) && /What can't be fenced/.test(src), `fence: the source guards every kind of write (${guards.length} of 8 points) and documents what can't be fenced`);
    ok(/FAIL_IF_EXISTS/.test(src) && /itemKey\(projectKey, loader\.name, item\.id\)/.test(src) && /PROPERTY/.test(src) && /findMade/.test(src), 'fence: create-only item records, operation markers, comment properties and recovery stay in place');
  }

  /* ================= C2: the link lock ================= */
  {
    const save = { ...jira.linkTiming };
    jira.linkTiming.WAIT_MS = 2;
    jira.linkTiming.WAIT_STEPS = 3;
    const relates = (x, y) => ((issue(x) && issue(x).fields.issuelinks) || []).filter((l) => l.type.name === 'Relates' && ((l.outwardIssue && l.outwardIssue.key === y) || (l.inwardIssue && l.inwardIssue.key === y)));
    const pair = (n) => {
      const a = `LK-${300 + n}`;
      const b = `LK-${400 + n}`;
      for (const k of [a, b]) fake.issues.push({ key: k, fields: { summary: k, project: { key: 'LK' }, labels: [], issuetype: { name: 'Task' }, status: st.todo, resolution: null, issuelinks: [], comment: { comments: [] } } });
      return [a, b];
    };
    // Holds the first request (by its lock) that reaches the post.
    const holdLinker = () => {
      const g = gate();
      const hit = gate();
      let lock = null;
      jira.linkHooks.beforePost = async (info) => { if (lock) return; lock = info.lock; hit.open(); await g.wait; };
      return { hit: reached(hit, 'link post'), release: g.open, lock: () => lock };
    };

    for (const [dir, n] of [['A and B ask the same way round', 1], ['A and B ask opposite ways round', 2]]) {
      const [x, y] = pair(n);
      const k = jira.linkLockKey(x, y);
      const posts0 = fake.linkPosts || 0;
      // A takes the lock and is held just before its post.
      const hA = holdLinker();
      const aRun = jira.linkRelated(who(), x, y).then((v) => ({ v }), (e) => ({ e }));
      await hA.hit;
      const lockA = hA.lock();
      // A goes quiet past the lock time: B takes over (the lock time is set to zero, not slept through).
      jira.linkTiming.LOCK_MS = 0;
      const gB = gate();
      const hitB = gate();
      jira.linkHooks.beforePost = async () => { hitB.open(); await gB.wait; };
      const bRun = (n === 1 ? jira.linkRelated(who(), x, y) : jira.linkRelated(who(), y, x)).then((v) => ({ v }), (e) => ({ e }));
      await reached(hitB, 'B link post');
      jira.linkTiming.LOCK_MS = save.LOCK_MS;
      const top = fake.store.get(`${k}:gen:${lockA.n + 1}`);
      // A resumes while B still holds the lock: it may neither post nor release B's lock.
      jira.linkHooks.beforePost = null;
      hA.release();
      const a = await aRun;
      const flagAfterA = fake.store.get(k);
      const bOwns = top && (await jira.ownsLinkLock({ k, n: lockA.n + 1, token: top.token }));
      const aOwns = await jira.ownsLinkLock(lockA);
      // C asks now: B still holds the newest generation, so C must not get the lock.
      const takeC = await jira.takeLinkLock(x, y);
      const c = await jira.linkRelated(who(), n === 1 ? y : x, n === 1 ? x : y).then((v) => ({ v }), (e) => ({ e }));
      const postsBeforeB = (fake.linkPosts || 0) - posts0;
      gB.open();
      const b = await bRun;
      const again = await jira.linkRelated(who(), y, x);
      ok(a.e && a.e.code === 'link-busy' && !aOwns && bOwns && takeC === null && c.e && c.e.code === 'link-busy' && postsBeforeB === 0,
        `link lock (${dir}): A was taken over, so on resuming it posts nothing (${a.e && a.e.code}) and can't release B's lock; C is refused while B holds it`);
      ok(b.v && b.v.linked && again.existed && (fake.linkPosts || 0) - posts0 === 1 && relates(x, y).length === 1 && !fake.store.has(k) && !!flagAfterA,
        `link lock (${dir}): B posts once; one Relates link between the pair; B's own release frees the lock (posts ${(fake.linkPosts || 0) - posts0})`);
    }

    // An old owner can never release a newer owner's lock, even when it calls release directly.
    {
      const [x, y] = pair(3);
      const k = jira.linkLockKey(x, y);
      const lockA = await jira.takeLinkLock(x, y);
      jira.linkTiming.LOCK_MS = 0;
      const lockB = await jira.takeLinkLock(y, x);
      jira.linkTiming.LOCK_MS = save.LOCK_MS;
      await jira.freeLinkLock(lockA);
      const c = await jira.takeLinkLock(x, y);
      const ownsB = await jira.ownsLinkLock(lockB);
      await jira.freeLinkLock(lockB);
      const d = await jira.takeLinkLock(x, y);
      ok(lockA && lockB && lockA.token !== lockB.token && lockB.n === lockA.n + 1 && c === null && ownsB && fake.store.has(k) === true && d && d.n === lockB.n + 1,
        'link lock: each owner has its own token; a takeover is a new generation; the old owner\'s release changes nothing; the lock is free again only after the newest owner releases it');
      await jira.freeLinkLock(d);
    }

    // A lost answer under the new lock is read back; a stale lock from v32 (no token) is still taken over once.
    {
      const [x, y] = pair(4);
      const p0 = fake.linkPosts || 0;
      fake.loseNextLinkAnswer = true;
      const lost = await jira.linkRelated(who(), x, y);
      const rep = await jira.linkRelated(who(), y, x);
      ok(lost.recovered && rep.existed && relates(x, y).length === 1 && (fake.linkPosts || 0) - p0 === 1 && !fake.store.has(jira.linkLockKey(x, y)), 'link lock: a lost Jira answer is read back as linked; the opposite-way repeat finds it; one link');
      const [u, v] = pair(5);
      fake.store.set(jira.linkLockKey(u, v), { at: Date.now() - jira.LINK_LOCK_MS - 1000 });
      const took = await jira.linkRelated(who(), v, u);
      ok(took.linked && relates(u, v).length === 1 && !fake.store.has(jira.linkLockKey(u, v)), 'link lock: a stale lock left in the older format is taken over once; one link');
    }
    const src = read('src', 'service', 'jira.js');
    ok(/ownsLinkLock\(lock\)/.test(src) && /randomBytes/.test(src) && /linkGenKey\(k, n\)/.test(src) && /keyPolicy: 'FAIL_IF_EXISTS'/.test(src) && /What can't be fenced/.test(src), 'link lock: the source checks ownership right before the post, uses a random token and create-only generations, and documents the in-flight limit');
    Object.assign(jira.linkTiming, save);
  }

  /* ================= v32 protections still in place ================= */
  {
    const m = read('manifest.yml');
    const scopes = (m.match(/^\s+-\s+'?([a-z:-]+)'?\s*$/gm) || []).map((s) => s.trim().replace(/^-\s+'?|'?$/g, '')).filter((s) => /:/.test(s));
    ok(JSON.stringify(scopes.sort()) === JSON.stringify(['read:jira-user', 'read:jira-work', 'storage:app', 'write:jira-work']) && !/scheduledTrigger|external:|fetch:|llm/i.test(m), `v32 kept: the same four scopes, no scheduled trigger, no outside fetch, no LLM (${scopes.join(', ')})`);
    const idx = read('src', 'index.js');
    ok(/context\.accountId|accountId: context/.test(idx) && /proposalId/.test(idx) && /payloadHash/.test(idx), 'v32 kept: trusted Forge identity, one-time proposals and follow-up payload fingerprints are still used by the resolvers');
    ok(/commentId: \(r && r\.commentId\) \|\| null/.test(idx), 'backend change: postReconsider now returns the comment id so the page can link to the posted comment (nothing else about the write changed)');
  }

  /* ================= UI: one source for states, the queue view, counts and errors ================= */
  {
    const srcD = read('src', 'frontend', 'design.js');
    const names = [];
    const body = srcD.replace(/^export (const|function) (\w+)/gm, (all, kw, name) => { names.push(name); return `${kw} ${name}`; });
    const mod = new Module('design');
    mod._compile(`${body}\nmodule.exports = { ${names.join(', ')} };`, 'design.js');
    const d = mod.exports;
    ok(d.STATE_ORDER.map((k) => d.STATE[k].name).join('|') === 'Blocker may be gone|Worth checking|Still applies|No reason written', 'states: the four names, exactly, in one place');
    ok(d.STATE['blocker-may-be-gone'].lozenge !== 'success' && new Set(d.STATE_ORDER.map((k) => d.STATE[k].lozenge)).size === 4, 'states: Blocker may be gone is never shown green, and the four colours differ');
    ok(d.canWrite('blocker-may-be-gone') && d.canWrite('worth-checking') && !d.canWrite('still-applies') && !d.canWrite('inconclusive'), 'states: notes and follow-ups are offered only for Blocker may be gone and Worth checking');
    // (v39) Date sorts use Jira's decision date (decidedOn), never the reason's date.
    const rows = [
      { key: 'AB-10', state: 'worth-checking', summary: 'Export to CSV', reason: 'no time', decidedOn: '2026-03-01' },
      { key: 'AB-2', state: 'blocker-may-be-gone', summary: 'Dark mode', reason: 'blocked by AB-1', decidedOn: '2026-01-01', evidence: { key: 'AB-1', summary: 'Theme tokens' } },
      { key: 'AB-3', state: 'still-applies', summary: 'Offline sync', reason: 'too risky', decidedOn: '2026-02-01' },
      { key: 'AB-4', state: 'inconclusive', summary: 'Import from CSV' },
    ];
    ok(d.viewRows(rows, d.DEFAULT_VIEW).map((r) => r.key).join() === 'AB-10,AB-2', 'view: the default view shows the two states that need a decision, in queue order');
    ok(d.viewRows(rows, { filter: 'all', q: 'csv' }).map((r) => r.key).join() === 'AB-10,AB-4' && d.viewRows(rows, { filter: 'all', q: 'theme' }).map((r) => r.key).join() === 'AB-2', 'view: search covers key, summary, reason and the evidence item');
    ok(d.viewRows(rows, { filter: 'all', sort: 'key' }).map((r) => r.key).join() === 'AB-2,AB-3,AB-4,AB-10' && d.viewRows(rows, { filter: 'all', sort: 'newest' }).map((r) => r.key).join() === 'AB-10,AB-3,AB-2,AB-4', 'view: key sort is numeric; date sorts put undated items last');
    ok(d.isDefaultView(d.DEFAULT_VIEW) && !d.isDefaultView({ ...d.DEFAULT_VIEW, q: 'x' }) && d.viewRows(rows, { filter: 'still-applies', q: 'nothing like this' }).length === 0, 'view: reset returns to the default; a search with no match gives an empty list for the no-results state');
    const c = d.stateCounts(rows);
    ok(c['blocker-may-be-gone'] === 1 && c['worth-checking'] === 1 && c['still-applies'] === 1 && c.inconclusive === 1, 'counts: straight from the rows, nothing estimated');
    const raw = d.explainError(new Error('There was an error invoking the function - TypeError: Cannot read properties of undefined (reading \'map\')\n    at x (index.js:1:2)'));
    const coded = d.explainError({ code: 'fenced', message: 'Another window took over loading the sample data, so this one stopped. Nothing more was created here.' });
    const texted = d.explainError(new Error('There was an error invoking the function - Jira took too long to answer'));
    ok(!/TypeError|index\.js|There was an error/.test(raw.what + raw.title) && raw.kind === 'unknown' && coded.kind === 'duplicate' && /Another window took over/.test(coded.what) && texted.kind === 'timeout' && raw.means && raw.todo, 'errors: raw errors are never shown; codes and plain messages map to what happened, what it means and what to do');
    const sl = read('src', 'frontend', 'secondlook.jsx');
    ok(!/linear-gradient|AI-powered|Smart score|confidence score/i.test(sl + read('src', 'frontend', 'ui.jsx')) && /Fixed rules, not AI/.test(srcD + sl), 'ui: no gradients, marketing words or confidence score; the assessment is labelled as fixed rules, not AI');
  }

  console.log(`
What these tests can't prove (fake Jira and fake Forge storage, not a real site):
 - That a real Forge create-only write (keyPolicy FAIL_IF_EXISTS) is atomic when two real functions race.
 - That a Jira request already sent can't land later than the fence assumes. The fence relies on Forge stopping
   a function after 25 s, on LOCK_MS (90 s sample loader, 60 s link lock) and on SETTLE_MS (2 min) being longer
   than that. A request sent just before a pause is the one write that can't be called back; the tests above
   show that it is the only one and that nobody repeats it.
 - Jira's own behaviour for an identical link sent twice, and how fast a new comment or status is readable.
 Run the two-window staging steps in v33-changes.md on the test site before calling this ready.`);
  finished = true;
  console.log(fails ? `v33: ${fails} FAILED of ${count} checks` : `v33: all passed (${count} checks)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
