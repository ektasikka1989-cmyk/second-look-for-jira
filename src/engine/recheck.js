'use strict';
/**
 * "Does the old reason still hold?" A deterministic, explainable re-check.
 *
 * It only says "the blocker may be gone" when there is quotable evidence:
 *   1. a work item linked as blocking the old one is now done, or
 *   2. the condition the decider wrote down ("Revisit once X ships") names work
 *      that was completed after the decision, matching most of its key words, or
 *   3. the condition is a date that has now passed.
 * In every other case it says the reason still appears to apply, and why.
 * No AI, no guessing from the reason text itself.
 */
const { tokenize, sentences } = require('./text');

// Words that say "when", not "what". They never count as evidence.
const FILLER = new Set([
  'revisit', 'reconsid', 'reconsider', 'reopen', 'come', 'back', 'ship', 'land', 'roll', 'rollout', 'approv', 'approve',
  'place', 'done', 'ready', 'available', 'avail', 'project', 'finish', 'complet', 'complete', 'live', 'launch', 'release',
  'deliver', 'go', 'goe', 'sign', 'off', 'year', 'month', 'week', 'time', 'next', 'company', 'compani', 'everyone', 'all',
]);

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null);

/** The part of "Revisit once the API gateway lands." that says what to wait for. */
function conditionObject(cond) {
  return String(cond || '')
    .replace(/^.*?\b(revisit|reconsider|re-?open|come back to (this|it))\b\s*/i, '')
    .replace(/^(after|when|once|if|in|at|unless)\s+/i, '')
    .replace(/[.!]+$/, '')
    .trim();
}

/** A date condition: "in February 2027", "at the 2027 renewal", "after 1 March 2027". */
function conditionDate(obj) {
  const s = obj.toLowerCase();
  let m = s.match(/\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d\d)\b/);
  if (m) return { at: new Date(Date.UTC(+m[3], MONTHS.indexOf(m[2]), +m[1])), label: `${m[1]} ${cap(m[2])} ${m[3]}` };
  m = s.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d\d)\b/);
  if (m) return { at: new Date(Date.UTC(+m[2], MONTHS.indexOf(m[1]), 1)), label: `${cap(m[1])} ${m[2]}` };
  m = s.match(/\b(q[1-4])\s+(20\d\d)\b/);
  if (m) return { at: new Date(Date.UTC(+m[2], (Number(m[1][1]) - 1) * 3, 1)), label: `${m[1].toUpperCase()} ${m[2]}` };
  m = s.match(/\b(20\d\d)\b/);
  if (m && !/\d+\s*%|\d{3,}\s*(rupees|users|deals)/.test(s)) return { at: new Date(Date.UTC(+m[1], 0, 1)), label: m[1] };
  return null;
}
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);

/** The condition waits for work to happen: "once X ships", "when Y is approved". */
const WORK_VERB = /\b(ships?|shipped|lands?|landed|is (done|ready|live|available|in place|rolled out|approved|released|finished)|are (done|ready|live|available|in place|rolled out|approved|released|finished)|rolled out|approved|released|launch(es|ed)?|goes live|in place)\b/i;

/** A number Jira doesn't track: "3 or more deals", "passes 10%", "traffic triples", "hire 4 more agents". */
function isMetric(obj) {
  if (WORK_VERB.test(obj)) return false;
  const plain = obj.replace(/\b[a-z]+\d+[a-z0-9]*\b|\b\d+(\.\d+)+\b|\b[A-Z]+-\d+\b/gi, ' '); // v3, 2.0, ENG-212 are names, not amounts
  return /\b\d+\b/.test(plain) || /\b(double|doubles|triple|triples|grow|grows|drop|drops|increase|decrease|reach|reaches|exceed|exceeds|more than|fewer than|above|below)\b/i.test(plain);
}

/** Key words of the condition, as {term, word}. */
function keyWords(text) {
  const seen = new Map();
  for (const t of tokenize(text)) {
    if (FILLER.has(t.term) || FILLER.has(t.word)) continue;
    if (!seen.has(t.term)) seen.set(t.term, t.word);
  }
  return [...seen].map(([term, word]) => ({ term, word }));
}

