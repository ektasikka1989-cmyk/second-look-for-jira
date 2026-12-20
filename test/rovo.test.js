'use strict';
// The Rovo agent's actions return the same four-state verdicts as the Second Look page, with a draft note.
const Module = require('module');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
(async () => {
  fake.issues.length = 0;
  let start = 0;
  start = (await require('./sample-helper').loadAllVia(defs, 'DEMO')).next; // (v32) server-issued confirmation, server run id
  const rv = await app.revisitData({ projectKey: 'DEMO' });
  const gone = rv.candidates.filter((c) => c.verdict === 'blocker-may-be-gone');
  ok(gone.length === 10, `ideas worth reopening: ${gone.length} of 10 blocker-may-be-gone`);
  ok(rv.counts['still-applies'] === 10 && rv.counts.inconclusive === 5, `same counts as the page: ${JSON.stringify(rv.counts)}`);
  ok(gone.every((c) => c.whatChanged && c.evidenceItem && c.originalReason && /Taking a second look/.test(c.draftNote || '')), 'each comes with evidence, the reason in their words and a draft note');
  const cart = gone.find((c) => /Shared cart/.test(c.summary));
  const rc = await app.decisionReceiptData({ issueKey: cart.issue });
  ok(rc.secondLook && rc.secondLook.verdict === 'blocker-may-be-gone' && /now done/.test(rc.secondLook.whatChanged), `${cart.issue}: one-item answer has the same verdict`);
  const still = (await app.revisitData({ projectKey: 'DEMO' })).candidates.length;
  const fp = await app.findPriorArtData({ idea: 'Shared cart between web and app', projectKey: 'DEMO' });
  const m = fp.matches.find((x) => x.issue === cart.issue);
  ok(m && m.secondLook && m.secondLook.verdict === 'blocker-may-be-gone', 'asking about a new idea finds the old one with its verdict');
  const maps = await app.decisionReceiptData({ issueKey: fake.issues.find((i) => /Offline maps for delivery/.test(i.fields.summary)).key });
  ok(maps.secondLook && maps.secondLook.verdict === 'still-applies' && !maps.secondLook.draftNote, 'a cancelled blocker stays "still applies", with no draft');
  ok(still === 13, 'repeat call is stable');
  ok(gone.every((c) => c.oneLine && c.oneLine.startsWith(`${c.verdictInPlainWords}: ${c.issue}`)), 'each candidate has a one-line summary for the weekly list');

  // Writing: post the approved note on the old item.
  const before = fake.issues.find((i) => i.key === cart.issue).fields.comment.comments.length;
  const ME = { principal: { accountId: 'u1' } };
  const prep = await app.prepareChangeData({ issueKey: cart.issue, change: 'note', text: cart.draftNote }, ME);
  ok(prep.proposalId && prep.text && !prep.error, 'step 1 prepares the exact note and an approval id, writing nothing');
  ok(fake.issues.find((i) => i.key === cart.issue).fields.comment.comments.length === before, 'preparing posts nothing');
  // Step 2, the person's yes, recorded by its own action (Rovo runs it after its confirm card).
  await app.approveChangeData({ issueKey: cart.issue, proposalId: prep.proposalId, checkedInJira: true }, ME);
  const posted = await app.postNoteData({ issueKey: cart.issue, text: cart.draftNote, proposalId: prep.proposalId }, ME);
  ok(posted.posted && fake.issues.find((i) => i.key === cart.issue).fields.comment.comments.length === before + 1, `note posted on ${cart.issue}`);
  fake.issues.push({ key: 'DEMO-980', fields: { summary: 'An open task', project: { key: 'DEMO' }, labels: [], status: { name: 'To Do', statusCategory: { key: 'new' } }, resolution: null, comment: { comments: [] }, issuelinks: [] } });
  const openKey = 'DEMO-980';
  const log = await defs.activity({ payload: {}, context: { accountId: 'u1' } });
  ok(log.entries[0] && log.entries[0].type === 'note' && log.entries[0].via === 'ai' && log.entries[0].key === cart.issue, 'a note the AI posts shows in the activity log as done via AI');
  const refused = await app.prepareChangeData({ issueKey: openKey, change: 'note', text: 'Taking a second look at this one.' }, ME);
  ok(refused.error && !refused.posted, 'no note on an item that was never turned down');
  ok((await app.postNoteData({ issueKey: cart.issue, text: '' })).error, 'an empty note is refused');

  // Writing: follow-up task, linked, with the reason; asking twice gives the same task.
  const n0 = fake.issues.length;
  const fp1 = await app.prepareChangeData({ issueKey: cart.issue, change: 'follow-up-task' }, ME);
  ok(fp1.preview && fp1.preview.project === 'DEMO' && fp1.preview.issueType === 'Task' && /^Second look: /.test(fp1.preview.title) && fp1.preview.linkTo === cart.issue && fp1.preview.description.length >= 3 && fake.issues.length === n0, 'the follow-up preview shows project, work type, title, link and description, and creates nothing');
  await app.approveChangeData({ issueKey: cart.issue, proposalId: fp1.proposalId, checkedInJira: true }, ME);
  const f1 = await app.followUpData({ issueKey: cart.issue, proposalId: fp1.proposalId }, ME);
  const made = fake.issues.find((i) => i.key === f1.key);
  ok(f1.created && made && /^Second look: Shared cart/.test(made.fields.summary), `follow-up task ${f1.key} created`);
  ok(JSON.stringify(made.fields.description).includes('The original reason') && JSON.stringify(made.fields.description).includes('What changed since'), 'its description carries the reason and what changed');
  ok((made.fields.issuelinks || []).some((l) => (l.outwardIssue && l.outwardIssue.key === cart.issue) || (l.inwardIssue && l.inwardIssue.key === cart.issue)), 'it is linked to the old item');
  const fp2 = await app.prepareChangeData({ issueKey: cart.issue, change: 'follow-up-task' }, ME);
  await app.approveChangeData({ issueKey: cart.issue, proposalId: fp2.proposalId, checkedInJira: true }, ME);
  const f2 = await app.followUpData({ issueKey: cart.issue, proposalId: fp2.proposalId }, ME);
  ok(!f2.created && f2.key === f1.key && fake.issues.length === n0 + 1, 'asking twice returns the same task');
  const mapsKey = fake.issues.find((i) => /Offline maps for delivery/.test(i.fields.summary)).key;
  const mp = await app.prepareChangeData({ issueKey: mapsKey, change: 'follow-up-task' }, ME);
  ok(mp.error && mp.verdictInPlainWords === 'Still applies' && !mp.proposalId, 'no follow-up for an idea whose reason still holds, and the refusal names its verdict');

  // Worth checking: the question to ask, and who to ask.
  fake.issues.push({ key: 'DEMO-990', fields: { summary: 'Loyalty points for repeat buyers', description: null, project: { key: 'DEMO' }, labels: ['wont-do'], issuetype: { name: 'Task' }, status: { name: "Won't do", statusCategory: { key: 'done' } }, resolution: { name: "Won't Do" }, resolutiondate: '2026-02-01T10:00:00.000Z', updated: '2026-02-01T10:00:00.000Z', issuelinks: [], comment: { comments: [{ author: { displayName: 'Alex Kim' }, created: '2026-01-30T10:00:00.000Z', body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Priya Shah (Finance Lead), 2026-01-30: Not doing this until after 31 March 2026, when the new budget year starts.' }] }] } }] } } });
  const lp = await app.decisionReceiptData({ issueKey: 'DEMO-990' });
  ok(lp.secondLook && lp.secondLook.verdict === 'worth-checking' && /has passed/.test(lp.secondLook.questionToAsk || '') && lp.secondLook.whoToAsk === 'Priya Shah', `worth checking gives a question and who to ask: ${lp.secondLook && lp.secondLook.questionToAsk} / ${lp.secondLook && lp.secondLook.whoToAsk}`);
  console.log(`Rovo actions: ${fails ? 'FAIL' : 'PASS'}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
