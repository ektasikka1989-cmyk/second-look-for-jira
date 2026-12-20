'use strict';
/**
 * Turns a turned-down idea worth reopening into a new task, as the person asking:
 * the new task carries the original reason and what changed, and is linked to the old item.
 *
 * One follow-up per old item, team-wide: a lock taken before the task is created makes sure two
 * requests at once can't both create one. The record says where it got to (pending, created, linked or
 * link-failed), so asking again returns the task made the first time and retries a link that failed.
 */
const { route } = require('@forge/api');
const { kvs } = require('@forge/kvs');
const { jira, getIssue, linkRelated, search } = require('./jira');
const { isDead } = require('../engine/decision');
const { classifyIssues } = require('./secondlook');
const { dateText } = require('../engine/templates');
const { isEligibleForWrite, refusalText } = require('../engine/eligibility');
const { followUpPayload, payloadFingerprint, evidenceFingerprint } = require('../engine/fingerprint');

const para = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
let lockStaleMs = 2 * 60 * 1000;
/** (v31) How long a lost create may take to show up in Jira's search before the lock is given up. */
let orphanSettleMs = 10 * 60 * 1000;

async function pickIssueType(who, projectKey) {
  const data = await jira(who, route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  const types = (data.issueTypes || data.values || []).filter((t) => !t.subtask);
  const t = types.find((x) => /^task$/i.test(x.name)) || types.find((x) => /story|request/i.test(x.name)) || types[0];
  if (!t) throw new Error(`I couldn't find a work type to create in ${projectKey}.`);
  return { id: t.id, name: t.name };
}

function descriptionLines(row) {
  return [
    // (v39.2) Worded from where Jira says it (closedHow), as on the page and in the note: a label is never called a resolution.
    `This picks up ${row.key} "${row.summary}", which was ${row.closedHow || (row.outcome ? `closed as ${row.outcome}` : 'closed without being done')}${(row.closedOn || row.closedAt) ? ` on ${dateText(row.closedOn || row.closedAt)}` : ''}.`,
    row.reason ? `The original reason${row.reasonWho ? `, from ${row.reasonWho}` : ''}: "${String(row.reason).slice(0, 600)}"` : 'No reason was written down when it was closed.',
    `What changed since: ${row.why}`,
    row.state === 'worth-checking' ? 'This is worth checking, not proven: confirm the original reason no longer holds before starting.' : 'Created by Second Look. Check with the people who made the original decision before starting.',
  ];
}
/** The Jira create body for a canonical payload. Nothing outside the payload (and the marker property) goes in. */
const createBody = (payload, op) => ({
  fields: { project: { key: payload.project }, issuetype: { id: payload.issueType.id }, summary: payload.summary, description: { type: 'doc', version: 1, content: payload.description.map(para) }, labels: payload.labels },
  properties: [{ key: OP_PROPERTY, value: { source: payload.source, op } }],
});

const titleFor = (row, summary) => String(summary || `Second look: ${row.summary}`).replace(/\s+/g, ' ').trim().slice(0, 240);

/** Reads and re-checks the old item on fresh data. Throws a plain refusal when it may not get a follow-up. */
async function freshRow(who, oldKey) {
  const old = await getIssue(who, oldKey);
  if (!old || !old.fields) throw new Error(`I couldn't read ${oldKey}.`);
  if (!isDead(old.fields)) throw new Error(`${oldKey} wasn't turned down, so there is nothing to reopen.`);
  const [row] = await classifyIssues(who, [old]);
  const e = isEligibleForWrite(row);
  if (!e.ok) { const err = new Error(refusalText(oldKey, e)); err.eligibility = e; throw err; }
  return { old, row, eligibility: e };
}

/**
 * (v31) The exact task that would be created now, built from fresh Jira data: project, work type, title,
 * description, label, source item, link target and link type. Preview and write both use it, so the write
 * can prove it is creating what was previewed.
 */
async function currentPayload(who, oldKey, { summary } = {}) {
  const { old, row, eligibility } = await freshRow(who, oldKey);
  const projectKey = old.fields.project && old.fields.project.key;
  const type = await pickIssueType(who, projectKey);
  const payload = followUpPayload({ projectKey, issueType: type, title: titleFor(row, summary), descriptionLines: descriptionLines(row), sourceKey: oldKey, linkType: 'Relates', label: 'second-look' });
  return { old, row, eligibility, type, payload, payloadHash: payloadFingerprint(payload) };
}

/** What will be created, shown before anyone confirms: project, work type, title, link and description. */
async function previewFollowUp(who, oldKey, { summary } = {}) {
  const { row, eligibility, payload, payloadHash } = await currentPayload(who, oldKey, { summary });
  const existing = await existingFollowUp(who, oldKey);
  return {
    issueKey: oldKey, project: payload.project, issueType: payload.issueType.name, title: payload.summary, linkTo: payload.link.to, linkType: payload.link.type,
    description: payload.description, label: payload.labels[0], verdict: eligibility.verdict, verdictInPlainWords: eligibility.verdictInPlainWords,
    evidenceQuality: row.evidenceQuality || null, checkFirst: eligibility.weak || null,
    existing: existing ? existing.key : null,
    payloadHash, evidenceFingerprint: evidenceFingerprint(row, eligibility),
  };
}

const memoKey = (k) => `followup:${k}`;
const lockKey = (k) => `followup-lock:${k}`;

/** A follow-up already made for this old item that still exists, or null. */
async function existingFollowUp(who, oldKey) {
  const before = await kvs.get(memoKey(oldKey)).catch(() => null);
  if (!before || !before.key) return null;
  const still = await getIssue(who, before.key).catch(() => null);
  return still && still.fields ? before : null;
}

/** Retries the link for a task that was made but not linked. Safe to repeat: an existing link counts as done. */
async function relink(who, memo, oldKey) {
  try {
    await linkRelated(who, memo.key, oldKey);
    await kvs.set(memoKey(oldKey), { ...memo, state: 'linked', linkError: null });
    return { created: false, key: memo.key, linkedTo: oldKey, linked: true, relinked: true, note: `A follow-up task already exists: ${memo.key}. Its link to ${oldKey} was missing and is now added.` };
  } catch (e) {
    console.warn(`[second-look] follow-up link retry ${memo.key} -> ${oldKey} failed: ${e.code || e.status || 'error'}`);
    await kvs.set(memoKey(oldKey), { ...memo, state: 'link-failed', linkError: String(e.status || 'error') });
    return { created: false, key: memo.key, linkedTo: null, linked: false, note: `A follow-up task already exists: ${memo.key}, but linking it to ${oldKey} failed again. You can link them in Jira, or try again.` };
  }
}

/** After a lock was left behind by a request that stopped part way: was the task made anyway? */
const OP_PROPERTY = 'second-look-followup';
/**
 * The task an earlier, interrupted try made, if any. A task is adopted only when it carries this try's own
 * marker (an issue property naming the old item and the try's operation id): a task with the same title and
 * label but no matching marker is never adopted. If Jira can't be searched, this throws, so nothing new is
 * created on a guess.
 */
async function findOrphan(who, projectKey, oldKey, held) {
  if (!held || !held.op) return null;
  const since = new Date(held.at - 60000).toISOString().slice(0, 10);
  // (v31) Every candidate, page by page (search pages through Jira's results), not only the first 50.
  // Up to ORPHAN_MAX; with more candidates than that the answer is "can't tell", never "not there".
  const hits = await search(who, `project = "${projectKey}" AND labels = "second-look" AND created >= "${since}" ORDER BY created DESC`, ['summary'], ORPHAN_MAX + 1);
  if ((hits || []).length > ORPHAN_MAX) throw Object.assign(new Error('too many candidates'), { code: 'too-many' });
  for (const i of hits || []) {
    if (!i || !i.key || !i.fields || i.fields.summary !== held.title) continue;
    // A property that can't be read (other than "not set") stops the search: better no task than a second one.
    const prop = await jira(who, route`/rest/api/3/issue/${i.key}/properties/${OP_PROPERTY}`).catch((e) => { if (e && e.status === 404) return null; throw e; });
    const v = prop && prop.value;
    if (v && v.source === oldKey && v.op === held.op) return i;
  }
  return null;
}
const ORPHAN_MAX = 1000;
const newOp = () => require('crypto').randomUUID();

async function createFollowUp(who, oldKey, { summary, approvedHash = null } = {}) {
  // (v31) Rebuild the task from fresh Jira data and compare it with the approved preview, field for field.
  const { payload, payloadHash } = await currentPayload(who, oldKey, { summary });
  if (approvedHash !== payloadHash) {
    throw Object.assign(new Error(`Nothing was created. The follow-up task for ${oldKey} would now be different from the preview that was approved (its project, work type, title, description or link changed). Prepare it again.`), { code: 'preview-changed', refusal: true });
  }
  const done = await existingFollowUp(who, oldKey);
  if (done) {
    if (done.state === 'link-failed' || done.state === 'created') return relink(who, done, oldKey);
    return { created: false, key: done.key, linkedTo: oldKey, linked: true, note: `A follow-up task already exists: ${done.key}.` };
  }
  const projectKey = payload.project;
  const title = payload.summary;
  const op = newOp();
  // Take the lock; only one request at a time gets past here for this old item.
  try {
    await kvs.set(lockKey(oldKey), { at: Date.now(), title, op }, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch (e) {
    const held = await kvs.get(lockKey(oldKey)).catch(() => null);
    const again = await existingFollowUp(who, oldKey);
    if (again) return { created: false, key: again.key, linkedTo: oldKey, linked: again.state === 'linked', note: `A follow-up task already exists: ${again.key}.` };
    if (held && Date.now() - held.at < lockStaleMs) throw new Error(`A follow-up task for ${oldKey} is being created right now. Check ${oldKey} in a minute.`);
    // A stale lock: the earlier request stopped part way. If it made the task (its own marker proves it), adopt it.
    let orphan;
    try {
      orphan = held ? await findOrphan(who, projectKey, oldKey, held) : null;
    } catch (e3) {
      throw new Error(`Second Look couldn't check whether an earlier try already made the follow-up task for ${oldKey}, so it made nothing. Try again in a minute.`);
    }
    if (orphan) {
      const memo = { key: orphan.key, at: Date.now(), state: 'created' };
      await kvs.set(memoKey(oldKey), memo);
      await kvs.delete(lockKey(oldKey)).catch(() => null);
      return relink(who, memo, oldKey);
    }
    // Not found yet. Jira's search can take a while to show a new task, so while the earlier try is recent the
    // lock stays and nothing is created. Only after ORPHAN_SETTLE_MS with nothing found is the lock freed (once,
    // atomically), and the person is asked to check and press again.
    if (held && Date.now() - held.at < orphanSettleMs) {
      throw Object.assign(new Error(`An earlier try to create the follow-up task for ${oldKey} stopped without an answer, and its task isn't showing up in Jira yet. Nothing was created now. Check again in a few minutes.`), { code: 'unsure' });
    }
    try {
      await kvs.set(`${lockKey(oldKey)}:takeover:${held ? held.at : 0}`, { at: Date.now() }, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 1, unit: 'DAYS' } });
      await kvs.delete(lockKey(oldKey)).catch(() => null);
    } catch (e2) { /* another request already freed it */ }
    throw Object.assign(new Error(`An earlier try to create the follow-up task for ${oldKey} stopped without an answer, and Second Look found no task it made. Nothing was created now. Check ${oldKey}'s project; if there is no new task, press Create again.`), { code: 'unsure' });
  }
  try {
    await kvs.set(memoKey(oldKey), { key: null, at: Date.now(), state: 'pending' });
    // Exactly the approved payload: every field below comes from `payload`, whose fingerprint was just compared.
    const created = await jira(who, route`/rest/api/3/issue`, {
      method: 'POST',
      body: JSON.stringify(createBody(payload, op)),
    });
    const memo = { key: created.key, at: Date.now(), state: 'created', linkTo: payload.link.to, linkType: payload.link.type };
    await kvs.set(memoKey(oldKey), memo);
    await kvs.delete(lockKey(oldKey)).catch(() => null);
    try {
      await linkRelated(who, created.key, oldKey);
      await kvs.set(memoKey(oldKey), { ...memo, state: 'linked' });
      return { created: true, key: created.key, summary: title, linkedTo: oldKey, linked: true };
    } catch (e) {
      console.warn(`[second-look] follow-up link ${created.key} -> ${oldKey} failed: ${e.code || e.status || 'error'}`);
      await kvs.set(memoKey(oldKey), { ...memo, state: 'link-failed', linkError: String(e.status || 'error') });
      return { created: true, key: created.key, summary: title, linkedTo: null, linked: false, note: `Created ${created.key}, but linking it to ${oldKey} failed. Press "Retry the link", or link them in Jira.` };
    }
  } catch (e) {
    // Jira answered with an error, so nothing was created: free the lock so the person can try again.
    // With no answer at all (a timeout), the task may exist: the lock stays, and the next try finds it.
    const memo = await kvs.get(memoKey(oldKey)).catch(() => null);
    if (e && e.status && (!memo || !memo.key)) { await kvs.delete(memoKey(oldKey)).catch(() => null); await kvs.delete(lockKey(oldKey)).catch(() => null); }
    throw e;
  }
}

/**
 * (v31) "Retry the link": links an existing follow-up task to its old item, for a task Second Look created
 * whose link failed. Only the recorded task and target, only the Relates link that was approved with it.
 */
async function retryLink(who, oldKey) {
  const memo = await kvs.get(memoKey(oldKey));
  if (!memo || !memo.key) throw Object.assign(new Error(`Second Look has no follow-up task on record for ${oldKey}, so there is no link to retry.`), { refusal: true });
  if (memo.state === 'linked') return { created: false, key: memo.key, linkedTo: oldKey, linked: true, note: `${memo.key} is already linked to ${oldKey}.` };
  return relink(who, memo, oldKey);
}

module.exports = { createFollowUp, previewFollowUp, currentPayload, retryLink, descriptionLines, createBody, OP_PROPERTY, _setLockStaleMs: (ms) => { lockStaleMs = ms; }, _setOrphanSettleMs: (ms) => { orphanSettleMs = ms; } };
