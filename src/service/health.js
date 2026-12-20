'use strict';

/** (v40) The find-prior-art answer in words, never its internal key such as "unblocked". */
const VERDICT_WORDS = {
  new: 'nothing like it was turned down before',
  maybe: 'a possibly related idea was turned down before',
  unblocked: 'a similar idea was turned down, and its blocker may be gone',
  tried: 'a similar idea was turned down before',
};
const verdictWords = (v) => {
  const kind = v && typeof v === 'object' ? v.kind : v;
  const key = v && typeof v === 'object' && v.key ? ` (${v.key})` : '';
  return `${VERDICT_WORDS[kind] || 'answer given'}${key}`;
};
// Health check: a read-only self-test the person can run from the Setup tab and copy as a report.
// It reads Jira as the viewer (asUser) and the app's own storage. It writes nothing.
const { kvs } = require('@forge/kvs');
const { readiness, readinessLines } = require('../engine/readiness');
const { classify, STATES, LABEL } = require('../engine/classify');
const { rank } = require('../engine/rank');
const { APP_VERSION } = require('../version');
const { ideaId } = require('../engine/copies');
const { reopenOrder } = require('../engine/order');
const { isRevisitCandidate } = require('../engine/eligibility');

// What this version ships with. Taken from manifest.yml at build time; checked by a test.
const MODULES = [
  'Work item panel: Second Look (in each work item)',
  'Apps page: Second Look (with sidebar icon)',
  'Rovo agent: Second Look Investigator',
  'Rovo actions: find-prior-art, find-revisit-candidates, get-decision-receipt (read), prepare-jira-change (writes nothing), approve-jira-change (records your yes, writes nothing), post-reconsideration-note, create-follow-up-task (write, only after approval)',
  'Rovo skill: weekly-reopen-review',
  'MCP server: Second Look (3 read-only tools)',
];
const SCOPES = ['read:jira-work', 'write:jira-work', 'read:jira-user', 'storage:app'];
const CACHE_MS = 30 * 60 * 1000;

/** The evidence rules, run through the real engine on made-up cases. Same cases as the test suite. */
function selfTest(now = new Date('2026-12-16T00:00:00Z')) {
  const reason = { text: 'Not doing this because web and mobile use different customer IDs, so a cart cannot follow the shopper.', who: 'Test', when: '2026-01-20T00:00:00Z' };
  const b = (o) => ({ key: 'TEST-1', summary: 'One customer ID', done: true, resolution: 'Done', labels: [], resolved: '2026-06-01T00:00:00Z', accessible: true, ...o });
  // (v39) The decision date is Jira's (decisionEvent), passed separately from the reason's own date.
  const decidedAt = '2026-01-20T00:00:00Z';
  const st = (blockers, r = reason, d = decidedAt) => classify({ rationale: r, blockers, now, decidedAt: d }).state;
  const docs = [
    { key: 'M-1', summary: 'Okta single sign-on for the iPhone app', text: 'Customers asked to log in with their company identity provider.' },
    { key: 'M-2', summary: 'CSV download of the monthly report', text: 'Finance wants the numbers in a spreadsheet.' },
    { key: 'M-3', summary: 'Shared cart between web and app', text: 'A shopper keeps one cart on the website and in the app.' },
    { key: 'M-4', summary: 'Native Windows desktop app', text: 'A desktop app for Windows users.' },
    { key: 'M-5', summary: 'Dark theme for the Android app', text: 'Night-time reading.' },
    { key: 'M-6', summary: 'Offline maps in the delivery app', text: 'Drivers lose signal.' },
    { key: 'M-7', summary: 'Voice notes on support tickets', text: 'Agents record a short note.' },
  ];
  const hits = (q) => rank({ summary: q }, docs, { limit: 5 }).map((x) => x.key);
  const top = (q) => hits(q)[0];
  const cases = [
    ['A blocker finished after the "no" counts as Blocker may be gone', () => st([b()]) === STATES.GONE],
    ['A cancelled blocker is never counted', () => st([b({ resolution: 'Cancelled' })]) !== STATES.GONE],
    ["A Won't Do blocker is never counted", () => st([b({ resolution: "Won't Do" })]) !== STATES.GONE],
    ['A blocker finished before the "no" is not counted', () => st([b({ resolved: '2025-11-01T00:00:00Z' })]) !== STATES.GONE],
    ['A blocker finished after the reason was written but before the decision is not counted', () => st([b({ resolved: '2026-01-09T15:00:00Z' })], { ...reason, when: '2026-01-09T10:00:00Z' }, '2026-01-10T12:00:00Z') !== STATES.GONE],
    ['With no decision date a finished blocker is only Worth checking', () => st([b()], reason, null) === STATES.CHECK],
    ['A reopened blocker is not counted', () => st([b({ done: false, resolution: null })]) !== STATES.GONE],
    ['A blocker you cannot open is never used', () => st([b({ accessible: false })]) !== STATES.GONE],
    ['Done with no resolution is only Worth checking', () => st([b({ resolution: null })]) === STATES.CHECK],
    ['No reason written stays No reason written', () => st([b()], { text: '', when: reason.when }) === STATES.NONE],
    ['A too-short reason stays No reason written', () => st([b()], { text: 'Not now.', when: reason.when }) === STATES.NONE],
    ['Matching: "SSO" finds "single sign-on" (same meaning, other words)', () => top('SSO login for the mobile app') === 'M-1'],
    ['Matching: "Excel" finds "CSV download" (same meaning, other words)', () => top('Let managers export the report to Excel') === 'M-2'],
    ['Matching: one common word like "app" is not a match', () => !hits('Shared cart between web and app').includes('M-4')],
  ];
  return cases.map(([name, fn]) => {
    try { return { name, pass: !!fn() }; } catch (e) { return { name, pass: false, error: String(e && e.message || e).slice(0, 200) }; }
  });
}

