'use strict';
/**
 * (v31) The one engine both sample-data loaders run on. "Load sample data" creates real work items, so:
 *
 * Safety
 *   - The person confirms on the page, for this exact project, that this is a sample-data load, after seeing how
 *     many work items, comments and links it adds. The server checks that confirmation on every batch.
 *   - The project is checked on the server: an ordinary project with work items of its own is refused unless the
 *     person also confirmed adding to it, for the exact number of other work items the server counts. A project
 *     that can't be checked is refused.
 *   - Everything it creates carries the sample label and a hidden "second-look-sample" property. It never edits,
 *     closes or comments on anything it didn't create, and the only thing it ever deletes is a "Blocks" link it
 *     made itself in the wrong direction a moment earlier (see ensureBlocks).
 *
 * One run per project, safe to retry
 *   - A run record per project, taken with an atomic create-only write. Another run for the same project is
 *     refused while this one is alive; a run that stopped (no progress for LOCK_MS) is taken over once, atomically.
 *   - Every batch checks: project, run id, loader, run status, start position (never past the durable progress)
 *     and a per-batch atomic key, so the same batch can't run twice at once, and a finished batch returns its
 *     recorded answer.
 *   - Every item has a durable record and a fixed operation id. A create whose answer was lost is found again by
 *     its property; until it is found or SETTLE_MS has passed, nothing new is created for it. Comments carry their
 *     own property, so a retry never posts one twice. A closed item is never moved again.
 *   - Storage that can't be read or written stops the load with a plain message: it is never taken as "empty".
 */
const crypto = require('crypto');
const { route } = require('@forge/api');
const { kvs } = require('@forge/kvs');
const { jira, search, quoteKey, getIssue, commentsWithProps } = require('./jira');

const BATCH = 4;
const PROPERTY = 'second-look-sample';
const SAMPLE_LABELS = ['second-look-demo', 'prior-art-demo'];
const DAY = { ttl: { value: 1, unit: 'DAYS' } };
const timing = { LOCK_MS: 90 * 1000, SETTLE_MS: 2 * 60 * 1000, AFTER_CLOSE_MS: 1100, BLOCKER_AFTER_MS: 5 };
const PROJECT_SCAN_MAX = 1000;

const runKey = (p) => `sample-run:${p}`;
const batchKey = (p, runId, start) => `sample-batch:${p}:${runId}:${start}`;
const itemKey = (p, loader, id) => `sample-item:${p}:${loader}:${id}`;
const opOf = (p, loader, id) => `sample-${crypto.createHash('sha256').update(`${p}|${loader}|${id}`, 'utf8').digest('hex').slice(0, 32)}`;

const refuse = (message, status = 409, extra = {}) => Object.assign(new Error(message), { status, refusal: true, ...extra });
const STORAGE_READ = "Second Look couldn't read its own storage, so it stopped loading sample data. Nothing more was created. Try again in a minute.";
const STORAGE_WRITE = "Second Look couldn't write to its own storage, so it stopped loading sample data. Nothing more was created. Try again in a minute.";

async function kget(k) {
  try { return await kvs.get(k); } catch (e) { throw refuse(STORAGE_READ, 503, { code: 'storage' }); }
}
async function kset(k, v, o) {
  try { await kvs.set(k, v, o); } catch (e) { throw refuse(STORAGE_WRITE, 503, { code: 'storage' }); }
}
/** Atomic create-only write. true: taken now. false: the key was already there. Throws when storage failed. */
async function kcreate(k, v, o = {}) {
  try {
    await kvs.set(k, v, { ...o, keyPolicy: 'FAIL_IF_EXISTS' });
    return true;
  } catch (e) {
    const there = await kget(k);
    if (there === undefined || there === null) throw refuse(STORAGE_WRITE, 503, { code: 'storage' });
    return false;
  }
}

/** What a loader's plan adds: work items, comments and links. */
function sizeOf(plan) {
  return {
    items: plan.length,
    comments: plan.reduce((n, i) => n + (i.comments || []).length + (i.after || []).length, 0),
    links: plan.filter((i) => i.blockedBy && !i.linkInText).length + plan.filter((i) => i.blocks).length,
  };
}

/** Read only: what is in the project now. Throws (so the load is refused) when the project can't be read. */
async function projectFacts(who, loader, projectKey) {
  quoteKey(projectKey);
  let items;
  try {
    items = await search(who, `project = ${quoteKey(projectKey)}`, ['summary', 'labels'], PROJECT_SCAN_MAX + 1);
  } catch (e) {
    throw refuse(`Second Look couldn't check what is in ${projectKey}, so it didn't add sample data. Nothing was created.`, 503, { code: 'project-unreadable' });
  }
  const labelsOf = (i) => ((i && i.fields && i.fields.labels) || []);
  const mine = items.filter((i) => labelsOf(i).includes(loader.label)).length;
  const otherSample = items.filter((i) => !labelsOf(i).includes(loader.label) && labelsOf(i).some((l) => SAMPLE_LABELS.includes(l))).length;
  const other = items.length - mine - otherSample;
  return { project: projectKey, sampleItems: mine, otherSampleItems: otherSample, otherItems: other, otherItemsCapped: items.length > PROJECT_SCAN_MAX, adds: sizeOf(loader.plan()) };
}

