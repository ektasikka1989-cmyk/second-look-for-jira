'use strict';
/**
 * Second Look: put one old "no" into exactly one of four states, using only evidence inside Jira.
 *
 *   BLOCKER MAY BE GONE  a work item linked as blocking it (or named as the blocker in the reason) is now
 *                        done with a real fix: status category Done, a resolution, and not cancelled,
 *                        rejected, won't do, duplicate or obsolete.
 *   WORTH CHECKING       a date in the reason has passed; or it said to wait for something that is linked
 *                        and not done yet; or a later comment says the blocker was resolved; or a blocker is
 *                        done without a resolution; or finished work matches the condition the decider wrote.
 *   STILL APPLIES        the reason states a blocker and nothing above is true; or (v37) a work item linked as
 *                        blocking it was closed without a fix, even when the reason names no blocker.
 *   INCONCLUSIVE         no reason written down, a reason under 40 characters, or a reason with no blocker in it.
 *
 * First match wins, in that order. No AI, no scores: every verdict carries the sentence that decided it.
 */
const { sentences } = require('./text');

const STATES = {
  GONE: 'blocker-may-be-gone',
  CHECK: 'worth-checking',
  STILL: 'still-applies',
  NONE: 'inconclusive',
};
const LABEL = {
  [STATES.GONE]: 'Blocker may be gone',
  [STATES.CHECK]: 'Worth checking',
  [STATES.STILL]: 'Still applies',
  [STATES.NONE]: 'No reason written',
};

// A blocker closed like this was not fixed, so it is never evidence. (The cancelled-link guard.)
const NOT_A_FIX = /cancel|reject|won'?t|duplicate|obsolete|declin|not do|abandon/i;
const NOT_A_FIX_LABELS = ['wont-do', 'wontdo', 'rejected', 'declined', 'cancelled', 'not-doing', 'duplicate', 'obsolete'];

// Words that say the reason names something in the way.
const BLOCKER_CUES = [
  /\bbecause\b/i, /\bblock(ed|er|s)?\b/i, /\b(can'?t|cannot|couldn'?t|unable)\b/i, /\bwon'?t\b/i, /\brequire[sd]?\b/i,
  /\b(fail(s|ed)?|lack(s|ing)?|missing|no (budget|owner|capacity|headcount|demand))\b/i, /\btoo (expensive|costly|slow|risky|complex|much)\b/i,
  /\b(until|unless|pending|waiting (on|for)|depends on)\b/i, /\b(legal|security|compliance|regulat\w*|licen[cs]\w*|contract|budget|cost)\b/i,
  /\bout of (scope|disk|budget)\b/i, /\bonly \d/i, /\brisk\b/i, /\bdon'?t have\b/i,
];
const REVISIT = /\b(temporar\w*|until|pending|revisit|postpone\w*|next quarter|once\b.*\b(ships?|lands?|is done|is ready)|when\b.*\b(done|ready|ships?|lands?))\b/i;
const LATER_SIGNAL = /\b(blocker|resolved|fixed|unblocked)\b/i;
const KEY = /\b[A-Z][A-Z0-9]+-\d+\b/g;
// A key in the reason counts as "the blocker" only when the sentence says so, not "we shipped X in ENG-212 instead".
const KEY_CUE = /\b(blocked (by|on)|waiting (on|for)|depends on|until|once|after|pending|needs?|requires?)\b/i;

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** Dates written in the reason: 2026-03-01, Q2 2026, March 2026. Returns [{text, at}] with `at` = when it has passed. */
function datesIn(text) {
  const out = [];
  // An ISO date is said the way people read it, "27 Nov 2026", wherever the verdict quotes it. An impossible date (2026-02-30) is skipped.
  for (const m of text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) {
    const y = +m[1]; const mo = +m[2] - 1; const d = +m[3];
    const day = new Date(Date.UTC(y, mo, d));
    if (mo < 0 || mo > 11 || day.getUTCMonth() !== mo || day.getUTCDate() !== d) continue;
    out.push({ text: `${d} ${SHORT_MONTHS[mo]} ${y}`, raw: m[0], index: m.index, at: new Date(Date.UTC(y, mo, d + 1)) });
  }
  for (const m of text.matchAll(/\bQ([1-4]) (20\d\d)\b/gi)) out.push({ text: m[0], index: m.index, at: new Date(Date.UTC(+m[2], +m[1] * 3, 1)) });
  for (const m of text.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)\b/g)) out.push({ text: m[0], index: m.index, at: new Date(Date.UTC(+m[2], MONTHS[m[1].toLowerCase()] + 1, 1)) });
  return out;
}

