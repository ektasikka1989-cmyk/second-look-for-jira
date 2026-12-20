'use strict';
/**
 * Approval records for Jira writes. Nothing is written to Jira without one.
 *
 * A proposal is made when a write is prepared: who asked (account id), which work item, which kind of
 * write, and a fingerprint of the exact text. It lasts 15 minutes and can be used once.
 *
 * Preparing is not consent. A proposal can write only after a separate confirm step recorded on it
 * (confirmedAt, confirmedBy): on the page that is the person's press of Post or Create after they saw
 * the prepared text; in Rovo it is the approve-jira-change action, which Rovo runs only after the person
 * presses its own confirm card. When the evidence is weak, the confirm step must also carry the person's
 * "I checked this in Jira" (checkFirstAckAt), recorded on this proposal only.
 *
 * Before the write the app checks: confirmed by the same person, same work item, same kind, same text,
 * not expired, not used, and the idea is still eligible on fresh data. A retry of a proposal that already
 * wrote returns the first result instead of writing again.
 */
const crypto = require('crypto');
const { kvs } = require('@forge/kvs');

const TTL_MS = 15 * 60 * 1000;
const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
const ID_RE = /^[A-Za-z0-9:_-]{8,120}$/;
const KINDS = new Set(['note', 'followup']);