/*
 * (v32) Confirmation is issued by the server, never taken from the page.
 *   issueConfirmation() checks the trusted user, the project and what is in it now, then stores a one-time record
 *   (who, project, loader, the counts it saw, 10 minutes) and returns only its random id. The first batch must
 *   bring that id; the record is checked against the trusted user, project, loader and expiry, used up with a
 *   create-only write (so it works once, even when two presses race), and the project is counted again: if it
 *   changed since the confirmation, nothing is created. No count or yes/no sent by the page is ever trusted.
 */
const CONFIRM_MS = 10 * 60 * 1000;
const confirmKey = (id) => `sample-confirm:${id}`;
const CONFIRM_RE = /^[0-9a-f]{32}$/;
const NOT_VALID = 'Nothing was created: this confirmation is not valid here. Choose the project again and confirm on the page.';

function needAccount(accountId) {
  if (!accountId) throw refuse("Second Look couldn't tell who is asking, so nothing was created.", 401, { code: 'no-user' });
  return String(accountId);
}

/** Why sample data can't go into this project, or null. */
function blockOf(facts) {
  if (facts.otherItemsCapped) return { code: 'not-empty', message: `${facts.project} has more than ${PROJECT_SCAN_MAX} work items, so Second Look won't add sample data to it. Use an empty test project.` };
  return null;
}

/**
 * Read the project, then (if loading is allowed) store a one-time confirmation for this person, project and
 * loader. A project with work of its own gets a confirmation only when the person asked to add the sample next
 * to it (includeExisting), after seeing the count. Returns the facts and the confirmation id, or why not.
 */
async function issueConfirmation(who, loader, { projectKey, accountId, includeExisting = false }) {
  const by = needAccount(accountId);
  const facts = await projectFacts(who, loader, projectKey);
  const out = { ...facts, loader: loader.name, confirmId: null };
  const head = await kget(runKey(projectKey));
  if (head) {
    const state = await readState(projectKey);
    if (state.status === 'done') return { ...out, blocked: 'already-loaded' };
    if (head.by !== by || head.loader !== loader.name) return { ...out, blocked: 'other-run' };
    out.resume = true; // this person's own load stopped part way; confirming carries it on
  } else if (facts.sampleItems || facts.otherSampleItems) {
    return { ...out, blocked: 'already-loaded' };
  }
  const block = blockOf(facts);
  if (block) return { ...out, blocked: block.code };
  if (facts.otherItems > 0 && includeExisting !== true) return { ...out, needsExistingConfirm: true };
  const id = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + CONFIRM_MS;
  await kset(confirmKey(id), { by, project: projectKey, loader: loader.name, otherItems: facts.otherItems, sampleItems: facts.sampleItems, otherSampleItems: facts.otherSampleItems, includeExisting: facts.otherItems > 0, expiresAt, at: Date.now() }, DAY);
  return { ...out, confirmId: id, expiresAt: new Date(expiresAt).toISOString() };
}

/** Checks and uses up a confirmation, then counts the project again. Throws, creating nothing, on any mismatch. */
async function useConfirmation(who, loader, projectKey, confirmId, by) {
  if (!confirmId) throw refuse(`Nothing was created. Confirm on the page that you want to add sample data to ${projectKey} first.`, 400, { code: 'confirm' });
  if (!CONFIRM_RE.test(String(confirmId))) throw refuse(NOT_VALID, 400, { code: 'confirm' });
  const rec = await kget(confirmKey(confirmId));
  // The same answer for "no such record" and "someone else's": nothing about another person's load is shown.
  if (!rec || rec.by !== by) throw refuse(NOT_VALID, 400, { code: 'confirm' });
  if (rec.project !== projectKey || rec.loader !== loader.name) throw refuse(NOT_VALID, 400, { code: 'confirm' });
  if (Date.now() > rec.expiresAt) throw refuse('Nothing was created: the confirmation is more than 10 minutes old. Confirm again on the page.', 400, { code: 'confirm-expired' });
  if (!(await kcreate(`${confirmKey(confirmId)}:used`, { at: Date.now() }, DAY))) throw refuse('Nothing was created: this confirmation was already used. Confirm again on the page.', 409, { code: 'confirm-used' });
  const facts = await projectFacts(who, loader, projectKey);
  const block = blockOf(facts);
  if (block) throw refuse(block.message, 409, { code: block.code });
  if (facts.otherItems !== rec.otherItems || facts.sampleItems !== rec.sampleItems || facts.otherSampleItems !== rec.otherSampleItems) {
    throw refuse(`${projectKey} changed after you confirmed (it now has ${facts.otherItems} work item${facts.otherItems === 1 ? '' : 's'} of its own), so nothing was created. Check it and confirm again.`, 409, { code: 'confirm-stale', otherItems: facts.otherItems });
  }
  if (facts.otherItems > 0 && rec.includeExisting !== true) throw refuse(NOT_VALID, 400, { code: 'confirm' });
  return { rec, facts };
}

