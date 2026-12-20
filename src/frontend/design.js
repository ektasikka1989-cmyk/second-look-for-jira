/*
 * (v33) Second Look's small design system: the words, state tokens and list logic every screen shares.
 * Plain JavaScript with no UI Kit imports, so the rules here are tested directly in Node.
 *
 * The four states are deterministic results of fixed rules over Jira data. They are never an AI decision,
 * and no screen shows a confidence score or percentage next to them.
 */

/** The four states, in queue order. `lozenge` is a UI Kit Lozenge appearance. (v40) `tint` and `edge` are the matching
    Atlassian accent tokens for a card's soft background and its coloured left edge: blue, grey, yellow, purple, never green. Colour is never the only signal:
    every lozenge carries the state's exact name, and every card repeats what the state means. */
export const STATE = {
  'blocker-may-be-gone': {
    key: 'blocker-may-be-gone',
    name: 'Blocker may be gone',
    // Blue, not green: it is a lead to review, never a guarantee that the idea should be reopened.
    lozenge: 'inprogress',
    tint: 'color.background.accent.blue.subtlest',
    edge: 'color.border.accent.blue',
    meaning: 'The work named as the blocker is now finished in Jira.',
    uncertain: "Second Look can't tell whether the idea is still wanted, or whether reasons that were never written down still apply.",
    next: 'Review the evidence, then decide whether to ask the team to reconsider.',
    writes: true,
  },
  'worth-checking': {
    key: 'worth-checking',
    name: 'Worth checking',
    lozenge: 'default',
    tint: 'color.background.accent.gray.subtlest',
    edge: 'color.border.accent.gray',
    meaning: 'Something changed, such as a date passing or a comment saying things moved on, but Jira does not show the blocker is gone.',
    uncertain: 'This is a reason to ask, not proof. Ask the person who wrote the reason whether it still holds.',
    next: 'Ask the person who wrote the reason. You can prepare a note for them.',
    writes: true,
  },
  'still-applies': {
    key: 'still-applies',
    name: 'Still applies',
    lozenge: 'moved',
    tint: 'color.background.accent.yellow.subtlest',
    edge: 'color.border.accent.yellow',
    meaning: 'The reason names a blocker, and nothing in Jira shows that it changed.',
    uncertain: "Second Look only sees Jira. Work tracked somewhere else won't show here.",
    next: 'Nothing to do now. Second Look checks again on every refresh.',
    writes: false,
  },
  inconclusive: {
    key: 'inconclusive',
    name: 'No reason written',
    lozenge: 'new',
    tint: 'color.background.accent.purple.subtlest',
    edge: 'color.border.accent.purple',
    meaning: 'It was closed without a usable reason, so there is nothing to re-check.',
    uncertain: "Second Look won't guess a reason.",
    next: 'Ask the person who closed it to add one line on why.',
    writes: false,
  },
};
export const STATE_ORDER = ['blocker-may-be-gone', 'worth-checking', 'still-applies', 'inconclusive'];
export const stateOf = (s) => STATE[s] || STATE['still-applies'];
/** True only for the two states where the server allows a note or a follow-up task. The server checks again. */
export const canWrite = (s) => !!(STATE[s] && STATE[s].writes);

/** Where each part of a card comes from, said the same way everywhere. */
export const SOURCE = {
  jira: 'From Jira',
  rules: 'Fixed rules, not AI',
  you: 'Your decision',
};

/* ---------- The queue's search, state filter, sort and paging ---------- */

