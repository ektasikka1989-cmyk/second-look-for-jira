'use strict';
/**
 * The only way Second Look writes to Jira. Every write takes three separate steps:
 *   1. prepare: re-check the idea on fresh data, show exactly what will be written, and make a one-time
 *      approval record. Preparing writes nothing and is not consent.
 *   2. approve: the person's yes, recorded on that record by a separate call. On the page it is the press of
 *      Post or Create after the prepared text is shown; in Rovo it is the approve-jira-change action, which
 *      Rovo runs only after the person presses its own confirm card. On weak evidence the approval must carry
 *      "I checked this in Jira".
 *   3. write: check the approval (approved by the same person, same work item, same text, not expired, not
 *      used), re-check the idea again, look for a post this same change already made, then write once.
 * The buttons on the page and the Rovo actions both use it.
 */
const svc = require('./jira');
const proposals = require('./proposals');
const activity = require('./activity');
const { kvs } = require('@forge/kvs');
const { isDead } = require('../engine/decision');
const { classifyIssues } = require('./secondlook');
const { isEligibleForWrite, refusalText } = require('../engine/eligibility');
const { createFollowUp, previewFollowUp } = require('./followup');

const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
/**
 * A claim older than this is treated as left behind by a request that stopped. Forge stops a function long
 * before 5 minutes. Even then a stale claim never leads straight to a second post: the comments are searched
 * for this change's marker, and if it isn't there the claim is freed and the person is asked to press again.
 */
let CLAIM_STALE_MS = 5 * 60 * 1000;
const { evidenceFingerprint } = require('../engine/fingerprint');
/** (v31) The exact evidence an approval rests on: verdict, evidence kind, source item, comment id, resolution and
    its date, condition and reason comment. The same function runs at prepare, approve and write. */
const evidenceKey = (row, e) => evidenceFingerprint(row, e);
const OP_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const opKey = (op) => `op:${op}`;

const refusal = (message, extra = {}) => Object.assign(new Error(message), { refusal: true, ...extra });

/** The idea, re-read and re-checked now. Throws a plain refusal when it may not be written about. */
async function eligibleNow(who, key) {
  const issue = await svc.getIssue(who, key);
  if (!issue || !issue.fields) throw refusal(`I couldn't find ${key}, or you don't have permission to see it.`);
  if (!isDead(issue.fields)) throw refusal(`${key} wasn't turned down, so Second Look won't post a reconsideration note on it.`);
  const [row] = await classifyIssues(who, [issue]);
  const e = isEligibleForWrite(row);
  if (!e.ok) throw refusal(refusalText(key, e), { eligibility: e });
  return { row, eligibility: e };
}

async function prepareNote(who, { accountId, issueKey, text, id = null }) {
  if (!KEY_RE.test(issueKey)) throw new Error('Give me an issue key like ABC-123.');
  const { row, eligibility } = await eligibleNow(who, issueKey);
  const body = proposals.normText(text || row.draft || '');
  if (body.length < 10) throw new Error('The note is empty, so there is nothing to prepare.');
  if (body.length > 3000) throw new Error('The note is longer than 3,000 characters. Make it shorter first.');
  const rec = await proposals.create({ accountId, kind: 'note', issueKey, text: body, id, weak: eligibility.weak || null, evidence: evidenceKey(row, eligibility) });
  return { proposalId: rec.id, issue: issueKey, kind: 'note', text: body, expiresAt: new Date(rec.expiresAt).toISOString(), verdict: eligibility.verdict, verdictInPlainWords: eligibility.verdictInPlainWords, asQuestion: !!eligibility.asQuestion, evidenceQuality: row.evidenceQuality || null, checkFirst: eligibility.weak || null, requiresCheckFirst: rec.requiresCheckFirst };
}

async function prepareFollowUp(who, { accountId, issueKey, summary }) {
  if (!KEY_RE.test(issueKey)) throw new Error('Give me an issue key like ABC-123.');
  const preview = await previewFollowUp(who, issueKey, { summary });
  // (v31) The approval is bound to the whole previewed task (payloadHash) and to the evidence it rests on.
  const rec = await proposals.create({ accountId, kind: 'followup', issueKey, summary: preview.title, payloadHash: preview.payloadHash, preview, weak: preview.checkFirst || null, evidence: preview.evidenceFingerprint });
  return { proposalId: rec.id, issue: issueKey, kind: 'followup', preview, payloadHash: preview.payloadHash, expiresAt: new Date(rec.expiresAt).toISOString(), verdict: preview.verdict, verdictInPlainWords: preview.verdictInPlainWords, evidenceQuality: preview.evidenceQuality || null, checkFirst: preview.checkFirst || null, requiresCheckFirst: rec.requiresCheckFirst };
}