/*
 * (v32) Run ownership and fencing.
 *   sample-run:P              the run's head: loader, owner (trusted account id), run id. Written once, create-only.
 *   sample-run:P:gen:N        generation N, claimed with a create-only write; only one worker can hold each N.
 *   sample-run:P:state:N      progress, written only by the worker holding generation N.
 * Every batch claims a new generation (if the last one finished its batch, or went quiet for LOCK_MS), so a worker
 * that stalls and wakes up finds generation N+1 there and stops before its next item: it can never overwrite the
 * newer worker's progress, because it only ever writes its own generation's key. Only the run's owner can claim.
 */
const genKey = (p, n) => `${runKey(p)}:gen:${n}`;
const stateKey = (p, n) => `${runKey(p)}:state:${n}`;
const GEN_MAX = 5000;

async function currentGen(projectKey) {
  let n = 1;
  while (n < GEN_MAX && (await kget(genKey(projectKey, n + 1)))) n++;
  return n;
}
/** The newest recorded progress, from the current generation back. */
async function readState(projectKey, gen = null) {
  const n = gen || (await currentGen(projectKey));
  for (let g = n; g >= 1; g--) {
    const s = await kget(stateKey(projectKey, g));
    if (s) return { next: 0, ...s, gen: n, from: g };
  }
  const claim = await kget(genKey(projectKey, n));
  return { next: 0, status: 'running', at: (claim && claim.at) || 0, gen: n, from: 0 };
}
/** True while no newer generation exists. */
async function stillCurrent(projectKey, gen) {
  return !(await kget(genKey(projectKey, gen + 1)));
}
const FENCED = 'Another window took over loading the sample data, so this one stopped. Nothing more was created here.';
/** Writes this generation's progress, only while it is still the newest generation. */
async function writeState(projectKey, gen, state) {
  if (!(await stillCurrent(projectKey, gen))) throw refuse(FENCED, 409, { code: 'fenced' });
  await kset(stateKey(projectKey, gen), { ...state, at: Date.now() });
}

const OTHER_RUN = 'Sample data is already being loaded into this project by someone else, so nothing was created. Choose another empty project.';

/**
 * Checks who may run this batch and claims a new generation for it. Returns { head, gen, state }.
 * start 0 needs a confirmation; later batches need the run's owner. The run id is the server's own.
 */
async function claimRun(who, loader, projectKey, { runId, start, confirmId, by }) {
  let head = await kget(runKey(projectKey));
  if (start === 0) {
    if (head && (await readState(projectKey)).status === 'done') throw refuse(`${projectKey} already has the sample data. It is loaded only once per project. To load it again, choose a new empty project.`, 409, { code: 'already-loaded' });
    await useConfirmation(who, loader, projectKey, confirmId, by);
    if (!head) {
      const fresh = { loader: loader.name, by, runId: `r-${String(confirmId).slice(0, 20)}`, project: projectKey, createdAt: Date.now() };
      if (await kcreate(runKey(projectKey), fresh)) {
        await kcreate(genKey(projectKey, 1), { at: Date.now() });
        await kset(stateKey(projectKey, 1), { next: 0, status: 'running', start: 0, at: Date.now() });
        return { head: fresh, gen: 1, state: { next: 0, status: 'running' } };
      }
      head = await kget(runKey(projectKey));
      if (!head) throw refuse(STORAGE_READ, 503, { code: 'storage' });
    }
  } else if (!head) {
    throw refuse(`No sample-data load is running for ${projectKey}. Start it again from the beginning.`, 409, { code: 'no-run' });
  }
  if (head.by !== by || head.loader !== loader.name) throw refuse(OTHER_RUN, 403, { code: 'not-owner' });
  if (start > 0 && head.runId !== runId) throw refuse('This load is out of date, so nothing was created. Reload the page and press Load sample data again.', 409, { code: 'bad-run' });
  const n = await currentGen(projectKey);
  const state = await readState(projectKey, n);
  if (state.status === 'done') return { head, gen: n, state, finished: true };
  if (start > (state.next || 0) || start % BATCH !== 0) throw refuse(`That part of the sample data can't be loaded yet (it starts at item ${start + 1}, but only ${state.next || 0} are done). Nothing was created.`, 400, { code: 'bad-start' });
  // A worker that is running and was heard from recently keeps its generation. Quiet for LOCK_MS: a new one may
  // claim the next generation; the old one, if it is still alive, is fenced off at its next step.
  if (state.status === 'running' && state.from === n && Date.now() - state.at < timing.LOCK_MS) {
    throw refuse('The sample data is already loading for this project, maybe in another window. Wait a minute, then try again.', 409, { code: 'busy' });
  }
  if (!(await kcreate(genKey(projectKey, n + 1), { at: Date.now() }))) throw refuse('The sample data is already loading for this project, maybe in another window. Wait a minute, then try again.', 409, { code: 'busy' });
  const mine = { next: state.next || 0, status: 'running', start, takenFrom: n };
  await kset(stateKey(projectKey, n + 1), { ...mine, at: Date.now() });
  return { head, gen: n + 1, state: mine };
}