export const PAGE_SIZE = 10;
export const FILTERS = [
  { value: 'open', label: 'Blocker may be gone or Worth checking' },
  { value: 'blocker-may-be-gone', label: 'Blocker may be gone' },
  { value: 'worth-checking', label: 'Worth checking' },
  { value: 'still-applies', label: 'Still applies' },
  { value: 'inconclusive', label: 'No reason written' },
  { value: 'all', label: 'All four states' },
];
export const SORTS = [
  { value: 'queue', label: 'Queue order (state, then longest wait)' },
  { value: 'newest', label: 'Turned down most recently' },
  { value: 'oldest', label: 'Turned down longest ago' },
  { value: 'key', label: 'Work item key' },
];
// (v38) Which data a view shows: everything, only your team's real work, or only Second Look's sample data.
export const DATA = [
  { value: 'all', label: 'Real work and sample data' },
  { value: 'live', label: 'Real work only' },
  { value: 'sample', label: 'Sample data only' },
];
export const DEFAULT_VIEW = { q: '', filter: 'open', sort: 'queue', data: 'all' };
export const isDefaultView = (v) => !v || (!String(v.q || '').trim() && v.filter === DEFAULT_VIEW.filter && v.sort === DEFAULT_VIEW.sort && (v.data || 'all') === 'all');
/** (v38) The data choice, applied once to the ideas before counts, the suggested card, charts and the list. */
export const byData = (rows, data) => (Array.isArray(rows) ? rows : []).filter((r) => (data === 'live' ? !r.sample : data === 'sample' ? !!r.sample : true));

const lower = (s) => String(s || '').toLowerCase();
const dayOf = (r) => {
  // (v39) Jira's decision date: the same fields, in the same order, as engine/order.js turnedDownAt (this file takes no
  // imports so it can be tested on its own; test/v39.test.js checks that the two agree).
  const t = new Date(r.decidedOn || r.decidedAt || r.closedOn || r.closedAt || '').getTime();
  return Number.isNaN(t) ? null : t;
};
const keyNum = (k) => { const m = String(k || '').match(/^([A-Z][A-Z0-9_]*)-(\d+)$/); return m ? [m[1], Number(m[2])] : [String(k || ''), 0]; };

/** Pure: the rows a view shows, in its order. `rows` must already be in queue order. Unknown values fall back to the default. */
export const viewRows = (rows, view) => {
  const v = { ...DEFAULT_VIEW, ...(view || {}) };
  const words = lower(v.q).split(/\s+/).filter(Boolean);
  let out = (Array.isArray(rows) ? rows : []).filter((r) => {
    if (v.filter === 'open') { if (r.state !== 'blocker-may-be-gone' && r.state !== 'worth-checking') return false; } else if (v.filter !== 'all' && r.state !== v.filter) return false;
    if (!words.length) return true;
    // (v38) Every key that belongs to the idea is findable: its own, its copies', its blocker's and its linked items'.
    const hay = lower([r.key, r.project, r.summary, r.reason, r.reasonBy, r.reasonWho, r.evidence && r.evidence.key, r.evidence && r.evidence.summary, ...(Array.isArray(r.copies) ? r.copies : []), ...(Array.isArray(r.links) ? r.links.map((l) => l && l.key) : [])].join(' '));
    return words.every((w) => hay.includes(w));
  });
  if (v.sort === 'newest' || v.sort === 'oldest') {
    const dir = v.sort === 'newest' ? -1 : 1;
    // Items with no date go last either way, and ties keep queue order.
    out = out.map((r, i) => ({ r, i, d: dayOf(r) })).sort((a, b) => (a.d === null) - (b.d === null) || (a.d === null ? 0 : dir * (a.d - b.d)) || a.i - b.i).map((x) => x.r);
  } else if (v.sort === 'key') {
    out = out.slice().sort((a, b) => { const [pa, na] = keyNum(a.key); const [pb, nb] = keyNum(b.key); return pa.localeCompare(pb) || na - nb; });
  }
  return out;
};

/** Pure: the four counts, straight from the rows on screen. Nothing is estimated. */
export const stateCounts = (rows) => {
  const c = Object.fromEntries(STATE_ORDER.map((k) => [k, 0]));
  for (const r of Array.isArray(rows) ? rows : []) if (Object.prototype.hasOwnProperty.call(c, r.state)) c[r.state] += 1;
  return c;
};

