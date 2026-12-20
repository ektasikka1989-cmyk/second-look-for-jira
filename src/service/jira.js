'use strict';
/**
 * Everything that talks to Jira. `who` is api.asUser() (respects the viewer's
 * permissions).
 */
const { route } = require('@forge/api');
const { isDead, decisionReceipt, changedSince, shortReason, ago, closedHow } = require('../engine/decision');
const { dayIn } = require('../engine/dates');
const { rank } = require('../engine/rank');
const { adfToText } = require('../engine/text');
const { recheck } = require('../engine/recheck');

const FIELDS = ['summary', 'description', 'resolution', 'status', 'labels', 'resolutiondate', 'assignee', 'comment', 'project', 'issuetype', 'updated', 'created', 'issuelinks'];
const DEAD_LABELS = ['wont-do', 'rejected', 'declined', 'cancelled', 'not-doing'];
const MAX_SCAN = 500;

async function jira(who, r, init) {
  const res = await who.requestJira(r, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, ...init });
  if (res.status === 204) return null;
  const body = await res.text();
  if (!res.ok) {
    const err = new Error(`Jira ${res.status}: ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  return body ? JSON.parse(body) : null;
}

/** Page through the enhanced JQL search. */
async function search(who, jql, fields = FIELDS, max = MAX_SCAN) {
  const out = [];
  let nextPageToken;
  do {
    const page = await jira(who, route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: JSON.stringify({ jql, fields, maxResults: 100, nextPageToken }),
    });
    out.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && out.length < max);
  const res = out.slice(0, max);
  // (v38) Say when Jira had more than was read, so no screen calls a cut-off scan complete.
  res.truncated = !!nextPageToken || out.length > max;
  return res;
}

/** The viewer's Jira time zone: the one Jira shows them dates in. UTC if it can't be read. */
async function timeZoneOf(who) {
  try {
    const me = await jira(who, route`/rest/api/3/myself`);
    return (me && me.timeZone) || 'UTC';
  } catch (e) {
    return 'UTC';
  }
}

/** A work item that blocks another one (the source of a "blocks" link) is a blocker, not a turned-down idea. */
/** (v37) With `turnedDown` (the keys of the turned-down work read), only blocking another turned-down item counts:
    a declined item that blocked work which went on to be done is still an idea of its own. */
function blocksOthers(issue, turnedDown = null) {
  return ((issue.fields && issue.fields.issuelinks) || []).some((l) => {
    const t = l.type || {};
    return l.outwardIssue && (/^blocks?$/i.test(t.name || '') || /^blocks$/i.test(t.outward || '')) && (!turnedDown || turnedDown.has(l.outwardIssue.key));
  });
}

function quoteKey(k) {
  if (!/^[A-Z][A-Z0-9_]{0,30}$/.test(k)) throw new Error('Bad project key');
  return `"${k}"`;
}

/** Closed work that was NOT done: won't do, declined, cancelled, rejected... */
async function deadIssues(who, { projectKey } = {}) {
  const scope = projectKey ? `project = ${quoteKey(projectKey)} AND ` : '';
  // Labels your admin added on the Setup tab are searched too (they are checked to be plain label text first).
  const extra = (require('../engine/rules').current().labels || []).filter((l) => require('../engine/rules').LABEL_RE.test(l));
  const labels = [...DEAD_LABELS, ...extra.filter((l) => !DEAD_LABELS.includes(l.toLowerCase()))];
  // (v38) Ask Jira only for work that may have been turned down: closed without a completion resolution (Done, Fixed,
  // Resolved... as this site names them), closed in a turned-down status, or carrying a turned-down label. Asking for
  // every closed item filled the scan with finished work: on a site with tens of thousands of closed items, older
  // turned-down work never reached the scan. If the site's lists can't be read, the old broad query is used and said so.
  const vocab = await siteVocabulary(who);
  const q = (xs) => xs.map((x) => `"${String(x).replace(/["\\]/g, '\\$&')}"`).join(', ');
  const labelClause = `labels in (${labels.map((l) => `"${l}"`).join(", ")})`;
  const jql = vocab && vocab.completion.length
    ? `${scope}((statusCategory = Done AND (resolution is EMPTY OR resolution not in (${q(vocab.completion)})${vocab.deadStatuses.length ? ` OR status in (${q(vocab.deadStatuses)})` : ''})) OR ${labelClause}) ORDER BY updated DESC`
    : `${scope}(statusCategory = Done OR ${labelClause}) ORDER BY updated DESC`;
  const issues = await search(who, jql);
  // A scoped search must only ever return that project's work, whatever Jira sends back.
  const out = issues.filter((i) => isDead(i.fields) && inProject(i, projectKey));
  out.truncated = !!issues.truncated;
  out.closedRead = issues.length;
  out.query = vocab && vocab.completion.length ? 'targeted' : 'broad';
  return out;
}

