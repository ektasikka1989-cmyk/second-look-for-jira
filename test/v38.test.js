'use strict';
// v38: evidence integrity across any Jira project (SL-01 to SL-12). SECOPS-11 is a regression fixture read from the live
// site; every other case is synthetic and uses made-up project keys, so nothing here is tied to one project.
const path = require('path');
const Module = require('module');
const { esbuild } = require('./esbuild');
if (!esbuild) require('./esbuild').skip('v38.test.js');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  if (req === '@forge/react') return require('./ui/forge-react-mock');
  if (req === '@forge/bridge') return require('./ui/bridge-mock');
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const { secondLook, rationaleOf, commentsOf } = require('../src/service/secondlook');
const svc = require('../src/service/jira');
const { decisionText, decisionEvent, linkRole } = require('../src/engine/evidence');
const { isRevisitCandidate } = require('../src/engine/eligibility');
const { classify } = require('../src/engine/classify');
const { dayIn } = require('../src/engine/dates');
const api = require('@forge/api');
const secops = require('./secops-fixture');

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const build = (name) => {
  const out = path.join(__dirname, `ui/.v38${name}-under-test.js`);
  esbuild.buildSync({ entryPoints: [path.join(__dirname, `../src/frontend/${name}`)], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx', '.js': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
  return require(out);
};
const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const done = { name: 'Done', statusCategory: { key: 'done' } };

(async () => {
  // ---------- SL-01: what may be the reason ----------
  const no = (t) => !decisionText(t).ok;
  const yes = (t) => decisionText(t).ok;
  ok(no(secops.ATTACK), 'SL-01 a MITRE ATT&CK technique table is not a decision');
  ok(no('Incident report: at 02:14 UTC the auth service returned 503 for 11 minutes. Root cause: expired TLS certificate on the gateway. Impact: 4% of logins failed. Security team notified; certificate rotated.\n\nTimeline:\n- 02:14 alerts fired\n- 02:16 on-call paged\n- 02:25 certificate rotated'), 'SL-01 a security incident report is not a decision');
  ok(no('[Splunk] Auth Alert: Failure on component uiAuth, es.rest.error. host=web-04 severity=high count=212 window=30m'), 'SL-01 a monitoring alert is not a decision');
  ok(no('java.lang.IllegalStateException: Timeout waiting for connection\n    at com.acme.pool.Pool.borrow(Pool.java:212)\n    at com.acme.api.Client.call(Client.java:88)'), 'SL-01 a stack trace is not a decision');
  ok(no(Array.from({ length: 20 }, (_, i) => `${i + 1}. The service must support requirement ${i + 1}, which needs a security review and budget approval.`).join('\n')), 'SL-01 a long technical specification is not a decision');
  ok(yes("We decided not to build this because the payment library can't do 3-D Secure 2."), 'SL-01 a normal human rejection comment is a decision');
  ok(yes('Reason: out of scope for the FY26 platform roadmap; revisit when the new gateway ships.'), 'SL-01 an explicitly labelled reason is a decision');
  ok(yes('| Field | Value |\n| --- | --- |\n| Ticket | auto-closed |\nClosing reason: duplicate of an existing alert rule, so no action was taken.'), 'SL-01 an automation comment with a labelled closing reason is a decision, whatever its shape');
  // (v39.2) A constraint written before the decision is the reason, labelled as such (real FOA comments read this way);
  // the same words as a question or as a plan for later are not.
  ok(decisionText('Blocked by PLAT-12 and waiting on the network team.').basis === 'constraint' && no('Are we blocked by PLAT-12 and waiting on the network team?') && no('We will need to check whether PLAT-12 blocks this.'), 'SL-01 a stated constraint counts as the reason, labelled as a constraint; a question or a later check does not');
  ok(no('See PLAT-12 and PLAT-14 for the logs, and https://example.com/runbook for the runbook.'), 'SL-01 unrelated links are not a decision');
  ok(no(secops.NOTICE), 'SL-01 an automatic status notice about another item is not a decision');
  ok(no('') && no('   ') && no('https://example.com/a.png SECOPS-7'), 'SL-01 empty comments and link-only comments are not decisions');
  const mk = (text, created, who = 'Pat Lee') => ({ author: { displayName: who }, created, body: adf(text) });
  const issueOf = (comments) => ({ fields: { comment: { comments } } });
  const many = commentsOf(issueOf([mk('We decided not to do this now because the vendor contract ends in June.', '2025-01-01T10:00:00Z'), mk('Moved the logs to PLAT-9.', '2025-01-02T10:00:00Z'), mk('Actually we declined it for good: no budget this year.', '2025-01-05T10:00:00Z'), mk('Reopening later maybe, who knows.', '2025-02-01T10:00:00Z')]));
  const pick = rationaleOf(many, '2025-01-10T00:00:00Z');
  ok(pick && /declined it for good/.test(pick.text), 'SL-01 with several comments before and after the close, the newest decision before the close is the reason');
  ok(rationaleOf(commentsOf(issueOf([mk(secops.ATTACK, '2023-12-12T17:24:03Z', 'Automation for Jira')])), '2023-12-13T23:39:16Z') === null, 'SL-01 nothing qualifies: no reason, not the nearest long comment');
  ok(rationaleOf([], null) === null, 'SL-01 missing comments give no reason');

  // ---------- SECOPS-11 end to end (page, panel, receipt, agent) ----------
  fake.settings.timeZone = 'America/New_York';
  secops.load(fake);
  const sec = await secondLook(api.asUser(), { projectKey: 'SECOPS' });
  const row = sec.rows.find((r) => r.key === 'SECOPS-11');
  ok(row && row.state === 'inconclusive' && !row.reason && !row.reasonBy, `SECOPS-11: No reason written, and the ATT&CK table is not shown as the reason (${row && row.state})`);
  ok(row && !row.evidence && !(row.steps || []).some((s) => /SECOPS-7/.test(s)), 'SECOPS-11: SECOPS-7 ("is caused by") is not treated as a blocker');
  ok(row && row.links.some((l) => l.key === 'SECOPS-7' && l.kind === 'causal' && l.phrase === 'is caused by' && !l.isBlocker), 'SECOPS-11: the link is kept as evidence with its own words and direction');
  ok(row && row.closedOn === '2023-12-13' && row.decidedFrom === 'changelog', `SECOPS-11: decided on 13 Dec 2023, when Jira's resolution was set (${row && row.closedOn})`);
  const rc = await app.decisionReceiptData({ issueKey: 'SECOPS-11' });
  ok(rc.decidedOn === '2023-12-13' && rc.closedInJiraOn === '2023-12-13' && rc.reasonWrittenOn === null && rc.reasonQuote === null, `SECOPS-11: the receipt (Rovo and MCP) gives the same decision date and no reason (decided ${rc.decidedOn}, reason ${rc.reasonQuote})`);
  ok(rc.secondLook && rc.secondLook.verdict === row.state, 'SECOPS-11: the receipt verdict matches the page');
  ok(Array.isArray(rc.noReasonBecause) && rc.noReasonBecause.some((w) => /document/.test(w)), 'SECOPS-11: the receipt says why no comment counted');
  const panel = await defs.panel({ context: { extension: { issue: { key: 'SECOPS-11' }, project: { key: 'SECOPS' } } } });
  ok(panel.row && panel.row.state === row.state && panel.row.closedOn === row.closedOn && !panel.row.reason, 'SECOPS-11: the work item panel agrees with the page');
  const rv = await app.revisitData({ projectKey: 'SECOPS' });
  ok(Array.isArray(rv.candidates) && rv.candidates.length === 0 && /Zero candidates is a valid answer/.test(rv.eligibility), 'SL-03 SECOPS: zero revisit candidates, and that is a valid answer');
  const hc = await defs.healthCheck({ payload: { projectKey: 'SECOPS' }, context: { accountId: 'u1' } });
  const acts = await defs.healthCheck({ payload: { part: 'actions', sample: hc.sample }, context: { accountId: 'u1' } });
  const revisitCheck = acts.features.find((f) => /find-revisit-candidates/.test(f.name));
  ok(revisitCheck && revisitCheck.pass === true, `SL-03 health: find-revisit-candidates passes when no idea qualifies (${revisitCheck && revisitCheck.output[1]})`);
  const receiptCheck = acts.features.find((f) => /get-decision-receipt/.test(f.name));
  ok(receiptCheck && receiptCheck.pass === true, 'SL-02 health: the receipt check passes, with one decision date');

  // ---------- SL-02: one decision date ----------
  const H = (at, items) => ({ created: at, author: { displayName: 'X', accountType: 'atlassian' }, items });
  const res = (to) => ({ field: 'resolution', toString: to, to: to ? '1' : null });
  const st = (to) => ({ field: 'status', toString: to });
  ok(decisionEvent({ fields: {} }, [H('2025-01-01T10:00:00Z', [st('Containment')]), H('2025-01-03T10:00:00Z', [res("Won't Do")]), H('2025-01-05T10:00:00Z', [st('Archived')])]).at === '2025-01-03T10:00:00Z', 'SL-02 a later status move does not move the decision date');
  const again = decisionEvent({ fields: {} }, [H('2025-01-03T10:00:00Z', [res('Declined')]), H('2025-02-01T10:00:00Z', [res(null)]), H('2025-03-01T10:00:00Z', [res("Won't Do")])]);
  ok(again.at === '2025-03-01T10:00:00Z' && again.resolution === "Won't Do", 'SL-02 reopened and turned down again: the latest decision stands');
  const reopened = decisionEvent({ fields: { resolutiondate: null } }, [H('2025-01-03T10:00:00Z', [res('Declined')]), H('2025-02-01T10:00:00Z', [res(null)])]);
  ok(reopened.source === 'reopened' && reopened.at === null, 'SL-02 reopened and not decided again: no decision date');
  ok(decisionEvent({ fields: { resolutiondate: '2025-04-04T04:00:00Z' } }, null).source === 'resolutiondate', "SL-02 no history read: Jira's resolution date, marked as such");
  const unknown = decisionEvent({ fields: {} }, []);
  ok(unknown.source === 'unknown' && unknown.at === null && /unknown/.test(unknown.note), 'SL-02 no history and no resolution date: unknown, said so');
  ok(decisionEvent({ fields: {} }, [H('2025-01-01T10:00:00Z', [res('Declined')]), H('2025-01-01T09:00:00Z', [res("Won't Do")])]).resolution === 'Declined', 'SL-02 same-day events are ordered by time, not by list order');
  ok(dayIn('2023-12-13T18:39:16.781-0500', 'America/New_York') === '2023-12-13' && dayIn('2023-12-13T18:39:16.781-0500', 'Asia/Kolkata') === '2023-12-14', 'SL-02 one date helper converts to the viewer\'s time zone');

  // ---------- SL-04 / SL-12: what a link means ----------
  const L = (name, inward, outward, side) => linkRole({ type: { name, inward, outward }, [side]: { key: 'OTH-1' } });
  ok(L('Blocks', 'is blocked by', 'blocks', 'inwardIssue').isBlocker, 'SL-04 "is blocked by" (inward) is a blocker');
  ok(!L('Blocks', 'is blocked by', 'blocks', 'outwardIssue').isBlocker, 'SL-04 "blocks" (outward) means this item blocks the other: not a blocker of this one');
  ok(L('Dependency', 'is depended on by', 'depends on', 'outwardIssue').isBlocker && !L('Dependency', 'is depended on by', 'depends on', 'inwardIssue').isBlocker, 'SL-04 "depends on" read from this item\'s side');
  ok(!L('Problem/Incident', 'is caused by', 'causes', 'inwardIssue').isBlocker && L('Problem/Incident', 'is caused by', 'causes', 'inwardIssue').kind === 'causal', 'SL-04 "is caused by" is causal, not a blocker');
  ok(!L('Relates', 'relates to', 'relates to', 'inwardIssue').isBlocker && !L('Duplicate', 'is duplicated by', 'duplicates', 'inwardIssue').isBlocker && !L('Cloners', 'is cloned by', 'clones', 'inwardIssue').isBlocker, 'SL-04 relates, duplicates and clones are never blockers');
  ok(!L('Team Sync', 'syncs with', 'syncs with', 'inwardIssue').isBlocker && L('Team Sync', 'syncs with', 'syncs with', 'inwardIssue').kind === 'other', 'SL-04 an unknown custom link type is never a blocker');
  const R = { text: "We decided not to ship this because the payment library can't do 3-D Secure 2.", who: 'Pat', when: '2025-01-10T00:00:00Z' };
  const B = (o) => ({ key: 'OTH-1', summary: 'Blocker', done: true, resolution: 'Done', labels: [], accessible: true, resolved: '2025-06-01T00:00:00Z', ...o });
  ok(classify({ rationale: R, decidedAt: R.when, blockers: [B(), B({ key: 'OTH-2', done: false, resolution: null })] }).state === 'blocker-may-be-gone', 'SL-04 one blocker fixed and another still open: the fixed one is evidence');
  ok(classify({ rationale: R, decidedAt: R.when, blockers: [B({ resolved: '2024-12-01T00:00:00Z' })] }).state === 'still-applies', 'SL-04 a blocker finished before the decision does not count');
  ok(classify({ rationale: R, blockers: [B({ resolution: 'Cancelled' })] }).state === 'still-applies' && classify({ rationale: R, blockers: [B({ resolution: "Won't Do" })] }).state === 'still-applies', "SL-04 cancelled and Won't Do blockers do not count");
  ok(classify({ rationale: R, blockers: [B({ done: false, resolution: null })] }).state !== 'blocker-may-be-gone', 'SL-04 a reopened blocker (open now) does not count as fixed');
  ok(classify({ rationale: R, blockers: [{ key: 'OTH-9', accessible: false }] }).state !== 'blocker-may-be-gone', 'SL-04 a blocker you cannot see is not used');
  ok(classify({ rationale: { ...R, when: null }, blockers: [B()] }).state === 'worth-checking', 'SL-11 with no decision date, a fixed blocker is only worth checking, never proof');

  // ---------- Cross-project synthetic matrix through the whole scan ----------
  const iss = (key, o) => ({ key, _history: o.history, fields: { summary: o.summary || key, description: null, project: { key: key.split('-')[0] }, labels: o.labels || [], issuetype: { name: 'Task' }, status: o.status || done, resolution: o.resolution === undefined ? { name: 'Declined' } : o.resolution, resolutiondate: o.at || '2025-01-10T12:00:00Z', updated: o.at || '2025-01-10T12:00:00Z', created: '2024-12-01T00:00:00Z', issuelinks: o.links || [], comment: { comments: o.comments || [] } } });
  const cm = (text, at, who = 'Dana Ruiz') => ({ id: `c-${at}`, author: { displayName: who, accountId: 'u9', accountType: who === 'Automation for Jira' ? 'app' : 'atlassian' }, created: at, body: adf(text) });
  const hist = (at, to = 'Declined') => [{ id: 'h1', author: { displayName: 'Dana Ruiz', accountType: 'atlassian' }, created: at, items: [{ field: 'resolution', toString: to }] }];
  const blocks = (k) => ({ type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: k } });
  const causes = (k) => ({ type: { name: 'Problem/Incident', inward: 'is caused by', outward: 'causes' }, inwardIssue: { key: k } });
  fake.issues.push(
    iss('OPSX-1', { comments: [cm("We decided not to do this because the queue service can't handle the load.", '2025-01-09T10:00:00Z')], links: [blocks('OPSX-2')], history: hist('2025-01-10T12:00:00Z') }),
    iss('OPSX-2', { resolution: { name: 'Done' }, at: '2025-06-01T00:00:00Z', history: hist('2025-06-01T00:00:00Z', 'Done') }),
    iss('BIZY-1', { comments: [cm("We decided not to do this because the queue service can't handle the load.", '2025-01-09T10:00:00Z')], links: [causes('BIZY-2')], history: hist('2025-01-10T12:00:00Z') }),
    iss('BIZY-2', { resolution: { name: 'Done' }, at: '2025-06-01T00:00:00Z', history: hist('2025-06-01T00:00:00Z', 'Done') }),
    iss('SVCX-1', { resolution: { name: 'Won\'t Do' }, comments: [cm('Closing reason: this request is out of scope for the service desk.', '2025-01-09T10:00:00Z', 'Automation for Jira')], history: hist('2025-01-10T12:00:00Z', "Won't Do") }),
    iss('SVCX-2', { resolution: { name: 'Duplicate' }, comments: [cm('We declined this one, same as SVCX-1.', '2025-01-09T10:00:00Z')], history: hist('2025-01-10T12:00:00Z', 'Duplicate') }),
    iss('SVCX-3', { status: { name: 'Withdrawn', statusCategory: { key: 'done' } }, resolution: null, comments: [cm('Withdrawn by the requester: the vendor was replaced.', '2025-01-09T10:00:00Z')], history: [] }),
  );
  const scan = await secondLook(api.asUser(), {});
  const state = Object.fromEntries(scan.rows.map((r) => [r.key, r.state]));
  ok(state['OPSX-1'] === 'blocker-may-be-gone', `matrix: a stated reason and a "blocked by" blocker done after the decision: Blocker may be gone (${state['OPSX-1']})`);
  ok(state['BIZY-1'] === 'still-applies', `matrix: the same, but the link is "is caused by": no blocker, so Still applies (${state['BIZY-1']})`);
  ok(state['SVCX-1'] && scan.rows.find((r) => r.key === 'SVCX-1').reasonBasis === 'labelled', 'matrix: a service-desk automation with a labelled closing reason is taken as the reason');
  ok(!state['SVCX-2'], 'matrix: a Duplicate resolution has no set meaning, so it is not counted as turned down');
  ok(state['SVCX-3'] && scan.rows.find((r) => r.key === 'SVCX-3').decidedFrom !== 'changelog', 'matrix: a turned-down status with no resolution and no history still counts, and its date source is said');
  ok(state['SECOPS-11'] === 'inconclusive', 'matrix: SECOPS-11 reads the same in the all-projects scan as in its own project');
  const counted = Object.values(scan.counts).reduce((a, b) => a + b, 0);
  ok(counted === scan.rows.filter((r) => !r.copyOf).length, 'matrix: the tiles add up to the distinct ideas');

  // ---------- SL-05 / SL-10: the scan reaches older turned-down work and says when it is cut ----------
  for (let i = 0; i < 520; i++) fake.issues.push(iss(`BULK-${i + 1}`, { resolution: { name: 'Done' }, at: `2026-0${1 + (i % 9)}-15T00:00:00Z` }));
  fake.issues.push(iss('OLDX-1', { comments: [cm('We decided not to do this because the vendor API is missing.', '2019-01-01T00:00:00Z')], at: '2019-01-02T00:00:00Z', history: hist('2019-01-02T00:00:00Z') }));
  const targeted = await svc.deadIssues(api.asUser(), {});
  ok(targeted.query === 'targeted' && targeted.some((i) => i.key === 'OLDX-1') && !targeted.truncated, 'SL-05 520 newer finished items no longer push old turned-down work out of the scan');
  const saved = fake.resolutions; fake.resolutions = 'unreadable';
  const broad = await svc.deadIssues(api.asUser(), {});
  ok(broad.query === 'broad' && broad.truncated === true, 'SL-10 when the site lists cannot be read, the old broad query is used and the scan says it was cut short');
  fake.resolutions = saved;

  // ---------- SL-06 / SL-07 / SL-08: search, filters and sample data ----------
  const design = build('design.js');
  const rowsS = [
    { key: 'SECOPS-11', project: 'SECOPS', summary: 'Active Threat Alert', state: 'inconclusive', links: [{ key: 'SECOPS-7' }] },
    { key: 'ACME-4', project: 'ACME', summary: 'Dark mode', state: 'still-applies', copies: ['ACME-9'], evidence: { key: 'ACME-2', summary: 'Theme tokens' } },
    { key: 'ACME-9', project: 'ACME', summary: 'Dark mode', state: 'still-applies', copyOf: 'ACME-4' },
    { key: 'DEMO-1', project: 'DEMO', summary: 'Sample idea', state: 'blocker-may-be-gone', sample: true },
  ];
  const find = (q, filter = 'all', data = 'all') => design.viewRows(design.byData(rowsS.filter((r) => !r.copyOf), data), { q, filter, data }).map((r) => r.key);
  ok(find('SECOPS-11')[0] === 'SECOPS-11' && find('secops-11')[0] === 'SECOPS-11', 'SL-05 exact key, any case');
  ok(find('SECOPS-1').includes('SECOPS-11'), 'SL-05 partial key');
  ok(find('Active Threat')[0] === 'SECOPS-11' && find('threat')[0] === 'SECOPS-11', 'SL-05 summary, whole or partial');
  ok(find('ACME-9')[0] === 'ACME-4' && find('ACME-2')[0] === 'ACME-4' && find('SECOPS-7')[0] === 'SECOPS-11', 'SL-05 a copy key, a blocker key and a linked key all find their idea');
  ok(find('SECOPS-11', 'open').length === 0 && /state filter hides it/.test(design.whyNotListed({ q: 'SECOPS-11', filter: 'open' }, rowsS, 4)), 'SL-07 a match hidden by the state filter is explained, not called "not found"');
  ok(/is a copy of ACME-4/.test(design.whyNotListed({ q: 'ACME-9', filter: 'open' }, rowsS, 4)) || /ACME-4/.test(design.whyNotListed({ q: 'ACME-9', filter: 'open' }, rowsS, 4)), 'SL-07 a copy\'s key points to its idea');
  ok(/not among the 4 turned-down items this scan read/.test(design.whyNotListed({ q: 'PLAT-77' }, rowsS, 4)), 'SL-07 a key not in the scan says so and suggests a lookup');
  ok(find('', 'all', 'live').every((k) => k !== 'DEMO-1') && find('', 'all', 'sample').join() === 'DEMO-1', 'SL-08 real work only never shows sample data, and sample only shows only sample data');
  ok(/sample data, which the data choice hides/.test(design.whyNotListed({ q: 'DEMO-1', data: 'live', filter: 'all' }, rowsS, 4)), 'SL-08 a sample match hidden by "Real work only" is explained');
  ok(['queue', 'newest', 'oldest', 'key'].every((sort) => design.viewRows(rowsS, { filter: 'all', sort }).length === design.viewRows(rowsS, { filter: 'all' }).length), 'SL-07 sorting never changes which ideas are listed');
  ok(scan.scan && Number.isFinite(scan.scan.sampleIdeas) && scan.scan.history && Number.isFinite(scan.scan.history.complete), 'SL-08/11 the scan counts sample ideas and history by kind');

  // ---------- Lookup by key (read-only) ----------
  const lk = await app.lookupKey(api.asUser(), 'SECOPS-11');
  ok(lk.found && lk.turnedDown && lk.state === 'inconclusive' && /SECOPS/.test(lk.text), 'SL-05 looking up SECOPS-11 by key finds it, with the same verdict');
  const lk2 = await app.lookupKey(api.asUser(), 'SECOPS-7');
  ok(lk2.found && !lk2.turnedDown && /finished work/.test(lk2.text), 'SL-05 a finished item is found and said to be finished, not "not found"');
  const lk3 = await app.lookupKey(api.asUser(), 'NOPE-404');
  ok(!lk3.found && /could not be opened/.test(lk3.text), 'SL-05 a key that does not exist or is hidden says so');

  // ---------- SL-03: one eligibility rule ----------
  ok(isRevisitCandidate({ state: 'blocker-may-be-gone', key: 'A-1' }) && isRevisitCandidate({ state: 'worth-checking', key: 'A-1' }), 'SL-03 Blocker may be gone and Worth checking qualify');
  ok(!isRevisitCandidate({ state: 'still-applies', key: 'A-1' }) && !isRevisitCandidate({ state: 'inconclusive', key: 'A-1' }), 'SL-03 Still applies and No reason written never qualify');
  ok(!isRevisitCandidate({ state: 'blocker-may-be-gone', key: 'A-2', copyOf: 'A-1' }), 'SL-03 a copy never qualifies on its own');
  ok(!isRevisitCandidate({ state: 'blocker-may-be-gone', key: 'A-1' }, { 'A-1': 'reopened' }) && !isRevisitCandidate({ state: 'worth-checking', key: 'A-1' }, { 'A-1': 'turned-down-again' }) && isRevisitCandidate({ state: 'worth-checking', key: 'A-1' }, { 'A-1': 'later' }), 'SL-03 Reopened and Turned down again are done with; Later stays in');

  // ---------- Write safeguards unchanged ----------
  const w = await defs.postReconsider({ payload: { key: 'OPSX-1', text: 'x', proposalId: 'made-up' }, context: { accountId: 'u1' } }).then(() => 'posted').catch((e) => e.message);
  ok(w !== 'posted' && fake.issues.find((i) => i.key === 'OPSX-1').fields.comment.comments.length === 1, 'writes still need an approved proposal: nothing was posted');

  console.log(`\n${count - fails}/${count} v38 checks passed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