/** One batch, at most once at a time. Returns { replay } when this batch already finished. */
async function claimBatch(projectKey, runId, start, gen = null) {
  const k = batchKey(projectKey, runId, start);
  if (await kcreate(k, { at: Date.now(), state: 'running', gen }, DAY)) return { k };
  const b = await kget(k);
  if (b && b.state === 'done') return { k, replay: b.result };
  if (b && Date.now() - b.at < timing.LOCK_MS) throw refuse('This part of the sample data is already loading, maybe in another window. Wait a minute, then try again.', 409, { code: 'busy' });
  if (!(await kcreate(`${k}:takeover:${(b && b.at) || 0}`, { at: Date.now() }, DAY))) throw refuse('This part of the sample data is already loading. Wait a minute, then try again.', 409, { code: 'busy' });
  await kset(k, { at: Date.now(), state: 'running', gen }, DAY);
  return { k };
}

/*
 * (v33) Fencing at every Jira write, not only before each item.
 * A worker can be paused at any moment and wake up after a newer worker has claimed the run. So every Jira write
 * and every completion record goes through guard() right before it happens: guard() checks that this worker's
 * generation is still the newest and stops it ('fenced') if not. A paused worker that wakes up therefore makes at
 * most the one request it had already sent; it never starts another.
 * Each write is also claimed once in storage before it is sent (claimWrite, create-only), and its effect is read
 * from Jira first, so a newer worker that finds an earlier, unanswered claim waits (SETTLE_MS) instead of writing
 * the same thing again. The claims sit next to the item records, operation markers and comment properties, which
 * all stay as they were.
 * What can't be fenced: a request already sent to Jira can't be called back. Forge stops a function after 25 s and
 * a newer worker can only take over after LOCK_MS (90 s) of quiet, and an unanswered claim makes it wait SETTLE_MS
 * (2 min) more, so such a request has long finished before anyone else writes the same thing.
 */
async function guard(ctx, step, info = {}) {
  if (hooks.at) await hooks.at(step, { projectKey: ctx.projectKey, gen: ctx.gen, ...info });
  if (!(await stillCurrent(ctx.projectKey, ctx.gen))) throw refuse(FENCED, 409, { code: 'fenced' });
}
const writeKey = (p, loader, id, what) => `${itemKey(p, loader, id)}:w:${what}`;
// v34: no "~" (Forge storage refuses it in a key).
const linkWriteKey = (p, loader, x, y) => `sample-link:${p}:${loader}:${x}:${y}`;
/** Claims one Jira write, create-only. Returns this worker's claim, or throws 'unsure' or 'busy'. */
async function claimWrite(ctx, mk, what) {
  const mine = { gen: ctx.gen, at: Date.now() };
  if (await kcreate(mk, mine, DAY)) return mine;
  const rec = await kget(mk);
  if (!rec) throw refuse(STORAGE_READ, 503, { code: 'storage' });
  if (Date.now() - rec.at < timing.SETTLE_MS) {
    throw refuse(`An earlier try to ${what} got no answer from Jira, and it isn't showing up yet. Nothing more was changed. Wait a minute, then press Load sample data again.`, 409, { code: 'unsure' });
  }
  if (!(await kcreate(`${mk}:retry:${rec.at}`, { at: Date.now() }, DAY))) throw refuse('This part of the sample data is already loading. Wait a minute, then try again.', 409, { code: 'busy' });
  await kset(mk, mine, DAY);
  return mine;
}
/** Drops this worker's own claim when its write surely didn't happen (Jira said no, or it was never sent). */
async function dropWrite(mk, mine) {
  const rec = await kget(mk).catch(() => null);
  if (rec && rec.at === mine.at && rec.gen === mine.gen) await kvs.delete(mk).catch(() => null);
}
/** guard(), then the claim, then guard() again: a worker fenced after claiming gives its claim back, unsent. */
async function fencedClaim(ctx, step, mk, what, info) {
  await guard(ctx, step, info);
  const mine = await claimWrite(ctx, mk, what);
  try {
    await guard(ctx, `${step}:send`, info);
  } catch (e) {
    await dropWrite(mk, mine);
    throw e;
  }
  return mine;
}