/** (v38) This site's completion resolutions and turned-down statuses, read from Jira (read:jira-work). null if unreadable. */
async function siteVocabulary(who) {
  try {
    const { outcomeOf, DEAD_STATUSES } = require('../engine/decision');
    const [res, sts] = await Promise.all([jira(who, route`/rest/api/3/resolution`), jira(who, route`/rest/api/3/status`)]);
    if (!Array.isArray(res)) return null;
    const rules = require('../engine/rules').current();
    const completion = res.map((r) => r.name).filter((n) => outcomeOf({ resolution: { name: n }, status: { name: 'Done', statusCategory: { key: 'done' } }, labels: [] }, rules).outcome === 'completed');
    const deadStatuses = Array.isArray(sts) ? [...new Set(sts.map((s) => s.name).filter((n) => DEAD_STATUSES.some((d) => String(n).toLowerCase().includes(d))))] : [];
    return { completion, deadStatuses };
  } catch (e) {
    return null;
  }
}

/** True when no project is asked for, or the work item's own project key is the one asked for. */
function inProject(issue, projectKey) {
  if (!projectKey) return true;
  const k = issue && issue.fields && issue.fields.project && issue.fields.project.key;
  return k === projectKey;
}

/** Work finished (and actually done, not abandoned) since a date: the evidence pool for re-checks. */
async function completedSince(who, { projectKey, sinceIso }) {
  const scope = projectKey ? `project = ${quoteKey(projectKey)} AND ` : '';
  const since = (sinceIso || '1970-01-01').slice(0, 10);
  const issues = await search(who, `${scope}statusCategory = Done AND resolved >= "${since}" ORDER BY resolved DESC`, ['summary', 'resolution', 'status', 'labels', 'resolutiondate', 'description'], 200);
  return issues
    .filter((i) => !isDead(i.fields))
    .map((i) => ({ key: i.key, summary: i.fields.summary || '', text: adfToText(i.fields.description), resolved: i.fields.resolutiondate || null }));
}

/** Keys of items linked as blocking this one ("is blocked by", "depends on"). */
function blockerKeys(issue) {
  const out = [];
  for (const l of (issue.fields && issue.fields.issuelinks) || []) {
    const t = l.type || {};
    if (l.inwardIssue && (/block/i.test(t.name || '') || /blocked by|depends on/i.test(t.inward || ''))) out.push(l.inwardIssue.key);
    else if (l.outwardIssue && /depends on|blocked by/i.test(t.outward || '')) out.push(l.outwardIssue.key);
  }
  return out;
}

/** Re-check several old decisions with two Jira searches in total. Returns Map key -> recheck result. */
async function recheckAll(who, items, { projectKey } = {}) {
  const out = new Map();
  if (!items.length) return out;
  const allBlockers = [...new Set(items.flatMap((it) => blockerKeys(it.issue)))].slice(0, 100);
  const blockerInfo = new Map();
  if (allBlockers.length) {
    const found = await search(who, `key in (${allBlockers.map((k) => `"${k}"`).join(', ')})`, ['summary', 'status', 'resolution', 'labels', 'resolutiondate'], 100).catch(() => []);
    for (const b of found) {
      blockerInfo.set(b.key, {
        key: b.key, summary: b.fields.summary, resolved: b.fields.resolutiondate || null, dead: isDead(b.fields),
        done: !!(b.fields.status && b.fields.status.statusCategory && b.fields.status.statusCategory.key === 'done'),
      });
    }
  }
  const needPool = items.filter((it) => it.receipt.revisit);
  let pool = [];
  if (needPool.length) {
    const oldest = needPool.map((it) => it.receipt.decidedAt).filter(Boolean).sort()[0];
    const scopes = projectKey ? [projectKey] : [...new Set(needPool.map((it) => it.issue.fields.project && it.issue.fields.project.key).filter(Boolean))].slice(0, 5);
    for (const pk of scopes.length ? scopes : [undefined]) pool.push(...(await completedSince(who, { projectKey: pk, sinceIso: oldest })));
  }
  for (const it of items) {
    const mine = it.issue.fields.project && it.issue.fields.project.key;
    const completed = pool.filter((c) => c.key !== it.issue.key && (!mine || c.key.startsWith(`${mine}-`)));
    const blockers = blockerKeys(it.issue).map((k) => blockerInfo.get(k)).filter(Boolean);
    out.set(it.issue.key, recheck({ receipt: it.receipt, blockers, completed }));
  }
  return out;
}