/** How much of the condition a finished item covers. Exact word stems only: no synonyms, to stay strict. */
function coverage(want, text) {
  const have = new Set(tokenize(text).map((t) => t.term));
  const hit = want.filter((w) => have.has(w.term));
  return { hit, ratio: want.length ? hit.length / want.length : 0 };
}

/** Strict enough that a loose topic match never counts. */
const STRONG = (c, want) => c.hit.length >= 2 && c.ratio >= 0.6 && (want.length <= 3 ? c.hit.length === want.length : true);

/**
 * @param {object} p
 * @param {object} p.receipt   decisionReceipt() output
 * @param {Array}  p.blockers  [{key, summary, done, dead, resolved}] items linked as blocking this one
 * @param {Array}  p.completed [{key, summary, text, resolved}] work finished (not abandoned) in the same scope
 * @returns {{status, title, summary, condition, evidence, steps}}
 *   status: 'may-be-gone' | 'still-applies' | 'not-yet' | 'check-yourself'
 */
function recheck({ receipt, blockers = [], completed = [], now = new Date() }) {
  const decidedAt = receipt.decidedAt || null;
  // (v39.1) "Since the decision" needs both dates. With no confirmed decision time, or no done date, a finished item can
  // only be a reason to check, never "may be gone".
  const after = (iso) => !!decidedAt && !!iso && iso > decidedAt;
  const untimedNote = decidedAt ? 'Jira shows no date for when it was done' : 'when this was turned down is not confirmed';
  const steps = [];
  const cond = receipt.revisit || null;
  const condition = cond ? { quote: cond, who: receipt.revisitBy ? receipt.revisitBy.who : null, role: receipt.revisitBy ? receipt.revisitBy.role : null } : null;

  // 1. Linked blockers.
  if (blockers.length) {
    const doneNow = blockers.filter((b) => b.done && !b.dead && after(b.resolved));
    steps.push(`Checked ${blockers.length} item${blockers.length === 1 ? '' : 's'} linked as blocking it.`);
    if (doneNow.length) {
      const b = doneNow[0];
      steps.push(`${b.key} "${b.summary}" is now done${b.resolved ? ` (${fmt(b.resolved)})` : ''}.`);
      return {
        status: 'may-be-gone',
        title: 'Blocker may be gone',
        summary: `${b.key} was linked as blocking this, and it is now done.`,
        condition,
        evidence: { kind: 'link', key: b.key, summary: b.summary, resolved: b.resolved || null, sentence: `${b.key} "${b.summary}" blocked this work and is now done.`, matched: [] },
        steps,
      };
    }
    const untimed = blockers.find((b) => b.done && !b.dead && (!decidedAt || !b.resolved));
    if (untimed) {
      steps.push(`${untimed.key} "${untimed.summary}" is done, but ${untimedNote}, so it can't be shown to be done after the decision.`);
      return { status: 'check-yourself', title: 'Check this yourself', summary: `${untimed.key} was linked as blocking this and is done, but ${untimedNote}. Check whether it was done after the decision.`, condition, evidence: null, steps };
    }
    steps.push('None of them is done yet.');
  }

  if (!cond) {
    steps.push('No condition for a second look was written down.');
    return {
      status: 'still-applies',
      title: 'Reason still appears to apply',
      summary: blockers.length ? 'The items blocking it are not done, and no condition for a second look was written down.' : 'Nobody wrote down what would change the decision, so Prior Art has nothing to re-check it against.',
      condition: null,
      evidence: null,
      steps,
    };
  }

  const obj = conditionObject(cond);
  const tail = cond.replace(/^.*?\b(revisit|reconsider|re-?open|come back to (this|it))\b\s*/i, '').replace(/[.!]+$/, '').trim() || obj;
  steps.push(`Condition written down${condition.who ? ` by ${condition.who}` : ''}: "${cond}"`);

  // 2. Dates.
  const date = conditionDate(obj);
  if (date && !WORK_VERB.test(obj)) {
    if (date.at <= now) {
      steps.push(`${date.label} has passed.`);
      return {
        status: 'may-be-gone', title: 'Blocker may be gone', summary: `They said to look again ${tail}, and ${date.label} has passed.`,
        condition, evidence: { kind: 'date', key: null, summary: null, resolved: null, sentence: `The date they named, ${date.label}, has passed.`, matched: [] }, steps,
      };
    }
    steps.push(`${date.label} hasn't come yet.`);
    return { status: 'not-yet', title: 'Not yet', summary: `They said to look again ${tail}, and ${date.label} hasn't come yet.`, condition, evidence: null, steps };
  }

  // 3. Numbers Jira doesn't track.
  if (isMetric(obj)) {
    steps.push('This condition is a number Jira does not track, so Prior Art cannot check it.');
    return { status: 'check-yourself', title: 'Check this yourself', summary: `The condition is a number Jira doesn't track: "${obj}". Check it before starting again.`, condition, evidence: null, steps };
  }

  // 4. Work that was meant to unblock it.
  const want = keyWords(obj);
  const pool = decidedAt ? completed.filter((c) => after(c.resolved)) : completed;
  // Version numbers in the condition ("Android 15", "v3") must appear in the evidence too.
  const nums = (obj.match(/\bv?\d+(\.\d+)*\b/gi) || []).map((n) => n.toLowerCase());
  const hasNums = (t) => { const have = new Set((String(t).toLowerCase().match(/\bv?\d+(\.\d+)*\b/g) || [])); return nums.every((n) => have.has(n)); };
  steps.push(`Looked at ${pool.length} item${pool.length === 1 ? '' : 's'} finished${decidedAt ? ` after ${fmt(decidedAt)}` : ''} for the key words ${want.map((w) => `"${w.word}"`).join(', ')}${nums.length ? ` and ${nums.join(', ')}` : ''}.`);
  let best = null;
  for (const c of pool) {
    if (nums.length && !hasNums(`${c.summary} ${c.text || ''}`)) continue;
    const cov = coverage(want, `${c.summary} ${c.summary}`);
    const covAll = cov.hit.length >= 2 ? cov : coverage(want, `${c.summary} ${c.text || ''}`);
    // The summary must carry at least two of the key words; the description can only add to it.
    if (cov.hit.length < 2) continue;
    if (!STRONG(covAll, want)) continue;
    if (!best || covAll.ratio > best.cov.ratio || (covAll.ratio === best.cov.ratio && (c.resolved || '') > (best.c.resolved || ''))) best = { c, cov: covAll };
  }
  if (best) {
    const { c, cov } = best;
    const words = cov.hit.map((h) => h.word);
    const ss = sentences(c.text || '').filter((s) => coverage(want, s).hit.length >= 1);
    const sentence = ss.sort((a, b) => coverage(want, b).hit.length - coverage(want, a).hit.length)[0] || `${c.key} "${c.summary}" was finished.`;
    steps.push(`${c.key} "${c.summary}" was finished${c.resolved ? ` on ${fmt(c.resolved)}` : ''} and matches ${cov.hit.length} of ${want.length} key words.`);
    if (!decidedAt) {
      steps.push('When this was turned down is not confirmed, so it can\'t be shown that it was finished afterwards.');
      return { status: 'check-yourself', title: 'Check this yourself', summary: `They said to look again ${tail}. ${c.key} "${c.summary}" matches, but when this was turned down is not confirmed, so check whether it was finished afterwards.`, condition, evidence: null, steps };
    }
    return {
      status: 'may-be-gone',
      title: 'Blocker may be gone',
      summary: `They said to look again ${tail}. Since then, ${c.key} "${c.summary}" was finished.`,
      condition,
      evidence: { kind: 'work', key: c.key, summary: c.summary, resolved: c.resolved || null, sentence, matched: words },
      steps,
    };
  }
  steps.push('No finished item matches it.');
  return {
    status: 'still-applies',
    title: 'Reason still appears to apply',
    summary: `They said to look again ${tail}. Nothing finished since then matches that.`,
    condition,
    evidence: null,
    steps,
  };
}

module.exports = { recheck, conditionObject, conditionDate, isMetric, keyWords, WORK_VERB };