const sampleTag = (c) => {
  const p = (c && Array.isArray(c.properties) ? c.properties : []).find((x) => x && x.key === PROPERTY);
  return p && p.value ? p.value : null;
};

/** The work item an earlier, interrupted create made for this item, found by its own property. Throws if Jira can't be searched. */
async function findMade(who, loader, projectKey, item, op) {
  const hits = await search(who, `project = ${quoteKey(projectKey)} AND labels = "${loader.label}"`, ['summary'], PROJECT_SCAN_MAX);
  for (const i of hits || []) {
    if (!i || !i.key || !i.fields || i.fields.summary !== item.summary) continue;
    const prop = await jira(who, route`/rest/api/3/issue/${i.key}/properties/${PROPERTY}`).catch((e) => { if (e && e.status === 404) return null; throw e; });
    const v = prop && prop.value;
    if (v && v.op === op && v.project === projectKey && v.item === item.id) return i.key;
  }
  return null;
}

/** Creates the item's work item once, or finds the one made before. Returns { key, rec, made }. */
async function ensureItem(who, ctx, item) {
  const { loader, projectKey } = ctx;
  const ik = itemKey(projectKey, loader.name, item.id);
  const op = opOf(projectKey, loader.name, item.id);
  let rec = await kget(ik);
  if (rec && rec.key) return { key: rec.key, rec, made: false };
  if (ctx.gen) await guard(ctx, 'create', { itemId: item.id }); // (v33) before the item's record is claimed
  let mine = false;
  if (!rec) {
    const fresh = { state: 'creating', at: Date.now(), op };
    mine = await kcreate(ik, fresh);
    rec = mine ? fresh : await kget(ik);
    if (!rec) throw refuse(STORAGE_READ, 503, { code: 'storage' });
  }
  if (rec.key) return { key: rec.key, rec, made: false };
  if (!mine) {
    // An earlier try started this create and got no answer. Look for what it made before making anything.
    let found;
    try {
      found = await findMade(who, loader, projectKey, item, op);
    } catch (e) {
      throw refuse(`Second Look couldn't check whether "${item.summary}" was already created, so it stopped. Nothing more was created. Try again in a minute.`, 503, { code: 'unsure' });
    }
    if (found) {
      const done = { state: 'created', key: found, op, at: Date.now(), adopted: true };
      await kset(ik, done);
      return { key: found, rec: done, made: false, adopted: true };
    }
    if (Date.now() - rec.at < timing.SETTLE_MS) {
      throw refuse(`An earlier try to create "${item.summary}" got no answer from Jira, and it isn't showing up yet. Nothing more was created. Wait a minute, then press Load sample data again.`, 409, { code: 'unsure' });
    }
    if (!(await kcreate(`${ik}:retry:${rec.at}`, { at: Date.now() }, DAY))) throw refuse('This part of the sample data is already loading. Wait a minute, then try again.', 409, { code: 'busy' });
    rec = { state: 'creating', at: Date.now(), op };
    await kset(ik, rec);
  }
  const labels = [loader.label, ...(item.labels || [])];
  if (ctx.gen) {
    try {
      await guard(ctx, 'create:send', { itemId: item.id }); // and again right before the create is sent
    } catch (e) {
      // Fenced before anything was sent: give back this worker's own record, so the newer worker isn't held up.
      const cur = await kget(ik).catch(() => null);
      if (cur && !cur.key && cur.at === rec.at) await kvs.delete(ik).catch(() => null);
      throw e;
    }
  }
  let created;
  try {
    created = await jira(who, route`/rest/api/3/issue`, {
      method: 'POST',
      body: JSON.stringify({ fields: { project: { key: projectKey }, issuetype: { id: ctx.typeId }, summary: item.summary, description: adfOf(item.description), labels }, properties: [{ key: PROPERTY, value: { project: projectKey, loader: loader.name, item: item.id, op } }] }),
    });
  } catch (e) {
    // Jira said no: nothing was made, so this item may be tried again at once. No answer: keep the record, so the
    // next try looks for it before creating anything.
    // (v33) Only this try's own record is removed, never one a newer worker wrote since.
    if (e && e.status) {
      const cur = await kget(ik).catch(() => null);
      if (cur && !cur.key && cur.at === rec.at) await kvs.delete(ik).catch(() => null);
    }
    throw e;
  }
  // (v33) The new key is a fact, so it is recorded even by a worker that was taken over meanwhile: that is what stops
  // anyone creating it again. It is written only over this try's own record.
  const cur = await kget(ik);
  if (cur && cur.key && cur.key !== created.key) {
    throw refuse(`"${item.summary}" was created twice (${cur.key} and ${created.key}) because two tries overlapped. Delete ${created.key} in Jira; the load carries on with ${cur.key}.`, 409, { code: 'copy', extra: created.key });
  }
  const done = { state: 'created', key: created.key, op, at: Date.now() };
  if (!cur || cur.at === rec.at || cur.key === created.key) await kset(ik, done);
  return { key: created.key, rec: done, made: true };
}