/** Older shape kept for screens and AI answers: the evidence item, if any. */
const sinceThenOf = (rc) => (rc && rc.status === 'may-be-gone' && rc.evidence && rc.evidence.key ? { key: rc.evidence.key, summary: rc.evidence.summary, resolved: rc.evidence.resolved } : null);

function toDoc(i) {
  const comments = ((i.fields.comment && i.fields.comment.comments) || []).map((c) => adfToText(c.body));
  return { key: i.key, summary: i.fields.summary || '', text: [adfToText(i.fields.description), ...comments].join('\n') };
}

const HISTORY_MAX = 500;
const COMMENT_MAX = 500;

/** The whole change history, page by page, up to HISTORY_MAX entries. partial is true when it stopped early or failed. */
async function changelogAll(who, key) {
  const out = [];
  let startAt = 0;
  try {
    for (;;) {
      const data = await jira(who, route`/rest/api/3/issue/${key}/changelog?startAt=${startAt}&maxResults=100`);
      const vals = (data && data.values) || [];
      out.push(...vals);
      const total = Number.isFinite(data && data.total) ? data.total : null;
      const last = (data && data.isLast) || !vals.length || (total !== null && startAt + vals.length >= total);
      if (last) return { histories: out, partial: false };
      startAt += vals.length;
      if (out.length >= HISTORY_MAX) return { histories: out, partial: true };
    }
  } catch (e) {
    return { histories: out, partial: true, failed: true };
  }
}

async function changelog(who, key) {
  const r = await changelogAll(who, key);
  return { histories: r.histories, partial: r.partial, failed: !!r.failed };
}

/**
 * Every comment on a work item, oldest first, with ids. The issue's own comment field holds only the first page,
 * so when Jira says there are more, the rest is read page by page, up to COMMENT_MAX.
 */
async function allComments(who, issue) {
  const c = (issue && issue.fields && issue.fields.comment) || {};
  const first = c.comments || [];
  const total = Number.isFinite(c.total) ? c.total : first.length;
  if (total <= first.length) return { comments: first, partial: false };
  const out = [];
  let startAt = 0;
  try {
    while (out.length < Math.min(total, COMMENT_MAX)) {
      const page = await jira(who, route`/rest/api/3/issue/${issue.key}/comment?startAt=${startAt}&maxResults=100&orderBy=created`);
      const vals = (page && page.comments) || [];
      if (!vals.length) break;
      out.push(...vals);
      startAt += vals.length;
    }
  } catch (e) {
    return { comments: out.length ? out : first, partial: true };
  }
  return { comments: out, partial: out.length < total };
}

/**
 * The core: find past decisions similar to an idea.
 * @returns {Promise<Array>} cards ready for any UI (panel, page, Rovo, MCP).
 */
async function findPriorArt(who, { summary, description = '', projectKey, excludeKey, limit = 3 }) {
  const dead = (await deadIssues(who, { projectKey })).filter((i) => i.key !== excludeKey);
  if (!dead.length) return { scanned: 0, matches: [], verdict: { kind: 'new' } };
  const ranked = rank({ summary, text: description }, dead.map(toDoc), { limit });
  const byKey = new Map(dead.map((i) => [i.key, i]));
  const matches = [];
  for (const r of ranked) {
    const issue = byKey.get(r.key);
    issue.changelog = await changelog(who, r.key);
    const receipt = decisionReceipt(issue);
    matches.push({
      key: r.key,
      summary: issue.fields.summary,
      project: issue.fields.project && issue.fields.project.key,
      score: Math.round(r.score * 10) / 10,
      confidence: r.confidence,
      why: r.why,
      receipt,
      short: shortReason(receipt),
      ago: ago(receipt.decidedAt),
      changed: changedSince(receipt),
    });
  }
  const checks = await recheckAll(who, matches.map((m) => ({ issue: byKey.get(m.key), receipt: m.receipt })), { projectKey });
  for (const m of matches) {
    m.recheck = checks.get(m.key);
    m.sinceThen = sinceThenOf(m.recheck);
    if (m.recheck && m.recheck.status !== 'still-applies') m.changed.push(m.recheck.summary);
  }
  return { scanned: dead.length, matches, verdict: verdictFor(matches) };
}