/**
 * Weak evidence, checked on fresh data just before writing. The approval must have been made knowing the
 * evidence was weak (so the check-first step was shown), and must carry "I checked this in Jira". If the
 * evidence became weak after it was prepared, it must be prepared and approved again.
 */
function weakGate(e, rec, row = null) {
  // Any change in the evidence since it was prepared (verdict, source item, comment, resolution or its date,
  // condition or reason comment) needs a new prepare. An approval without a recorded fingerprint is refused too.
  if (rec && row && (!rec.evidence || evidenceKey(row, e) !== rec.evidence)) {
    throw refusal(`Nothing was written. The evidence for this item changed since the change was prepared (it now reads: ${row.evidenceQuality || e.verdictInPlainWords || 'different'}). Prepare it again.`, { code: 'evidence-changed', checkFirst: e.weak || null });
  }
  if (!e || !e.weak) return;
  if (!rec || !rec.requiresCheckFirst) throw refusal(`Nothing was written. ${e.weak} The evidence got weaker after this change was prepared, so prepare it again and check it first.`, { code: 'became-weak', checkFirst: e.weak });
  if (!rec.checkFirstAckAt) throw refusal(`Nothing was written. ${e.weak} The "I checked this in Jira" step is missing for this change.`, { code: 'check-first', checkFirst: e.weak });
}

/**
 * Step 2: the person's yes, recorded on the prepared change. Re-checks the idea first, so an approval is
 * never recorded for something that may no longer be written. Writes nothing to Jira.
 */
async function approve(who, { accountId, issueKey, proposalId, kind = null, checkedInJira = false, via = 'ai', text = null, payloadHash = null }) {
  if (!KEY_RE.test(issueKey)) throw new Error('Give me an issue key like ABC-123.');
  const rec0 = await proposals.get(proposalId);
  // Who, which item, which kind and (when given) which exact text or task are checked before anything about the
  // proposal is told, a replay included.
  proposals.checkOwn(rec0, { accountId, kind, issueKey, now: Date.now() });
  proposals.checkSame(rec0, { text, payloadHash });
  if (rec0.result) return { approved: true, alreadyDone: true, rec: rec0 };
  const { row, eligibility } = await eligibleNow(who, issueKey);
  // Never record a yes for evidence other than what the person was shown: any change to the evidence fingerprint,
  // or evidence that turned weak after preparing, needs a new prepare. (The check-first step itself is in confirm.)
  if (evidenceKey(row, eligibility) !== rec0.evidence) weakGate(eligibility, rec0, row);
  if (eligibility.weak && !rec0.requiresCheckFirst) weakGate(eligibility, rec0, row);
  if (rec0.kind === 'followup') await followUpStillSame(who, issueKey, rec0);
  const rec = await proposals.confirm({ id: proposalId, accountId, issueKey, checkedInJira: checkedInJira === true, via, evidence: evidenceKey(row, eligibility) });
  return { approved: true, rec };
}

/** (v31) Before a follow-up approval is recorded: the task that would be created now is still the one previewed. */
async function followUpStillSame(who, issueKey, rec) {
  const now = await previewFollowUp(who, issueKey, { summary: rec.summary });
  if (now.payloadHash !== rec.hash) {
    throw refusal(`Nothing was approved. The follow-up task for ${issueKey} would now be different from the preview you saw (${now.changedFrom ? now.changedFrom : 'its project, work type, title, description or link changed'}). Prepare it again.`, { code: 'preview-changed' });
  }
}

/** Has this same change (same person, item and text) already been posted, by this or an earlier approval? */
async function findPosted(who, rec) {
  const since = Math.min(rec.createdAt, Date.now()) - OP_WINDOW_MS;
  // If Jira can't list the comments, this throws: better no post than a second one.
  const comments = (await svc.commentsWithProps(who, rec.issueKey)) || [];
  const { adfToText } = require('../engine/text');
  const mapped = await kvs.get(opKey(rec.opId)).catch(() => null);
  return comments.find((c) => c && (
    (rec.opId && svc.opOf(c) === rec.opId)
    || (mapped && mapped.commentId && String(c.id) === String(mapped.commentId))
    || (c.author && c.author.accountId === rec.owner && Date.parse(c.created) >= since && proposals.looseFingerprint(adfToText(c.body)) === rec.loose)
  )) || null;
}

