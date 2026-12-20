'use strict';
/**
 * (v38) Evidence integrity: what in Jira may count as the decision, when it happened, and what a link means.
 * One module, used by the page, the work item panel, the decision receipt, the Rovo actions and the MCP tools,
 * so every surface reads the same Jira records the same way. Deterministic: no AI, no scores.
 */
const { sentences } = require('./text');

// ---------------------------------------------------------------------------------------------------------------
// 1. Is this text a decision record?
//
// A comment is the reason a work item was turned down only when it reads as that decision. Length, technical words,
// a blocker word, a Jira link, being close in time to the closing, or who wrote it (person or automation) never make
// it one by themselves. Two kinds of text qualify:
//   labelled  a line that labels itself as the decision ("Reason: ...", "Decision: ...", "Closing note: ...",
//             "Rejected because ...") - this is how automation and structured workflows record a decision;
//   stated    a sentence in which someone states the decision about this work: decided, won't do, not doing,
//             rejected, declined, cancelled, dropped, parked, deprioritised, out of scope, can't do this until...
// Text that is shaped like a document (tables, code, stack traces, citation lists, technique catalogues, many
// lines) does not qualify through a "stated" sentence buried inside it; only a labelled line can lift it.
// A system notice ("... has been changed to a status of Completed") is never a decision about this item.
// ---------------------------------------------------------------------------------------------------------------
const LABELLED = /^\s*(?:\*\*)?\s*(reason|decision|rationale|why (?:this was |it was |we )?(?:declined|rejected|closed|cancell?ed|not doing)|closing (?:note|reason)|resolution (?:note|reason)|declined because|rejected because|won'?t do because)\s*(?:\*\*)?\s*[:\-–]\s*(.{12,})$/im;
const DECISION_ACT = [
  /\b(we|i|the team|team|product|leadership|management|they|it was|this was|has been|have)\b[^.!?]{0,40}\b(decid\w*|agreed)\b/i,
  /\bdecid(ed|e|ing)\b[^.!?]{0,60}\b(not|against|to (close|drop|stop|park|cancel|reject|decline|skip|pass|wait|defer|postpone|hold))\b/i,
  /\b(won'?t|will not|wouldn'?t|shall not)\s+(do|fix|build|implement|ship|support|pursue|add|take|make|offer|work on|be doing|be building|go ahead|proceed|prioriti[sz]e)\b/i,
  /\b(not|no longer)\s+(doing|going (to|ahead)|pursuing|planning|planned|worth|a priority|prioriti[sz]ing|moving forward|proceeding|building|implementing|shipping|supporting)\b/i,
  /\b(reject(ed|ing)?|declin(ed|ing)|cancell?(ed|ing)|drop(ped|ping)|park(ed|ing)|shelv(ed|ing)|deprioriti[sz](ed|ing)|descop(ed|ing)|withdr(ew|awn|awing)|abandon(ed|ing))\b/i,
  /\bout of scope\b/i,
  /\b(clos(e|ed|ing)) (this|it)\b[^.!?]{0,40}\b(as|because|since|for now|until|won'?t|not)\b/i,
  /\b(can'?t|cannot|unable to|could not|couldn'?t)\s+(do|take|ship|build|support|offer|start|justify|afford|prioriti[sz]e|fit|commit to)\b/i,
  /\b(pass(ing)? on (this|it)|hold(ing)? off|put (this|it) on hold|postpon(e|ed|ing)|defer(red|ring)?|revisit (this|it|later|next|in|after|when|once))\b/i,
  /\bnot (now|this (quarter|year|release|cycle|time))\b/i,
  /\b(let'?s|let us)\b[^.!?]{0,12}\b(not|skip|drop|close|park|stop|leave)\b/i,
  /\b(do not|don'?t|no need to)\s+(spend|do|pursue|build|implement|ship|bother|take)\b/i,
  // An alternative chosen in its place, or the work declared unnecessary, is the decision too.
  /\b(went|go|going|chose|choose|opted|use|using|shipped|ship|built|picked|decided|agreed)\b[^.!?]{0,80}\binstead\b/i,
  /\b(is |was |it'?s |this is )?(not|no longer) (needed|necessary|required|wanted)\b/i,
];
// (v39) What a decision sentence must also show. A decision word alone is not enough: the sentence has to be about this
// work (this, it, the request...), or said by the team itself (we, I, our team), or open with the verdict itself
// ("Rejected because...", "Won't do:"). A question, a decision still to be made, or a decision reported from somewhere
// else (release notes, upstream, a changelog) never counts. Code and quotations are removed before any of this.
const ABOUT_THIS = /\b(this|it|here|the (idea|request|feature|ticket|issue|story|task|item|proposal|change|work|epic|bug))\b/i;
const FIRST_PERSON = /(^|[^a-z])(we|i|our team|our side|us)\b/i;
const VERDICT_FIRST = /^\s*(won'?t (do|fix)|will not (do|fix)|not doing|not planned|rejected|declined|cancell?ed|dropped|parked|shelved|deprioriti[sz]ed|descoped|withdrawn|abandoned|out of scope|closing( this)?|not needed|not required|no longer (needed|required)|decision)\b/i;
const FUTURE = /\b(will|'ll|shall|going to|need to|needs to|have to|has to|should|might|may|could|would like to|plan to|want to)\s+(decide|discuss|consider|review|evaluate|think about|look at|look into|check|confirm|see whether|see if)\b|\bwhether (to|we|or not)\b|^\s*if\b|\bto be decided\b|\btbd\b/i;
// (v39.2) "per" only as an attribution ("per the release notes"), never inside a word like "per-user".
const REPORTED = /\bper (the|their|its|a|an)\b|\b(according to|as (stated|noted|announced|described) (in|by)|release notes?|changelog|upstream|announced|their (team|roadmap|sdk|api|changelog))\b/i;
// (v39.2) A reason can be written without a decision verb: "Blocked until we move to the new identity provider",
// "Too risky without resumable uploads", "No budget for an ERP connector this year", "We can't staff a chat queue",
// "Waiting on the maps data contract". Such a sentence states the constraint the work was turned down for. It counts
// only when nothing else in the rules rules it out (not a question, not a decision still to come, not reported from
// elsewhere, not code, a quotation, a document or a system notice), and only after no sentence states the decision.
const REASON_CUE = /\b(blocked (until|by|on)|waiting (on|for)|until\b|because\b|due to\b|too (risky|expensive|costly|slow|complex|hard|early|big|much)|no (budget|capacity|time|resources?|owner|demand|appetite|bandwidth|headcount|funding|way to)|(can'?t|cannot|unable to|could not|couldn'?t)\s+\w+|not (enough|possible|feasible|supported|allowed|viable|ready|worth)|lack(s|ing)? (of|the)\b|depends on|requires\b|needs? [^.!?]{0,60}\bfirst\b|blocks\b|out of scope|not a priority|low priority|deprioriti[sz]ed|parked)/i;
function reasonSentence(s) {
  const x = String(s || '').trim();
  if (!x || x.length < 20 || /\?\s*$/.test(x) || FUTURE.test(x) || REPORTED.test(x)) return false;
  return REASON_CUE.test(x);
}
const BROAD_ONLY = 0; // DECISION_ACT[0] ("we ... decided/agreed") also needs the sentence to be about this work
const strip = (t) => String(t || '')
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/\{code[^}]*\}[\s\S]*?\{code\}/gi, ' ')
  .replace(/\{noformat\}[\s\S]*?\{noformat\}/gi, ' ')
  .replace(/\{quote\}[\s\S]*?\{quote\}/gi, ' ')
  .replace(/`[^`\n]+`/g, ' ')
  .replace(/^\s*>.*$/gm, ' ')
  .replace(/["\u201c][^"\u201d\n]{15,}["\u201d]/g, ' ');
/** (v39) Whether one sentence states the decision about this work, by the rules above. */
function decisionSentence(s) {
  const x = String(s || '').trim();
  if (!x || /\?\s*$/.test(x) || FUTURE.test(x) || REPORTED.test(x)) return false;
  const acts = DECISION_ACT.map((re, i) => (re.test(x) ? i : -1)).filter((i) => i >= 0);
  if (!acts.length) return false;
  const about = ABOUT_THIS.test(x);
  if (acts.every((i) => i === BROAD_ONLY)) return about;
  return about || FIRST_PERSON.test(x) || VERDICT_FIRST.test(x);
}
const SYSTEM_NOTICE = /\bhas been (changed|moved|transitioned|updated|set) to (a )?(status|state)\b|\bhas been (created|assigned|linked|cloned|resolved automatically)\b|^\s*>?\s*please check this issue for more details/im;

/** Signs that a text is a document, report, log or catalogue rather than something a person said about a decision. */
function documentShape(text) {
  const t = String(text || '');
  const lines = t.split(/\r?\n/).filter((l) => l.trim());
  const signs = [];
  if (lines.filter((l) => /^\s*\|/.test(l)).length >= 2) signs.push('a table');
  if (/```|\{code[:}]|\{noformat\}/.test(t)) signs.push('a code block');
  if (/^\s*at [\w$.<>]+\(.*\)\s*$/m.test(t) || /\b[A-Z]\w+(Exception|Error):/.test(t) || /Traceback \(most recent call last\)/.test(t)) signs.push('a stack trace');
  if ((t.match(/\(Citation:/g) || []).length >= 2 || (t.match(/https?:\/\//g) || []).length >= 4) signs.push('citations or many links');
  if ((t.match(/\bT\d{4}(\.\d{3})?\b|\battack\.mitre\.org\b|\bTA\d{4}\b/g) || []).length >= 2) signs.push('a threat technique catalogue');
  if (lines.filter((l) => /^\s*(#{1,6} |\*\*[^*]+\*\*\s*$|[-*] )/.test(l)).length >= 6) signs.push('a structured list or headings');
  if (lines.length >= 15) signs.push(`${lines.length} lines`);
  if (t.length >= 2000) signs.push(`${t.length} characters`);
  return signs;
}

/**
 * Whether a text records the decision. Returns
 *   { ok: true, basis: 'labelled'|'stated', quote, why }  - quote is only the sentence(s) that carry the decision;
 *   { ok: false, why }                                      - why it does not count, in words.
 */
function decisionText(text) {
  const t = String(text || '').trim();
  if (!t) return { ok: false, why: 'The comment is empty.' };
  if (!/[a-z]{3,}/i.test(t.replace(/https?:\/\/\S+/g, '').replace(/\b[A-Z][A-Z0-9_]+-\d+\b/g, ''))) return { ok: false, why: 'The comment holds only links, keys or attachments, no words.' };
  // (v39) Code, quoted blocks and quotations are not what this comment's author decided: they are set aside first.
  const said = strip(t);
  const label = said.match(LABELLED);
  if (label) return { ok: true, basis: 'labelled', quote: label[0].replace(/\*\*/g, '').trim(), why: `It labels itself as the decision ("${label[1]}").` };
  if (SYSTEM_NOTICE.test(t)) return { ok: false, why: 'It is an automatic notice about another change, not a decision about this item.' };
  const shape = documentShape(t);
  if (shape.length) return { ok: false, why: `It reads as a document (${shape.join(', ')}), and no line in it labels itself as the decision.` };
  const ss = sentences(said);
  const hits = ss.filter(decisionSentence);
  if (!hits.length) {
    const why = ss.filter(reasonSentence);
    if (why.length) {
      const i = ss.indexOf(why[0]);
      return { ok: true, basis: 'constraint', quote: ss.slice(i, Math.min(ss.length, i + 2)).join(' '), why: 'A sentence in it gives the reason the work could not go ahead (blocked, waiting, no budget, too risky...).' };
    }
    const near = ss.find((x) => DECISION_ACT.some((re) => re.test(x)));
    return { ok: false, why: near ? 'It uses decision words, but not as a decision about this work (a question, a decision still to come, one reported from elsewhere, or about something else).' : 'No sentence in it states a decision about this work.' };
  }
  // Keep the decision sentence and the one right after it (often the "because" or the condition), in order.
  const idx = ss.indexOf(hits[0]);
  const quote = ss.slice(idx, Math.min(ss.length, idx + 2 + (hits.length > 1 ? 1 : 0))).join(' ');
  return { ok: true, basis: 'stated', quote, why: 'A sentence in it states the decision.' };
}

// ---------------------------------------------------------------------------------------------------------------
// 2. When was it decided?
//
// The decision is the last time Jira's resolution was set to a value: a reopen clears it, a later "no" sets it
// again, and the latest one is the decision that stands. A status move, a comment, or the "updated" field is never
// the decision date. Without a history, Jira's resolution date is used and marked as such; without either, unknown.
// ---------------------------------------------------------------------------------------------------------------
function decisionEvent(issue, histories, { partial = false, failed = false } = {}) {
  const f = (issue && issue.fields) || {};
  const hist = Array.isArray(histories) ? [...histories] : null;
  // (v39.1) A history that stopped early (the page limit) or failed part way may be missing a later reopen or a later
  // change of resolution, so nothing in it can confirm when the decision was made. The date shown is Jira's resolution
  // date (or the last event seen), marked as not confirmed; `confirmed: false` keeps it out of every "done since" check.
  if (hist && (partial || failed)) {
    const seen = decisionEvent(issue, hist);
    const at = f.resolutiondate || seen.at || null;
    return {
      at, by: seen.by || null, resolution: (f.resolution && f.resolution.name) || seen.resolution || null,
      source: failed ? 'history-failed' : 'history-partial', certain: false, confirmed: false,
      note: `Its change history ${failed ? 'could not be read in full (the read failed part way)' : 'was only partly read (it is longer than Second Look reads)'}, so when it was decided is not confirmed${at ? '; the date shown is Jira\'s resolution date' : ''}.`,
    };
  }
  if (hist && hist.length) {
    hist.sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
    let ev = null;
    let cleared = false;
    for (const h of hist) {
      for (const it of h.items || []) {
        if (it.field !== 'resolution') continue;
        if (it.toString || it.to) {
          ev = { at: h.created, by: h.author ? { name: h.author.displayName, accountId: h.author.accountId, service: /^(app|automation|system)/i.test(h.author.accountType || '') } : null, resolution: it.toString || null, source: 'changelog', historyId: h.id || null };
          cleared = false;
        } else if (ev) cleared = true;
      }
    }
    if (ev && !cleared) return { ...ev, certain: true, confirmed: true };
    if (ev && cleared) return { at: null, by: null, resolution: null, source: 'reopened', certain: false, confirmed: false, note: 'Its resolution was cleared after the last decision, so it is open again.' };
  }
  if (f.resolutiondate) return { at: f.resolutiondate, by: null, resolution: (f.resolution && f.resolution.name) || null, source: 'resolutiondate', certain: !!(hist && hist.length === 0 ? false : !hist), confirmed: true, note: hist ? 'Its history does not show the resolution being set, so Jira\'s resolution date is used.' : 'Its history was not read, so Jira\'s resolution date is used.' };
  return { at: null, by: null, resolution: (f.resolution && f.resolution.name) || null, source: 'unknown', certain: false, confirmed: false, note: 'Jira shows no resolution date and no history of the decision, so when it was decided is unknown.' };
}

// ---------------------------------------------------------------------------------------------------------------
// 3. What does a link mean?
//
// Only a link whose own words say the other item was in the way makes a blocker: "is blocked by", "depends on",
// "is required by" read from this item's side. Causes / is caused by, relates to, duplicates, clones, splits and any
// link type whose words say none of these are recorded but never treated as a blocker. Nothing is keyed on a
// project's own link names: the inward and outward descriptions Jira returns decide.
// ---------------------------------------------------------------------------------------------------------------
const BLOCKED_BY = /\b(is )?blocked by\b|\bdepends (up)?on\b|\bneeds\b|\brequires\b|\bwaiting (on|for)\b|\bprerequisite\b/i;
const KINDS = [
  ['blocker', /block|depend|require|prerequisite|waiting/i],
  ['causal', /caus/i],
  ['duplicate', /duplicat/i],
  ['clone', /clon/i],
  ['relates', /relat/i],
  ['split', /split/i],
];
/** The link as this item sees it: { key, kind, phrase, direction, isBlocker }. */
function linkRole(link) {
  const l = link || {};
  const t = l.type || {};
  const other = l.inwardIssue || l.outwardIssue || null;
  if (!other) return null;
  // Jira lists a link on this item with the OTHER item under inwardIssue when the inward words describe this item.
  const direction = l.inwardIssue ? 'inward' : 'outward';
  const phrase = (direction === 'inward' ? t.inward : t.outward) || t.name || '';
  const words = `${t.name || ''} ${t.inward || ''} ${t.outward || ''}`;
  const kind = (KINDS.find(([, re]) => re.test(words)) || ['other'])[0];
  const isBlocker = kind === 'blocker' && BLOCKED_BY.test(phrase);
  return { key: other.key, kind, phrase, direction, typeName: t.name || null, isBlocker };
}

module.exports = { decisionText, decisionSentence, reasonSentence, documentShape, decisionEvent, linkRole };