/** One-line answer for the top of every screen. */
function verdictFor(matches) {
  const top = matches[0];
  if (!top) return { kind: 'new' };
  if (top.confidence === 'Possibly related') return { kind: 'maybe', key: top.key };
  const unblocked = matches.find((m) => m.recheck && m.recheck.status === 'may-be-gone' && m.confidence !== 'Possibly related');
  if (unblocked) return { kind: 'unblocked', key: unblocked.key };
  return { kind: 'tried', key: top.key };
}

/** All past decisions, newest first, for the Decision library tab, flagging ones whose blocker has since shipped. */
async function decisionLibrary(who, { projectKey }) {
  const dead = (await deadIssues(who, { projectKey })).slice(0, 100);
  const items = dead.map((i) => ({ issue: i, receipt: decisionReceipt(i) }));
  const checks = await recheckAll(who, items, { projectKey });
  const rows = items.map(({ issue: i, receipt: r }) => {
    const rc = checks.get(i.key);
    return {
      key: i.key, summary: i.fields.summary, outcome: r.outcome, reason: shortReason(r), who: r.decidedBy && r.decidedBy.name, role: r.decidedBy && r.decidedBy.role,
      when: r.decidedAt, ago: ago(r.decidedAt), revisit: r.revisit, recheck: rc, unblockedBy: sinceThenOf(rc),
    };
  });
  const order = { 'may-be-gone': 0, 'check-yourself': 1, 'not-yet': 2, 'still-applies': 3 };
  rows.sort((a, b) => (order[a.recheck.status] - order[b.recheck.status]) || String(b.when || '').localeCompare(String(a.when || '')));
  return {
    rows,
    stats: { total: rows.length, withReason: rows.filter((r) => r.reason).length, worthRevisit: rows.filter((r) => r.recheck.status === 'may-be-gone').length },
  };
}

async function getIssue(who, key) {
  return jira(who, route`/rest/api/3/issue/${key}?fields=${FIELDS.join(',')}`);
}

async function decisionReceiptFor(who, key) {
  const issue = await getIssue(who, key);
  issue.changelog = await changelog(who, key);
  // Same rule as the Second Look page: the person named in the reason decided it, not whoever pressed Close.
  // Loaded here, not at the top, because secondlook.js itself loads this file.
  const sl = require('./secondlook');
  const closing = sl.closingOf(issue, issue.changelog.histories, { partial: issue.changelog.partial, failed: issue.changelog.failed });
  // Only comments from before it was closed can be the reason, as on the Second Look page.
  const r = decisionReceipt(issue, { closedAt: closing.at || null });
  const rationale = sl.rationaleOf(sl.commentsOf(issue), closing.at);
  const tz = await timeZoneOf(who);
  r.closedInJira = closing.by || closing.at ? { by: closing.by ? closing.by.name : null, at: closing.at, on: dayIn(closing.at, tz) } : null;
  r.closedHow = closedHow(r);
  // (v38) One decision date for every surface: when Jira's resolution was last set (closingOf), never a comment's date.
  // (v39.1) Only a confirmed decision time is compared with anything; one from a partly read history is shown, marked.
  r.decidedAt = closing.confirmed ? closing.at || null : null;
  r.decidedOn = closing.at ? dayIn(closing.at, tz) : null;
  r.decision = { at: closing.at || null, on: r.decidedOn, source: closing.source || null, certain: !!closing.certain, confirmed: !!closing.confirmed, note: closing.note || null };
  // The reason is the same comment the page uses, with its own date, kept apart from the decision date.
  r.rationale = rationale ? { quote: rationale.quote || rationale.text, basis: rationale.basis, who: rationale.who, role: rationale.role, on: rationale.day || dayIn(rationale.when, tz), source: rationale.textHasDate ? 'date written in the comment' : 'Jira comment time', commentId: rationale.id } : null;
  r.reasonRejected = rationale ? [] : sl.rationaleRejections(sl.commentsOf(issue), closing.at);
  if (rationale && rationale.who && rationale.role) r.decidedBy = { name: rationale.who, role: rationale.role, accountId: null };
  const projectKey = issue.fields.project && issue.fields.project.key;
  const rc = (await recheckAll(who, [{ issue, receipt: r }], { projectKey })).get(key);
  const changed = changedSince(r);
  if (rc && rc.status !== 'still-applies') changed.push(rc.summary);
  return { key, summary: issue.fields.summary, isDeadWork: isDead(issue.fields), receipt: r, short: shortReason(r), ago: ago(r.decidedAt), changed, recheck: rc, sinceThen: sinceThenOf(rc) };
}