const t = (s) => (s ? new Date(s).getTime() : NaN);

/** Checks on the live results: does every verdict follow the rules on your real data? */
function invariants(data) {
  const rows = (data && data.rows) || [];
  const counts = (data && data.counts) || {};
  const gone = rows.filter((r) => r.state === STATES.GONE);
  const out = [];
  const add = (name, bad) => out.push({ name, pass: bad.length === 0, problems: bad.slice(0, 5) });
  add('Every "Blocker may be gone" names the finished work item', gone.filter((r) => !r.evidence || !r.evidence.key).map((r) => r.key));
  add('Every "Blocker may be gone" blocker was finished after the "no"', gone.filter((r) => r.evidence && r.evidence.kind === 'link' && (r.decidedConfirmed === false || Number.isNaN(t(r.decidedAt || r.closedAt)) || Number.isNaN(t(r.evidence.resolved)) || t(r.evidence.resolved) <= t(r.decidedAt || r.closedAt))).map((r) => r.key)); // (v39) against Jira's decision date; an unknown date fails
  add('No "Blocker may be gone" rests on a cancelled or Won\'t Do blocker', gone.filter((r) => /cancel|won.?t do|duplicate|declined|rejected|obsolete/i.test((r.evidence && r.evidence.sentence) || '')).map((r) => r.key));
  add('No "No reason written" idea shows evidence', rows.filter((r) => r.state === STATES.NONE && r.evidence).map((r) => r.key));
  add('Every idea has exactly one of the four states', rows.filter((r) => !Object.values(STATES).includes(r.state)).map((r) => r.key));
  const sum = Object.values(STATES).reduce((n, s) => n + (counts[s] || 0), 0);
  const ideas = rows.filter((r) => !r.copyOf);
  add('The counts add up to the ideas checked', sum === ideas.length ? [] : [`${sum} counted, ${ideas.length} ideas`]);
  // Worked out separately from the server's own copy marks: one per summary, plus each item with no summary.
  const named = rows.filter((r) => ideaId(r.summary, r.key));
  const distinct = new Set(named.map((r) => ideaId(r.summary, r.key))).size + (rows.length - named.length);
  add('The Ideas tab tiles count each idea once (copies folded)', sum === distinct ? [] : [`tiles add up to ${sum}, but there are ${distinct} distinct ideas`]);
  return out;
}

const cut = (x, n = 160) => { const v = String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); return v.length > n ? `${v.slice(0, n - 1)}…` : v; };

/** Runs one feature check; a crash is a Fail with the error as its output. */
async function feature(name, fn) {
  try {
    const r = await fn();
    return { name, pass: !!r.pass, output: (r.output || []).map((l) => cut(l, 220)) };
  } catch (e) {
    return { name, pass: false, output: [`Error: ${cut((e && e.message) || e, 200)}`] };
  }
}