/* ---------- Errors: what happened, what it means, what to do ---------- */

const FORGE_PREFIX = /^(?:There was an error invoking the function\s*-\s*|Error:\s*)+/i;
/** A message that looks like a raw technical error is never shown as it is. */
const looksRaw = (m) => /\n\s+at\s|\bat\s+\S+\s+\(|[{}[\]<>]|TypeError|ReferenceError|SyntaxError|Cannot read prop|undefined is not|ECONN|ETIMEDOUT|status code|stack/i.test(m);

const KINDS = {
  timeout: { title: "Second Look didn't answer in time", means: 'The request may or may not have finished.', todo: 'Reload the page. If you were posting or creating something, check Activity before you try again, so it is not done twice.', retry: 'check' },
  'no-user': { title: "Second Look couldn't confirm who you are", means: 'Nothing was changed.', todo: 'Reload the page. If it keeps happening, sign out of Jira and sign in again.', retry: 'safe' },
  permission: { title: "You don't have access to this", means: 'Second Look works with your own Jira permissions, so it can only see and change what you can.', todo: 'Ask a Jira admin or the project admin for access.', retry: 'no' },
  rate: { title: 'Jira is limiting requests right now', means: 'Nothing was changed.', todo: 'Wait a minute, then try again.', retry: 'safe' },
  storage: { title: "Second Look's storage didn't answer", means: 'Second Look stopped instead of guessing. Nothing was changed.', todo: 'Try again in a minute.', retry: 'safe' },
  changed: { title: 'Something changed since you looked', means: 'Second Look stopped so it never acts on out-of-date information. Nothing was changed.', todo: 'Reload, review what is shown now, and start again.', retry: 'safe' },
  expired: { title: 'This approval has expired', means: 'Approvals last a short time so an old screen is never used to change Jira. Nothing was changed.', todo: 'Prepare it again and confirm the new version.', retry: 'safe' },
  duplicate: { title: 'This is already done or in progress', means: 'Second Look did not do it a second time.', todo: 'Wait a few seconds, reload, and check Activity before trying again.', retry: 'check' },
  'check-first': { title: 'Confirm that you checked the evidence', means: 'The evidence for this is weak, so it needs your tick first. Nothing was changed.', todo: 'Read the evidence in Jira, tick the box, then confirm.', retry: 'safe' },
  refused: { title: 'Second Look refused this change', means: 'The state of this idea does not allow it, or the request was not valid. Nothing was changed.', todo: 'Reload to see the current state.', retry: 'no' },
  jira: { title: "Jira didn't answer", means: 'Second Look could not read or change Jira just now.', todo: 'Try again in a minute. If it keeps happening, run the health check on the Setup tab.', retry: 'safe' },
  unknown: { title: 'Something went wrong', means: 'Nothing was changed unless you see a confirmation on screen.', todo: 'Try again. If it keeps happening, run the health check on the Setup tab.', retry: 'check' },
};
const BY_CODE = {
  'no-user': 'no-user', 'not-owner': 'permission', 'wrong-user': 'permission', 'project-unreadable': 'permission',
  storage: 'storage', 'rules-unavailable': 'storage', 'rules-storage': 'storage', 'link-storage': 'storage',
  'rules-changed': 'changed', changed: 'changed', 'preview-changed': 'changed', 'evidence-changed': 'changed', 'confirm-stale': 'changed', 'became-weak': 'changed',
  expired: 'expired', 'confirm-expired': 'expired', 'no-approval': 'expired',
  used: 'duplicate', 'confirm-used': 'duplicate', 'already-loaded': 'duplicate', busy: 'duplicate', 'link-busy': 'duplicate', fenced: 'duplicate', lock: 'duplicate',
  'check-first': 'check-first', 'not-confirmed': 'check-first',
  unsure: 'refused', confirm: 'refused', 'bad-key': 'refused', 'bad-id': 'refused', 'bad-kind': 'refused', 'wrong-issue': 'refused', 'wrong-kind': 'refused', 'no-evidence': 'refused', 'no-preview': 'refused', 'not-empty': 'refused', 'bad-scope': 'refused', 'too-many': 'refused', both: 'refused', 'no-key': 'refused', 'no-run': 'refused', 'no-run-id': 'refused', 'bad-run': 'refused', 'bad-start': 'refused',
  'link-failed': 'jira',
};
// Forge does not carry an error's code to the page in production, so the message decides when there is no code.
const BY_TEXT = [
  [/took too long|timed? ?out/i, 'timeout'],
  [/couldn't tell who is asking|who you are/i, 'no-user'],
  [/\b429\b|rate.?limit|too many requests/i, 'rate'],
  [/only a jira admin|can't open|cannot open|don't have (permission|access)|not allowed|\b40[13]\b|permission/i, 'permission'],
  [/couldn't read your team's rules|storage/i, 'storage'],
  [/changed (after|since)|has changed|out of date|no longer matches|reload the setup tab/i, 'changed'],
  [/expired/i, 'expired'],
  [/already (posted|created|loaded|been used|in progress|linked)|in progress|another (person|load|request)/i, 'duplicate'],
  [/tick|checked this in jira/i, 'check-first'],
  [/\b5\d\d\b|jira (is )?unavailable|couldn't (read|reach) jira/i, 'jira'],
];

/** Pure: a plain explanation of any error from a resolver or the bridge. `what` is the server's own sentence when it is
    plain words, and a generic sentence otherwise. Raw messages, stack traces and JSON are never shown. */
export const explainError = (error) => {
  const code = error && typeof error === 'object' ? error.code : null;
  const raw = String(error && typeof error === 'object' ? (error.message || '') : (error || '')).replace(FORGE_PREFIX, '').trim();
  const kindName = (code && BY_CODE[code]) || (BY_TEXT.find(([re]) => re.test(raw)) || [])[1] || 'unknown';
  const kind = KINDS[kindName];
  const plain = raw && !looksRaw(raw) && raw.length <= 400 ? raw : null;
  return { kind: kindName, title: kind.title, what: plain || kind.title + '.', means: kind.means, todo: kind.todo, retry: kind.retry };
};
export const ERROR_KINDS = Object.keys(KINDS);

/**
 * (v38) Why a search finds nothing, so "not found" is never confused with "filtered out" or "not eligible".
 * `allRows` is every item the scan read, copies included. Returns one sentence, or null when nothing needs saying.
 */
export const whyNotListed = (view, allRows, scanned) => {
  const v = { ...DEFAULT_VIEW, ...(view || {}) };
  const q = String(v.q || '').trim();
  if (!q) return null;
  const all = Array.isArray(allRows) ? allRows : [];
  const anyState = viewRows(all, { ...v, filter: 'all', data: 'all' });
  if (anyState.length) {
    const inData = byData(anyState, v.data);
    if (!inData.length) return `"${q}" matches ${anyState.length} idea${anyState.length === 1 ? '' : 's'} in ${v.data === 'live' ? 'sample data' : 'real work'}, which the data choice hides.`;
    const r = inData[0];
    const label = (STATE[r.state] && STATE[r.state].name) || r.state;
    if (r.copyOf) return `${r.key} is a copy of ${r.copyOf} (the same words in the same project), so it is listed under ${r.copyOf}.`;
    return `"${q}" matches ${r.key}, which is ${label}; the state filter hides it. Choose All four states to see it.`;
  }
  const isKey = /^[A-Z][A-Z0-9_]+-\d+$/i.test(q);
  return isKey
    ? `${q.toUpperCase()} is not among the ${scanned || 0} turned-down items this scan read. It may be finished work, open, in another project than the one picked, past the scan's limit, or not visible to you. Look it up to see what Jira says.`
    : `Nothing among the ${scanned || 0} turned-down items this scan read matches "${q}".`;
};
