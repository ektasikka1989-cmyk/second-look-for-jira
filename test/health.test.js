'use strict';
// Health check and outcome marking: read-only report, rules self-test, checks on live data, outcomes saved only for viewable items.
const fs = require('fs');
const path = require('path');
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) process.exitCode = 1; };
const fake = require('./fake-jira').install();
const health = require('../src/service/health');
const activity = require('../src/service/activity');
const svc = require('../src/service/jira');
const { secondLook } = require('../src/service/secondlook');
const { STATES } = require('../src/engine/classify');
const { APP_VERSION } = require('../src/version');

(async () => {
  const rules = health.selfTest();
  ok(rules.length >= 12 && rules.every((c) => c.pass), `rule self-test passes (${rules.filter((c) => c.pass).length}/${rules.length})`);

  // (v39) The row carries Jira's decision date (decidedAt); the reason date alone no longer satisfies the check.
  const good = { key: 'A-1', state: STATES.GONE, reasonAt: '2026-01-01', decidedAt: '2026-01-01', evidence: { kind: 'link', key: 'B-1', resolved: '2026-06-01', sentence: 'B-1 is now done, with the resolution "Done".' } };
  const okData = { rows: [good, { key: 'A-2', state: STATES.NONE, evidence: null }], counts: { [STATES.GONE]: 1, [STATES.NONE]: 1 } };
  ok(health.invariants(okData).every((c) => c.pass), 'live checks pass on correct data');
  const bad = (row, name) => {
    const res = health.invariants({ rows: [row], counts: { [row.state]: 1 } });
    ok(res.some((c) => !c.pass), `live checks catch ${name}`);
  };
  bad({ ...good, evidence: null }, 'a ready idea with no evidence');
  bad({ ...good, evidence: { ...good.evidence, resolved: '2025-06-01' } }, 'a blocker finished before the "no"');
  bad({ ...good, decidedAt: null }, 'a ready idea with no Jira decision date');
  bad({ ...good, decidedAt: '2026-01-02', reasonAt: '2026-01-01', evidence: { ...good.evidence, resolved: '2026-01-01T12:00:00Z' } }, 'a blocker finished after the reason but before the decision');
  bad({ ...good, evidence: { ...good.evidence, sentence: 'B-1 is done, with the resolution "Cancelled".' } }, 'a cancelled blocker counted as a fix');
  bad({ key: 'A-3', state: STATES.NONE, evidence: { kind: 'link', key: 'B-1' } }, 'evidence on a No reason written idea');
  ok(health.invariants({ rows: [good], counts: { [STATES.GONE]: 2 } }).some((c) => !c.pass), 'live checks catch counts that do not add up');

  // Full run on the fake Jira with the real secondLook, no writes.
  const { loadDemoBatch } = require('../src/service/demo');
  let start = 0;
  start = (await require('./sample-helper').loadAllDirect(fake.api.asUser(), require('../src/service/demo').confirmDemo, loadDemoBatch, 'DEMO')).next;
  const Module = require('module');
  const defs = {};
  const origLoad = Module._load;
  Module._load = function (req, ...rest) {
    if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
    return origLoad.call(this, req, ...rest);
  };
  require('../src/index.js');
  const writes = () => fake.calls.filter((c) => !c.startsWith('GET') && !c.includes('/search/jql')).length;
  const before = writes();
  const r = await defs.healthCheck({ payload: { projectKey: 'DEMO' }, context: { accountId: 'me-1' } });
  const acts = await defs.healthCheck({ payload: { part: 'actions', sample: r.sample }, context: { accountId: 'me-1' } });
  ok(writes() === before, 'the health check writes nothing to Jira, actions included');
  ok(r.version === APP_VERSION && r.runsAs && r.runsAs.name === 'Test Person' && r.projectKey === 'DEMO', 'report shows the version, who it runs as and the chosen space');
  ok(r.errors.length === 0, `no errors (${r.errors.join(' | ')})`);
  const broken = [...r.features, ...acts.features].filter((f) => !f.pass && !f.notChecked);
  const mcp = acts.features.find((f) => /^MCP server/.test(f.name));
  ok(mcp && mcp.notChecked === true && mcp.pass === null && /Not checked from inside the app/.test(mcp.output[0]), 'MCP is reported as not checked from inside the app, never as a pass');
  ok(r.scanned > 10 && r.passed === r.total && r.total >= 22, `every core check passes on the sample data (${r.passed}/${r.total}, ${r.scanned} ideas)`);
  ok(!broken.length, `every feature passes (${broken.map((f) => `${f.name}: ${f.output.join(' / ')}`).join(' || ')})`);
  ok(r.sample && r.sample.state === STATES.GONE, `features are tried on a ready idea (${r.sample && r.sample.key})`);
  const names = [...r.features, ...acts.features].map((f) => f.name).join('|');
  ok(['Start here', 'Work item panel', 'Check an idea', 'Activity and outcome storage', 'find-prior-art', 'get-decision-receipt', 'find-revisit-candidates', 'MCP server', 'Write actions: approval required'].every((n) => names.includes(n)), 'every backend feature is in the report');
  ok([...r.features, ...acts.features].every((f) => f.output.length && f.output.every((o) => o.length > 5)), 'every feature shows its actual output');
  ok(!(await require('@forge/kvs').kvs.get('health:probe')), 'the storage test value is removed after the check');

  // The same idea filed twice: shown once, with the copy named, in Check an idea, the AI actions and the health check.
  const orig = fake.issues.find((i) => i.key === r.sample.key);
  const copy = JSON.parse(JSON.stringify(orig));
  copy.key = 'DEMO-999'; copy.id = '99999';
  fake.issues.push(copy);
  const r2 = await defs.healthCheck({ payload: { projectKey: 'DEMO' }, context: {} });
  const a2 = await defs.healthCheck({ payload: { part: 'actions', sample: r2.sample }, context: {} });
  const bad2 = [...r2.features, ...a2.features].filter((f) => !f.pass && !f.notChecked);
  ok(!bad2.length, `with a duplicate idea, every feature still passes (${bad2.map((f) => `${f.name}: ${f.output.join(' / ')}`).join(' || ')})`);
  const checkOut = r2.features.find((f) => f.name.startsWith('Check an idea')).output.join(' ');
  ok(checkOut.includes('same idea also filed as') && checkOut.includes('Each idea is shown once'), 'Check an idea shows a duplicate once, with its copy named');
  const idx = require('../src/index.js');
  const rv = await idx.revisitData({ projectKey: 'DEMO' });
  const c0 = rv.candidates.find((c) => c.issue === r2.sample.key || c.issue === 'DEMO-999');
  ok(c0 && c0.copies.length === 1 && rv.candidates.filter((c) => c.summary === orig.fields.summary).length === 1 && /same idea also filed as/.test(c0.oneLine), 'find-revisit-candidates lists the idea once and names its copy');
  const fp = await idx.findPriorArtData({ idea: orig.fields.summary, projectKey: 'DEMO' });
  ok(fp.matches.filter((m) => m.summary === orig.fields.summary).length === 1 && fp.matches.some((m) => m.copies.length === 1), 'find-prior-art lists the idea once and names its copy');
  const sl = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: {} });
  ok(sl.rows.filter((x) => x.summary === orig.fields.summary).every((x) => x.copies.length === 1), 'the Ideas to reopen list marks both work items as copies of each other');

  // A lone common word is not a match.
  const { rank } = require('../src/engine/rank');
  const docs = ['Shared cart between web and app', 'Native Windows desktop app', 'Single sign-on with SAML in the mobile app', 'Dark mode app theme', 'Offline maps app', 'Voice ordering through smart speakers'].map((x, i) => ({ key: `K-${i + 1}`, summary: x, text: x === 'Voice ordering through smart speakers' ? 'Let customers reorder by voice.' : '' }));
  const m1 = rank({ summary: 'Shared cart between web and app' }, docs, { limit: 5 }).map((x) => x.key);
  ok(m1.join() === 'K-1', `"Shared cart" no longer matches ideas that only share "app" (${m1})`);
  // A rare lone word ("reorder" for an Alexa idea) still counts: covered by test/hard.test.js on the full demo set.
  const text = health.reportText(r, { rovo: true });
  ok(['Second Look health check', `Version: ${APP_VERSION}`, 'Rovo on this site: yes', 'Rule and matching self-test', 'Checks on your real data', 'Permissions: read:jira-work', 'Errors: none'].every((t) => text.includes(t)), 'copyable report has every section');

  // What the report says is built in matches the manifest.
  const man = fs.readFileSync(path.join(__dirname, '../manifest.yml'), 'utf8');
  ok(['jira:issueContext', 'jira:globalPage', 'rovo:agent', 'rovo:skill', 'rovo:mcp', 'skills:', 'weekly-reopen-review'].every((m) => man.includes(m)), 'manifest has the modules the report lists');
  ok(health.SCOPES.every((s) => man.includes(s)) && (man.match(/- (read|write|storage):[a-z:-]+/g) || []).length === health.SCOPES.length, 'report lists exactly the manifest permissions');
  ok((man.match(/actionVerb:/g) || []).length === 7, 'manifest has the 7 actions: the 3 reads, the prepare step, the approve step and the 2 writes');

  // Data readiness: real counts from the same rows, in the report and on its own.
  const { readiness } = require('../src/engine/readiness');
  ok(r.readiness && r.readiness.examined === r.scanned && r.readiness.withReason > 0 && r.readiness.withBlocker <= r.readiness.withReason && r.readiness.doneAfter > 0 && r.readiness.doneAfter <= r.readiness.withBlocker, `readiness counts are real and consistent (${r.readiness && [r.readiness.examined, r.readiness.withReason, r.readiness.withBlocker, r.readiness.doneAfter].join('/')})`);
  ok(r.readiness.sample === r.readiness.examined && r.readiness.meaning.some((m) => /sample data/.test(m)), 'readiness says the demo ideas are sample data');
  ok(text.includes('Data readiness (how much of this history Second Look can check):') && text.includes('With a written reason:') && text.includes('Blocker finished after the "no":'), 'report has the Data readiness section');
  const dr = await defs.dataReadiness({ payload: { projectKey: 'DEMO' }, context: {} });
  const fromList = readiness(sl.rows.filter((x) => !x.copyOf));
  ok(dr.examined === fromList.examined && dr.doneAfter === fromList.doneAfter && dr.withBlocker === fromList.withBlocker && dr.projectKey === 'DEMO', `Data readiness resolver gives the same counts as the list (${dr.examined}/${dr.withReason}/${dr.withBlocker}/${dr.doneAfter})`);
  const empty = readiness([]);
  ok(empty.examined === 0 && empty.level === 'low' && /No ideas closed/.test(empty.meaning[0]), 'readiness on an empty space says what to do');
  const thin = readiness([{ state: STATES.NONE }, { state: STATES.NONE }, { state: STATES.STILL, hasReason: true, hasBlocker: false }]);
  ok(thin.withReason === 1 && thin.withBlocker === 0 && thin.meaning.some((m) => /write the reason/.test(m)) && thin.meaning.some((m) => /is blocked by/.test(m)), 'readiness gives tips when reasons and blocker links are missing');
  let badKey = null; try { await defs.dataReadiness({ payload: { projectKey: 'bad key' }, context: {} }); } catch (e) { badKey = e.message; }
  ok(badKey === 'Bad project key', 'Data readiness refuses a bad space key');

  // The receipt never calls the reason's author the decision-maker.
  const rcpt = await require('../src/index').decisionReceiptData({ issueKey: r.sample.key });
  ok(rcpt && 'reasonWrittenBy' in rcpt && 'closedInJiraBy' in rcpt && !('decidedBy' in rcpt) && rcpt.secondLook && 'reasonWrittenBy' in rcpt.secondLook && !('decidedBy' in rcpt.secondLook), `receipt says "reason written by" and "closed by", not "decided by" (${rcpt && rcpt.reasonWrittenBy})`);
  ok(/reason written by/.test(acts.features.map((f) => f.output.join(' ')).join(' ')) && !/decided by/.test(text + acts.features.map((f) => f.output.join(' ')).join(' ')), 'health report says "reason written by", never "decided by"');

  // Outcomes.
  const who = fake.api.asUser();
  const key = fake.issues.find((i) => i.key).key;
  let threw = null;
  try { await activity.setOutcome(who, svc, { key, outcome: 'maybe' }); } catch (e) { threw = e.message; }
  ok(threw === 'Unknown outcome', 'an unknown outcome is refused');
  threw = null;
  try { await activity.setOutcome(who, svc, { key: 'NOPE-999', outcome: 'reopened' }); } catch (e) { threw = e.message; }
  ok(/can't open/.test(threw || ''), 'an outcome on a work item you cannot open is refused');
  await activity.record({ type: 'note', key, by: 'me-1' });
  await activity.setOutcome(who, svc, { key, outcome: 'reopened', by: 'me-1' });
  let log = await activity.read(who, svc);
  ok(log.outcomes[key] === 'reopened', 'an outcome is saved and read back');
  await activity.setOutcome(who, svc, { key, outcome: null });
  log = await activity.read(who, svc);
  ok(!log.outcomes[key], 'an outcome can be cleared');
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exitCode = 1; });
