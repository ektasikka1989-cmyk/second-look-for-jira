'use strict';
/**
 * Second Look: scan the closed-without-doing work the viewer can see and sort it into the four states.
 * Always runs as the person looking (asUser), so nobody sees work they can't already see.
 */
const { route } = require('@forge/api');
const svc = require('./jira');
const { isDead } = require('../engine/decision');
const { norm, markCopies } = require('../engine/copies');
const { adfToText } = require('../engine/text');
const { decisionText, decisionEvent, linkRole } = require('../engine/evidence');
const { classify, blockerKeysInText, STATES, evidenceQuality } = require('../engine/classify');
const { recheck } = require('../engine/recheck');
const { decisionReceipt, closedHow } = require('../engine/decision');
const { dayIn, writtenDay } = require('../engine/dates');
const { compareIdeas } = require('../engine/order');
const { reconsiderationText } = require('../engine/templates');
const { markPossibleDuplicates } = require('../engine/similar');
const rules = require('../engine/rules');

const SPEAKER = /^([A-Z][A-Za-z.' -]{1,40}) \(([^)]{2,40})\)(?:,\s*(\d{4}-\d{2}-\d{2}))?:\s*/;
const MAX = 200;

/** Comments as {text, who, role, when, created}; "Name (Role), date:" at the start credits that person. */
function commentsOf(issue, list) {
  return (list || (issue.fields.comment && issue.fields.comment.comments) || []).map((c) => {
    let text = adfToText(c.body).trim();
    let who = c.author ? c.author.displayName : null;
    let role = null;
    let when = c.created;
    let day = null;
    // Jira's own facts about the comment, kept apart from anything the text says about itself.
    const postedBy = c.author ? c.author.displayName : null;
    const m = text.match(SPEAKER);
    if (m) {
      who = m[1].trim();
      role = m[2].trim();
      if (m[3]) { when = new Date(m[3]).toISOString(); day = writtenDay(m[3]); }
      text = text.slice(m[0].length).trim();
    }
    return { id: c.id || null, text, who, role, when, day, created: c.created, fromText: !!m, textHasDate: !!(m && m[3]), postedBy };
  });
}

/** When it was decided, and by whom: (v38) the last time Jira's resolution was set (engine/evidence.js decisionEvent).
    A later status move, comment or update never moves the decision date. `source` says where the date came from. */
function closingOf(issue, histories, opts = {}) {
  const ev = decisionEvent(issue, histories, opts);
  return { at: ev.at, by: ev.by, source: ev.source, certain: ev.certain, confirmed: !!ev.confirmed, note: ev.note || null };
}

/** The reason: (v38) the newest comment written before it was closed that records the decision (engine/evidence.js
    decisionText): a labelled decision line, or a sentence that states the decision. A comment that is only long,
    technical, near the closing date, or mentions a blocker is never the reason. None qualifies: null (No reason written).
    Only the decision sentence(s) are kept as the reason, never the whole comment. */
function rationaleOf(comments, closedAt) {
  // Our own reconsideration notes are never the reason it was turned down.
  const before = comments.filter((c) => (!closedAt || !c.created || c.created <= closedAt) && !/^Taking a second look at this/i.test(c.text || ''));
  for (let i = before.length - 1; i >= 0; i--) {
    const c = before[i];
    const d = decisionText(c.text);
    if (!d.ok) continue;
    return { id: c.id || null, text: d.basis === 'labelled' ? d.quote : c.text, quote: d.quote, basis: d.basis, basisWhy: d.why, who: c.who, role: c.role, when: c.when, day: c.day || null, fromText: !!c.fromText, textHasDate: !!c.textHasDate, postedBy: c.postedBy || null, postedAt: c.created || null };
  }
  return null;
}

/** (v38) Why no comment counted as the reason, for the panel and the agent: one line per comment read, newest first. */
function rationaleRejections(comments, closedAt) {
  return comments.filter((c) => !closedAt || !c.created || c.created <= closedAt).slice(-3).reverse()
    .map((c) => ({ id: c.id || null, by: c.postedBy || c.who || null, at: c.created || null, why: decisionText(c.text).why }));
}

/** Full change histories (paged), ten work items at a time. Map key -> { histories, partial }. */
async function changelogs(who, keys) {
  const out = new Map();
  for (let i = 0; i < keys.length; i += 10) {
    const chunk = keys.slice(i, i + 10);
    const res = await Promise.all(chunk.map((k) => svc.changelogAll(who, k)));
    chunk.forEach((k, j) => out.set(k, res[j]));
  }
  return out;
}

/** Every comment for the items whose first page of comments isn't all of them. Map key -> { comments, partial }. */
async function moreComments(who, issues) {
  const out = new Map();
  const need = issues.filter((i) => {
    const c = (i.fields && i.fields.comment) || {};
    return Number.isFinite(c.total) && c.total > (c.comments || []).length;
  });
  for (let i = 0; i < need.length; i += 10) {
    const chunk = need.slice(i, i + 10);
    const res = await Promise.all(chunk.map((it) => svc.allComments(who, it)));
    chunk.forEach((it, j) => out.set(it.key, res[j]));
  }
  return out;
}

// How many work items get their full change history read in one scan; the rest are checked without it and say so.
const HISTORY_ITEMS = 120;

/** Linked items whose link says they were in the way ("is blocked by", "depends on"), read from this item's side
    (engine/evidence.js linkRole), plus keys a recorded decision names as the blocker. Causes, relates, duplicates,
    clones and unknown link types are never blockers. */
function blockerKeys(issue, rationaleText) {
  const keys = new Set();
  for (const l of issue.fields.issuelinks || []) {
    const role = linkRole(l);
    if (role && role.isBlocker) keys.add(role.key);
  }
  for (const k of blockerKeysInText(rationaleText || '')) if (k !== issue.key) keys.add(k);
  return [...keys];
}

/** (v38) How each link on an item reads, for the evidence: key, kind, the link's own words and direction. */
function linksOf(issue) {
  return ((issue.fields && issue.fields.issuelinks) || []).map(linkRole).filter(Boolean);
}

async function blockerInfo(who, keys) {
  const info = new Map();
  if (!keys.length) return info;
  for (let i = 0; i < keys.length; i += 50) {
    const chunk = keys.slice(i, i + 50);
    // A key the viewer can't see, or that doesn't exist, makes JQL fail; fall back to one at a time.
    let found = await svc.search(who, `key in (${chunk.map((k) => `"${k}"`).join(', ')})`, ['summary', 'status', 'resolution', 'labels', 'resolutiondate'], 50).catch(() => null);
    if (!found) found = (await Promise.all(chunk.map((k) => svc.search(who, `key = "${k}"`, ['summary', 'status', 'resolution', 'labels', 'resolutiondate'], 1).catch(() => [])))).flat();
    for (const b of found) {
      info.set(b.key, {
        key: b.key,
        summary: b.fields.summary,
        done: !!(b.fields.status && b.fields.status.statusCategory && b.fields.status.statusCategory.key === 'done'),
        resolution: (b.fields.resolution && b.fields.resolution.name) || null,
        labels: b.fields.labels || [],
        resolved: b.fields.resolutiondate || null,
        accessible: true,
      });
    }
  }
  return info;
}

/** Strict "revisit once X ships" match against work finished since, reused from the re-check. */
async function conditionMatches(who, rows, projectKey) {
  const withCond = rows.filter((r) => r.receipt.revisit);
  const out = new Map();
  if (!withCond.length) return out;
  const oldest = withCond.map((r) => r.closedAt).filter(Boolean).sort()[0];
  const scope = projectKey ? `project = ${svc.quoteKey(projectKey)} AND ` : '';
  const since = (oldest || '1970-01-01').slice(0, 10);
  const done = (await svc.search(who, `${scope}statusCategory = Done AND resolved >= "${since}" ORDER BY resolved DESC`, ['summary', 'resolution', 'status', 'labels', 'resolutiondate', 'description'], 200).catch(() => []))
    .filter((i) => !isDead(i.fields))
    .map((i) => ({ key: i.key, summary: i.fields.summary || '', text: adfToText(i.fields.description), resolved: i.fields.resolutiondate || null }));
  for (const r of withCond) {
    // (v39.1) Only a confirmed decision time; with none, the re-check can only say to check, never that it may be gone.
    const rc = recheck({ receipt: { ...r.receipt, decidedAt: r.decisionConfirmed ? r.closedAt : null }, completed: done.filter((c) => c.key !== r.issue.key) });
    if (rc.status === 'may-be-gone' && rc.evidence && rc.evidence.kind === 'work') out.set(r.issue.key, { key: rc.evidence.key, summary: rc.evidence.summary, resolved: rc.evidence.resolved, sentence: rc.evidence.sentence, condition: r.receipt.revisit });
  }
  return out;
}

/** Classify a list of already-fetched dead issues. */
async function classifyIssues(who, dead, { projectKey, timeZone } = {}) {
  // Every date is shown as a day in the viewer's Jira time zone, the same way everywhere.
  const tz = timeZone || (await svc.timeZoneOf(who));
  const logs = await changelogs(who, dead.slice(0, HISTORY_ITEMS).map((i) => i.key));
  const extra = await moreComments(who, dead);
  const rows = dead.map((issue, idx) => {
    const more = extra.get(issue.key);
    const comments = commentsOf(issue, more ? more.comments : null);
    const log = logs.get(issue.key);
    // (v39.1) Not read: no history at all (Jira's resolution date is used). Partly read or failed: the date is not confirmed.
    const closing = closingOf(issue, log ? log.histories : null, { partial: !!(log && log.partial), failed: !!(log && log.failed) });
    const rationale = rationaleOf(comments, closing.at);
    const later = comments.filter((c) => closing.at && c.created && c.created > closing.at);
    // (v38) History is a data-quality state of its own: complete, partial, failed (asked, no answer) or not read (past the per-scan limit).
    const requested = idx < HISTORY_ITEMS;
    const historyState = !requested ? 'not-read' : !log || log.failed ? 'failed' : log.partial ? 'partial' : 'complete';
    return {
      issue, comments, closedAt: closing.at, closedBy: closing.by, closingSource: closing.source, closingNote: closing.note, decisionConfirmed: closing.confirmed, rationale, later, receipt: decisionReceipt(issue, { closedAt: closing.at || null }),
      historyPartial: historyState !== 'complete', historyState, commentsPartial: !!(more && more.partial),
    };
  });
  const keys = [...new Set(rows.flatMap((r) => blockerKeys(r.issue, r.rationale && r.rationale.text)))];
  const info = await blockerInfo(who, keys);
  const cond = await conditionMatches(who, rows, projectKey);
  return rows.map((r) => {
    const blockers = blockerKeys(r.issue, r.rationale && r.rationale.text).map((k) => info.get(k) || { key: k, accessible: false });
    let c = classify({ rationale: r.rationale, blockers, laterComments: r.later, conditionMatch: cond.get(r.issue.key) || null, decidedAt: r.decisionConfirmed ? r.closedAt || null : null });
    // When not every comment could be read, the reason may be incomplete: a "may be gone" becomes "worth checking".
    if (r.commentsPartial && c.state === STATES.GONE) {
      c = { ...c, state: STATES.CHECK, label: 'Worth checking', notes: [...(c.notes || []), 'Not every comment could be read, so this is shown as worth checking, not as proof.'] };
    }
    const partialNotes = [
      ...(r.historyPartial ? [r.decisionConfirmed ? 'Its full change history was not read, so who closed it and when may be missing.' : 'Its change history was not read in full, so the decision date is not confirmed and a finished blocker is only worth checking.'] : []),
      ...(r.commentsPartial && !(c.notes || []).some((n) => /Not every comment/.test(n)) ? ['Not every comment could be read.'] : []),
    ];
    return {
      historyPartial: r.historyPartial,
      commentsPartial: r.commentsPartial,
      historyState: r.historyState,
      decidedFrom: r.closingSource || null,
      ...(r.closingNote ? { decidedNote: r.closingNote } : {}),
      links: linksOf(r.issue),
      ...(r.rationale ? { reasonBasis: r.rationale.basis } : {}),
      key: r.issue.key,
      summary: r.issue.fields.summary,
      project: r.issue.fields.project && r.issue.fields.project.key,
      outcome: r.receipt.outcome,
      // Worded from where Jira says it: its resolution, a label, or its status.
      closedHow: closedHow(r.receipt),
      // (v37) Jira's own record: status, resolution and what they mean, kept as Jira has them.
      jira: r.receipt.jira || null,
      state: c.state,
      label: c.label,
      why: c.why,
      evidence: c.evidence ? { ...c.evidence, ...(c.evidence.resolved ? { resolvedOn: dayIn(c.evidence.resolved, tz) } : {}) } : null,
      steps: c.steps,
      notes: [...(c.notes || []), ...partialNotes],
      reason: r.rationale ? r.rationale.text : null,
      reasonBy: r.rationale && r.rationale.who ? [r.rationale.who, r.rationale.role].filter(Boolean).join(', ') : null,
      reasonWho: (r.rationale && r.rationale.who) || null,
      reasonAt: (r.rationale && r.rationale.when) || null,
      reasonOn: r.rationale ? (r.rationale.day || dayIn(r.rationale.when, tz)) : null,
      // Where who and when came from: the comment's own text ("Name (Role), date:") or Jira's comment record.
      // (v31) Which comment the reason came from, so an approval can be bound to it.
      reasonCommentId: (r.rationale && r.rationale.id) || null,
      reasonSource: r.rationale ? (r.rationale.fromText ? 'text' : 'jira') : null,
      reasonDateFromText: !!(r.rationale && r.rationale.textHasDate),
      reasonPostedBy: (r.rationale && r.rationale.postedBy) || null,
      reasonPostedOn: r.rationale && r.rationale.postedAt ? dayIn(r.rationale.postedAt, tz) : null,
      closedBy: r.closedBy ? r.closedBy.name + (r.closedBy.service ? ' (an automation account)' : '') : null,
      closedAt: r.closedAt,
      closedOn: dayIn(r.closedAt, tz),
      // (v39) The decision and the reason keep separate dates. decidedOn is Jira's decision (the same value as closedOn,
      // from decisionEvent); reasonWrittenOn is when the reason was written. Only decidedOn is compared with blockers.
      decidedAt: r.closedAt || null,
      decidedOn: dayIn(r.closedAt, tz),
      decidedOnSource: r.closingSource || 'unknown',
      decidedConfirmed: !!r.decisionConfirmed,
      reasonWrittenOn: r.rationale ? (r.rationale.day || dayIn(r.rationale.when, tz)) : null,
      reasonWrittenOnSource: r.rationale ? (r.rationale.textHasDate ? 'date written in the comment' : 'Jira comment time') : null,
      timeZone: tz,
      updated: r.issue.fields.updated || null,
      createdOn: dayIn(r.issue.fields.created, tz),
      // Comments written after it was closed, for the decision timeline (newest 10, dates only and who wrote them).
      laterComments: r.later.slice(-10).map((c) => ({ on: c.day || dayIn(c.created, tz), who: c.who || null, commentId: c.id || null })),
      // Data readiness: does this idea have what Second Look needs?
      hasReason: c.state !== STATES.NONE,
      hasBlocker: blockers.length > 0 || !!(c.evidence && c.evidence.key),
      // Made by "Load sample data", so screens can say it is sample data.
      sample: (r.issue.fields.labels || []).some((l) => l === 'second-look-demo' || l === 'prior-art-demo'),
    };
  }).map((row) => ({ ...row, evidenceQuality: evidenceQuality(row), draft: reconsiderationText(row) })).map((row, i, all) => ({
    ...row,
    // The same idea filed more than once: the other work items with the same summary.
    copies: all.filter((o, j) => j !== i && norm(o.summary) && norm(o.summary) === norm(row.summary)).map((o) => o.key),
  }));
}


/** The resurrection queue for a project (or every project the viewer can see). */
async function secondLook(who, { projectKey } = {}) {
  const found = await svc.deadIssues(who, { projectKey });
  const read = found.slice(0, MAX);
  // A cancelled or declined item that blocks another turned-down idea is that idea's blocker, not an idea of its own.
  // (v37) One that blocked work which went on to be done stays an idea: Jira says that other work was completed.
  const turnedDown = new Set(read.map((i) => i.key));
  const dead = read.filter((i) => !svc.blocksOthers(i, turnedDown));
  const timeZone = await svc.timeZoneOf(who);
  const rows = await classifyIssues(who, dead, { projectKey, timeZone });
  // One order for every view: ready first, then worth checking; inside each, turned down longest ago first.
  rows.sort(compareIdeas);
  markCopies(rows);
  // Near-duplicates (titles sharing most words): a suggestion to check, never folded.
  markPossibleDuplicates(rows);
  const ideas = rows.filter((r) => !r.copyOf);
  // Counted once per idea: an idea filed twice is one idea, the same way Recommendations and the Rovo agent count it.
  const counts = Object.fromEntries(Object.values(STATES).map((s) => [s, ideas.filter((r) => r.state === s).length]));
  // Belt and braces: a scoped scan never shows an idea from another project, and says so if Jira sent one.
  const outOfScope = projectKey ? rows.filter((r) => r.project !== projectKey).length : 0;
  return {
    scope: projectKey ? { mode: 'project', projectKey } : { mode: 'all' },
    scan: {
      turnedDownFound: found.length,
      checked: read.length,
      notChecked: found.length - read.length,
      // (v38) Cut short either by Jira having more than the search reads, or by more turned-down items than one scan checks.
      searchLimitReached: !!found.truncated || found.length > MAX,
      query: found.query || null,
      closedItemsReturned: found.closedRead == null ? null : found.closedRead,
      historyPartial: rows.filter((r) => r.historyPartial).length,
      history: Object.fromEntries(['complete', 'partial', 'failed', 'not-read'].map((k) => [k, rows.filter((r) => r.historyState === k).length])),
      sampleIdeas: ideas.filter((r) => r.sample).length,
      commentsPartial: rows.filter((r) => r.commentsPartial).length,
      outOfScopeDropped: outOfScope,
    },
    // What counts as turned down for this scan: the built-in list plus any rules your Jira admin set.
    rules: { ...rules.current(), text: rules.rulesText(rules.current()) },
    scanned: read.length,
    blockersLeftOut: read.length - dead.length,
    copiesFolded: rows.length - ideas.length,
    distinct: ideas.length,
    timeZone,
    counts,
    rows,
  };
}

module.exports = { markCopies, secondLook, classifyIssues, rationaleOf, rationaleRejections, commentsOf, closingOf, linksOf, _blockerKeys: blockerKeys };