const adfOf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: String(text) }] }] });

/**
 * Posts the comments this item is missing, each tagged, so a retry never posts one twice.
 * (v33) With `fence` (the batch's ctx and item id), each post is claimed once and guarded right before it is sent.
 */
async function ensureComments(who, key, op, phase, lines, fence = null) {
  if (!lines.length) return 0;
  const have = new Set((await commentsWithProps(who, key)).map(sampleTag).filter((v) => v && v.op === op).map((v) => v.n));
  let posted = 0;
  for (let n = 0; n < lines.length; n++) {
    const tag = `${phase}:${n}`;
    if (have.has(tag)) continue;
    let mk = null;
    let mine = null;
    if (fence) {
      mk = writeKey(fence.ctx.projectKey, fence.ctx.loader.name, fence.itemId, `comment:${tag}`);
      mine = await fencedClaim(fence.ctx, 'comment', mk, `post a comment on ${key}`, { itemId: fence.itemId, key, tag });
    }
    try {
      await jira(who, route`/rest/api/3/issue/${key}/comment`, { method: 'POST', body: JSON.stringify({ body: adfOf(lines[n]), properties: [{ key: PROPERTY, value: { op, n: tag } }] }) });
    } catch (e) {
      if (mk && e && e.status) await dropWrite(mk, mine); // Jira said no: nothing was posted
      throw e;
    }
    posted++;
  }
  return posted;
}

/**
 * Links `blockerKey` as blocking `blockedKey`. Jira's API names the two ends in a way that is easy to get
 * backwards, so the link is read back. The only link ever deleted is one that (a) is of type exactly "Blocks",
 * (b) points the wrong way between these two items and (c) was not there before this call made one. A correct
 * link that is already there is kept and nothing is added. "Relates", "Depends on" and every other link are
 * never touched. If the new link can't be told apart from older ones, nothing is deleted and it is reported.
 */
async function ensureBlocks(who, blockerKey, blockedKey, { beforeWrite = null } = {}) {
  const linksOf = async () => (((await getIssue(who, blockedKey)) || {}).fields || {}).issuelinks || [];
  const isBlocks = (l) => !!(l && l.type && l.type.name === 'Blocks');
  const right = (l) => isBlocks(l) && l.inwardIssue && l.inwardIssue.key === blockerKey;
  const wrongWay = (l) => isBlocks(l) && l.outwardIssue && l.outwardIssue.key === blockerKey;
  // (v33) beforeWrite (the batch's fence) runs right before every post and delete.
  const make = async (inward, outward) => { if (beforeWrite) await beforeWrite('post'); return jira(who, route`/rest/api/3/issueLink`, { method: 'POST', body: JSON.stringify({ type: { name: 'Blocks' }, inwardIssue: { key: inward }, outwardIssue: { key: outward } }) }); };
  const before = await linksOf();
  if (before.some(right)) return { linked: true, existed: true, deleted: [] };
  const beforeIds = new Set(before.map((l) => String(l.id)));
  await make(blockerKey, blockedKey);
  let after = await linksOf();
  if (after.some(right)) return { linked: true, deleted: [] };
  const mine = after.filter((l) => wrongWay(l) && l.id && !beforeIds.has(String(l.id)));
  if (mine.length !== 1) return { linked: false, deleted: [], note: `Could not tell which link to ${blockedKey} Second Look just made, so it left every link as it is. Link ${blockerKey} as blocking ${blockedKey} in Jira if you need it.` };
  if (beforeWrite) await beforeWrite('delete');
  await jira(who, route`/rest/api/3/issueLink/${mine[0].id}`, { method: 'DELETE' });
  const beforeFlip = new Set((await linksOf()).map((l) => String(l.id)));
  await make(blockedKey, blockerKey);
  after = await linksOf();
  if (after.some(right)) return { linked: true, deleted: [String(mine[0].id)] };
  return { linked: false, deleted: [String(mine[0].id)], note: `Could not link ${blockerKey} as blocking ${blockedKey}.`, leftIds: after.filter((l) => !beforeFlip.has(String(l.id))).map((l) => String(l.id)) };
}