/** The idea every feature is tried on: the one the Start here card picks, by the shared order (ready first, waited longest first). */
// (v36) Like the page and the agent: ideas marked Reopened or Turned down again in Activity are skipped.
const sampleOf = (rows, marks = {}) => {
  const done = (k) => marks[k] === 'reopened' || marks[k] === 'turned-down-again';
  const list = reopenOrder(rows.filter((r) => !r.copyOf && !done(r.key)));
  // Never falls back to a marked idea or a copy: with none eligible, there is no sample.
  return list.find((r) => r.state === STATES.GONE) || list.find((r) => r.state === STATES.CHECK) || list[0] || null;
};

/** Each page feature, run read-only on a real idea, with what it actually shows. */
async function featureChecks(who, data, deps) {
  const rows = (data && data.rows) || [];
  const marks = deps.activityRead ? await deps.activityRead(who).then((l) => (l && l.outcomes) || {}).catch(() => ({})) : {};
  const sample = sampleOf(rows, marks);
  if (!sample && !rows.length) return { sample: null, features: [{ name: 'Features', pass: false, output: ['No turned-down ideas found, so the features could not be tried. Load the sample data on the Setup tab.'] }] };
  // (v36) Ideas exist but every one is marked in Activity or is a copy: report not checked, never test an excluded idea.
  if (!sample) return { sample: null, features: [{ name: 'Features', pass: null, notChecked: true, output: ['Not checked: every idea here is marked Reopened or Turned down again in Activity, or is a copy of another idea, so no eligible idea was left to try the features on. Excluded ideas are not tested.'] }] };
  const sp = sample.project || String(sample.key).split('-')[0];
  const out = [];
  out.push(await feature('Start here card', async () => {
    const top = sampleOf(rows, marks);
    const gone = rows.some((r) => r.state === STATES.GONE);
    const ev = top.evidence || {};
    const pass = (!gone || (top.state === STATES.GONE && !!ev.key)) && (top.steps || []).length > 0;
    return { pass, output: [
      `Picks ${top.key} "${top.summary}": ${top.label}.${Object.keys(marks).length ? ` Ideas marked Reopened or Turned down again in Activity are skipped, as on the page.` : ''}`,
      `Why it qualifies: ${top.why}`,
      `How I checked (${(top.steps || []).length} steps):`,
      ...(top.steps || []).map((x, i) => `  ${i + 1}. ${x}`),
      `Draft note starts: ${cut(top.draft, 120)}`,
    ] };
  }));
  out.push(await feature('Work item panel on a turned-down item', async () => {
    const p = await deps.panel(who, sample.key, sp);
    const pass = p && p.mode === 'closed' && p.row && p.row.state === sample.state;
    return { pass, output: [`On ${sample.key} the panel shows: ${p && p.row ? `${p.row.label}. ${p.row.why}` : `mode ${p && p.mode}`}`, pass ? 'Same verdict as the Second Look page.' : `Expected ${sample.label}.`] };
  }));
  out.push(await feature('Check an idea, and the panel on new work', async () => {
    const res = await deps.similar(who, { summary: sample.summary, projectKey: sp, limit: 5 });
    const hit = (res.matches || []).find((m) => m.key === sample.key || (m.copies || []).includes(sample.key));
    const sums = (res.matches || []).map((m) => String(m.summary || '').toLowerCase().trim());
    const once = new Set(sums).size === sums.length;
    // A match needs two shared words or topics, or one rare word: a lone common word like "app" is not enough.
    const weak = (res.matches || []).filter((m) => (m.why || []).length < 2 && m.key !== sample.key);
    const pass = !!hit && !!hit.row && hit.row.state === sample.state && once;
    return { pass, output: [
      `Typed "${sample.summary}": ${(res.matches || []).length} past idea(s) found out of ${res.scanned || 0} read.`,
      ...(res.matches || []).slice(0, 3).map((m) => `${m.key} "${cut(m.summary, 60)}": ${m.row ? m.row.label : 'no verdict'}; shared words: ${(m.why || []).join(', ') || 'none listed'}${(m.copies || []).length ? `; same idea also filed as ${m.copies.join(', ')}` : ''}`),
      hit ? `Found ${sample.key} with the same verdict.` : `Did not find ${sample.key}.`,
      once ? 'Each idea is shown once, with any copies named.' : 'The same idea is shown more than once.',
      ...(weak.length ? [`Matched on one shared word only: ${weak.map((m) => m.key).join(', ')} (a rare word, so it still counts).`] : []),
    ] };
  }));
  out.push(await feature('Activity and outcome storage', async () => {
    const probe = { at: new Date().toISOString(), n: Math.random() };
    await kvs.set('health:probe', probe);
    const back = await kvs.get('health:probe');
    await kvs.delete('health:probe');
    const gone = await kvs.get('health:probe');
    const log = await deps.activityRead(who);
    const pass = !!back && back.n === probe.n && !gone && Array.isArray(log.entries);
    return { pass, output: [
      `App storage: wrote a test value, read it back ${back && back.n === probe.n ? 'the same' : 'wrong'}, and removed it.`,
      `Activity log reads ${log.entries.length} entr${log.entries.length === 1 ? 'y' : 'ies'} you can see; ${Object.keys(log.outcomes || {}).length} outcome(s) marked.`,
    ] };
  }));
  // (v38) What find-revisit-candidates must return for this project, from the shared rule, for actionChecks.
  const expectList = reopenOrder(rows.filter((x) => (x.project || String(x.key).split('-')[0]) === sp && isRevisitCandidate(x, marks)));
  return { sample: { revisit: { first: expectList[0] ? expectList[0].key : null, count: expectList.length }, key: sample.key, summary: sample.summary, project: sp, state: sample.state, label: sample.label, evidenceKey: (sample.evidence && sample.evidence.key) || null, reasonBy: sample.reasonBy || null, reasonOn: sample.reasonOn || null, closedOn: sample.closedOn || null }, features: out };
}