// A date counts only when the team was waiting for it ("revisit in Q3 2026", "not until March 2026"),
// not when it is a passing mention ("we shipped the old API in March 2025").
const WAITED_FOR = /\b(until|till|revisit\w*|reconsider\w*|look (?:at (?:it|this) )?again|wait\w*|after|once|re-?evaluat\w*|re-?check\w*|re-?open\w*|postpon\w*|defer\w*|not before|no earlier than|earliest|come back|pick (?:it|this) up|next (?:year|quarter))\b/i;
function sentenceAt(text, index) {
  const start = Math.max(text.lastIndexOf('.', index - 1), text.lastIndexOf('!', index - 1), text.lastIndexOf('?', index - 1), text.lastIndexOf('\n', index - 1)) + 1;
  const ends = ['.', '!', '?', '\n'].map((c) => text.indexOf(c, index)).filter((i) => i >= 0);
  return text.slice(start, ends.length ? Math.min(...ends) + 1 : text.length).trim();
}
/** Dates the team said it was waiting for, each with the phrase that says so. */
function waitedForDates(text) {
  return datesIn(text).map((d) => ({ ...d, phrase: d.raw ? sentenceAt(text, d.index).split(d.raw).join(d.text) : sentenceAt(text, d.index) })).filter((d) => WAITED_FOR.test(d.phrase));
}

