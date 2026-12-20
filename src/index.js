'use strict';
const Resolver = require('@forge/resolver').default;
const api = require('@forge/api');
const { kvs } = require('@forge/kvs');
const svc = require('./service/jira');
const { loadGraveyardBatch, sampleTargetFacts } = require('./service/graveyard');
const { retryLink } = require('./service/followup');
const { secondLook, classifyIssues } = require('./service/secondlook');
const { isDead, closedHow, outcomeOf } = require('./engine/decision');
const { dayIn } = require('./engine/dates');
const { reopenOrder, ORDER_TEXT } = require('./engine/order');
const { isRevisitCandidate, markedDoneIn } = require('./engine/eligibility');
const present = require('./service/present');
const { LABEL } = require('./engine/classify');
const { adfToText } = require('./engine/text');
const activity = require('./service/activity');
const health = require('./service/health');
const { groupCopies } = require('./engine/copies');
const { readiness } = require('./engine/readiness');
const { APP_VERSION } = require('./version');
const writes = require('./service/writes');
const proposals = require('./service/proposals');
const { reviewScope, optionalScope, scopeText } = require('./service/scope');
const crypto = require('crypto');
const { duplicateLine } = require('./engine/similar');
const { timelineLines } = require('./engine/timeline');

const asUser = () => api.asUser();
const clip = (s, n) => String(s || '').slice(0, n);
const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
const asArray = (x) => (Array.isArray(x) ? x : []);

/* ---------- UI resolvers (always as the signed-in user, so Jira permissions apply) ---------- */
const resolver = new Resolver();
const teamRules = require('./service/teamrules');
const rulesMod = require('./engine/rules');
/** Every request runs under the admin's turned-down rules, loaded once at its start. */
const withRules = (fn) => async (...args) => { const { rules } = await teamRules.load(); return rulesMod.run(rules, () => fn(...args)); };
{
  const define = resolver.define.bind(resolver);
  resolver.define = (name, fn) => define(name, withRules(fn));
}

/* Issue panel. On a closed-without-doing item: its own Second Look verdict and draft note.
   On any other item: past turned-down work that looks like it, each re-checked with the same four states. */
