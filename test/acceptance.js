'use strict';
// Second Look acceptance gate: load the 28-idea sample into a fake Jira, run the real classifier
// through the real service code, and compare every verdict with the expected one.
const fake = require('./fake-jira').install();
const api = require('@forge/api');
const { loadGraveyardBatch } = require('../src/service/graveyard');
const { secondLook } = require('../src/service/secondlook');
const { GRAVEYARD } = require('../src/demo/graveyard');

const SHORT = { 'blocker-may-be-gone': 'Blocker may be gone', 'worth-checking': 'Worth checking', 'still-applies': 'Still applies', inconclusive: 'No reason written' };

(async () => {
  let start = 0, calls = 0;
  { const h = require('./sample-helper'); start = (await h.loadAllDirect(api.asUser(), h.graveConfirm, loadGraveyardBatch, 'SLDEMO', { onBatch: (r) => { calls++; if (r.notes.length) console.log('Loader notes:', r.notes); } })).next; }
  let refused = '';
  try { const t = await require('./sample-helper').graveConfirm(api.asUser(), { projectKey: 'SLDEMO', accountId: 'u1' }); await loadGraveyardBatch(api.asUser(), { projectKey: 'SLDEMO', start: 0, confirmId: t.confirmId, accountId: 'u1' }); } catch (e) { refused = e.message; }
  console.log(`Loaded in ${calls} calls: ${fake.issues.filter((i) => i.key.startsWith('SLDEMO-')).length} items. ${refused ? 'PASS a second load was refused' : 'FAIL a second load was not refused'}\n`);
  if (!refused) process.exitCode = 1;

  const q = await secondLook(api.asUser(), { projectKey: 'SLDEMO' });
  const byName = new Map(q.rows.map((r) => [r.summary, r]));
  const lines = ['| # | Idea | Expected | Got | Evidence or reason |', '|---|---|---|---|---|'];
  const tally = { 'blocker-may-be-gone': [0, 0], 'worth-checking': [0, 0], 'still-applies': [0, 0], inconclusive: [0, 0] };
  let falseGone = 0;
  const fails = [];
  GRAVEYARD.forEach((g, i) => {
    const r = byName.get(g.summary);
    const got = r ? r.state : 'missing';
    tally[g.expect][1]++;
    if (got === g.expect) tally[g.expect][0]++;
    else fails.push({ g, r });
    if (got === 'blocker-may-be-gone' && g.expect !== 'blocker-may-be-gone') falseGone++;
    lines.push(`| ${i + 1} | ${g.summary} | ${SHORT[g.expect]} | ${got === g.expect ? '' : '**'}${SHORT[got] || got}${got === g.expect ? '' : '**'} | ${r ? ((r.evidence && r.evidence.sentence) || r.why) : ''} |`);
  });
  console.log(lines.join('\n'));
  const [g1, n1] = tally['blocker-may-be-gone'], [s1, n2] = tally['still-applies'], [i1, n3] = tally.inconclusive;
  const stillAsGone = GRAVEYARD.filter((g) => g.expect === 'still-applies' && byName.get(g.summary) && byName.get(g.summary).state === 'blocker-may-be-gone').length;
  console.log(`\nBlocker may be gone: ${g1}/${n1} (gate: at least 8)`);
  console.log(`Still applies wrongly called "blocker may be gone": ${stillAsGone}/${n2} (gate: at most 1)   Still applies exactly right: ${s1}/${n2}`);
  const [w1, n4] = tally['worth-checking'];
  console.log(`Worth checking: ${w1}/${n4} (gate: 3 of 3)`);
  console.log(`No reason written: ${i1}/${n3} (gate: 5 of 5)`);
  console.log(`Cancelled-blocker traps: ${['Offline maps for delivery drivers', 'Voice notes on support tickets', 'Same-day delivery in Pune'].map((s) => `${s} -> ${SHORT[byName.get(s).state]}`).join('; ')}`);
  const pass = g1 >= 8 && stillAsGone <= 1 && i1 === n3 && w1 === n4;
  console.log(`GATE: ${pass ? 'PASS' : 'FAIL'}`);
  for (const { g, r } of fails) console.log(`\nFAIL "${g.summary}" expected ${SHORT[g.expect]}, got ${r ? SHORT[r.state] : 'missing'}\n  Reason text: "${r && r.reason}"\n  Steps: ${r && r.steps.join(' / ')}`);
  console.log(`\nQueue counts: ${JSON.stringify(q.counts)}  False "blocker may be gone": ${falseGone}`);
  if (!pass) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