/** The Relates link between two work items, if there is one (Relates has no direction, so either end counts). */
async function relatesLink(who, fromKey, toKey) {
  const i = await getIssue(who, fromKey);
  return ((i && i.fields && i.fields.issuelinks) || []).find((l) => l && l.type && l.type.name === 'Relates'
    && ((l.outwardIssue && l.outwardIssue.key === toKey) || (l.inwardIssue && l.inwardIssue.key === toKey))) || null;
}

/**
 * (v31) Links two work items with Relates, safe to repeat: an existing link counts as done and nothing is added;
 * after an error or a lost answer the links are read back, and a link that is there counts as made.
 */
/*
 * (v32) Two link requests for the same pair at the same moment could both see "no link" and both post. A short,
 * create-only lock per pair (either order) lets one post at a time; the other waits briefly and reads the link back.
 * Storage that can't be read or written stops the link (nothing is posted), so the follow-up keeps its "Retry the link" step.
 *
 * (v33) Ownership is fenced by generation and token, so an owner that stalls can never undo a newer owner:
 *   link-lock:<pair>          the "held" flag other requests look at first. Present while someone holds the pair.
 *   link-lock:<pair>:gen:N    generation N, claimed with a create-only write and a random token; one owner per N.
 *   link-lock:<pair>:last     a hint to the newest N (only a hint: the newest generation is found by reading on).
 * The owner is whoever holds the newest generation. A lock left quiet for LOCK_MS is taken over by claiming N+1,
 * never by rewriting N. Before posting, a request checks again that it still owns the newest generation; a request
 * that lost it posts nothing. Releasing marks the owner's own generation released and clears the flag, and only an
 * owner that still holds the newest generation may do that, so an old owner can't free a newer owner's lock.
 * What can't be fenced: a link request already sent to Jira can't be called back. That needs a request to stay in
 * flight past LOCK_MS (60 s), longer than Forge lets a function run (25 s), and the link is read back either way.
 */
const LINK_LOCK_MS = 60 * 1000;
const linkTiming = { WAIT_STEPS: 6, WAIT_MS: 250, LOCK_MS: LINK_LOCK_MS };
/** Test hook: linkHooks.beforePost({ lock, fromKey, toKey }) is awaited just before the ownership check and the post. */
const linkHooks = { beforePost: null };
// v34: ':' joins the two keys. Forge storage refuses '~' in a key, which broke every link on the live site in v33.
const linkLockKey = (a, b) => `link-lock:${[a, b].sort().join(':')}`;
const linkGenKey = (k, n) => `${k}:gen:${n}`;
const linkErr = (message, code) => Object.assign(new Error(message), { status: 409, code });
const LINK_STORAGE_READ = "Second Look couldn't read its own storage, so it didn't make the link. Try again in a minute.";
const LINK_STORAGE_WRITE = "Second Look couldn't write to its own storage, so it didn't make the link. Try again in a minute.";
const LINK_DAY = { value: 1, unit: 'DAYS' };
const LINK_GEN_MAX = 200;
/** (v34) One log line per storage failure in the link code, so `forge logs` shows why a link was not made. No issue text. */
const logLinkStorage = (where, e) => { try { console.warn(`[second-look] link storage ${where} failed: ${(e && (e.code || e.name)) || 'error'}: ${String((e && e.message) || e).slice(0, 200)}`); } catch (x) { /* never let logging fail a link */ } };

/** The newest generation of a pair's lock: { n, rec } (n 0 when there is none). Throws link-storage if it can't read. */
async function topLinkGen(k) {
  const { kvs } = require('@forge/kvs');
  try {
    const last = await kvs.get(`${k}:last`);
    let n = (last && Number.isInteger(last.n) && last.n > 0) ? last.n : 0;
    let rec = n ? await kvs.get(linkGenKey(k, n)) : null;
    for (let i = 0; i < LINK_GEN_MAX; i++) {
      const next = await kvs.get(linkGenKey(k, n + 1));
      if (!next) break;
      n += 1;
      rec = next;
    }
    return { n, rec: rec || null };
  } catch (e) {
    logLinkStorage('read', e);
    throw linkErr(LINK_STORAGE_READ, 'link-storage');
  }
}
const heldNow = (rec) => !!(rec && !rec.released && Date.now() - rec.at < linkTiming.LOCK_MS);