/** Closes the item unless it is already closed. Returns false when its workflow has no Done step. */
async function ensureClosed(who, key, dead, closeIssue, fence = null) {
  const it = await getIssue(who, key);
  const cat = it && it.fields && it.fields.status && it.fields.status.statusCategory && it.fields.status.statusCategory.key;
  if (cat === 'done') return { closed: true, now: false };
  if (!fence) return { closed: await closeIssue(who, key, dead), now: true };
  // (v33) The close is claimed once and guarded; closeIssue checks the guard again just before it posts.
  const mk = writeKey(fence.ctx.projectKey, fence.ctx.loader.name, fence.itemId, 'close');
  const mine = await fencedClaim(fence.ctx, 'transition', mk, `close ${key}`, { itemId: fence.itemId, key });
  let closed;
  try {
    closed = await closeIssue(who, key, dead, () => guard(fence.ctx, 'transition:post', { itemId: fence.itemId, key }));
  } catch (e) {
    if ((e && e.status) || (e && e.code === 'fenced')) await dropWrite(mk, mine); // nothing was posted
    throw e;
  }
  if (!closed) await dropWrite(mk, mine);
  return { closed, now: true };
}

/**
 * Test hooks. beforeItem: called before each item with { projectKey, gen, start, itemId }.
 * (v33) at(step, info): called at each guard (create, comment, transition, link, item-done, batch-done, and their
 * ":send"/":post" re-checks) and right after the per-item check ('after-check'), before the generation is checked.
 * Lets a test pause a worker at any of those points.
 */
const hooks = { beforeItem: null, at: null };

/**
 * Runs one batch of a loader. `loader` = { name, label, plan(), fill(text, blockerKey), pickIssueType, closeIssue }.
 * `accountId` must come from Forge's trusted context, never from the page.
 * Returns { done, total, next, notes, created, adopted, runId }.
 */
