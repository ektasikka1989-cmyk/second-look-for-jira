'use strict';
/**
 * Pull the "decision receipt" out of a closed issue: why it was stopped, who
 * decided, when, and any condition for revisiting. Never invents a reason.
 */
const { adfToText, sentences } = require('./text');
const { writtenDay } = require('./dates');
const { decisionText, decisionEvent } = require('./evidence');

const DEAD_RESOLUTIONS = [
  "won't do", "wont do", "won't fix", 'wont fix', 'declined', 'cancelled', 'canceled', 'rejected',
  'not a bug', 'obsolete', 'out of scope', 'abandoned', 'will not implement',
];
const DEAD_STATUSES = ['cancelled', 'canceled', 'rejected', 'declined', "won't do", 'wont do', 'abandoned', 'withdrawn', 'closed - not doing'];
const DEAD_LABELS = ['wont-do', 'wontdo', 'rejected', 'declined', 'cancelled', 'not-doing', 'prior-art-demo-dead'];

const DECISION_CUES = [
  /\bdecid(ed|e|ing)\b/i, /\bbecause\b/i, /\bwon'?t\b/i, /\bnot (going|doing|pursuing|worth)\b/i,
  /\b(cancel|reject|declin|drop|park|shelv|deprioriti)\w*/i, /\btoo (expensive|costly|slow|risky|complex)\b/i,
  /\b(blocked|blocker) (by|on)\b/i, /\brevisit\b/i, /\b(legal|security|compliance|budget|cost|licen[cs])\b/i,
  /\bout of scope\b/i, /\binstead\b/i, /\bno (budget|demand|owner|capacity)\b/i, /\bnot enough\b/i,
];
const REVISIT_CUES = [
  /\brevisit\b[^.]*?(after|when|once|if|in|at)\b[^.]*\./i,
  /\b(re-?open|reconsider|come back to (this|it))\b[^.]*?(after|when|once|if|in)\b[^.]*\./i,
  /\bonce\b[^.]*?\b(ships?|lands?|is (done|ready|available)|available|approved)\b[^.]*\./i,
  /\bunless\b[^.]*\./i,
];