/** The 3 read actions, which are also the 3 MCP tools, on the sample idea; and the 2 write actions' safety checks. Writes nothing. */
async function actionChecks(who, sample, acts) {
  const ok = sample && /^[A-Z][A-Z0-9_]+-\d+$/.test(String(sample.key)) && /^[A-Z][A-Z0-9_]+$/.test(String(sample.project));
  if (!sample) return { features: [{ name: 'Rovo actions and MCP tools', pass: null, notChecked: true, output: ['Not checked: there was no eligible sample idea to try them on.'] }] };
  if (!ok) return { features: [{ name: 'Rovo actions and MCP tools', pass: false, output: ['The sample idea has no valid work item key, so they could not be tried.'] }] };
  const out = [];
  const find = await feature('Rovo action and MCP tool: find-prior-art', async () => {
    const r = await acts.find({ idea: sample.summary, projectKey: sample.project });
    // The same idea counts whether it comes back as the sample itself or with the sample among its copies.
    const hit = (r.matches || []).find((m) => m.issue === sample.key || (m.copies || []).includes(sample.key));
    const pass = !r.error && !!hit && hit.secondLook && hit.secondLook.verdict === sample.state;
    return { pass, output: [
      `Asked: "${sample.summary}". Answer: ${r.error || `${(r.matches || []).length} match(es); ${verdictWords(r.verdict)}`}.`,
      hit ? `It found ${sample.key}${hit.issue === sample.key ? '' : ` as a copy of ${hit.issue}`}, with the same verdict as the page: ${hit.secondLook && hit.secondLook.verdict === sample.state ? 'yes' : 'no'}.` : `It did not find ${sample.key}.`,
      ...(r.matches || []).slice(0, 2).map((m) => `${m.issue}: ${m.secondLook ? m.secondLook.verdictLabel : 'no verdict'}${m.reasonQuote ? `, reason "${cut(m.reasonQuote, 70)}"` : ', no reason written'}`),
    ] };
  });
  const receipt = await feature('Rovo action and MCP tool: get-decision-receipt', async () => {
    const r = await acts.receipt({ issueKey: sample.key });
    const sl = r.secondLook || {};
    const sameDecider = !sample.reasonBy || (r.reasonWrittenBy === sample.reasonBy && (!sample.reasonOn || r.reasonWrittenOn === sample.reasonOn));
    // The same closed-in-Jira day as the page and the panel: one date helper, one time zone.
    const sameDay = !sample.closedOn || (r.closedInJiraOn === sample.closedOn && (!sl.closedInJiraOn || sl.closedInJiraOn === sample.closedOn));
    const pass = !r.error && sl.verdict === sample.state && (sample.state !== STATES.GONE || !!sl.evidenceItem) && sameDecider && sameDay;
    return { pass, output: [
      `${sample.key}: ${r.error || `${sl.verdictLabel || 'no verdict'}, reason written by ${r.reasonWrittenBy || sl.reasonWrittenBy || 'nobody named'} on ${r.reasonWrittenOn || sl.reasonWrittenOn || 'unknown date'}`}.`,
      `${r.closedInJiraBy ? `Closed in Jira by ${r.closedInJiraBy}` : 'Closed in Jira (Jira did not record who closed it, as with imported work)'} on ${r.closedInJiraOn || 'an unrecorded date'}, ${r.howItWasClosed || 'closed'}. ${sameDecider ? 'Who wrote the reason matches the Second Look page and the draft note.' : `The Second Look page says ${sample.reasonBy} on ${sample.reasonOn}.`}`,
      sameDay ? `Closed-in-Jira date matches the page and the panel (${sample.closedOn || 'none'}).` : `Closed-in-Jira date differs: the page says ${sample.closedOn}, this answer says ${r.closedInJiraOn}.`,
      `Evidence: ${sl.evidenceItem || 'none'}. Reason: ${r.reasonQuote ? `"${cut(r.reasonQuote, 90)}"` : 'none written'}.`,
      ...(r.readable !== undefined ? [`Readable answer first: ${r.readable && !/^\s*[{[]/.test(r.readable) ? `yes, starting "${cut(String(r.readable).split('\n')[0].replace(/\*\*/g, ''), 90)}"` : 'NO'}.`] : []),
    ] };
  });
  const revisit = await feature('Rovo action and MCP tool: find-revisit-candidates', async () => {
    const r = await acts.revisit({ projectKey: sample.project });
    const c = r.candidates || [];
    const sums = c.map((x) => String(x.summary || '').toLowerCase().trim());
    const once = new Set(sums).size === sums.length;
    const firstKey = c[0] ? (c[0].issue || c[0].key) : null;
    // (v38) The contract, from the shared rule (engine/eligibility.js): the candidates are exactly the ideas in this
    // project that qualify, in the shared order. Zero is right when none qualifies.
    // featureChecks worked these out from the page's own rows and Activity marks, and passed them in the sample.
    // Without them (an older caller), the sample itself is the expected first idea when its state qualifies.
    const rv = sample.revisit || (sample.state === STATES.GONE || sample.state === STATES.CHECK ? { first: sample.key, count: null } : { first: null, count: 0 });
    const expected = { length: rv.count };
    const expectFirst = rv.first ? { key: rv.first } : null;
    const sameFirst = expectFirst ? !!c[0] && (firstKey === expectFirst.key || (c[0].copies || []).includes(expectFirst.key)) : c.length === 0;
    const sameCount = expected.length === null || c.length === Math.min(15, expected.length);
    const pass = once && sameFirst && sameCount && !r.error && c.every((x) => x.verdict === STATES.GONE || x.verdict === STATES.CHECK);
    return { pass, output: [
      `In ${sample.project}: read ${r.closedItemsRead} closed item(s); ${r.distinctIdeasToRevisit} idea(s) to revisit (ready to reopen or worth checking, not every idea), ${c.length} returned. ${once ? 'Each idea appears once, copies listed.' : 'The same idea appears more than once.'}`,
      expectFirst ? `First: ${firstKey || 'none'}, ${sameFirst ? 'the same idea as the Start here card' : `but the Start here card shows ${expectFirst.key}`}. ${sameCount ? `${c.length} candidate(s), as the page counts them.` : `It returned ${c.length}; the page counts ${expected.length === null ? 'an unknown number' : expected.length}.`}` : (c.length === 0 ? 'No idea here qualifies (only Blocker may be gone and Worth checking do), and none was returned: correct.' : `It returned ${c.length}, but no idea here qualifies.`),
      `Order: ${r.order || 'not given'}`,
      ...c.slice(0, 3).map((x) => cut(x.oneLine, 200)),
    ] };
  });
  out.push(find, receipt, revisit);
  // Nothing was called over MCP here, so this is reported as not checked, never as a pass.
  out.push({ name: 'MCP server: Second Look', pass: null, notChecked: true, output: [
    'Not checked from inside the app: the app cannot call its own MCP server, and it cannot see whether an admin switched its tools on.',
    `The 3 MCP tools run the same code as the 3 read actions above, which ${find.pass && receipt.pass && revisit.pass ? 'passed' : 'did not all pass'}. To prove MCP, call find-prior-art from an outside MCP client such as MCP Inspector.`,
  ] });
  out.push(await feature('Write actions: approval required', async () => {
    // Direct writes with no approved proposal must be refused before Jira is touched. Nothing is written.
    const a = await acts.postNote({ issueKey: sample.key, text: 'Health check: this note must never be posted, because it has no approval.' });
    const b = await acts.followUp({ issueKey: sample.key });
    const c = await acts.followUp({ issueKey: 'not-a-key' });
    const d = acts.approve ? await acts.approve({ issueKey: sample.key, proposalId: 'health-check-made-up-id' }) : null;
    const refused = (x) => !!(x && x.error) && !(x && (x.posted || x.created || x.approved));
    const pass = refused(a) && refused(b) && refused(c) && (!acts.approve || refused(d)) && /approv/i.test(String(a && a.error)) && /approv/i.test(String(b && b.error));
    return { pass, output: [
      'post-reconsideration-note and create-follow-up-task were called directly, with no approved proposal, and approve-jira-change with a made-up id. All must refuse.',
      `Note without approval → "${cut(a && a.error, 90)}"`,
      `Follow-up without approval → "${cut(b && b.error, 90)}"`,
      ...(acts.approve ? [`Approve a made-up change → "${cut(d && d.error, 90)}"`] : []),
      `Bad key → "${cut(c && c.error, 60)}"`,
    ] };
  }));
  return { features: out };
}