resolver.define('panel', async ({ context }) => {
  const ext = (context && context.extension) || {};
  const key = String((ext.issue && ext.issue.key) || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('This panel only works on a work item.');
  return panelData(asUser(), key, ext.project && ext.project.key, context && context.accountId);
});

// (v38) Read-only lookup of one work item by key, for a search that finds nothing in the scan: what Jira says about it,
// and whether Second Look counts it as turned down. Same engine as the panel, so the verdict matches everywhere.
resolver.define('lookupKey', async ({ payload }) => lookupKey(asUser(), String((payload && payload.key) || '').trim().toUpperCase()));
async function lookupKey(who, key) {
  if (!KEY_RE.test(key)) return { found: false, text: 'That is not a work item key, such as ABC-123.' };
  let issue;
  try { issue = await svc.getIssue(who, key); } catch (e) { issue = null; }
  if (!issue || !issue.fields) return { found: false, key, text: `${key} could not be opened: it does not exist, or you can't see it in Jira.` };
  const project = issue.fields.project && issue.fields.project.key;
  const o = outcomeOf(issue.fields);
  const jiraLine = `In Jira: status ${o.status || 'none'}, resolution ${o.resolution || 'none'}.`;
  if (!isDead(issue.fields)) {
    const what = { completed: 'finished work', unresolved: 'still open', reopened: 'open again after being closed', ambiguous: 'closed, but Jira\'s record doesn\'t say it was turned down' }[o.outcome] || 'not turned down';
    return { found: true, key, project, outcome: o.outcome, turnedDown: false, text: `${key} (${project}) is ${what}, so it is not an idea to reopen. ${jiraLine} ${o.why}` };
  }
  const p = await panelData(who, key, project);
  const r = p && p.row;
  return { found: true, key, project, outcome: o.outcome, turnedDown: true, state: r ? r.state : null,
    text: r ? `${key} (${project}) is turned down and reads as ${LABEL[r.state] || r.label}: ${r.why} ${jiraLine} It was not in this scan: pick project ${project} to see it with the rest of that project's ideas.` : `${key} (${project}) is turned down, but its history could not be read just now. ${jiraLine}` };
}

const hiddenKey = (accountId, issueKey) => `hidden:${accountId}:${issueKey}`;
const scopeKey = (accountId) => `settings:scope:${accountId}`;
const needUser = (context) => { const a = context && context.accountId; if (!a) throw Object.assign(new Error("Second Look couldn't tell who is asking, so it didn't save this."), { code: 'no-user', status: 401 }); return String(a); };

/** What the work item panel shows for one work item. Also used by the Health check. */
async function panelData(who, key, projectKey, accountId = null) {
  const issue = await svc.getIssue(who, key);
  if (!issue || !issue.fields) return { mode: 'missing', issueKey: key, matches: [] };
  const summary = issue.fields.summary || '';
  if (isDead(issue.fields)) {
    const [row] = await classifyIssues(who, [issue], { projectKey });
    // (v35) Read-only: when a note from Second Look already went on this item, the card says so.
    const sentAt = await activity.read(who, svc)
      .then((l) => asArray(l && l.entries).filter((e) => e && e.type === 'note' && e.key === key && e.at).map((e) => e.at).sort().pop() || null)
      .catch(() => null);
    const out = row && sentAt ? { ...row, noteSentOn: dayIn(sentAt, row.timeZone || (await svc.timeZoneOf(who).catch(() => 'UTC'))) } : row;
    return { mode: 'closed', issueKey: key, summary, row: out || null, matches: [] };
  }
  // (v31) Both are personal: each person's own hidden matches and search scope, kept under their account id.
  const hidden = accountId ? asArray(await kvs.get(hiddenKey(accountId, key)).catch(() => null)) : [];
  const scope = (accountId && (await kvs.get(scopeKey(accountId)).catch(() => null))) || 'project';
  const res = await similarIdeas(who, {
    summary,
    description: adfToText(issue.fields.description),
    projectKey: scope === 'project' ? projectKey : undefined,
    excludeKey: key,
    hidden,
    limit: 3,
  });
  const linkedKeys = new Set(asArray(issue.fields.issuelinks).map((l) => (l.inwardIssue && l.inwardIssue.key) || (l.outwardIssue && l.outwardIssue.key)).filter(Boolean));
  return { mode: 'open', issueKey: key, summary, scope, scanned: res.scanned, matches: res.matches.map((m) => ({ ...m, linked: linkedKeys.has(m.key) })) };
}

/** Past turned-down ideas that look like this one, each with its Second Look verdict. Used by the panel and Check an idea. */
async function similarIdeas(who, { summary, description = '', projectKey, excludeKey, hidden = [], limit = 3 }) {
  const res = await svc.findPriorArt(who, { summary, description, projectKey, excludeKey, limit });
  // An idea filed twice shows once, with its copies named on the card.
  const matches = groupCopies(asArray(res && res.matches).filter((m) => m && KEY_RE.test(m.key) && !hidden.includes(m.key)), (m) => m.summary, (m) => m.key);
  let rows = [];
  if (matches.length) {
    const found = await svc.search(who, `key in (${matches.map((m) => `"${m.key}"`).join(', ')})`, undefined, matches.length).catch(() => []);
    rows = await classifyIssues(who, asArray(found).filter((i) => i && i.fields && isDead(i.fields)), { projectKey });
  }
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return { scanned: (res && res.scanned) || 0, matches: matches.map((m) => ({ key: m.key, summary: m.summary, copies: m.copies, why: asArray(m.why).map((w) => w.label), confidence: m.confidence || null, weak: !m.confidence || m.confidence === 'Possibly related', row: byKey.get(m.key) ? { ...byKey.get(m.key), copies: m.copies } : null })) };
}

resolver.define('checkIdea', async ({ payload }) => {
  const summary = clip(payload.summary, 300).trim();
  if (!summary) throw new Error('Type an idea first.');
  const projectKey = payload.projectKey || undefined;
  if (projectKey && !/^[A-Z][A-Z0-9_]+$/.test(projectKey)) throw new Error('Bad project key');
  return similarIdeas(asUser(), { summary, description: clip(payload.description, 5000), projectKey, limit: 5 });
});

/* Turns an idea worth reopening into a new task, linked to the old item, as the person pressing the button.
   Two steps, like every write: the preview (and its one-time approval), then the confirm press. */
resolver.define('followUpPreview', async ({ payload, context }) => {
  const key = String(payload.key || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('Bad issue key');
  return writes.prepareFollowUp(asUser(), { accountId: context && context.accountId, issueKey: key });
});
resolver.define('followUp', async ({ payload, context }) => {
  const key = String(payload.key || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('Bad issue key');
  return writes.confirmFollowUp(asUser(), { accountId: context && context.accountId, issueKey: key, proposalId: String(payload.proposalId || ''), via: 'button', confirmedWeak: payload.confirmedWeak === true, payloadHash: clip(payload.payloadHash, 80) || null });
});
/* (v31) "Retry the link" for a follow-up task that was created but not linked: only that task, only its approved Relates link. */
resolver.define('retryFollowUpLink', async ({ payload, context }) => {
  const key = String(payload.key || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('Bad issue key');
  const r = await retryLink(asUser(), key);
  if (r.linked && !r.note.includes('already linked')) await activity.record({ type: 'link', key, newKey: r.key, by: context && context.accountId, via: 'button' });
  return r;
});

resolver.define('activity', async () => {
  const who = asUser();
  const [log, timeZone] = await Promise.all([activity.read(who, svc), svc.timeZoneOf(who)]);
  return { ...log, timeZone };
});
resolver.define('setOutcome', async ({ payload, context }) => {
  const outcome = payload.outcome === null || payload.outcome === undefined ? null : String(payload.outcome);
  return activity.setOutcome(asUser(), svc, { key: payload.key, outcome, by: context && context.accountId });
});

/* Health check: read-only self-test and checks on the viewer's own data, returned as a copyable report. */
resolver.define('healthCheck', async ({ payload, context }) => {
  const projectKey = payload.projectKey || undefined;
  if (projectKey && !/^[A-Z][A-Z0-9_]+$/.test(projectKey)) throw new Error('Bad project key');
  const deps = { route: api.route, jira: svc.jira, secondLook, panel: panelData, similar: similarIdeas, activityRead: (who) => activity.read(who, svc), forgeVersion: () => (typeof api.getAppContext === 'function' ? api.getAppContext().appVersion : null) };
  if (payload.part === 'actions') {
    // The 3 read actions (also the MCP tools) on a sample idea, and the 2 write actions' safety checks. Writes nothing.
    // The real tool handlers, as an MCP client gets them; the fields are read back from the reply's JSON block.
    const via = (fn) => async (p) => { const out = await fn(p); return { ...present.fieldsOf(out), readable: present.readableOf(out) }; };
    const acts = { find: via(exports.findPriorArtAction), receipt: via(exports.decisionReceiptAction), revisit: via(exports.revisitAction), postNote: via(exports.postNoteAction), followUp: via(exports.followUpAction), approve: via(exports.approveChangeAction) };
    return health.actionChecks(asUser(), payload.sample || null, acts);
  }
  const r = await health.healthCheck(asUser(), { projectKey, accountId: context && context.accountId }, deps);
  return { ...r, text: health.reportText(r) };
});

resolver.define('recheck', async ({ payload }) => {
  const key = String(payload.key || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('Bad issue key');
  const r = await svc.decisionReceiptFor(asUser(), key);
  return { key: r.key, summary: r.summary, receipt: r.receipt, short: r.short, ago: r.ago, recheck: r.recheck };
});

resolver.define('library', async ({ payload }) => svc.decisionLibrary(asUser(), { projectKey: payload.projectKey || undefined }));
resolver.define('ping', async () => ({ ok: true, at: new Date().toISOString() }));
resolver.define('projects', async () => svc.projects(asUser()));
/* (v32) What "Load sample data" would add to this project and what is in it now, shown before the confirm. When
   loading is allowed it also returns a one-time confirmation id, issued by the server for this person and project.
   includeExisting asks for one on a project that has work of its own, after the page has shown that count. */
resolver.define('sampleTarget', async ({ payload, context }) => sampleTargetFacts(asUser(), String(payload.projectKey || ''), { accountId: needUser(context), includeExisting: payload.includeExisting === true }));
resolver.define('loadGraveyard', async ({ payload, context }) => {
  // The person comes only from Forge's context; an accountId in the payload is ignored.
  const r = await loadGraveyardBatch(asUser(), { projectKey: payload.projectKey, start: Number(payload.start) || 0, runId: clip(payload.runId, 60) || null, confirmId: clip(payload.confirmId, 40) || null, accountId: needUser(context) });
  if (r.next === null) {
    // New sample data: forget this person's cached queue so Second Look shows it straight away.
    await Promise.all([undefined, payload.projectKey].map((p) => kvs.delete(cacheKey(context, p)).catch(() => null)));
  }
  return r;
});
/* Second Look queue, cached per person and project for 30 minutes; Refresh skips the cache. */
const CACHE_MS = 30 * 60 * 1000;
const cacheKey = (context, projectKey) => `sl-cache:${(context && context.accountId) || 'anon'}:${projectKey || 'all'}`;
resolver.define('secondLook', async ({ payload, context }) => {
  const projectKey = payload.projectKey || undefined;
  if (projectKey && !/^[A-Z][A-Z0-9_]+$/.test(projectKey)) throw new Error('Bad project key');
  const k = cacheKey(context, projectKey);
  if (!payload.refresh) {
    const hit = await kvs.get(k).catch(() => null);
    if (hit && hit.at && hit.v === APP_VERSION && hit.rh === rulesMod.rulesHash() && Date.now() - hit.at < CACHE_MS && hit.data) return { ...hit.data, checkedAt: new Date(hit.at).toISOString(), fromCache: true };
  }
  const data = await secondLook(asUser(), { projectKey });
  const at = Date.now();
  if (JSON.stringify(data).length < 200000) await kvs.set(k, { at, data, v: APP_VERSION, rh: rulesMod.rulesHash() }).catch(() => null);
  return { ...data, checkedAt: new Date(at).toISOString(), fromCache: false };
});

// Data readiness: how much of this Jira history Second Look can check. Always a fresh, read-only look.
resolver.define('dataReadiness', async ({ payload }) => {
  const projectKey = payload.projectKey || undefined;
  if (projectKey && !/^[A-Z][A-Z0-9_]+$/.test(projectKey)) throw new Error('Bad project key');
  const data = await secondLook(asUser(), { projectKey });
  return { projectKey: projectKey || null, checkedAt: new Date().toISOString(), ...readiness(data.rows.filter((r) => !r.copyOf)) };
});

/* The reconsideration note from the page, in two separate presses, like every write.
   1. Prepare: re-checks the idea and makes a one-time approval for exactly this text. Nothing is posted.
   2. Post: the person has seen the prepared text (and ticked "I checked this in Jira" when the evidence is weak);
      the press is recorded as the approval, then the note is posted once, as them. */
resolver.define('prepareReconsider', async ({ payload, context }) => {
  const key = String(payload.key || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('Bad issue key');
  const text = proposals.normText(clip(payload.text, 3000));
  if (text.length < 10) throw new Error('The note is empty.');
  return writes.prepareNote(asUser(), { accountId: context && context.accountId, issueKey: key, text });
});
resolver.define('postReconsider', async ({ payload, context }) => {
  const key = String(payload.key || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('Bad issue key');
  const text = proposals.normText(clip(payload.text, 3000));
  if (text.length < 10) throw new Error('The note is empty.');
  const r = await writes.confirmNote(asUser(), { accountId: context && context.accountId, issueKey: key, text, proposalId: String(payload.proposalId || ''), via: 'button', confirmedWeak: payload.confirmedWeak === true });
  // (v33) The comment's id goes back so the page can link to the posted comment. Nothing else about the write changed.
  return { ok: true, key, alreadyPosted: !!r.alreadyPosted, commentId: (r && r.commentId) || null };
});
// (v31) The unused 'loadDemo' resolver is gone: the page only ever loads sample data through 'loadGraveyard'.

/* (v32) The panel's Link button. This is a separate write path, outside the three-step reconsideration approval:
   the person presses Link, sees "Link FROM relates to TO?" with both keys, and presses Confirm. The work item the
   link starts from comes only from Forge's context for the panel; a different `from` in the payload is refused. The
   link type is always Relates. It is made as the person, so Jira itself refuses items they can't open, and the app
   checks that they can read the other item first. Every new link is recorded in Activity. */
resolver.define('link', async ({ payload, context }) => {
  const by = needUser(context);
  const ext = (context && context.extension) || {};
  const from = String((ext.issue && ext.issue.key) || '').toUpperCase();
  if (!KEY_RE.test(from)) throw new Error('Nothing was linked: Link works only from the Second Look panel on a work item.');
  if (payload.from !== undefined && String(payload.from).toUpperCase() !== from) throw new Error(`Nothing was linked: this panel is on ${from}, not ${String(payload.from).slice(0, 30)}.`);
  const to = String(payload.to || '').toUpperCase();
  if (!KEY_RE.test(to) || to === from) throw new Error('Nothing was linked: bad work item key.');
  if (payload.confirmed !== true) throw new Error(`Nothing was linked: confirm "${from} relates to ${to}" first.`);
  const target = await svc.getIssue(asUser(), to).catch(() => null);
  if (!target || !target.fields) throw new Error(`Nothing was linked: you can't open ${to} in Jira.`);
  const r = await svc.linkRelated(asUser(), from, to);
  if (!r.existed) await activity.record({ type: 'link', key: to, newKey: from, by, via: 'button' });
  return { ok: true, from, to, type: 'Relates', existed: !!r.existed };
});

// (v30) The old one-click 'postNote' resolver is gone: every comment goes through prepare, approve and write.

resolver.define('hide', async ({ payload, context }) => {
  if (!KEY_RE.test(payload.issueKey) || !KEY_RE.test(payload.match)) throw new Error('Bad issue key');
  // (v31) Hidden for this person only.
  const k = hiddenKey(needUser(context), payload.issueKey);
  const list = (await kvs.get(k)) || [];
  if (!list.includes(payload.match)) list.push(payload.match);
  await kvs.set(k, list.slice(-20));
  return { ok: true };
});

resolver.define('getSettings', async ({ context }) => ({ scope: (await kvs.get(scopeKey(needUser(context)))) || 'project', personal: true }));
// What counts as turned down: anyone can see it, only a Jira admin can change it (checked by Jira, as the person saving).
resolver.define('getTurnedDownRules', async () => teamRules.view(asUser()));
resolver.define('setTurnedDownRules', async ({ payload }) => teamRules.save(asUser(), payload || {}));
resolver.define('setSettings', async ({ payload, context }) => {
  // (v31) A personal setting: it changes only what this person's panel searches.
  await kvs.set(scopeKey(needUser(context)), payload.scope === 'site' ? 'site' : 'project');
  return { ok: true };
});

exports.handler = resolver.getDefinitions();
exports._noteText = (r) => noteText(r);

/** Plain text for the "Post as a comment" button. Only facts from Jira, nothing invented. */
function noteText(r) {
  const rc = r.receipt;
  const who = rc.decidedBy ? [rc.decidedBy.name, rc.decidedBy.role].filter(Boolean).join(', ') : 'someone';
  const how = rc.closedHow || closedHow(rc);
  const lines = [`Second Look: this looks like ${r.key} "${r.summary}", which was turned down ${r.ago || ''}. It was ${how}, and the reason was written by ${who}.`.replace(/\s+/g, ' ')];
  lines.push(rc.reason ? `Reason given: "${rc.reason.quote}"` : 'No reason was written down, so it is worth asking before starting again.');
  if (rc.revisit) lines.push(`Reconsider if: ${rc.revisit}`);
  if (r.recheck) {
    lines.push(`Re-check today: ${r.recheck.title}. ${r.recheck.summary}`);
    if (r.recheck.evidence && r.recheck.evidence.key) lines.push(`Evidence: "${r.recheck.evidence.sentence}" (${r.recheck.evidence.key})`);
  }
  return lines.join('\n');
}

/* ---------- Trigger: switched off ---------- */
/**
 * The create trigger used to run as the app. Everything in Second Look now runs as the person looking,
 * so this handler does nothing. It stays only because the current manifest still names it; it goes
 * when the manifest is next updated.
 */
exports.onIssueCreated = async () => {};

/* ---------- Rovo actions and MCP tools (run as the person asking) ---------- */
/** The re-check, in the shape an AI answer needs: verdict, evidence to quote, and how it was checked. */
function recheckOut(rc) {
  if (!rc) return null;
  return {
    verdict: rc.status, // may-be-gone | still-applies | not-yet | check-yourself
    headline: rc.title,
    explanation: rc.summary,
    conditionSetByDecider: rc.condition ? rc.condition.quote : null,
    evidenceQuote: rc.evidence ? rc.evidence.sentence : null,
    evidenceItem: rc.evidence && rc.evidence.key ? `${rc.evidence.key} "${rc.evidence.summary}"` : null,
    howChecked: rc.steps,
  };
}

function compact(m, tz) {
  const r = m.receipt;
  return {
    issue: m.key,
    summary: m.summary,
    match: m.confidence,
    whyMatched: m.why.map((w) => w.label),
    howItWasClosed: closedHow(r),
    jiraRecord: r.jira ? { status: r.jira.status, resolution: r.jira.resolution, outcome: r.jira.outcome } : null,
    reasonInShort: m.short,
    reasonAgo: m.ago,
    recheck: recheckOut(m.recheck),
    reasonQuote: r.reason ? r.reason.quote : null,
    reasonSource: r.reason ? r.reason.source : null,
    reasonWrittenBy: r.decidedBy ? [r.decidedBy.name, r.decidedBy.role].filter(Boolean).join(', ') : null,
    // (v39) The reason's date and the decision's date are kept apart; neither stands in for the other.
    reasonWrittenOn: r.reason && r.reason.when ? (r.reason.day || dayIn(r.reason.when, tz)) : null,
    reasonWrittenOnSource: r.reason && r.reason.when ? (r.reason.day ? 'date written in the comment' : 'Jira comment time') : null,
    decidedOn: r.decisionShownAt || r.decidedAt ? dayIn(r.decisionShownAt || r.decidedAt, tz) : null,
    decidedOnSource: r.decidedAtSource || null,
    // (v39.1) false when the date comes from a change history that was only partly read: shown, never relied on.
    decidedOnConfirmed: r.decidedAtConfirmed !== false,
    revisitCondition: r.revisit,
    sinceThen: m.changed,
  };
}

exports.findPriorArtData = async (payload) => {
  const idea = clip(payload.idea || payload.summary, 1000);
  if (!idea.trim()) return { error: 'Give me the idea in a sentence.' };
  // Searching every project is a fair default here; a key that isn't valid fails instead of widening the search.
  const sc = optionalScope(payload.projectKey);
  if (sc.error) return { error: sc.error };
  if (sc.mode === 'project' && !(await svc.projectVisible(asUser(), sc.projectKey))) return { error: `I couldn't find a project ${sc.projectKey}, or you can't see it.` };
  const projectKey = sc.projectKey;
  const res = await svc.findPriorArt(asUser(), { summary: idea, projectKey, limit: 5 });
  const tz = await svc.timeZoneOf(asUser());
  const v = await verdictsFor(asUser(), res.matches.map((m) => m.key), tz);
  return {
    verdict: res.verdict.kind,
    scope: sc.mode === 'project' ? 'project' : 'all_accessible_projects',
    projectKey: projectKey || null,
    scopeInPlainWords: scopeText(sc),
    scannedClosedNotDone: res.scanned,
    timeZone: tz || 'UTC',
    note: 'copies lists other work items with the same summary: one idea, filed more than once. For each match, secondLook.verdict is the same four-state check the Second Look page shows; prefer it over recheck. Quotes come from Jira comments or descriptions. If reasonQuote is null, no reason was written down: say so and suggest asking reasonWrittenBy. reasonWrittenBy is the person the written reason names, or who wrote it: call them the person who wrote the reason, not the decision-maker, unless the reason itself says they decided. Never invent a reason. recheck.verdict is a rule-based check: only say a blocker may be gone when it is may-be-gone, and quote evidenceQuote and evidenceItem. Otherwise say the reason still appears to apply. Say how it was closed in the words of howItWasClosed: if it says closed with a label, do not call it closed as Won\'t Do. Dates are days in the Jira time zone of the user: give them as written. Say verdicts in plain words (Blocker may be gone, Worth checking, Still applies, No reason written), not as the raw verdict key. jiraRecord is Jira\'s own status and resolution: give them as written. Keep four things apart, in this order: what the original decision said (quoted), what the Jira evidence now shows (quoted, with its work item), what the rules conclude (the verdict in plain words), and what is still unknown, such as whether anyone has agreed to revisit it.',
    matches: groupCopies(res.matches.map((m) => {
      const sl = secondLookOut(v.get(m.key));
      const c = compact(m, tz);
      // The person named in the written reason; the Second Look check reads that the same way everywhere.
      // The written reason, exactly as the Second Look page shows it, so every tool quotes the same words.
      return { ...c, ...(sl ? { reasonQuote: sl.originalReason || null } : {}), ...(sl && sl.reasonWrittenBy ? { reasonWrittenBy: sl.reasonWrittenBy, reasonWrittenOn: sl.reasonWrittenOn } : {}), secondLook: sl };
    }), (m) => m.summary, (m) => m.issue),
  };
};

/** The four-state verdict for a few work items by key, as the person asking. */
async function verdictsFor(who, keys, timeZone) {
  const ok = keys.filter((k) => KEY_RE.test(k));
  if (!ok.length) return new Map();
  const found = await svc.search(who, `key in (${ok.map((k) => `"${k}"`).join(', ')})`, undefined, ok.length).catch(() => []);
  const rows = await classifyIssues(who, asArray(found).filter((i) => i && i.fields && isDead(i.fields)), { timeZone });
  return new Map(rows.map((r) => [r.key, r]));
}

/** Second Look in the shape an AI answer needs: the verdict, the evidence to quote, the reason in their words, and the draft note. */
function secondLookOut(r) {
  if (!r) return null;
  return {
    issue: r.key,
    summary: r.summary,
    verdict: r.state, // blocker-may-be-gone | worth-checking | still-applies | inconclusive (a key: never say it to the user)
    verdictLabel: r.label,
    verdictInPlainWords: LABEL[r.state] || r.label || null,
    whatChanged: r.why,
    evidenceQuality: r.evidenceQuality || null, // how strong the evidence is, in words; not a score
    evidenceItem: r.evidence && r.evidence.key ? `${r.evidence.key} "${r.evidence.summary || ''}"`.trim() : null,
    originalReason: r.reason,
    reasonWrittenBy: r.reasonBy || null,
    reasonWrittenOn: r.reasonBy ? (r.reasonWrittenOn || r.reasonOn || null) : null,
    reasonWrittenOnSource: r.reasonBy ? (r.reasonWrittenOnSource || null) : null,
    // (v39) Jira's decision date, the one every screen and check uses.
    decidedOn: r.decidedOn || r.closedOn || null,
    decidedOnSource: r.decidedOnSource || null,
    decidedOnConfirmed: r.decidedConfirmed !== false,
    // 'stated in the comment text' means the name and date above come from the comment's own words, not Jira.
    reasonWhoAndWhenFrom: r.reason ? (r.reasonSource === 'text' ? 'stated in the comment text' : 'Jira comment record') : null,
    ...(r.reasonSource === 'text' ? { reasonCommentPostedInJiraBy: r.reasonPostedBy || null, reasonCommentPostedInJiraOn: r.reasonPostedOn || null } : {}),
    closedInJiraBy: r.closedBy || null,
    closedInJiraOn: r.closedOn || null,
    howItWasClosed: r.closedHow || null,
    // (v37) Jira's own record, as Jira has it: the page shows the same values.
    jiraRecord: r.jira ? { status: r.jira.status, resolution: r.jira.resolution, outcome: r.jira.outcome } : null,
    notes: r.notes || [],
    draftNote: r.draft || null,
    copies: r.copies || [],
    // Titles that share most words with this one: a suggestion to check, not a merge.
    possibleDuplicates: (r.possibleDuplicates || []).map((d) => d.key),
    possibleDuplicateLine: duplicateLine(r),
    ...(r.evidence && r.evidence.kind === 'comment' && r.evidence.commentId ? { evidenceComment: `${r.key}, comment ${r.evidence.commentId}` } : {}),
    oneLine: `${LABEL[r.state] || r.label}: ${r.key} ${r.summary}. ${r.why}${(r.copies || []).length ? ` (same idea also filed as ${r.copies.join(', ')})` : ''}`,
    ...(r.state === 'worth-checking' ? askFor(r) : {}),
  };
}

/** For "worth checking": the one question that would settle it, and who made the call (or closed it). */
function askFor(r) {
  const ev = r.evidence || {};
  const who = r.reasonWho || (r.closedBy ? String(r.closedBy).replace(/ \(an automation account\)$/, '') : null);
  let q;
  if (ev.kind === 'date') q = `The reason depended on ${ev.sentence.replace(/ has passed\.$/, '')}, which has passed. Does the reason still hold?`;
  else if (ev.kind === 'open-link') q = `It was waiting on ${ev.key}, which is still in progress. When is ${ev.key} expected to finish?`;
  else if (ev.kind === 'comment') q = `${ev.who || 'Someone'} wrote after it was closed that things changed. Is the original blocker really gone?`;
  else if (ev.kind === 'link-no-resolution') q = `${ev.key} is marked done but Jira doesn't say it was fixed. Was it actually fixed?`;
  else if (ev.kind === 'condition') q = `You set a condition to look again, and ${ev.key} has finished since. Does ${ev.key} meet that condition?`;
  else q = 'Does the original reason still hold?';
  return { questionToAsk: q, whoToAsk: who };
}

exports.revisitData = async (payload) => {
  // Scoped by default and never widened by accident: no key (and no project in context) or a bad key is an error.
  const sc = reviewScope(payload);
  if (sc.error) return { error: sc.error, scopeError: sc.code };
  const projectKey = sc.mode === 'project' ? sc.projectKey : undefined;
  if (projectKey && !(await svc.projectVisible(asUser(), projectKey))) return { error: `I couldn't find a project ${projectKey}, or you can't see it.`, scopeError: 'not-visible' };
  const data = await secondLook(asUser(), { projectKey });
  // Every candidate idea must belong to the project asked for. Linked blockers may live anywhere.
  const inScope = data.rows.filter((r) => !projectKey || r.project === projectKey);
  const dropped = data.rows.length - inScope.length;
  // (v38) The shared revisit rule (engine/eligibility.js isRevisitCandidate) picks the candidates; copies are folded below.
  const ready = revisitOrder(inScope.filter((r) => r.state === 'blocker-may-be-gone' || r.state === 'worth-checking'), data.timeZone);
  // One line per idea: an idea filed twice is one candidate, with its copies listed.
  const grouped = groupCopies(ready, (r) => r.summary, (r) => r.key);
  // (v35) Ideas the team already marked Reopened or Turned down again in Activity go last, the same as on the page.
  const marks = await activity.read(asUser(), svc).then((l) => (l && l.outcomes) || {}).catch(() => ({}));
  const markOf = (r) => (markedDoneIn(r, marks) ? (marks[r.key] || marks[r.copyOf]) : null);
  // (v38) Same rule as the page and Recommendations: an idea marked Reopened or Turned down again is not a candidate.
  const ideas = grouped.filter((r) => isRevisitCandidate({ ...r, copyOf: null }, marks));
  const alreadyMarked = grouped.filter((r) => markOf(r)).map((r) => ({ issue: r.key, summary: r.summary, markedInActivity: markOf(r) === 'reopened' ? 'Reopened' : 'Turned down again' }));
  const pick = ideas.slice(0, 15);
  return {
    closedItemsRead: data.scanned,
    counts: data.counts,
    countsInPlainWords: Object.fromEntries(Object.entries(data.counts || {}).map(([k, n]) => [LABEL[k] || k, n])),
    scope: sc.mode === 'project' ? 'project' : 'all_accessible_projects',
    projectKey: projectKey || null,
    scopeInPlainWords: scopeText(sc),
    scan: { ...(data.scan || {}), outOfScopeDropped: ((data.scan && data.scan.outOfScopeDropped) || 0) + dropped },
    moreInTheApp: Math.max(0, ideas.length - 15),
    checkedAt: new Date().toISOString(),
    checkedLive: true, // the agent always reads Jira now; only the page keeps a 30-minute copy
    distinctIdeasToRevisit: ideas.length,
    eligibility: 'Only Blocker may be gone and Worth checking qualify; Still applies and No reason written never do; each idea once, copies folded; ideas marked Reopened or Turned down again in Activity are left out. Zero candidates is a valid answer.',
    alreadyMarked,
    timeZone: data.timeZone || 'UTC',
    order: REVISIT_ORDER,
    note: 'Rule-based, not a guess. blocker-may-be-gone means a blocker named in the reason or linked to the item is now done: quote whatChanged and name evidenceItem. worth-checking means a date passed or someone said it changed, which is a hint, not proof. Quote originalReason as written; never invent a reason, person, date or change. draftNote is a ready note the user can post on the old item from the Second Look page. copies lists other work items with the same summary: treat them as one idea and mention them as copies. Say how it was closed in the words of howItWasClosed: if it says closed with a label, do not call it closed as Won\'t Do. Dates are days in the Jira time zone of the user: give them as written. Say verdicts in plain words from verdictInPlainWords (Blocker may be gone, Worth checking, Still applies, No reason written), never the verdict key such as still-applies. Keep the candidates in the order given and say how they are ordered, from order, in one short sentence. evidenceQuality says how strong the evidence is, in words (for example Jira link to a finished fix, or Written comment only): mention it, and never turn it into a score. possibleDuplicates lists other turned-down items whose titles share most words: say they may be the same idea and suggest checking, never say they are the same. alreadyMarked lists ideas the team already marked in Activity: they are not candidates; mention them only as already handled. If candidates is empty, say no idea qualifies right now and why, from eligibility. jiraRecord is Jira\'s own status and resolution: give them as written. Keep four things apart, in this order: what the original decision said (quoted), what the Jira evidence now shows (quoted, with its work item), what the rules conclude (the verdict in plain words), and what is still unknown, such as whether anyone has agreed to revisit it.',
    candidates: pick.map((r) => ({ ...secondLookOut(r), daysSinceBlockerDone: daysSinceDone(r, data.timeZone) })),
  };
};

const REVISIT_ORDER = ORDER_TEXT;

/** Whole days from the blocker being done to today, in the Jira time zone of the user. Null when no blocker date is known. */
function daysSinceDone(r, tz) {
  const ev = r.evidence;
  const done = ev && (ev.kind === 'link' || ev.kind === 'condition') ? (ev.resolvedOn || dayIn(ev.resolved, tz)) : null;
  if (!done) return null;
  const today = dayIn(new Date().toISOString(), tz);
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${done}T00:00:00Z`)) / 86400000);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

/** The agent's list order, which its answer says out loud: the same fixed rules as every other view, no score. */
function revisitOrder(rows) {
  return reopenOrder(rows);
}
exports.revisitOrder = revisitOrder;

const keyFrom = (payload) => String(payload.issueKey || (payload.context && payload.context.jira && payload.context.jira.issueKey) || '').toUpperCase().trim();

/** Who is asking, from the platform's own context only (never from the payload, which a caller can shape). */
// Only the platform's own invocation context counts. Anything inside payload (including payload.context) is
// ignored for identity; with no trusted account id, every write step refuses.
const actor = (payload, context) => (context && context.principal && context.principal.accountId) || (context && context.accountId) || null;

/** Plain refusal or failure for a write, with the current verdict when the rule said no. */
const writeError = (e, key) => ({ error: e && e.status ? friendly(e, key) : e.message, ...(e.code ? { approvalError: e.code } : {}), ...(e.eligibility ? { verdict: e.eligibility.verdict, verdictInPlainWords: e.eligibility.verdictInPlainWords, why: e.eligibility.why } : {}) });

/**
 * Step 1 of every AI write: re-checks the idea now, makes a one-time approval record (15 minutes, this person,
 * this work item, this exact text) and returns exactly what would be written. It changes nothing in Jira.
 */
exports.prepareChangeData = async (payload, context) => {
  const key = keyFrom(payload);
  if (!KEY_RE.test(key)) return { error: 'Give me an issue key like ABC-123.' };
  const kind = /follow/i.test(String(payload.change || '')) ? 'followup' : /note|comment/i.test(String(payload.change || '')) ? 'note' : null;
  if (!kind) return { error: 'Say which change to prepare: note or follow-up-task.' };
  try {
    const accountId = actor(payload, context);
    const out = kind === 'note'
      ? await writes.prepareNote(asUser(), { accountId, issueKey: key, text: clip(payload.text, 3000) })
      : await writes.prepareFollowUp(asUser(), { accountId, issueKey: key, summary: clip(payload.summary, 240) || undefined });
    return { ...out, prepared: true, note: (kind === 'note'
      ? 'Show the user this exact text and ask for a yes. Nothing is approved yet. After the yes, call approve-jira-change with this issueKey and this proposalId; only when that says approved, call post-reconsideration-note with this issueKey, this exact text and this proposalId. If the user changes the text, prepare it again first.'
      : 'Show the user the preview (project, work type, title, link and description) and ask for a yes. Nothing is approved yet. After the yes, call approve-jira-change with this issueKey and this proposalId; only when that says approved, call create-follow-up-task with this issueKey and this proposalId.'),
    ...(out.checkFirst ? { checkFirstNote: 'The evidence is weaker than a Jira link to a finished fix. Show the checkFirst sentence and ask the user whether they checked it in Jira. Pass checkedInJira true to approve-jira-change only if they say they did; otherwise the app refuses.' } : {}) };
  } catch (e) {
    return writeError(e, key);
  }
};

/**
 * Step 2 of every AI write: records the person's approval on the prepared change. Rovo runs it only after the
 * person presses its confirm card. It writes nothing to Jira. On weak evidence it needs checkedInJira.
 */
exports.approveChangeData = async (payload, context) => {
  const key = keyFrom(payload);
  if (!KEY_RE.test(key)) return { error: 'Give me an issue key like ABC-123.' };
  const checked = payload.checkedInJira === true || /^(true|yes)$/i.test(String(payload.checkedInJira || ''));
  try {
    const r = await writes.approve(asUser(), { accountId: actor(payload, context), issueKey: key, proposalId: String(payload.proposalId || ''), checkedInJira: checked, via: 'ai' });
    const rec = r.rec || {};
    return {
      approved: true, issue: key, kind: rec.kind, proposalId: rec.id, alreadyDone: !!r.alreadyDone, checkedInJira: !!rec.checkFirstAckAt,
      ...(rec.kind === 'note' ? {} : { title: rec.summary }),
      note: r.alreadyDone ? 'This change was already made. Do not call the write action again.'
        : rec.kind === 'note' ? `Approved. Now call post-reconsideration-note with issueKey ${key}, this proposalId and the exact same text.`
          : `Approved. Now call create-follow-up-task with issueKey ${key} and this proposalId.`,
    };
  } catch (e) {
    return writeError(e, key);
  }
};

/** Step 3: posts the reconsideration note, only with an approved proposal for exactly this text. */
exports.postNoteData = async (payload, context) => {
  const key = keyFrom(payload);
  if (!KEY_RE.test(key)) return { error: 'Give me an issue key like ABC-123.' };
  const text = clip(payload.text, 3000).trim();
  if (text.length < 10) return { error: 'The note is empty, so nothing was posted. Show the draft note first, then post it.' };
  try {
    const r = await writes.confirmNote(asUser(), { accountId: actor(payload, context), issueKey: key, text, proposalId: String(payload.proposalId || ''), via: 'ai' });
    return { posted: true, issue: key, alreadyPosted: !!r.alreadyPosted, note: r.alreadyPosted ? `This note was already posted on ${key}; it was not posted again.` : `The note is now a comment on ${key}, posted as the user.` };
  } catch (e) {
    return writeError(e, key);
  }
};

/** Step 3: creates the follow-up task, only with an approved proposal. */
exports.followUpData = async (payload, context) => {
  const key = keyFrom(payload);
  if (!KEY_RE.test(key)) return { error: 'Give me an issue key like ABC-123.' };
  try {
    const r = await writes.confirmFollowUp(asUser(), { accountId: actor(payload, context), issueKey: key, proposalId: String(payload.proposalId || ''), via: 'ai' });
    const note = r.created
      ? (r.linked === false ? r.note : `Created ${r.key}, linked to ${key}, with the original reason and what changed in its description.`)
      : (r.note || `A follow-up task already exists: ${r.key}.`);
    return { ...r, note };
  } catch (e) {
    return writeError(e, key);
  }
};

exports.decisionReceiptData = async (payload) => {
  const key = keyFrom(payload);
  if (!KEY_RE.test(key)) return { error: 'Give me an issue key like ABC-123.' };
  const r = await svc.decisionReceiptFor(asUser(), key);
  let second = null;
  if (r.isDeadWork) {
    const issue = await svc.getIssue(asUser(), key).catch(() => null);
    if (issue && issue.fields) {
      const row = (await classifyIssues(asUser(), [issue]))[0];
      second = secondLookOut(row);
      // Every dated fact the verdict rests on, oldest first, ending with today's check.
      if (second && row) second.timeline = timelineLines(row, { checkedOn: dayIn(new Date().toISOString(), row.timeZone) });
    }
  }
  return {
    secondLook: second,
    timeZone: await svc.timeZoneOf(asUser()).catch(() => null),
    issue: r.key, summary: r.summary, isClosedNotDone: r.isDeadWork, howItWasClosed: r.receipt.closedHow,
    // The written reason only, exactly as secondLook.originalReason has it: never a later note that quotes it.
    reasonQuote: second ? (second.originalReason || null) : (r.receipt.reason ? r.receipt.reason.quote : null),
    reasonWrittenBy: r.receipt.decidedBy ? [r.receipt.decidedBy.name, r.receipt.decidedBy.role].filter(Boolean).join(', ') : null,
    reasonAgo: r.ago, reasonWrittenOn: r.receipt.rationale ? r.receipt.rationale.on || null : null, reasonWrittenOnSource: r.receipt.rationale ? r.receipt.rationale.source || null : null, revisitCondition: r.receipt.revisit,
    // (v38) When it was decided: when Jira's resolution was last set, the same date as the page and the panel, and where that date came from.
    decidedOn: r.receipt.decision ? r.receipt.decision.on : null, decidedOnSource: r.receipt.decision ? r.receipt.decision.source : null, decidedOnConfirmed: r.receipt.decision ? r.receipt.decision.confirmed !== false : null,
    ...(r.receipt.rationale ? { reasonBasis: r.receipt.rationale.basis } : { noReasonBecause: (r.receipt.reasonRejected || []).map((x) => x.why) }),
    // (v30) Whether that name and date come from the comment's own text or from Jira's record of the comment.
    ...(second && second.reasonWhoAndWhenFrom ? { reasonWhoAndWhenFrom: second.reasonWhoAndWhenFrom } : {}),
    ...(second && second.reasonWhoAndWhenFrom === 'stated in the comment text' ? { reasonCommentPostedInJiraBy: second.reasonCommentPostedInJiraBy || null, reasonCommentPostedInJiraOn: second.reasonCommentPostedInJiraOn || null } : {}),
    closedInJiraBy: r.receipt.closedInJira ? r.receipt.closedInJira.by : null,
    closedInJiraOn: (r.receipt.closedInJira && r.receipt.closedInJira.on) || null,
    recheck: recheckOut(r.recheck),
    note: 'Use secondLook first: its verdict is the same four-state check the Second Look page shows. If reasonQuote is null, no reason was recorded; never invent one. reasonWrittenBy is the person the written reason names, or who wrote it: call them the person who wrote the reason, not the decision-maker, unless the reason itself says they decided. If secondLook.reasonWhoAndWhenFrom is "stated in the comment text", say the comment names that person and date; do not present them as Jira\'s record. closedInJiraBy is who closed the work item. Only say the blocker may be gone if secondLook.verdict is blocker-may-be-gone, and quote whatChanged. Say how it was closed in the words of howItWasClosed: if it says closed with a label, do not call it closed as Won\'t Do. Dates are days in the Jira time zone of the user: give them as written. Say verdicts in plain words (Blocker may be gone, Worth checking, Still applies, No reason written), not as the raw verdict key. jiraRecord is Jira\'s own status and resolution: give them as written. Keep four things apart, in this order: what the original decision said (quoted), what the Jira evidence now shows (quoted, with its work item), what the rules conclude (the verdict in plain words), and what is still unknown, such as whether anyone has agreed to revisit it.',
  };
};

/** A Jira refusal or failure, said in plain words: a tool never ends in a raw error. */
function friendly(e, key) {
  const s = e && e.status;
  const what = key || 'that work item';
  if (s === 404) return `I couldn't find ${what}, or you don't have permission to see it.`;
  if (s === 401 || s === 403) return `Jira says you don't have permission to read ${what}.`;
  if (s === 429) return 'Jira is busy right now. Please try again in a minute.';
  return 'Jira did not answer just now. Please try again in a minute.';
}
const guard = (fn, keyOf) => async (payload, context) => {
  try {
    return await fn(payload || {}, context);
  } catch (e) {
    return { error: friendly(e, keyOf ? keyOf(payload || {}) : null) };
  }
};
const keyOrNull = (p) => { const k = keyFrom(p); return KEY_RE.test(k) ? k : null; };
exports.findPriorArtData = guard(exports.findPriorArtData);
exports.revisitData = guard(exports.revisitData);
exports.decisionReceiptData = guard(exports.decisionReceiptData, keyOrNull);
exports.postNoteData = guard(exports.postNoteData, keyOrNull);
exports.followUpData = guard(exports.followUpData, keyOrNull);
exports.prepareChangeData = guard(exports.prepareChangeData, keyOrNull);
exports.approveChangeData = guard(exports.approveChangeData, keyOrNull);

/* Every tool, as Rovo and MCP clients call it: a readable answer first, then the same fields as JSON. */
exports.postNoteAction = async (payload, context) => {
  const d = await exports.postNoteData(payload, context);
  return present.reply(present.postNoteText(d), d);
};
exports.followUpAction = async (payload, context) => {
  const d = await exports.followUpData(payload, context);
  return present.reply(present.followUpText(d), d);
};
exports.approveChangeAction = async (payload, context) => {
  const d = await exports.approveChangeData(payload, context);
  return present.reply(present.approveText(d), d);
};
exports.prepareChangeAction = async (payload, context) => {
  const d = await exports.prepareChangeData(payload, context);
  return present.reply(present.prepareText(d), d);
};
exports.findPriorArtAction = async (payload) => {
  const d = await exports.findPriorArtData(payload);
  return present.reply(present.findText(d, clip((payload && (payload.idea || payload.summary)) || '', 200)), d);
};
exports.revisitAction = async (payload) => {
  const d = await exports.revisitData(payload);
  return present.reply(present.revisitText(d), d);
};
exports.decisionReceiptAction = async (payload) => {
  const d = await exports.decisionReceiptData(payload);
  return present.reply(present.receiptText(d), d);
};

// The Rovo and MCP actions run under the admin's turned-down rules too.
for (const name of ['postNoteAction', 'followUpAction', 'prepareChangeAction', 'approveChangeAction', 'findPriorArtAction', 'revisitAction', 'decisionReceiptAction']) {
  const fn = withRules(exports[name]);
  // (v31) Rules that can't be read stop the tool with a plain answer; built-in rules are never used instead.
  exports[name] = async (payload, context) => {
    try {
      return await fn(payload, context);
    } catch (e) {
      if (e && e.code === 'rules-unavailable') return present.reply(e.message, { error: e.message, code: e.code });
      throw e;
    }
  };
}
exports.lookupKey = lookupKey;