const SPEAKER = /^([A-Z][A-Za-z.' -]{1,40}) \(([^)]{2,40})\)(?:,\s*(\d{4}-\d{2}-\d{2}|\d{1,2} [A-Z][a-z]{2,8} \d{4}))?:\s*/;

// (v37) Resolutions that mean the work was done. A built-in label never turns one of these into a "no".
const COMPLETION_RESOLUTIONS = /^(done|fixed|resolved|complete|completed|implemented|delivered)$/i;
// Turned-down resolutions that mean the request was withdrawn or dropped rather than refused.
const WITHDRAWN = /won'?t do|wont do|cancel+ed|withdr[ae]wn?|abandon/i;
// Labels Second Look's own sample loader puts on what it creates. Its sample projects can only close work as Done,
// so the sample records its "no" with a label; that is the one place a built-in label outranks a Done resolution.
const SAMPLE_LABELS = ['second-look-demo', 'prior-art-demo'];

/**
 * (v37) What Jira itself says happened to a work item, from its real status category, resolution and labels:
 *   completed  done with a completion resolution (Done, Fixed, Resolved…)
 *   rejected   a turned-down resolution or status (Declined, Won't Fix, Rejected…)
 *   withdrawn  a resolution or status that says it was dropped (Won't Do, Cancelled, Abandoned…)
 *   unresolved not done and never resolved
 *   reopened   not done now, but its history shows a resolution was set before
 *   ambiguous  the signals disagree or are missing: a turned-down label on a Done resolution, done with no resolution,
 *              or a resolution with no agreed meaning (Duplicate, Cannot Reproduce…)
 * Only rejected and withdrawn count as turned down. Every answer keeps the actual Jira values and says which one decided it.
 */
function outcomeOf(fields, rules = require('./rules').current(), changelog = null) {
  const f = fields || {};
  const resName = (f.resolution && f.resolution.name) || null;
  const res = (resName || '').toLowerCase().trim();
  const statusName = (f.status && f.status.name) || null;
  const status = (statusName || '').toLowerCase();
  const cat = (f.status && f.status.statusCategory && f.status.statusCategory.key) || null;
  const labels = (f.labels || []).map((l) => String(l).toLowerCase());
  const ignored = (rules.ignoreResolutions || []).some((r) => r.toLowerCase() === res);
  const extraRes = !!res && (rules.resolutions || []).some((r) => r.toLowerCase() === res);
  const extraLabels = (rules.labels || []).map((l) => l.toLowerCase());
  const base = { status: statusName, statusCategory: cat, resolution: resName };
  const kind = (name) => (WITHDRAWN.test(name) ? 'withdrawn' : 'rejected');
  if (extraRes) return { ...base, outcome: kind(res), source: 'resolution', why: `Your admin counts the resolution "${resName}" as turned down.` };
  if (res && !ignored && DEAD_RESOLUTIONS.some((r) => res.includes(r))) return { ...base, outcome: kind(res), source: 'resolution', why: `Jira's resolution is "${resName}".` };
  if (DEAD_STATUSES.some((x) => status.includes(x))) return { ...base, outcome: kind(status), source: 'status', why: `Jira's status is "${statusName}".` };
  const adminLabel = labels.find((l) => extraLabels.includes(l));
  const builtInLabel = labels.find((l) => DEAD_LABELS.includes(l));
  const sample = labels.some((l) => SAMPLE_LABELS.includes(l));
  // An admin's own label rule is a deliberate mapping for this site, so it counts whatever the resolution says.
  if (adminLabel) return { ...base, outcome: kind(adminLabel), source: 'label', label: adminLabel, why: `Your admin counts the label "${adminLabel}" as turned down.` };
  if (builtInLabel) {
    if (!COMPLETION_RESOLUTIONS.test(res)) return { ...base, outcome: kind(builtInLabel), source: 'label', label: builtInLabel, why: res ? `Jira's resolution "${resName}" does not say it was done, and the label "${builtInLabel}" says it was turned down.` : `No resolution is set; the label "${builtInLabel}" says it was turned down.` };
    if (sample) return { ...base, outcome: kind(builtInLabel), source: 'label', label: builtInLabel, sample: true, why: `Second Look sample data: its project can only close work as "${resName}", so the label "${builtInLabel}" records the "no".` };
    return { ...base, outcome: 'ambiguous', source: 'conflict', label: builtInLabel, why: `The label "${builtInLabel}" says turned down, but Jira's resolution "${resName}" says otherwise. Jira's resolution wins, so it is not counted.` };
  }
  if (cat === 'done') {
    if (!res) return { ...base, outcome: 'ambiguous', source: 'none', why: 'Done with no resolution set.' };
    if (COMPLETION_RESOLUTIONS.test(res)) return { ...base, outcome: 'completed', source: 'resolution', why: `Jira's resolution is "${resName}".` };
    return { ...base, outcome: 'ambiguous', source: 'resolution', why: `Jira's resolution "${resName}" has no set meaning here.` };
  }
  const hist = (changelog && changelog.histories) || [];
  const wasResolved = hist.some((h) => (h.items || []).some((it) => it.field === 'resolution' && it.toString));
  if (wasResolved) return { ...base, outcome: 'reopened', source: 'history', why: 'Not done now, but its history shows a resolution was set before.' };
  return { ...base, outcome: 'unresolved', source: 'none', why: 'Not done and never resolved.' };
}

/** Closed without being done: Jira's outcome is rejected or withdrawn (see outcomeOf). */
function isDead(fields, rules = require('./rules').current()) {
  const o = outcomeOf(fields, rules).outcome;
  return o === 'rejected' || o === 'withdrawn';
}

function scoreSentence(s) {
  return DECISION_CUES.reduce((a, re) => a + (re.test(s) ? 1 : 0), 0);
}

/**
 * @param {object} issue Jira issue with fields + optional changelog/comments.
 * comments: [{ author:{displayName, accountId}, created, body (ADF|string) }]
 */
function decisionReceipt(issue, { closedAt: closedAtIn = null } = {}) {
  const f = issue.fields || {};
  const comments = (issue.comments || (f.comment && f.comment.comments) || []).map((c0) => {
    let c = c0;
    let text = adfToText(c.body).trim();
    let who = c.author ? c.author.displayName : 'Unknown';
    let accountId = c.author ? c.author.accountId : null;
    let role = null;
    let day = null;
    // Meeting notes often start with "Name (Role): ...". Credit that person, not whoever pasted it.
    const m = text.match(SPEAKER);
    if (m) {
      who = m[1].trim();
      role = m[2].trim();
      accountId = null;
      if (m[3] && !isNaN(Date.parse(m[3]))) { c = { ...c, created: new Date(m[3]).toISOString() }; day = writtenDay(m[3]); }
      text = text.slice(m[0].length).trim();
    }
    return { who, role, accountId, when: c.created, day, text };
  });

  // Who closed it: the person who set the resolution or moved it to a done status.
  // (v39) When it was decided comes from the one shared rule (engine/evidence.js decisionEvent), the same as the page,
  // the panel, the agent and the health check: the last time the resolution was set, cleared by a reopen, else Jira's
  // resolution date. A comment's date never replaces it.
  const log = issue.changelog || null;
  const event = decisionEvent(issue, log && Array.isArray(log.histories) ? log.histories : null, { partial: !!(log && log.partial), failed: !!(log && log.failed) });
  let decidedBy = event.by ? { name: event.by.name, accountId: event.by.accountId } : null;
  // (v39.1) decidedAt is only a confirmed decision time (it is what "done since" checks compare with); a date from a
  // history that was only partly read is kept apart as decisionShownAt, marked as not confirmed.
  const decidedAt = event.confirmed ? event.at || null : null;
  const decisionShownAt = event.at || null;
  // A comment written after the decision is not why it was turned down: cut at the given closing time, else at the decision.
  const closedAt = closedAtIn || decisionShownAt;
  const decidedDay = null; // (v39) kept for older callers; the decision day is always Jira's, never a day written in a comment

  // Best explanation: comments near closure with decision language.
  // Second Look's own reconsideration notes quote the old reason, so they are never the reason itself;
  // and when the closing time is known, a comment written after it is not why it was turned down.
  const own = (c) => /^Taking a second look at this/i.test(c.text || '');
  const at = (x) => Date.parse(x);
  const beforeClose = (c) => !closedAt || !c.when || Number.isNaN(at(c.when)) || Number.isNaN(at(closedAt)) || at(c.when) <= at(closedAt);
  // (v38) Only a comment that records the decision can be the reason (engine/evidence.js), the same rule as the page.
  const usable = comments.filter((c) => !own(c) && beforeClose(c) && decisionText(c.text).ok);
  const candidates = [];
  usable.forEach((c, i) => {
    const near = i >= usable.length - 3; // last three comments
    const ss = sentences(c.text);
    ss.forEach((s0, j) => {
      const sc = scoreSentence(s0) + (near ? 0.5 : 0);
      // A bare verdict ("Cancelled.") needs the sentence before it to make sense.
      const s = s0.length < 40 && j > 0 ? `${ss[j - 1]} ${s0}` : s0;
      if (sc >= 1) candidates.push({ s, sc, who: c.who, role: c.role, accountId: c.accountId, when: c.when, day: c.day, i });
    });
  });
  candidates.sort((a, b) => b.sc - a.sc || b.i - a.i);
  const best = candidates.slice(0, 2).sort((a, b) => a.i - b.i);

  let reason = null;
  if (best.length) {
    reason = {
      quote: best.map((b) => b.s).join(' '),
      who: best[best.length - 1].who,
      role: best[best.length - 1].role,
      accountId: best[best.length - 1].accountId,
      when: best[best.length - 1].when,
      day: best[best.length - 1].day || null,
      source: 'comment',
    };
  } else {
    const desc = adfToText(f.description);
    const ds = decisionText(desc).ok ? sentences(desc).filter((s) => scoreSentence(s) >= 2) : [];
    if (ds.length) reason = { quote: ds[0], who: null, when: null, source: 'description' };
  }
  // A named speaker in the closing comment beats the person who clicked the button.
  if (reason && reason.who && (reason.role || !decidedBy)) {
    decidedBy = { name: reason.who, role: reason.role || null, accountId: reason.accountId || null };
    // (v38) The decision date stays Jira's own (when the resolution was set); the reason keeps its own date.
  }
  if (!decidedBy && f.assignee) decidedBy = { name: f.assignee.displayName, accountId: f.assignee.accountId, guess: true };

  // Revisit condition.
  // Newest comment first: a later condition replaces an earlier one.
  let revisit = null;
  let revisitBy = null;
  outer: for (const c of [...comments].reverse()) {
    for (const re of REVISIT_CUES) {
      const m = c.text.match(re);
      if (m) {
        revisit = m[0].trim();
        revisitBy = { who: c.who, role: c.role, when: c.when };
        break outer;
      }
    }
  }

  const LABEL_OUTCOME = { 'wont-do': "Won't Do", wontdo: "Won't Do", rejected: 'Rejected', declined: 'Declined', cancelled: 'Cancelled', 'not-doing': 'Not doing' };
  // A label your admin added counts the same way, named as it is written.
  for (const l of require('./rules').current().labels || []) if (!LABEL_OUTCOME[l.toLowerCase()]) LABEL_OUTCOME[l.toLowerCase()] = l;
  const labelOutcome = (f.labels || []).map((l) => LABEL_OUTCOME[String(l).toLowerCase()]).find(Boolean);
  const resName = f.resolution && f.resolution.name;
  const generic = !resName || /^(done|fixed|resolved|complete)/i.test(resName);
  const outcomeLabel = (f.labels || []).find((l) => LABEL_OUTCOME[String(l).toLowerCase()]) || null;
  const outcome = (generic && labelOutcome) || resName || labelOutcome || (f.status && f.status.name) || 'Closed';
  // Where "won't do" (or the like) actually comes from, so nothing says "closed as Won't Do" when only a label does.
  const outcomeSource = generic && labelOutcome ? 'label' : resName ? 'resolution' : labelOutcome ? 'label' : f.status && f.status.name ? 'status' : 'none';
  const jira = outcomeOf(f, require('./rules').current(), issue.changelog || null);
  return {
    outcome,
    outcomeSource,
    // (v37) Jira's own record, kept as Jira has it.
    jira: { status: jira.status, statusCategory: jira.statusCategory, resolution: jira.resolution, outcome: jira.outcome, why: jira.why },
    outcomeLabel,
    resolution: resName || null,
    status: (f.status && f.status.name) || null,
    reason,
    decidedBy,
    decidedAt,
    decidedAtSource: event.source,
    decidedAtConfirmed: !!event.confirmed,
    decisionShownAt,
    decidedDay,
    reasonWrittenAt: reason ? reason.when || null : null,
    revisit,
    revisitBy,
    commentCount: comments.length,
  };
}

/**
 * How the work item was closed, in words that match where Jira says it:
 * 'closed as Won't Do' (its resolution), 'closed with the label "wont-do"', or 'closed in the status "Cancelled"'.
 */
function closedHow(receipt) {
  const r = receipt || {};
  if (r.outcomeSource === 'label' && r.outcomeLabel) return `closed with the label "${r.outcomeLabel}"`;
  if (r.outcomeSource === 'resolution' && r.resolution) return `closed as ${r.resolution}`;
  if (r.outcomeSource === 'status' && r.status) return `closed in the status "${r.status}"`;
  return 'closed';
}

/** The reason in a few words, for headlines: prefer the "because ..." part. */
function shortReason(receipt, max = 120) {
  if (!receipt || !receipt.reason) return null;
  const q = receipt.reason.quote.replace(/\s+/g, ' ').trim();
  const m = q.match(/\bbecause (?:of )?([^.;]+)/i);
  const sents = q.split(/(?<=[.!?])\s/).map((x) => x.replace(/[.!?]$/, '')).filter((x) => !/^(revisit|reconsider)\b/i.test(x));
  let out = m ? m[1].trim() : '';
  // A bare verdict ("Cancelled", "Not worth it") says nothing: use the most informative sentence instead.
  if (out.length < 12 || /^(not|cancel|reject|declin|won)/i.test(out)) out = sents.sort((a, b) => b.length - a.length)[0] || out || q;
  if (m && out === m[1].trim()) out = out.charAt(0).toLowerCase() === out.charAt(0) ? out : out.replace(/^(The|We|It|This|Our)\b/, (w) => w.toLowerCase());
  if (out.length > max) out = out.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  return out;
}

/** "9 months ago", "2 years ago", "3 days ago" */
function ago(iso, now = new Date()) {
  if (!iso) return null;
  const days = Math.floor((now - new Date(iso)) / 86400000);
  if (days < 1) return 'today';
  if (days < 45) return `${days} day${days === 1 ? '' : 's'} ago`;
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  const y = Math.floor(days / 365);
  return `${y} year${y === 1 ? '' : 's'} ago`;
}

/** Plain-language "what changed since" note. */
function changedSince(receipt, now = new Date()) {
  const notes = [];
  if (receipt.decidedAt) {
    const days = Math.floor((now - new Date(receipt.decidedAt)) / 86400000);
    if (days >= 365) notes.push(`Decided ${Math.floor(days / 365)} year${days >= 730 ? 's' : ''} ago, so the facts may have changed.`);
    else if (days >= 60) notes.push(`Decided ${Math.floor(days / 30)} months ago.`);
    else if (days >= 0) notes.push(`Decided ${days} day${days === 1 ? '' : 's'} ago, so this is probably still current.`);
  }
  if (receipt.revisit) notes.push(`They said to reconsider: "${receipt.revisit}"`);
  return notes;
}

module.exports = { outcomeOf, DEAD_STATUSES, COMPLETION_RESOLUTIONS, closedHow, isDead, decisionReceipt, changedSince, shortReason, ago, DEAD_RESOLUTIONS };