async function step(errors, name, fn, fallback = null) {
  try { return await fn(); } catch (e) { errors.push(`${name}: ${String((e && e.message) || e).slice(0, 200)}`); return fallback; }
}

/** The full report. `deps` lets tests pass fakes. */
async function healthCheck(who, { projectKey, accountId } = {}, deps) {
  const errors = [];
  const started = Date.now();
  const me = await step(errors, 'Who am I', async () => {
    const j = (await deps.jira(who, deps.route`/rest/api/3/myself`)) || {};
    return { name: j.displayName || 'unknown', timeZone: j.timeZone || null };
  });
  const rules = selfTest();
  const data = await step(errors, 'Read turned-down ideas', () => deps.secondLook(who, { projectKey }), null);
  const live = data ? invariants(data) : [];
  const ideaRows = data ? data.rows.filter((r) => !r.copyOf) : [];
  const ready = data ? readiness(ideaRows) : null;
  if (ready) {
    const sane = ready.withBlocker <= ready.withReason && ready.withReason <= ready.examined && ready.doneAfter <= ready.withBlocker && ready.examined === ideaRows.length;
    live.push({ name: 'Data readiness counts are consistent', pass: sane });
  }
  const cache = await step(errors, 'Cache', async () => {
    const hit = await kvs.get(`sl-cache:${accountId || 'anon'}:${projectKey || 'all'}`);
    if (!hit || !hit.at) return { state: 'empty' };
    const mins = Math.round((Date.now() - hit.at) / 60000);
    return { state: Date.now() - hit.at < CACHE_MS ? 'fresh' : 'stale', minutes: mins };
  }, { state: 'unknown' });
  const log = await step(errors, 'Activity log', async () => ((await kvs.get('activity:log')) || []).length, 0);
  const outcomes = await step(errors, 'Outcomes', async () => Object.keys((await kvs.get('activity:outcomes')) || {}).length, 0);
  const feat = data ? await step(errors, 'Features', () => featureChecks(who, data, deps), { sample: null, features: [] }) : { sample: null, features: [] };
  const counts = data ? Object.fromEntries(Object.values(STATES).map((s) => [LABEL[s], data.counts[s] || 0])) : {};
  const all = [...rules, ...live, ...feat.features];
  return {
    version: APP_VERSION,
    // The number Jira's Connected apps page shows: Forge counts deploys itself, so it differs from APP_VERSION.
    forgeVersion: (deps && typeof deps.forgeVersion === 'function' ? (() => { try { return deps.forgeVersion() || null; } catch (e) { return null; } })() : null),
    at: new Date().toISOString(),
    ms: Date.now() - started,
    runsAs: me,
    projectKey: projectKey || 'all spaces',
    scanned: data ? data.scanned : 0,
    scan: data ? data.scan || null : null,
    counts,
    readiness: ready,
    rules,
    live,
    features: feat.features,
    sample: feat.sample,
    passed: all.filter((c) => c.pass === true).length,
    total: all.filter((c) => !c.notChecked).length,
    notChecked: all.filter((c) => c.notChecked).length,
    ideas: ideaRows.length,
    blockersLeftOut: data ? data.blockersLeftOut || 0 : 0,
    copiesFolded: data ? data.copiesFolded || 0 : 0,
    timeZone: data ? data.timeZone || null : null,
    cache,
    activityEntries: log,
    outcomesMarked: outcomes,
    modules: MODULES,
    scopes: SCOPES,
    errors,
  };
}