/** Takes the pair's lock. Returns { k, n, token } when this request now owns it, or null when someone else does. */
async function takeLinkLock(a, b) {
  const { kvs } = require('@forge/kvs');
  const crypto = require('crypto');
  const k = linkLockKey(a, b);
  const token = crypto.randomBytes(12).toString('hex');
  const once = { keyPolicy: 'FAIL_IF_EXISTS', ttl: LINK_DAY };
  let fresh = false;
  let setErr = null;
  try { await kvs.set(k, { at: Date.now(), token }, once); fresh = true; } catch (e) { setErr = e; /* held, or storage failed: read to tell */ }
  let flag;
  try { flag = await kvs.get(k); } catch (e) { logLinkStorage('read', e); throw linkErr(LINK_STORAGE_READ, 'link-storage'); }
  if (!flag) { logLinkStorage('write', setErr); throw linkErr(LINK_STORAGE_WRITE, 'link-storage'); }
  const top = await topLinkGen(k);
  // The newest generation is held by someone, recently: theirs.
  if (heldNow(top.rec) && top.rec.token !== token) return null;
  // The flag was already there and no generation explains it yet: someone is between the two steps, or holds the
  // pair the older way. Theirs while it is recent.
  if (!fresh && flag.token !== token && !(top.rec && top.rec.released && top.rec.at >= (flag.at || 0)) && Date.now() - (flag.at || 0) < linkTiming.LOCK_MS) return null;
  // Claim the next generation. Create-only, so exactly one request gets each one.
  const n = top.n + 1;
  try { await kvs.set(linkGenKey(k, n), { at: Date.now(), token }, once); } catch (e) { return null; }
  await kvs.set(`${k}:last`, { n }, { ttl: LINK_DAY }).catch(() => null);
  if (!fresh) await kvs.set(k, { at: Date.now(), token }, { ttl: LINK_DAY }).catch(() => null);
  return { k, n, token };
}

/** True while this lock is still the pair's newest, unreleased generation. Storage that can't be read counts as no. */
async function ownsLinkLock(lock) {
  if (!lock) return false;
  const top = await topLinkGen(lock.k).catch(() => null);
  return !!(top && top.n === lock.n && top.rec && top.rec.token === lock.token && !top.rec.released);
}

/** Releases the lock only while this request still owns it. An owner that was taken over changes nothing. */
async function freeLinkLock(lock) {
  if (!lock) return;
  const { kvs } = require('@forge/kvs');
  if (!(await ownsLinkLock(lock))) return;
  await kvs.set(linkGenKey(lock.k, lock.n), { at: Date.now(), token: lock.token, released: true }, { ttl: LINK_DAY }).catch(() => null);
  await kvs.delete(lock.k).catch(() => null);
}

async function linkRelated(who, fromKey, toKey) {
  if (await relatesLink(who, fromKey, toKey)) return { linked: true, existed: true };
  const lock = await takeLinkLock(fromKey, toKey);
  if (!lock) {
    // Another request is linking this pair now: wait for it and read the link back, never post a second one.
    for (let i = 0; i < linkTiming.WAIT_STEPS; i++) {
      await new Promise((r) => setTimeout(r, linkTiming.WAIT_MS));
      if (await relatesLink(who, fromKey, toKey)) return { linked: true, existed: true };
    }
    throw linkErr(`Another request is linking ${fromKey} and ${toKey} right now, so this one made nothing. Try again in a minute.`, 'link-busy');
  }
  try {
    return await linkUnderLock(who, fromKey, toKey, lock);
  } finally {
    await freeLinkLock(lock);
  }
}

