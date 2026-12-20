'use strict';
const fake = require('./fake-jira').install();
const { loadDemoBatch } = require('../src/service/demo');
const svc = require('../src/service/jira');
const app = require('../src/index');
const api = require('@forge/api');
const PROPOSALS = require('./proposals');
const { SEED } = require('../src/demo/seed');

(async () => {
  let start = 0, n = 0;
  start = (await require('./sample-helper').loadAllDirect(api.asUser(), require('../src/service/demo').confirmDemo, loadDemoBatch, 'DEMO', { onBatch: () => { n++; } })).next;
  console.log(`Demo loaded in ${n} calls: ${fake.issues.length} issues`);
  // Loading twice is refused, so nothing is duplicated.
  let refused = false;
  try { const t = await require('../src/service/demo').confirmDemo(api.asUser(), { projectKey: 'DEMO', accountId: 'u1' }); await loadDemoBatch(api.asUser(), { projectKey: 'DEMO', start: 0, confirmId: t.confirmId, accountId: 'u1' }); } catch (e) { refused = e.status === 409; }
  console.log(`${refused ? 'PASS' : 'FAIL'} a second sample load in the same project is refused`);
  if (!refused) process.exitCode = 1;
  console.log('After re-run:', fake.issues.length);
  // An unrelated issue in another project, to check project scoping.
  fake.issues.push({ key: 'HR-1', fields: { summary: 'SAML single sign-on for the HR portal', description: 'x', labels: ['wont-do'], project: { key: 'HR' }, status: { name: "Won't do", statusCategory: { key: 'done' } }, resolution: null, comment: { comments: [] } } });

  let pass = 0;
  for (const p of PROPOSALS) {
    const res = await svc.findPriorArt(api.asUser(), { summary: p.summary, projectKey: 'DEMO', limit: 3 });
    const top = res.matches[0];
    const confident = res.matches.filter((m) => m.confidence !== 'Possibly related');
    const ok = p.expect === null ? confident.length === 0 : top && top.summary === SEED[p.expect].summary;
    if (ok) pass++;
    if (!ok) console.log('FAIL', p.summary, res.matches.map((m) => m.summary));
  }
  console.log(`End-to-end retrieval: ${pass}/${PROPOSALS.length}`);
  const leak = (await svc.findPriorArt(api.asUser(), { summary: 'SAML single sign-on', projectKey: 'DEMO' })).matches.some((m) => m.key.startsWith('HR-'));
  console.log('Project scope keeps HR out:', !leak);

  const r = await svc.findPriorArt(api.asUser(), { summary: 'Night theme for the dashboard', projectKey: 'DEMO' });
  console.log(JSON.stringify(r.matches[0], null, 1).slice(0, 1600));
  const a = await app.findPriorArtData({ idea: 'Partners want programmatic access to orders', context: { jira: { projectKey: 'DEMO' } } });
  console.log('Rovo action sample:', JSON.stringify(a.matches[0], null, 1));
  const rc = await app.decisionReceiptData({ issueKey: 'demo-1' });
  console.log('Receipt action:', rc.outcome, '|', rc.reasonWrittenBy, '|', rc.revisitCondition, '|', rc.recheck.verdict);
  const bad = await app.decisionReceiptData({ issueKey: 'DROP TABLE' });
  console.log('Bad key handled:', bad.error);
  await app.onIssueCreated({ issue: { key: 'DEMO-99', fields: { summary: 'Okta login for enterprise', labels: [], project: { key: 'DEMO' } } } });
  console.log('Trigger wrote property:', fake.calls.some((c) => c.includes('DEMO-99/properties/prior-art')));
  await libraryChecks();
})().catch((e) => { console.error(e); process.exit(1); });
// Library and verdict checks
async function libraryChecks() {
  const lib = await svc.decisionLibrary(api.asUser(), { projectKey: 'DEMO' });
  console.log('Library stats:', JSON.stringify(lib.stats), 'first:', lib.rows[0].summary, '->', lib.rows[0].unblockedBy && lib.rows[0].unblockedBy.summary);
  const v1 = await svc.findPriorArt(api.asUser(), { summary: 'Night theme for the dashboard', projectKey: 'DEMO' });
  const v2 = await svc.findPriorArt(api.asUser(), { summary: 'Okta login for enterprise customers', projectKey: 'DEMO' });
  const v3 = await svc.findPriorArt(api.asUser(), { summary: 'Team birthday wall on the intranet', projectKey: 'DEMO' });
  console.log('Verdicts:', v1.verdict.kind, v2.verdict.kind, v3.verdict.kind, '| short:', v2.matches[0].short, '|', v2.matches[0].ago);
}
// Extra features
(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const rv = await app.revisitData({ context: { jira: { projectKey: 'DEMO' } } });
  console.log('Revisit candidates:', rv.candidates.length, rv.candidates.filter((c) => c.verdict === 'blocker-may-be-gone').map((c) => c.summary));
  const r2 = await svc.decisionReceiptFor(api.asUser(), 'DEMO-2');
  console.log('Receipt sinceThen:', r2.sinceThen && r2.sinceThen.summary);
})();
// Re-check flow, as the panel button and the AI use it
(async () => {
  await new Promise((r) => setTimeout(r, 2500));
  const api2 = require('@forge/api');
  const lib = await svc.decisionLibrary(api2.asUser(), { projectKey: 'DEMO' });
  const apiRow = lib.rows.find((r) => r.summary.startsWith('Public REST API'));
  const rc = await app.decisionReceiptData({ issueKey: apiRow.key });
  console.log('Re-check action:', rc.recheck.verdict, '|', rc.recheck.evidenceItem, '|', rc.recheck.evidenceQuote);
  const handler = app.handler;
  console.log('Resolver has recheck:', typeof handler === 'object' || typeof handler === 'function');
  const note = app._noteText(await svc.decisionReceiptFor(api2.asUser(), apiRow.key));
  console.log('Comment text:\n' + note);
})();