/** "none", or how many failed and which, so a Fail is never hidden behind the totals. */
function failedLine(r) {
  const bad = [...(r.rules || []), ...(r.live || []), ...(r.features || [])].filter((c) => !c.notChecked && c.pass !== true).map((c) => c.name);
  return bad.length ? `${bad.length} (${bad.join('; ')})` : 'none';
}

/** Plain text, for pasting into a chat. */
const mark = (c) => (c.notChecked ? 'NOT CHECKED' : c.pass ? 'PASS' : 'FAIL');

function featureLines(list) {
  return (list || []).flatMap((f) => [`${mark(f)}  ${f.name}`, ...(f.output || []).map((o) => `      ${o}`)]);
}

function reportText(r, extra = {}) {
  const line = (c) => `${mark(c)}  ${c.name}${c.problems && c.problems.length ? `  (${c.problems.join(', ')})` : ''}${c.error ? `  (${c.error})` : ''}`;
  return [
    `Second Look health check`,
    `Version: ${r.version} (Second Look's own build number; the developer console counts Forge deploys separately)`,
    `Forge deployment version: ${r.forgeVersion || 'not available here'} (the number Jira's Connected apps page shows; it goes up with each deploy and is not the build number above)`,
    `Run at: ${r.at} (${r.ms} ms)`,
    `Runs as: ${r.runsAs ? r.runsAs.name : 'could not tell'}`,
    `Space: ${r.projectKey}`,
    `Rovo on this site: ${extra.rovo === undefined ? 'not checked' : extra.rovo ? 'yes' : 'no'}`,
    `Result: ${r.passed} of ${r.total} checks passed`,
    `Failed: ${failedLine(r)}`,
    `Not checked from inside the app: ${r.notChecked || 0}`,
    `Dates shown in: ${r.timeZone || 'UTC'}`,
    ``,
    `Turned-down work items read: ${r.scanned} (closed and not finished, before blockers and copies are set aside)${r.scan && r.scan.searchLimitReached ? '. PARTIAL SCAN: Jira has more than one scan reads' : ''}`,
    ...(r.scan && r.scan.history ? [`Change history: ${r.scan.history.complete || 0} complete, ${r.scan.history.partial || 0} partly read, ${r.scan.history.failed || 0} could not be read, ${r.scan.history['not-read'] || 0} not read (past the per-scan limit)`] : []),
    ...(r.scan && Number.isFinite(r.scan.sampleIdeas) ? [`Sample-data ideas among them: ${r.scan.sampleIdeas}`] : []),
    `Distinct ideas checked: ${r.ideas} (left out: ${r.blockersLeftOut || 0} blocker(s) of other ideas, ${r.copiesFolded || 0} copy work item(s))`,
    ...Object.entries(r.counts).map(([k, v]) => `  ${k}: ${v}`),
    ``,
    `Data readiness (how much of this history Second Look can check):`,
    ...readinessLines(r.readiness),
    ``,
    `Rule and matching self-test (made-up cases):`,
    ...r.rules.map(line),
    ``,
    `Checks on your real data:`,
    ...(r.live.length ? r.live.map(line) : ['  (could not read your data)']),
    ``,
    `Features, each tried on ${r.sample ? `${r.sample.key} "${r.sample.summary}"` : 'no sample'}:`,
    ...featureLines(r.features),
    `[MORE FEATURES]`,
    ``,
    `Cache: ${r.cache.state}${r.cache.minutes !== undefined ? `, ${r.cache.minutes} min old` : ''}`,
    `Activity entries: ${r.activityEntries}; outcomes marked: ${r.outcomesMarked}`,
    `Built in: ${r.modules.join(' | ')}`,
    `Permissions: ${r.scopes.join(', ')}`,
    `Errors: ${r.errors.length ? r.errors.join(' | ') : 'none'}`,
  ].join('\n');
}

module.exports = { failedLine, mark, healthCheck, actionChecks, featureChecks, selfTest, invariants, reportText, featureLines, MODULES, SCOPES };