async function linkUnderLock(who, fromKey, toKey, lock = null) {
  if (await relatesLink(who, fromKey, toKey)) return { linked: true, existed: true };
  if (linkHooks.beforePost) await linkHooks.beforePost({ lock, fromKey, toKey });
  // (v33) Checked again right before the post: a request whose lock was taken over posts nothing.
  if (lock && !(await ownsLinkLock(lock))) {
    if (await relatesLink(who, fromKey, toKey)) return { linked: true, existed: true };
    throw linkErr(`Another request took over linking ${fromKey} and ${toKey}, so this one made nothing. Try again in a minute.`, 'link-busy');
  }
  try {
    await jira(who, route`/rest/api/3/issueLink`, {
      method: 'POST',
      body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey }, comment: { body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: `Linked by Second Look: ${toKey} was tried before and turned down.` }] }] } } }),
    });
  } catch (e) {
    const there = await relatesLink(who, fromKey, toKey).catch(() => null);
    if (there) return { linked: true, recovered: true };
    throw e;
  }
  if (!(await relatesLink(who, fromKey, toKey))) throw Object.assign(new Error(`Jira accepted the link from ${fromKey} to ${toKey}, but it isn't there when read back.`), { status: 'unconfirmed' });
  return { linked: true };
}

const OP_PROPERTY = 'second-look-op';
async function postComment(who, key, text, { opId = null } = {}) {
  // ADF text nodes may not be empty, so blank lines become paragraph breaks rather than empty text.
  const content = String(text).split('\n').map((t) => t.trimEnd()).filter((t) => t.length).map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] }));
  // The operation id rides on the comment as a hidden comment property, so a retry can find this exact post.
  const body = { body: { type: 'doc', version: 1, content }, ...(opId ? { properties: [{ key: OP_PROPERTY, value: { op: opId } }] } : {}) };
  return jira(who, route`/rest/api/3/issue/${key}/comment`, { method: 'POST', body: JSON.stringify(body) });
}

/** Comments on a work item with their properties, newest first, up to COMMENT_MAX. Used only to find a post again. */
async function commentsWithProps(who, key) {
  const out = [];
  let startAt = 0;
  while (out.length < COMMENT_MAX) {
    const page = await jira(who, route`/rest/api/3/issue/${key}/comment?startAt=${startAt}&maxResults=100&orderBy=-created&expand=properties`);
    const vals = (page && page.comments) || [];
    if (!vals.length) break;
    out.push(...vals);
    startAt += vals.length;
    if (Number.isFinite(page.total) && startAt >= page.total) break;
  }
  return out;
}
const opOf = (c) => { const p = (c && Array.isArray(c.properties) ? c.properties : []).find((x) => x && x.key === OP_PROPERTY); return p && p.value ? p.value.op : null; };

/** Every project the person can see, page by page (up to 1,000). */
async function projects(who) {
  const out = [];
  let startAt = 0;
  for (let i = 0; i < 10; i++) {
    const data = await jira(who, route`/rest/api/3/project/search?startAt=${startAt}&maxResults=100&orderBy=name`);
    const vals = (data && data.values) || [];
    out.push(...vals.map((p) => ({ key: p.key, name: p.name, style: p.style })));
    if (!vals.length || data.isLast || (Number.isFinite(data.total) && out.length >= data.total)) break;
    startAt += vals.length;
  }
  return out;
}

/** Whether the person can see a project with this key. A key they can't see is treated like one that doesn't exist. */
async function projectVisible(who, projectKey) {
  quoteKey(projectKey);
  try {
    const p = await jira(who, route`/rest/api/3/project/${projectKey}`);
    return !!(p && p.key);
  } catch (e) {
    if (e.status === 404 || e.status === 403) return false;
    throw e;
  }
}

/** Comments on a work item by one person, for checking whether a note was already posted. */
async function commentsBy(who, key, accountId, sinceMs) {
  const issue = await getIssue(who, key).catch(() => null);
  if (!issue) return [];
  const { comments } = await allComments(who, { key, fields: issue.fields });
  return comments.filter((c) => c.author && c.author.accountId === accountId && (!sinceMs || Date.parse(c.created) >= sinceMs - 1000));
}

module.exports = { relatesLink, linkTiming, linkHooks, linkLockKey, linkGenKey, takeLinkLock, ownsLinkLock, freeLinkLock, LINK_LOCK_MS, timeZoneOf, blocksOthers, postComment, commentsWithProps, opOf, OP_PROPERTY, jira, search, deadIssues, findPriorArt, decisionLibrary, decisionReceiptFor, getIssue, linkRelated, projects, quoteKey, inProject, projectVisible, allComments, changelogAll, commentsBy, MAX_SCAN, HISTORY_MAX, COMMENT_MAX };
