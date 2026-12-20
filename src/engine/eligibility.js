'use strict';
/**
 * One rule for every write: which turned-down ideas may get a reconsideration note or a follow-up task.
 * Used by the buttons, the Rovo actions and the approval step, and re-run on fresh data just before writing.
 */
const { STATES, LABEL, evidenceQuality } = require('./classify');

const STRONG = 'Jira link to a finished fix';

/** When the evidence is weaker than a Jira link to a finished fix, the sentence that asks the person to check it
    in Jira first; otherwise null. Every write on weak evidence needs that extra confirmation. */
function weakEvidence(row) {
  if (!row || !WRITABLE.has(row.state)) return null;
  const q = row.evidenceQuality || evidenceQuality(row);
  if (q === STRONG) return null;
  return `This rests on "${q}", not on a Jira link to a finished fix. Check it in Jira before you write.`;
}

const WRITABLE = new Set([STATES.GONE, STATES.CHECK]);

/** { ok, verdict, verdictInPlainWords, why, asQuestion } for a classified row (or null when it couldn't be read). */
function isEligibleForWrite(row) {
  if (!row || !row.state) {
    return { ok: false, verdict: null, verdictInPlainWords: null, why: 'Its history could not be read, so Second Look will not write about it.' };
  }
  const plain = LABEL[row.state] || row.label || row.state;
  if (!WRITABLE.has(row.state)) {
    const why = row.state === STATES.NONE
      ? 'No reason was written down when it was closed, so there is nothing to re-check. Ask whoever closed it why first.'
      : `The reason still appears to apply: ${row.why || 'nothing in Jira shows it changed.'}`;
    return { ok: false, verdict: row.state, verdictInPlainWords: plain, why, evidence: row.evidence || null };
  }
  // Worth checking is a hint, not proof: anything written about it is a question, never a claim that the blocker is gone.
  return { ok: true, verdict: row.state, verdictInPlainWords: plain, why: row.why || null, evidence: row.evidence || null, asQuestion: row.state === STATES.CHECK, weak: weakEvidence(row) };
}

/** The refusal sentence every write path gives, with the current verdict in plain words. */
function refusalText(key, e) {
  return `Second Look won't write on ${key}: its verdict is ${e.verdictInPlainWords || 'unknown'}. ${e.why}`.trim();
}

/**
 * (v38) The one revisit-candidate rule, used by the Ideas page (Start here and the default list), Recommendations,
 * the Rovo action find-revisit-candidates, the MCP tool of the same name and the health check:
 *   - only Blocker may be gone and Worth checking qualify; Still applies and No reason written never do;
 *   - a copy never qualifies on its own: its idea (the lowest key with the same words in the same project) stands for it;
 *   - an idea the team marked Reopened or Turned down again in Activity (on its own key or its idea's key) is done with.
 * `marks` is Activity's { key: 'reopened' | 'turned-down-again' | 'later' }. Zero candidates is a valid answer.
 */
const DONE_MARKS = new Set(['reopened', 'turned-down-again']);
function markedDoneIn(row, marks = {}) {
  return !!row && (DONE_MARKS.has(marks[row.key]) || (!!row.copyOf && DONE_MARKS.has(marks[row.copyOf])));
}
function isRevisitCandidate(row, marks = {}) {
  return !!row && WRITABLE.has(row.state) && !row.copyOf && !markedDoneIn(row, marks);
}

module.exports = { isEligibleForWrite, refusalText, weakEvidence, WRITABLE, isRevisitCandidate, markedDoneIn, DONE_MARKS };