async function withClaim(who, args) {
  try {
    return await proposals.claim(args);
  } catch (e) {
    if (e.code !== 'busy') throw e;
    const rec = await proposals.get(args.id);
    const held = await kvs.get(`proposal-claim:${args.id}`).catch(() => null);
    if (!rec || !held || Date.now() - held.at < CLAIM_STALE_MS) throw e;
    // A claim left behind by a request that stopped part way: was the comment posted anyway?
    const found = await findPosted(who, rec);
    if (found) {
      const result = { commentId: found.id || null, recovered: true };
      await kvs.set(`proposal:${args.id}`, { ...rec, status: 'used', usedAt: Date.now(), consumedAt: Date.now(), jiraResultId: result.commentId, result }, proposals.KEEP);
      return { replay: result, rec };
    }
    // Nothing found, but the earlier request may still have reached Jira. Never post on that guess: free the
    // claim (once, atomically: one takeover key per stale claim) and ask the person to check and press again.
    try {
      await kvs.set(`proposal-claim:${args.id}:takeover:${held.at}`, { at: Date.now() }, { keyPolicy: 'FAIL_IF_EXISTS', ...proposals.KEEP });
      await kvs.delete(`proposal-claim:${args.id}`).catch(() => null);
    } catch (e2) { /* another request already freed it */ }
    throw Object.assign(new Error(`An earlier try to post this note stopped without an answer, and the note isn't on ${args.issueKey}. Nothing was posted now. Check ${args.issueKey}; if the note isn't there, press Post again.`), { code: 'unsure', approval: true });
  }
}

/** Posts the approved note, once. On the page, the press of Post is the approval, recorded first. */
async function confirmNote(who, { accountId, issueKey, text, proposalId, via = 'button', confirmedWeak = false }) {
  if (!KEY_RE.test(issueKey)) throw new Error('Give me an issue key like ABC-123.');
  const body = proposals.normText(text);
  // (v31) The exact text is checked before the press is recorded as approval, and again in claim, before any replay.
  if (via === 'button' && proposalId) await proposals.confirm({ id: proposalId, accountId, issueKey, kind: 'note', checkedInJira: confirmedWeak === true, via: 'button', text: body });
  const c = await withClaim(who, { id: proposalId, accountId, kind: 'note', issueKey, text: body });
  if (c.replay) return { posted: true, issue: issueKey, alreadyPosted: true, commentId: c.replay.commentId || null };
  let prior;
  try {
    const now = await eligibleNow(who, issueKey); // the facts may have changed since it was prepared
    weakGate(now.eligibility, c.rec, now.row);
    // The same change may already be in Jira: a reply was lost and the person prepared it again.
    prior = await findPosted(who, c.rec);
  } catch (e) {
    await c.release();
    throw e;
  }
  if (prior) {
    await c.finish({ commentId: prior.id || null, recovered: true });
    return { posted: true, issue: issueKey, alreadyPosted: true, commentId: prior.id || null };
  }
  let res;
  try {
    res = await svc.postComment(who, issueKey, body, { opId: c.rec.opId });
  } catch (e) {
    // Jira said no: nothing was posted, so the approval can be used again. No answer at all: keep the claim.
    if (e && e.status) await c.release();
    throw e;
  }
  const commentId = (res && res.id) || null;
  await c.finish({ commentId });
  await kvs.set(opKey(c.rec.opId), { commentId, issueKey, at: Date.now() }, proposals.KEEP).catch(() => null);
  await activity.record({ type: 'note', key: issueKey, by: accountId, via });
  return { posted: true, issue: issueKey, commentId };
}

/** Creates the approved follow-up task, once. On the page, the press of Create is the approval, recorded first. */
async function confirmFollowUp(who, { accountId, issueKey, proposalId, via = 'button', confirmedWeak = false, payloadHash = null }) {
  if (!KEY_RE.test(issueKey)) throw new Error('Give me an issue key like ABC-123.');
  if (via === 'button' && proposalId) await proposals.confirm({ id: proposalId, accountId, issueKey, kind: 'followup', checkedInJira: confirmedWeak === true, via: 'button', payloadHash });
  const c = await proposals.claim({ id: proposalId, accountId, kind: 'followup', issueKey, payloadHash });
  if (c.replay) return { ...c.replay, created: false, alreadyDone: true };
  let r;
  try {
    const now = await eligibleNow(who, issueKey);
    weakGate(now.eligibility, c.rec, now.row);
  } catch (e) {
    await c.release();
    throw e;
  }
  try {
    // (v31) Created only if the task built from fresh Jira data is exactly the approved preview.
    r = await createFollowUp(who, issueKey, { summary: c.rec.summary, approvedHash: c.rec.hash });
  } catch (e) {
    await c.release();
    throw e;
  }
  await c.finish({ key: r.key, linked: r.linked !== false });
  if (r.created) await activity.record({ type: 'followup', key: issueKey, newKey: r.key, by: accountId, via });
  return r;
}

module.exports = { prepareNote, prepareFollowUp, approve, confirmNote, confirmFollowUp, eligibleNow, weakGate, findPosted, _setStaleMs: (ms) => { CLAIM_STALE_MS = ms; } };