async function runBatch(who, loader, { projectKey, start = 0, runId = null, confirmId = null, accountId = null }) {
  quoteKey(projectKey);
  const by = needAccount(accountId);
  if (!Number.isInteger(start) || start < 0) throw refuse('Nothing was created: bad start position.', 400, { code: 'bad-start' });
  if (start > 0 && (!runId || !/^[A-Za-z0-9._:-]{1,60}$/.test(String(runId)))) throw refuse('Nothing was created: this load has no run id. Reload the page and try again.', 400, { code: 'no-run-id' });
  const plan = loader.plan();
  const total = plan.length;
  const deferClose = (it) => !it.dead && plan.some((p) => p.blockedBy === it.id);
  const run = await claimRun(who, loader, projectKey, { runId, start, confirmId, by });
  const myRun = run.head.runId;
  if (run.finished) return { done: total, total, next: null, notes: [], created: 0, adopted: 0, alreadyFinished: true, runId: myRun };
  const { gen } = run;
  let b = null;
  try {
    b = await claimBatch(projectKey, myRun, start, gen);
    if (b.replay) {
      await writeState(projectKey, gen, { next: Math.max(run.state.next || 0, b.replay.next === null ? total : b.replay.next), status: b.replay.next === null ? 'done' : 'idle' });
      return { ...b.replay, replayed: true, runId: myRun };
    }
    const ctx = { loader, projectKey, gen, typeId: await loader.pickIssueType(who, projectKey) };
    const notes = [];
    let created = 0;
    let adopted = 0;
    const slice = plan.slice(start, start + BATCH);
    for (const item of slice) {
      if (hooks.beforeItem) await hooks.beforeItem({ projectKey, gen, start, itemId: item.id });
      // Fenced: a newer worker holds this run now, so this one stops before touching Jira again.
      if (!(await stillCurrent(projectKey, gen))) throw refuse(FENCED, 409, { code: 'fenced' });
      if (hooks.at) await hooks.at('after-check', { projectKey, gen, start, itemId: item.id });
      // (v33) That check alone isn't enough: the worker can be paused right after it. Every write below is guarded again.
      const fence = { ctx, itemId: item.id };
      const got = await ensureItem(who, ctx, item);
      if (got.made) created++;
      if (got.adopted) adopted++;
      const rec = got.rec;
      if (rec.state === 'done') continue;
      const blockerOf = async (id) => { const r = id ? await kget(itemKey(projectKey, loader.name, id)) : null; return (r && r.key) || null; };
      const blockerKey = await blockerOf(item.blockedBy);
      await ensureComments(who, got.key, rec.op, 'c', (item.comments || []).map((c) => loader.fill(item, c, blockerKey)), fence);
      // (v39) A finished blocker that a sample idea waits on is closed right after that idea, not before it, so the
      // sample's own Jira dates show the blocker done after the "no" (the evidence rule compares Jira's dates only).
      const closed = deferClose(item) ? { closed: true, now: false, deferred: true } : await ensureClosed(who, got.key, item.dead, loader.closeIssue, fence);
      if (!closed.closed) notes.push(`${got.key} could not be closed: its workflow has no Done step.`);
      if (closed.closed && (item.after || []).length) {
        if (closed.now) await new Promise((r) => setTimeout(r, timing.AFTER_CLOSE_MS)); // so Jira stamps these clearly after the close
        await ensureComments(who, got.key, rec.op, 'a', item.after.map((c) => loader.fill(item, c, blockerKey, true)), fence);
      }
      const waitedOn = item.blockedBy ? plan.find((p) => p.id === item.blockedBy) : null;
      if (waitedOn && blockerKey && deferClose(waitedOn)) {
        if (closed.now) await new Promise((r) => setTimeout(r, timing.BLOCKER_AFTER_MS)); // a clearly later Jira time
        const bc = await ensureClosed(who, blockerKey, false, loader.closeIssue, { ctx, itemId: waitedOn.id });
        if (!bc.closed) notes.push(`${blockerKey} could not be closed: its workflow has no Done step.`);
      }
      // A link is made by whichever of the two items is created second.
      const pairs = [];
      if (item.blockedBy && !item.linkInText && blockerKey) pairs.push([blockerKey, got.key]);
      if (item.blocks) { const blockedKey = await blockerOf(item.blocks); if (blockedKey) pairs.push([got.key, blockedKey]); }
      for (const [x, y] of pairs) {
        // (v33) The pair's first write is claimed once; every post and delete is guarded right before it is sent.
        const mk = linkWriteKey(projectKey, loader.name, x, y);
        let mine = null;
        const beforeWrite = async (kind) => {
          if (!mine) mine = await fencedClaim(ctx, 'link', mk, `link ${x} as blocking ${y}`, { itemId: item.id, x, y, kind });
          else await guard(ctx, 'link', { itemId: item.id, x, y, kind });
        };
        let l;
        try {
          l = await ensureBlocks(who, x, y, { beforeWrite });
        } catch (e) {
          if (mine && e && e.status && !/delete/.test(String(e.message))) await dropWrite(mk, mine);
          throw e;
        }
        if (!l.linked) notes.push(l.note || `Could not link ${x} as blocking ${y}.`);
      }
      await guard(ctx, 'item-done', { itemId: item.id });
      await kset(itemKey(projectKey, loader.name, item.id), { ...rec, state: 'done', at: Date.now() });
      await writeState(projectKey, gen, { next: run.state.next || 0, status: 'running', start });
    }
    const next = start + slice.length;
    const finished = next >= total;
    await writeState(projectKey, gen, { next: Math.max(run.state.next || 0, next), status: finished ? 'done' : 'idle', start, ...(finished ? { finishedAt: Date.now() } : {}) });
    const result = { done: next, total, next: finished ? null : next, notes, created, adopted };
    // (v33) The batch's done record is written only by the worker that still holds the run and this batch's claim.
    await guard(ctx, 'batch-done', { start });
    const claim = await kget(b.k);
    if (claim && claim.gen != null && claim.gen !== gen) throw refuse(FENCED, 409, { code: 'fenced' });
    await kset(b.k, { at: Date.now(), state: 'done', result }, DAY);
    return { ...result, runId: myRun };
  } catch (e) {
    // This batch stopped part way. Free it so the same batch can be retried; every finished step is recorded,
    // so the retry carries on without making anything twice. Mark this generation idle if it is still current.
    // A fenced worker leaves the batch claim alone: it may belong to the newer worker now.
    // (v33) And only while this worker still holds the run and the claim is its own, so a stale worker's error can
    // never free a newer worker's batch.
    if (b && b.k && !b.replay && !(e && e.code === 'fenced')) {
      const claim = await kget(b.k).catch(() => null);
      const own = claim && (claim.gen == null || claim.gen === gen) && claim.state !== 'done';
      if (own && (await stillCurrent(projectKey, gen).catch(() => false))) await kvs.delete(b.k).catch(() => null);
    }
    if (e && e.code !== 'fenced') await writeState(projectKey, gen, { next: run.state.next || 0, status: 'idle', start }).catch(() => null);
    throw e;
  }
}

module.exports = { runBatch, issueConfirmation, projectFacts, ensureBlocks, ensureItem, ensureComments, ensureClosed, guard, claimWrite, writeKey, linkWriteKey, sizeOf, readState, currentGen, writeState, hooks, PROPERTY, SAMPLE_LABELS, BATCH, timing, runKey, itemKey, genKey, stateKey, confirmKey, CONFIRM_MS };
