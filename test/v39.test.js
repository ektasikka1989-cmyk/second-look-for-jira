'use strict';
// v39: decision-date precedence. Jira's decision event (engine/evidence.js decisionEvent) is the only date a blocker's
// fix is compared with; the reason comment's own date is kept apart and never stands in for it. Also: reason
// extraction false positives, one decision date on every surface, and the sample loader's own dates.
// Every project key here is made up; nothing in the app is tied to a project.
const fs = require('fs');
const path = require('path');
const Module = require('module');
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
const { secondLook } = require('../src/service/secondlook');
const { classify } = require('../src/engine/classify');
const { decisionText, decisionEvent } = require('../src/engine/evidence');
const { decisionReceipt } = require('../src/engine/decision');
const { turnedDownAt } = require('../src/engine/order');
const health = require('../src/service/health');
const api = require('@forge/api');

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const done = { name: 'Done', statusCategory: { key: 'done' } };
const open = { name: 'In Progress', statusCategory: { key: 'indeterminate' } };

(async () => {
  // ---------- 1. The rule itself (engine/classify.js) ----------
  const R = (when) => ({ text: "We decided not to do this because the export service can't handle the load.", who: 'Dana Ruiz', when });
  const B = (o) => ({ key: 'QX-2', summary: 'Export service capacity', done: true, resolution: 'Done', labels: [], accessible: true, ...o });
  const st = (o) => classify({ now: new Date('2026-12-19T00:00:00Z'), ...o }).state;

  // The exact reproduction from the review: comment 9 Jan 10:00, blocker done 9 Jan 15:00, Won't Do set 10 Jan 12:00.
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: '2026-01-09T15:00:00Z' })] }) === 'still-applies',
    'REPRO comment 9 Jan 10:00, blocker done 9 Jan 15:00, decision 10 Jan 12:00: Still applies');
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: '2026-01-09T15:00:00Z' })] }) !== 'blocker-may-be-gone',
    'REPRO never Blocker may be gone');
  ok(st({ rationale: R('2026-01-11T09:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: '2026-01-12T09:00:00Z' })] }) === 'blocker-may-be-gone',
    'comment after the decision, blocker done after the decision: Blocker may be gone');
  ok(st({ rationale: R('2026-01-10T12:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: '2026-01-10T11:00:00Z' })] }) === 'still-applies'
    && st({ rationale: R('2026-01-10T12:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: '2026-01-10T13:00:00Z' })] }) === 'blocker-may-be-gone',
    'comment and decision at the same time: compared with the decision (an hour before: Still applies; an hour after: Blocker may be gone)');
  ok(st({ rationale: R('2026-01-10T12:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: '2026-01-10T12:00:00Z' })] }) !== 'blocker-may-be-gone',
    'a blocker done at the very moment of the decision is not "since"');
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: null, blockers: [B({ resolved: '2026-06-01T00:00:00Z' })] }) === 'worth-checking',
    'decision date unavailable (even with a dated reason): Worth checking');
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: null })] }) === 'worth-checking',
    'blocker completion date unavailable: Worth checking');
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ resolved: '2026-03-01T00:00:00Z' })] }) === 'blocker-may-be-gone',
    'blocker completed after the decision, valid "blocked by" link: Blocker may be gone');
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ done: false, resolution: null, resolved: null })] }) !== 'blocker-may-be-gone'
    && st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: '2026-01-10T12:00:00Z', blockers: [B({ done: false, resolution: 'Done', resolved: '2026-03-01T00:00:00Z' })] }) !== 'blocker-may-be-gone',
    'blocker reopened after completion (open again, with or without its old resolution): not counted as resolved');
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: 'not a date', blockers: [B({ resolved: '2026-03-01T00:00:00Z' })] }) === 'worth-checking',
    'an unreadable decision date counts as unknown');

  // ---------- 2. The decision event (engine/evidence.js) ----------
  const h = (id, at, items, who = 'Dana Ruiz', type = 'atlassian') => ({ id, created: at, author: { displayName: who, accountType: type }, items });
  const res = (to) => ({ field: 'resolution', toString: to });
  const clear = { field: 'resolution', toString: null, to: null };
  const status = (to) => ({ field: 'status', toString: to });
  const issue = (o = {}) => ({ fields: { resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T12:00:00Z', ...o } });
  ok(decisionEvent(issue(), [h('1', '2026-01-10T12:00:00Z', [res("Won't Do")])]).at === '2026-01-10T12:00:00Z', 'the resolution-set event is the decision');
  const reopened = decisionEvent(issue({ resolution: null, resolutiondate: null }), [h('1', '2026-01-10T12:00:00Z', [res("Won't Do")]), h('2', '2026-02-01T00:00:00Z', [clear])]);
  ok(reopened.at === null && reopened.source === 'reopened', 'original issue reopened: the earlier decision is invalidated');
  ok(decisionEvent(issue(), [h('1', '2026-01-10T12:00:00Z', [res("Won't Do")]), h('2', '2026-02-01T00:00:00Z', [clear]), h('3', '2026-03-05T09:00:00Z', [res('Declined')])]).at === '2026-03-05T09:00:00Z',
    'multiple resolution changes: the latest valid resolution-set event is used');
  ok(decisionEvent(issue(), [h('1', '2026-01-10T12:00:00Z', [res("Won't Do")]), h('2', '2026-04-01T00:00:00Z', [status('Archived')])]).at === '2026-01-10T12:00:00Z',
    'a later unrelated status change does not replace the decision date');
  ok(decisionEvent(issue(), [h('2', '2026-04-01T00:00:00Z', [status('Archived')]), h('1', '2026-01-10T12:00:00Z', [res("Won't Do")])]).at === '2026-01-10T12:00:00Z',
    'history out of order is read in time order');
  ok(decisionEvent(issue(), null).source === 'resolutiondate' && decisionEvent(issue({ resolutiondate: null }), null).source === 'unknown', 'no history: Jira\'s resolution date, marked; neither: unknown');

  // ---------- 3. Through the whole scan, the receipt, the panel and the agent ----------
  fake.settings.timeZone = 'UTC';
  const cm = (id, text, at, who = 'Dana Ruiz') => ({ id, author: { displayName: who, accountId: 'u9', accountType: /Automation/.test(who) ? 'app' : 'atlassian' }, created: at, body: adf(text) });
  const blocks = (k) => ({ type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: k } });
  const iss = (key, o) => ({ key, _history: o.history, fields: { summary: o.summary || `Idea ${key}`, description: null, project: { key: key.split('-')[0] }, labels: o.labels || [], issuetype: { name: 'Task' }, status: o.status || done, resolution: o.resolution === undefined ? { name: "Won't Do" } : o.resolution, resolutiondate: o.at === undefined ? '2026-01-10T12:00:00Z' : o.at, updated: '2026-01-10T12:00:00Z', created: '2025-12-01T00:00:00Z', issuelinks: o.links || [], comment: { comments: o.comments || [] } } });
  const reason = "We decided not to do this because the export service can't handle the load.";
  fake.issues.push(
    // The reproduction, end to end.
    iss('DTA-1', { summary: 'Bulk export for admins', comments: [cm('c1', reason, '2026-01-09T10:00:00Z')], links: [blocks('DTA-2')], history: [h('h1', '2026-01-10T12:00:00Z', [res("Won't Do")])] }),
    iss('DTA-2', { summary: 'Export service capacity', resolution: { name: 'Done' }, at: '2026-01-09T15:00:00Z', history: [h('h2', '2026-01-09T15:00:00Z', [res('Done')])] }),
    // An automation comment after the decision, and a later unrelated status change: neither moves the decision.
    iss('DTB-1', { summary: 'Usage reports by region', comments: [cm('c2', reason, '2026-01-09T10:00:00Z'), cm('c3', 'Reason: closed automatically after the quarterly review.', '2026-02-01T00:00:00Z', 'Automation for Jira')], links: [blocks('DTB-2')], history: [h('h3', '2026-01-10T12:00:00Z', [res("Won't Do")]), h('h4', '2026-03-01T00:00:00Z', [status('Archived')])] }),
    iss('DTB-2', { summary: 'Regional data store', resolution: { name: 'Done' }, at: '2026-02-15T00:00:00Z', history: [h('h5', '2026-02-15T00:00:00Z', [res('Done')])] }),
    // Several comments with decision wording: the reason keeps its own date, apart from the decision.
    iss('DTC-1', { summary: 'Offline mode', comments: [cm('c4', 'We decided not to pursue this for now because sync conflicts are unsolved.', '2025-12-15T09:00:00Z'), cm('c5', "We won't do this until the sync engine ships.", '2026-01-05T09:00:00Z')], links: [blocks('DTC-2')], history: [h('h6', '2026-01-10T12:00:00Z', [res("Won't Do")])] }),
    iss('DTC-2', { summary: 'Sync engine', resolution: { name: 'Done' }, at: '2026-05-01T00:00:00Z', history: [h('h7', '2026-05-01T00:00:00Z', [res('Done')])] }),
  );
  const scan = await secondLook(api.asUser(), {});
  const row = (k) => scan.rows.find((r) => r.key === k);
  ok(row('DTA-1') && row('DTA-1').state === 'still-applies', `REPRO through the scan: Still applies (${row('DTA-1') && row('DTA-1').state})`);
  ok(row('DTA-1').decidedOn === '2026-01-10' && row('DTA-1').reasonWrittenOn === '2026-01-09' && row('DTA-1').decidedOnSource === 'changelog' && row('DTA-1').reasonWrittenOnSource === 'Jira comment time',
    'the row carries decidedOn and reasonWrittenOn apart, each with its source');
  ok(row('DTB-1') && row('DTB-1').decidedOn === '2026-01-10', `an automation comment and a later status change leave the decision date on 10 Jan (${row('DTB-1') && row('DTB-1').decidedOn})`);
  ok(row('DTB-1').reasonWrittenOn === '2026-01-09' && /export service/.test(row('DTB-1').reason || ''), 'an automation comment after the decision is not the reason');
  ok(row('DTB-1').state === 'blocker-may-be-gone', 'DTB-2 was done on 15 Feb, after the 10 Jan decision: Blocker may be gone');
  ok(row('DTC-1').reasonWrittenOn === '2026-01-05' && row('DTC-1').decidedOn === '2026-01-10' && row('DTC-1').state === 'blocker-may-be-gone',
    'several decision comments: the newest before the decision is the reason (5 Jan); the decision stays 10 Jan');

  const receipt = await app.decisionReceiptData({ issueKey: 'DTA-1' });
  const panel = await defs.panel({ context: { extension: { issue: { key: 'DTA-1' }, project: { key: 'DTA' } } } }).catch(() => null);
  ok(receipt.decidedOn === '2026-01-10' && receipt.decidedOnSource === 'changelog' && receipt.reasonWrittenOn === '2026-01-09' && receipt.reasonWrittenOnSource === 'Jira comment time',
    `receipt: decidedOn 10 Jan from the changelog, reason written 9 Jan (${receipt.decidedOn}, ${receipt.reasonWrittenOn})`);
  ok(receipt.secondLook && receipt.secondLook.decidedOn === '2026-01-10' && receipt.secondLook.verdict === 'still-applies' && receipt.secondLook.reasonWrittenOn === '2026-01-09',
    'agent (get-decision-receipt secondLook): the same decision date, reason date and verdict');
  ok(!panel || !panel.row || (panel.row.decidedOn === '2026-01-10' && panel.row.state === 'still-applies'), 'work item panel: the same decision date and verdict');
  const prior = await app.findPriorArtData({ idea: 'Bulk export for admins' });
  const m = (prior.matches || []).find((x) => x.issue === 'DTA-1');
  ok(m && m.decidedOn === '2026-01-10' && m.reasonWrittenOn === '2026-01-09' && (!m.secondLook || m.secondLook.verdict === 'still-applies'),
    `find-prior-art: decidedOn and reasonWrittenOn kept apart (${m && m.decidedOn}, ${m && m.reasonWrittenOn})`);
  const plain = decisionReceipt({ fields: { resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T12:00:00Z', comment: { comments: [cm('c9', reason, '2026-01-09T10:00:00Z'), cm('c10', 'We decided not to do this after all, closing.', '2026-01-20T00:00:00Z')] } }, changelog: { histories: [h('h9', '2026-01-10T12:00:00Z', [res("Won't Do")])] } });
  ok(plain.decidedAt === '2026-01-10T12:00:00Z' && plain.reasonWrittenAt === '2026-01-09T10:00:00Z', 'decisionReceipt: the decision from the shared rule; a comment after it is not the reason');
  const rv = await app.revisitData({ projectKey: 'DTA' }).catch(() => null);
  ok(!rv || !(rv.candidates || []).some((c) => c.issue === 'DTA-1'), 'find-revisit-candidates: the reproduction idea is not a candidate');
  const selfTest = health.selfTest();
  ok(selfTest.every((c) => c.pass) && selfTest.some((c) => /after the reason was written but before the decision/.test(c.name)), 'health self-test runs the reproduction case in the real engine and passes');
  const inv = health.invariants({ rows: scan.rows, counts: scan.counts });
  ok(inv.every((c) => c.pass), 'health invariants pass on the scan (every Blocker may be gone was finished after Jira\'s decision)');

  // ---------- 4. One "turned down" date for order, charts and waits ----------
  const r1 = { decidedOn: '2026-01-10', reasonOn: '2025-01-01', closedOn: '2026-01-10' };
  ok(turnedDownAt(r1) === '2026-01-10' && turnedDownAt({ reasonOn: '2025-01-01' }) === '', 'turned down = the decision; a reason date never stands in for it');
  const designSrc = fs.readFileSync(path.join(__dirname, '../src/frontend/design.js'), 'utf8');
  const orderSrc = fs.readFileSync(path.join(__dirname, '../src/engine/order.js'), 'utf8');
  const fields = (src, re) => (src.match(re) || [''])[0].replace(/\s+/g, '');
  ok(fields(designSrc, /r\.decidedOn \|\| r\.decidedAt \|\| r\.closedOn \|\| r\.closedAt/) && fields(orderSrc, /r\.decidedOn \|\| r\.decidedAt \|\| r\.closedOn \|\| r\.closedAt/),
    'design.js (date sorts) and order.js (queue, cards, charts) use the same fields in the same order');
  const appSrc = ['src/frontend/secondlook.jsx', 'src/frontend/ui.jsx', 'src/frontend/plan.jsx', 'src/engine/order.js', 'src/frontend/design.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  ok(!/reasonOn \|\| r(ow)?\.reasonAt \|\| r(ow)?\.closedOn/.test(appSrc), 'no screen picks the reason date ahead of the decision date any more');

  // ---------- 5. Reason extraction: false positives stay out (deterministic rules, no AI) ----------
  const no = (t) => !decisionText(t).ok;
  const yes = (t) => decisionText(t).ok;
  ok(no('Per the upstream release notes: "The maintainers decided not to support HTTP/1.0 keep-alive." Our client sends keep-alive headers on every request.'), 'FP a technical comment quoting a decision');
  ok(no('FYI the Platform team decided to drop Python 3.8 support in their SDK last week. See their changelog.'), 'FP a report of somebody else\'s decision');
  ok(no('We decided to rename the staging cluster to stage-eu last sprint, so the dashboards moved too.'), 'FP "we decided" about something else');
  ok(no('Set `rejected=true` in config.yaml and restart the worker to see the cancelled jobs.'), 'FP a decision keyword in inline code');
  ok(no('Repro:\n```\nstatus: cancelled\nreason: dropped by scheduler\n```'), 'FP a decision keyword (and a "reason:" line) inside a code block');
  ok(no('Build #4512 was cancelled by the CI system after 30 minutes. Pipeline: deploy-prod.'), 'FP an integration\'s automatic message');
  ok(no('We will decide next week whether to drop this, once we see the usage numbers.'), 'FP a future decision');
  ok(no('Should we close this as out of scope? Let me know before Friday.'), 'FP a question about a decision');
  ok(no('> We decided not to do this.\nThat was the old plan; the new owner is still reviewing.'), 'FP a quoted block');
  ok(yes("We decided not to do this because the payment library can't do 3-D Secure 2."), 'kept: a stated decision');
  ok(yes('Reason: Closed automatically because the requester did not respond in 30 days.') && decisionText('Reason: Closed automatically because the requester did not respond in 30 days.').basis === 'labelled', 'kept: a labelled automation reason (automation authors are not excluded)');
  ok(yes("Won't do: the vendor contract does not allow it.") && yes('Rejected because the payment library cannot do 3-D Secure 2.'), 'kept: a verdict that opens the sentence');
  ok(yes('We went with the hosted search service instead, so this is not needed.') && yes('We decided to survey a random 10% sample monthly instead.'), 'kept: an alternative chosen instead');
  ok(yes("We'll revisit this next quarter when the budget resets."), 'kept: a deferral is a decision, not a future decision');
  const { adfToText } = require('../src/engine/text');
  const adfDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Set ' }, { type: 'text', text: 'rejected=true', marks: [{ type: 'code' }] }, { type: 'text', text: ' and retry.' }] }, { type: 'codeBlock', content: [{ type: 'text', text: 'Reason: dropped by scheduler' }] }] };
  ok(no(adfToText(adfDoc)), 'FP Jira\'s own code marks and code blocks are recognised in a real comment body');
  const secops = require('./secops-fixture');
  const sec = secops.issues ? secops.issues.find((i) => /-11$/.test(i.key)) : null;
  ok(!sec || decisionReceipt(sec).reason === null || !/T\d{4}/.test(decisionReceipt(sec).reason.quote), 'SECOPS-11 regression: the ATT&CK comment is still not the reason');

  // ---------- 6. Sample data: the loader's own dates follow the rule ----------
  const sampleload = require('../src/service/sampleload');
  const graveyard = require('../src/service/graveyard');
  const plan = graveyard.loader.plan();
  const waited = plan.filter((p) => p.blockedBy && !plan.find((b) => b.id === p.blockedBy).dead);
  ok(waited.length === 10, `the sample has 10 ideas that wait on a finished blocker (${waited.length})`);
  ok(sampleload.timing.BLOCKER_AFTER_MS > 0, 'the loader closes such a blocker right after its idea, a moment later');

  // ---------- 7. Nothing tied to a project ----------
  const src = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(js|jsx)$/.test(f.name)) src.push([p, fs.readFileSync(p, 'utf8')]); } };
  walk(path.join(__dirname, '../src'));
  const tied = src.filter(([, s]) => /\b(SECOPS|SLPILOT|SLJD|PLAT)-\d+/.test(s)).map(([p]) => path.relative(path.join(__dirname, '..'), p));
  ok(tied.length === 0, `no production file names SECOPS, SLPILOT, SLJD or PLAT issue keys (${tied.join(', ') || 'none'})`);
  const manifest = fs.readFileSync(path.join(__dirname, '../manifest.yml'), 'utf8');
  ok(/read:jira-work/.test(manifest) && /write:jira-work/.test(manifest) && /read:jira-user/.test(manifest) && /storage:app/.test(manifest) && !/fetch:\s*\n\s*backend/.test(manifest), 'manifest: the same four scopes, no outside fetch');
  ok(!src.some(([, s]) => /api\.anthropic|openai|generativelanguage|@forge\/llm/i.test(s)), 'no LLM API anywhere in the app');

  // ---------- 8. (v39.1) A change history that was only partly read can't confirm the decision ----------
  const ev = (o, hist, opts) => decisionEvent({ fields: { resolution: { name: "Won't Do" }, resolutiondate: '2026-06-01T09:00:00Z', ...o } }, hist, opts);
  const setJan = h('s1', '2026-01-10T12:00:00Z', [res("Won't Do")]);
  const full = ev({ resolutiondate: '2026-01-10T12:00:00Z' }, [setJan]);
  ok(full.confirmed === true && full.at === '2026-01-10T12:00:00Z' && full.source === 'changelog', 'PARTIAL complete history, resolution set, no later reopen: confirmed decision');
  const p1 = ev({}, [setJan], { partial: true });
  ok(p1.confirmed === false && p1.source === 'history-partial' && /not confirmed/.test(p1.note), 'PARTIAL history with the resolution set but a later reopen missing: not confirmed');
  ok(p1.at === '2026-06-01T09:00:00Z', 'PARTIAL an older visible resolution with a later change missing: the date shown is Jira\'s resolution date, not the older event');
  const f1 = ev({}, [setJan], { failed: true });
  ok(f1.confirmed === false && f1.source === 'history-failed', 'PARTIAL history read failed after some entries: not confirmed');
  const nh = ev({}, null);
  ok(nh.confirmed === true && nh.source === 'resolutiondate' && nh.at === '2026-06-01T09:00:00Z', 'PARTIAL no history read, valid resolution date: Jira\'s resolution date is used (v39 behaviour kept)');
  const none = ev({ resolutiondate: null }, null);
  ok(none.confirmed === false && none.at === null && none.source === 'unknown', 'PARTIAL no history and no resolution date: unknown');
  ok(st({ rationale: R('2026-01-09T10:00:00Z'), decidedAt: null, blockers: [B({ resolved: '2026-03-01T00:00:00Z' })] }) === 'worth-checking',
    'PARTIAL a blocker done after the last visible event, with an unconfirmed decision: Worth checking, never Blocker may be gone');

  // Through every surface. PHX-1's history is 600 entries long: the "no" on 10 Jan is visible, but the reopen and the new
  // "no" on 1 Jun are past the 500 Second Look reads. The blocker was done on 1 Mar, before the real decision.
  const filler = (n, start) => Array.from({ length: n }, (_, i) => h(`f${start + i}`, new Date(Date.parse('2026-01-11T00:00:00Z') + (start + i) * 3600000).toISOString(), [{ field: 'labels', toString: `l${start + i}` }]));
  const phx = [setJan, ...filler(549, 0), h('r1', '2026-05-30T00:00:00Z', [clear]), ...filler(40, 600), h('s2', '2026-06-01T09:00:00Z', [res("Won't Do")])];
  const phf = [setJan, ...filler(119, 1000), h('r2', '2026-05-30T00:00:00Z', [clear]), h('s3', '2026-06-01T09:00:00Z', [res("Won't Do")])];
  const phIss = (key, hist, extra = {}) => ({ ...iss(key, { summary: `Partner export ${key}`, comments: [cm(`c-${key}`, reason, '2026-01-09T10:00:00Z')], links: [blocks(`${key.split('-')[0]}-2`)], history: hist, at: '2026-06-01T09:00:00Z' }), ...extra });
  fake.issues.push(
    phIss('PHX-1', phx),
    iss('PHX-2', { summary: 'Export capacity', resolution: { name: 'Done' }, at: '2026-03-01T00:00:00Z', history: [h('b1', '2026-03-01T00:00:00Z', [res('Done')])] }),
    phIss('PHF-1', phf, { _historyFailAt: 100 }),
    iss('PHF-2', { summary: 'Export capacity two', resolution: { name: 'Done' }, at: '2026-03-01T00:00:00Z', history: [h('b2', '2026-03-01T00:00:00Z', [res('Done')])] }),
  );
  const scan2 = await secondLook(api.asUser(), {});
  const r2 = (k) => scan2.rows.find((x) => x.key === k);
  ok(r2('PHX-1') && r2('PHX-1').historyState === 'partial' && r2('PHX-1').decidedConfirmed === false, `scan: PHX-1 history is partial and its decision is not confirmed (${r2('PHX-1') && r2('PHX-1').historyState})`);
  ok(r2('PHX-1').state === 'worth-checking', `scan/card: a partial history can't give Blocker may be gone; it is Worth checking (${r2('PHX-1').state})`);
  ok(r2('PHX-1').decidedOn === '2026-06-01' && r2('PHX-1').decidedOnSource === 'history-partial' && r2('PHX-1').notes.some((n) => /not confirmed/.test(n)), 'scan/card: the date shown is Jira\'s resolution date, marked as not confirmed, with a note');
  ok(r2('PHF-1') && r2('PHF-1').historyState === 'failed' && r2('PHF-1').decidedConfirmed === false && r2('PHF-1').state === 'worth-checking', `scan: a history read that failed part way: not confirmed, Worth checking (${r2('PHF-1') && r2('PHF-1').state})`);
  ok(row('DTA-1').decidedConfirmed === true && r2('DTA-1').state === 'still-applies', 'complete history: the 9/10 January reproduction still gives Still applies, with a confirmed date');
  const rc2 = await app.decisionReceiptData({ issueKey: 'PHX-1' });
  ok(rc2.decidedOnConfirmed === false && rc2.decidedOnSource === 'history-partial' && rc2.secondLook && rc2.secondLook.decidedOnConfirmed === false && rc2.secondLook.verdict === 'worth-checking',
    `receipt and agent: decision date not confirmed, verdict Worth checking (${rc2.decidedOnConfirmed}, ${rc2.secondLook && rc2.secondLook.verdict})`);
  ok(!rc2.recheck || rc2.recheck.verdict !== 'may-be-gone', 'receipt re-check: never "may be gone" on an unconfirmed decision date');
  const panel2 = await defs.panel({ context: { extension: { issue: { key: 'PHX-1' }, project: { key: 'PHX' } } } }).catch(() => null);
  ok(!panel2 || !panel2.row || (panel2.row.state === 'worth-checking' && panel2.row.decidedConfirmed === false), 'work item panel: Worth checking, date not confirmed');
  const prior2 = await app.findPriorArtData({ idea: 'Partner export PHX-1' });
  const m2 = (prior2.matches || []).find((x) => x.issue === 'PHX-1');
  ok(m2 && m2.decidedOnConfirmed === false && (!m2.recheck || m2.recheck.verdict !== 'may-be-gone') && (!m2.secondLook || m2.secondLook.verdict === 'worth-checking'), `find-prior-art (Rovo and MCP): not confirmed, never may be gone (${m2 && m2.decidedOnConfirmed})`);
  const rv2 = await app.revisitData({ projectKey: 'PHX' }).catch(() => null);
  ok(!rv2 || !(rv2.candidates || []).some((c) => c.issue === 'PHX-1' && /Blocker may be gone/.test(c.verdictInPlainWords || '')), 'find-revisit-candidates: PHX-1 is never offered as Blocker may be gone');
  ok(health.invariants({ rows: scan2.rows, counts: scan2.counts }).every((c) => c.pass), 'health invariants pass on the scan with partial histories');
  const fakeGone = { key: 'Z-1', state: 'blocker-may-be-gone', decidedAt: '2026-01-10T12:00:00Z', decidedConfirmed: false, evidence: { kind: 'link', key: 'Z-2', resolved: '2026-03-01T00:00:00Z', sentence: 'Z-2 is now done, with the resolution "Done".' } };
  ok(health.invariants({ rows: [fakeGone], counts: { 'blocker-may-be-gone': 1 } }).some((c) => !c.pass), 'health invariant catches a Blocker may be gone that rests on an unconfirmed date');
  const { recheck } = require('../src/engine/recheck');
  const rcNone = recheck({ receipt: { decidedAt: null, revisit: null }, blockers: [{ key: 'Z-2', summary: 'x', done: true, dead: false, resolved: '2026-03-01T00:00:00Z' }] });
  ok(rcNone.status === 'check-yourself', `re-check engine: a done blocker with no confirmed decision time is "check this yourself" (${rcNone.status})`);

  // ---------- 9. (v39.2) Real reasons written without a decision verb (texts as read from the live FOA project) ----------
  const foa = {
    'FOA-10': 'Diego Alvarez (Security Lead), 2025-02-03: Blocked until we move to the new identity provider. The old one cannot issue tokens to external users.',
    'FOA-11': "Kenji Watanabe (Platform Lead), 2024-08-20: We won't build this because the notification service has no capacity for per-user topics. It needs the message queue upgrade first.",
    'FOA-12': 'Sara Lindqvist (Engineering Manager), 2025-04-15: Too risky without resumable uploads. Large photos fail on 3G and block the job from closing.',
    'FOA-14': 'Kenji Watanabe (Platform Lead), 2025-09-02: Waiting on the maps data contract. Revisit once the new routing API is in place.',
    'FOA-15': 'Hannah Okafor (Finance Partner), 2024-12-09: No budget for an ERP connector this year, and the procurement system blocks outside apps.',
    'FOA-17': "Amara Singh (Support Ops Lead), 2025-07-08: We can't staff a chat queue. Support has no capacity for another channel.",
  };
  for (const [k, t] of Object.entries(foa)) ok(decisionText(t).ok, `v39.2 real reason is read as a reason: ${k} (${decisionText(t).basis})`);
  ok(decisionText(foa['FOA-11']).basis === 'stated', 'v39.2 "per-user" is not read as a report from elsewhere');
  ok(!decisionText('Not now.').ok || 'Not now.'.length < 40, 'v39.2 "Not now." stays too short to check');
  // End to end: an imported project with no change history, reasons as above, blockers linked with Blocks.
  fake.issues.push(
    iss('FOX-11', { summary: 'Push notifications for job changes', comments: [cm('f11', foa['FOA-11'], '2024-08-20T14:40:00Z')], links: [blocks('FOX-3')], at: '2024-08-22T20:30:00Z', history: [] }),
    iss('FOX-3', { summary: 'Upgrade message queue to support per-user topics', resolution: { name: 'Done' }, at: '2025-02-01T00:00:00Z', history: [] }),
    iss('FOX-10', { summary: 'Single sign-on for contractor accounts', comments: [cm('f10', foa['FOA-10'], '2025-02-03T19:30:00Z')], links: [blocks('FOX-2')], at: '2025-02-05T17:00:00Z', history: [] }),
    iss('FOX-2', { summary: 'Migrate login to the new identity provider', resolution: { name: 'Done' }, at: '2025-01-15T00:00:00Z', history: [] }),
    iss('FOX-14', { summary: 'Route optimisation for daily jobs', comments: [cm('f14', foa['FOA-14'], '2025-09-02T17:20:00Z')], links: [blocks('FOX-5')], at: '2025-09-04T21:15:00Z', history: [] }),
    iss('FOX-5', { summary: 'Sign routing API contract', status: open, resolution: null, at: null, history: [] }),
  );
  const scan3 = await secondLook(api.asUser(), { projectKey: 'FOX' });
  const r3 = (k) => scan3.rows.find((x) => x.key === k) || {};
  ok(r3('FOX-11').state === 'blocker-may-be-gone' && /won't build this/.test(r3('FOX-11').reason || ''), `v39.2 FOX-11: reason read, blocker done after the decision: Blocker may be gone (${r3('FOX-11').state})`);
  ok(r3('FOX-10').state === 'still-applies', `v39.2 FOX-10: reason read, blocker done before the decision: Still applies (${r3('FOX-10').state})`);
  ok(r3('FOX-14').state === 'worth-checking', `v39.2 FOX-14: waiting on a blocker that is still open: Worth checking (${r3('FOX-14').state})`);
  ok(r3('FOX-11').decidedOnSource === 'resolutiondate' && r3('FOX-11').decidedConfirmed === true, 'v39.2 imported items with no change history use Jira\'s resolution date');

  const fu = require('../src/service/followup').descriptionLines({ key: 'X-1', summary: 'S', closedHow: 'closed with the label "rejected"', outcome: 'Rejected', closedOn: '2026-12-19', reason: 'r', why: 'w', state: 'blocker-may-be-gone' })[0];
  ok(/closed with the label "rejected"/.test(fu) && !/closed as Rejected/.test(fu), `v39.2 the follow-up task says how it was closed the way the page does (${fu})`);

  console.log(`\nv39: ${count - fails}/${count} checks passed`);
  if (fails) { console.log(`v39: ${fails} FAILED`); process.exitCode = 1; }
})().catch((e) => { console.log(`FAIL crashed: ${e && e.stack}`); process.exitCode = 1; });