// A later comment counts only when it says something was fixed, not "still not fixed" or "isn't resolved yet".
const NEGATED = /\b(not|never|no longer|isn'?t|wasn'?t|aren'?t|hasn'?t|haven'?t|hadn'?t|won'?t|doesn'?t|didn'?t|nothing|neither|nor|yet to be|still (?:open|blocked|broken|failing|waiting|pending))\b|n't\b/i;
const signalSentence = (t) => sentences(t).find((x) => LATER_SIGNAL.test(x) && !NEGATED.test(x)) || null;

const statesBlocker = (text) => BLOCKER_CUES.some((re) => re.test(text));

/** Keys named as the blocker inside the reason. */
function blockerKeysInText(text) {
  const keys = new Set();
  for (const s of sentences(text)) {
    const cue = s.match(KEY_CUE);
    if (cue) for (const k of s.slice(cue.index).match(KEY) || []) keys.add(k); // only keys AFTER the cue words
  }
  return [...keys];
}

/** How a closed blocker was closed without being fixed, in Jira's own terms: its resolution or its label. */
function howNotFixed(b) {
  const tag = (b.labels || []).find((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase()));
  if (b.resolution && NOT_A_FIX.test(b.resolution)) return `closed as ${b.resolution}`;
  // Jira can show such an item as Done; say so, so the reader isn't left wondering why Done is not a fix.
  if (tag) return b.resolution || b.done ? `marked ${b.resolution || 'Done'} in Jira but carries the label "${tag}", meaning it was closed without being done` : `closed with the label "${tag}"`;
  return 'closed without being done';
}

/** One blocker's state for "How I checked": never calls a closed-without-doing item done. */
function blockerState(b) {
  if (!b.done) return 'not done';
  if (isFix(b)) return `done, ${b.resolution}`;
  if (!b.resolution && !(b.labels || []).some((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase()))) return 'done, no resolution';
  return howNotFixed(b);
}

const isFix = (b) => b.done && !!b.resolution && !NOT_A_FIX.test(b.resolution) && !(b.labels || []).some((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase()));

/**
 * @param {object} p
 * @param {{text, who, role, when}|null} p.rationale  the reason, already cut to before the item was closed
 * @param {Array} p.blockers  [{key, summary, done, resolution, labels, resolved, accessible}] linked or named blockers
 * @param {Array} p.laterComments [{text, who, when}] comments written after it was closed
 * @param {object|null} p.conditionMatch  strict "revisit once X" evidence from recheck.js, if any
 * @param {string|null} p.decidedAt  Jira's decision time (decisionEvent). The only date a blocker's fix is compared with.
 */
function classify({ rationale, blockers = [], laterComments = [], conditionMatch = null, now = new Date(), decidedAt: decidedAtIn = null }) {
  const steps = [];
  const notes = [];
  const out = (state, why, evidence = null) => ({ state, label: LABEL[state], why, evidence, steps, notes });

  const hidden = blockers.filter((b) => b.accessible === false);
  if (hidden.length) notes.push(`${hidden.map((b) => b.key).join(', ')} is linked as a blocker but you can't see it, so it was not used.`);
  const seen = blockers.filter((b) => b.accessible !== false);

  const text = rationale ? String(rationale.text || '').trim() : '';
  if (!text) {
    steps.push('No reason was written down before it was closed.');
    return out(STATES.NONE, 'Nobody wrote down why this was stopped.');
  }
  if (text.length < 40) {
    steps.push(`The only reason is too short to check: "${text}"`);
    return out(STATES.NONE, `The reason is too short to check: "${text}"`);
  }
  steps.push(`Reason: "${text}"`);

  // 1. Blocker may be gone: a linked or named blocker was really fixed.
  if (seen.length) steps.push(`Checked ${seen.length} blocking item${seen.length === 1 ? '' : 's'}: ${seen.map((b) => `${b.key} (${blockerState(b)})`).join(', ')}.`);
  // A blocker finished before the idea was turned down can't be what changed since, so it is not evidence.
  // (v39) The "no" dates from Jira's decision event only (engine/evidence.js decisionEvent: the last time the resolution
  // was set, cleared by a reopen; else Jira's resolution date). The reason comment's own date is when the reason was
  // written, never when it was decided, and is never used here. With no decision date, timing is unknown and a fix is
  // only a hint to check, never proof.
  const decidedAt = decidedAtIn && !Number.isNaN(new Date(decidedAtIn).getTime()) ? new Date(decidedAtIn).getTime() : NaN;
  const doneBefore = (b) => !Number.isNaN(decidedAt) && b.resolved && new Date(b.resolved).getTime() <= decidedAt; // at the same moment is not "since"
  // A fix counts as "since the no" only with both dates known; otherwise it is a hint to check, not proof.
  const timed = (b) => !Number.isNaN(decidedAt) && !!b.resolved && !Number.isNaN(new Date(b.resolved).getTime());
  const early = seen.filter((b) => isFix(b) && doneBefore(b));
  if (early.length) steps.push(`${early.map((b) => b.key).join(', ')} was already done before this was turned down, so it is not what changed.`);
  const untimed = seen.find((b) => isFix(b) && !timed(b));
  const fixed = seen.find((b) => isFix(b) && timed(b) && !doneBefore(b));
  if (fixed) {
    steps.push(`${fixed.key} is done with resolution "${fixed.resolution}", which is a fix, not a cancellation.`);
    return out(STATES.GONE, `${fixed.key} "${fixed.summary}" was blocking this, and it is now done.`, {
      kind: 'link', key: fixed.key, summary: fixed.summary, resolved: fixed.resolved || null, resolution: fixed.resolution || null,
      sentence: `${fixed.key} "${fixed.summary}" is now done, with the resolution "${fixed.resolution}".`,
    });
  }
  if (untimed) {
    steps.push(`${untimed.key} is done with resolution "${untimed.resolution}", but ${Number.isNaN(decidedAt) ? 'when this was turned down is unknown' : 'Jira shows no date for when it was done'}, so it can't be shown to have changed since.`);
    return out(STATES.CHECK, `${untimed.key} "${untimed.summary}" was blocking this and is now done, but Jira's dates can't show it was done after the "no". Check it.`, { kind: 'link-no-date', key: untimed.key, summary: untimed.summary, resolved: untimed.resolved || null, resolution: untimed.resolution || null, sentence: `${untimed.key} "${untimed.summary}" is done, with the resolution "${untimed.resolution}"; its timing could not be checked.` });
  }
  const notFixed = seen.filter((b) => b.done && b.resolution && !isFix(b));
  if (notFixed.length) steps.push(`${notFixed.map((b) => `${b.key} was ${howNotFixed(b)}`).join('; ')}, so it does not count as a fix.`);

  // 2. Worth checking.
  const incidental = datesIn(text).filter((d) => d.at <= now && !WAITED_FOR.test(sentenceAt(text, d.index)));
  if (incidental.length) steps.push(`${incidental.map((d) => d.text).join(', ')} is mentioned in passing, not as a date to wait for, so it is not evidence.`);
  const past = waitedForDates(text).filter((d) => d.at <= now);
  if (past.length) {
    steps.push(`The reason says to wait for ${past[0].text}, which has passed: "${past[0].phrase}"`);
    return out(STATES.CHECK, `The reason mentions ${past[0].text}, and that date has passed.`, { kind: 'date', sentence: `${past[0].text} has passed.`, phrase: past[0].phrase });
  }
  const open = seen.filter((b) => !b.done);
  if (REVISIT.test(text) && open.length) {
    steps.push(`It said to wait, and ${open[0].key} is linked but not done yet.`);
    return out(STATES.CHECK, `It was waiting on ${open[0].key} "${open[0].summary}", which is still in progress.`, { kind: 'open-link', key: open[0].key, summary: open[0].summary, sentence: `${open[0].key} "${open[0].summary}" is not done yet.` });
  }
  const negatedLater = laterComments.filter((c) => LATER_SIGNAL.test(c.text || '') && !signalSentence(c.text || ''));
  if (negatedLater.length) steps.push(`${negatedLater.length} later comment${negatedLater.length === 1 ? '' : 's'} mention a fix only to say it hasn't happened, so ${negatedLater.length === 1 ? 'it is' : 'they are'} not evidence.`);
  const later = laterComments.find((c) => signalSentence(c.text || ''));
  if (later) {
    const s = signalSentence(later.text);
    steps.push(`A comment after it was closed says: "${s}"`);
    return out(STATES.CHECK, `${later.who || 'Someone'} commented after it was closed: "${s}"`, { kind: 'comment', sentence: s, who: later.who || null, when: later.when || null, commentId: later.id || null });
  }
  const noRes = seen.find((b) => b.done && !b.resolution && !(b.labels || []).some((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase())));
  if (noRes) {
    steps.push(`${noRes.key} is done but has no resolution, so it may or may not have been fixed.`);
    return out(STATES.CHECK, `${noRes.key} "${noRes.summary}" is marked done, but Jira doesn't say whether it was fixed.`, { kind: 'link-no-resolution', key: noRes.key, summary: noRes.summary, sentence: `${noRes.key} is done, with no resolution recorded.` });
  }
  if (conditionMatch && conditionMatch.key) {
    steps.push(`Finished work matches the condition they wrote: ${conditionMatch.key} "${conditionMatch.summary}".`);
    return out(STATES.CHECK, `They wrote a condition for a second look, and ${conditionMatch.key} "${conditionMatch.summary}" was finished since.`, { kind: 'condition', ...conditionMatch });
  }

  // 3 and 4.
  if (statesBlocker(text)) {
    steps.push('No sign in Jira that the blocker changed.');
    const dropped = seen.filter((b) => b.done && !isFix(b));
    if (dropped.length) {
      const b = dropped[0];
      const how = howNotFixed(b);
      const sentence = `${b.key} "${b.summary}" was ${how}, so the blocker was never removed.`;
      return out(STATES.STILL, sentence, { kind: 'cancelled', key: b.key, summary: b.summary, resolution: b.resolution || null, how, sentence });
    }
    return out(STATES.STILL, 'The reason names a blocker, and nothing in Jira shows it changed.');
  }
  // (v37) Jira's own link says what was in the way even when the reason doesn't: a linked blocker that was
  // closed without a fix (declined, won't fix, cancelled) means the blocker was never removed.
  const droppedLink = seen.filter((b) => b.done && !isFix(b));
  if (droppedLink.length) {
    const b = droppedLink[0];
    const how = howNotFixed(b);
    steps.push('The reason does not name a blocker, but a work item linked as blocking it is in Jira.');
    const sentence = `${b.key} "${b.summary}" blocks this in Jira and was ${how}, so the blocker was never removed.`;
    return out(STATES.STILL, sentence, { kind: 'cancelled', key: b.key, summary: b.summary, resolution: b.resolution || null, how, sentence });
  }
  steps.push('The reason does not say what was in the way.');
  return out(STATES.NONE, "The reason doesn't say what was in the way, so there's nothing to re-check.");
}

/**
 * How strong the evidence behind a verdict is, in words. Not a score: one of a few fixed kinds,
 * so a reader can see at a glance whether Jira proves it or only hints at it.
 */
function evidenceQuality(row) {
  const r = row || {};
  const e = r.evidence || {};
  const partial = r.historyPartial || r.commentsPartial ? ' (history only partly read)' : '';
  if (r.state === STATES.NONE) return `No reason to check${partial}`;
  if (e.kind === 'link' && r.state === STATES.GONE) return `Jira link to a finished fix${partial}`;
  if (e.kind === 'cancelled') return `Jira link to a blocker closed without a fix${partial}`;
  if (e.kind === 'link-no-resolution' || e.kind === 'open-link') return `Jira status only${partial}`;
  if (e.kind === 'comment') return `Written comment only${partial}`;
  if (e.kind === 'date' || e.kind === 'condition') return `Date or condition only${partial}`;
  return `No change found in Jira${partial}`;
}

module.exports = { evidenceQuality, waitedForDates, blockerState, howNotFixed, classify, STATES, LABEL, isFix, blockerKeysInText, datesIn, statesBlocker, NOT_A_FIX };