/** Approval records hold the note text and who asked, so they delete themselves after 7 days. */
const KEEP = { ttl: { value: 7, unit: 'DAYS' } };
const normText = (t) => String(t || '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trim();
const fingerprint = (t) => crypto.createHash('sha256').update(normText(t), 'utf8').digest('hex');
/** Whitespace-blind fingerprint, only for finding a note that Jira already stored (Jira re-flows paragraphs). */
const looseFingerprint = (t) => crypto.createHash('sha256').update(String(t || '').replace(/\s+/g, ' ').trim(), 'utf8').digest('hex');
const pKey = (id) => `proposal:${id}`;
/** One logical change: the same person writing the same text on the same work item. A new approval for it
    gets the same operation id, so a retry finds the comment the first one posted. */
const opIdOf = (rec) => `sl-${crypto.createHash('sha256').update(`${rec.owner}|${rec.issueKey}|${rec.kind}|${rec.hash}`, 'utf8').digest('hex').slice(0, 32)}`;
const claimKey = (id) => `proposal-claim:${id}`;

class ApprovalError extends Error {
  constructor(code, message) { super(message); this.code = code; this.approval = true; }
}
const fail = (code, message) => { throw new ApprovalError(code, message); };

/** Makes a one-time approval record. accountId is required: without knowing who asks, nothing can be approved. */
async function create({ accountId, kind, issueKey, text = '', summary = null, payloadHash = null, preview = null, id = null, weak = null, evidence = null, now = Date.now() }) {
  if (!accountId) fail('no-user', "Second Look couldn't tell who is asking, so it can't prepare a change to Jira.");
  if (!KINDS.has(kind)) fail('bad-kind', 'Unknown kind of change.');
  if (!KEY_RE.test(String(issueKey || ''))) fail('bad-key', 'Give me an issue key like ABC-123.');
  const pid = id || crypto.randomUUID();
  if (!ID_RE.test(pid)) fail('bad-id', 'That approval id is not valid.');
  // (v31) A follow-up approval is bound to the whole previewed task, not only its title.
  if (kind === 'followup' && !/^pl1:[0-9a-f]{64}$/.test(String(payloadHash || ''))) fail('no-preview', 'The follow-up task preview is missing, so nothing can be approved. Prepare it again.');
  if (!evidence) fail('no-evidence', 'The evidence for this change could not be recorded, so nothing can be approved. Prepare it again.');
  const rec = {
    id: pid, owner: String(accountId), kind, issueKey, hash: kind === 'note' ? fingerprint(text) : payloadHash, loose: kind === 'note' ? looseFingerprint(text) : payloadHash,
    summary: summary || null, preview: preview || null, weak: weak || null, requiresCheckFirst: !!weak, evidence: evidence || null,
    createdAt: now, preparedAt: now, expiresAt: now + TTL_MS, status: 'open', result: null,
    confirmedAt: null, confirmedBy: null, confirmedVia: null, checkFirstAckAt: null, checkFirstAckBy: null, consumedAt: null, jiraResultId: null,
  };
  rec.opId = opIdOf(rec);
  await kvs.set(pKey(pid), rec, KEEP);
  return rec;
}

async function get(id) {
  if (!ID_RE.test(String(id || ''))) return null;
  return (await kvs.get(pKey(id)).catch(() => null)) || null;
}

/** The checks every step does on a proposal before it may be confirmed or used. */
function checkOwn(rec, { accountId, kind, issueKey, now }) {
  if (!rec) fail('no-approval', 'No prepared change with that id. Prepare the change again, then approve it.');
  if (!accountId || rec.owner !== String(accountId)) fail('wrong-user', 'This approval belongs to someone else, so it was not used.');
  if (kind && rec.kind !== kind) fail('wrong-kind', 'This approval is for a different kind of change.');
  if (rec.issueKey !== issueKey) fail('wrong-issue', `This approval is for ${rec.issueKey}, not ${issueKey}.`);
  if (rec.status === 'used' && !rec.result) fail('used', 'This approval was already used.');
  if (!rec.result && now > rec.expiresAt) fail('expired', 'This approval has expired (they last 15 minutes). Prepare the change again.');
}

/**
 * (v31) The exact thing being approved or written is the thing that was prepared: the same note text, or the
 * same follow-up task (its payload fingerprint). Checked before anything else about the proposal is told,
 * a replay of a finished write included, so a used approval can never be sent with different text.
 */
function checkSame(rec, { text = null, payloadHash = null, requireText = false } = {}) {
  if (rec.kind === 'note') {
    if (text === null || text === undefined) { if (requireText) fail('changed', 'The note text is missing, so the approval was not used.'); return; }
    if (fingerprint(text) !== rec.hash) fail('changed', 'The text is different from what was prepared, so the earlier approval no longer counts and nothing was posted. Prepare the new text and confirm it.');
  } else if (payloadHash !== null && payloadHash !== undefined && payloadHash !== '' && payloadHash !== rec.hash) {
    fail('changed', 'This is not the follow-up task that was prepared, so the earlier approval no longer counts and nothing was created. Prepare it again.');
  }
}

/**
 * The person's yes, recorded on the proposal. On weak evidence it needs checkedInJira === true, and that
 * acknowledgment belongs to this proposal only. Confirming twice is harmless; it never writes to Jira.
 */
async function confirm({ id, accountId, issueKey, kind = null, checkedInJira = false, via = 'button', text = null, payloadHash = null, evidence = null, now = Date.now() }) {
  if (!id) fail('no-approval', 'No prepared change: prepare it first, then approve it.');
  const rec = await get(id);
  checkOwn(rec, { accountId, kind, issueKey, now });
  checkSame(rec, { text, payloadHash });
  if (rec.result) return rec;
  if (evidence !== null && evidence !== rec.evidence) fail('evidence-changed', 'The evidence changed since this change was prepared, so it was not approved. Prepare it again.');
  if (rec.requiresCheckFirst && checkedInJira !== true) {
    fail('check-first', `Not approved yet. ${rec.weak || 'The evidence is weaker than a Jira link to a finished fix.'} ${via === 'ai'
      ? 'Ask the person whether they checked it in Jira, and approve with checkedInJira only if they say they did.'
      : 'Tick "I checked this in Jira", then press again.'}`);
  }
  // The acknowledgment is bound to this proposal, this person, this item, this exact text (rec.hash) and the
  // evidence the warning was shown for (rec.evidence). It records what the person said; it can't prove they looked.
  const next = {
    ...rec, confirmedAt: rec.confirmedAt || now, confirmedBy: String(accountId), confirmedVia: via,
    ...(rec.requiresCheckFirst ? { checkFirstAckAt: rec.checkFirstAckAt || now, checkFirstAckBy: String(accountId), checkFirstAckFor: { hash: rec.hash, evidence: rec.evidence } } : {}),
  };
  await kvs.set(pKey(id), next, KEEP);
  return next;
}

/**
 * Checks a proposal and claims it, once. Returns { replay: result } when this proposal already wrote,
 * or { rec, release, finish } to do the write. `check` is re-run on fresh Jira data before the claim is taken.
 */
async function claim({ id, accountId, kind, issueKey, text = null, payloadHash = null, now = Date.now() }) {
  if (!id) fail('no-approval', 'No approved proposal: Second Look only writes to Jira after the exact change is prepared and approved. Prepare it first, then approve it.');
  const rec = await get(id);
  if (!rec) fail('no-approval', 'No approved proposal with that id. Prepare the change again, then approve it.');
  if (!accountId || rec.owner !== String(accountId)) fail('wrong-user', 'This approval belongs to someone else, so it was not used.');
  if (rec.kind !== kind) fail('wrong-kind', 'This approval is for a different kind of change.');
  if (rec.issueKey !== issueKey) fail('wrong-issue', `This approval is for ${rec.issueKey}, not ${issueKey}.`);
  // (v31) The exact text or task, before any replay: a used approval sent with note B never answers "already posted".
  checkSame(rec, { text, payloadHash, requireText: kind === 'note' });
  if (rec.result) return { replay: rec.result, rec };
  // Prepared is not approved: the separate confirm step must be on the record, by this same person.
  if (!rec.confirmedAt || rec.confirmedBy !== String(accountId)) fail('not-confirmed', 'This change was prepared but not approved, so nothing was written. Show it to the person and approve it first.');
  if (rec.requiresCheckFirst && (!rec.checkFirstAckAt || rec.checkFirstAckBy !== String(accountId) || !rec.checkFirstAckFor || rec.checkFirstAckFor.hash !== rec.hash || rec.checkFirstAckFor.evidence !== rec.evidence)) fail('check-first', `Nothing was written. ${rec.weak || 'The evidence is weak.'} The "I checked this in Jira" step is missing for this change.`);
  if (rec.status === 'used') fail('used', 'This approval was already used.');
  if (now > rec.expiresAt) fail('expired', 'This approval has expired (they last 15 minutes). Prepare the change again.');
  // Take the claim atomically: a second request for the same proposal can't pass this point.
  try {
    await kvs.set(claimKey(id), { at: now }, { keyPolicy: 'FAIL_IF_EXISTS', ...KEEP });
  } catch (e) {
    const again = await get(id);
    if (again && again.result) return { replay: again.result, rec: again };
    const held = await kvs.get(claimKey(id)).catch(() => null);
    if (held) fail('busy', 'This change is already being made. Check the work item before trying again.');
    fail('lock', "Second Look couldn't lock this change, so nothing was written. Please try again.");
  }
  return {
    rec,
    /** Gives the claim back when the write surely did not happen, so the person can try again. */
    release: async () => { await kvs.delete(claimKey(id)).catch(() => null); },
    /** Records what was written, so a retry returns it instead of writing twice. */
    finish: async (result) => { const t = Date.now(); await kvs.set(pKey(id), { ...rec, status: 'used', usedAt: t, consumedAt: t, jiraResultId: (result && (result.commentId || result.key)) || null, result }, KEEP); },
  };
}

module.exports = { KEEP, create, confirm, checkOwn, checkSame, claim, get, opIdOf, fingerprint, looseFingerprint, normText, ApprovalError, TTL_MS };
