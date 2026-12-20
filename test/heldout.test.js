'use strict';
// Full pipeline (load demo into a fake Jira, search, rank, read the decision, re-check) on the held-out set.
const fake = require('./fake-jira').install();
const { loadDemoBatch } = require('../src/service/demo');
const svc = require('../src/service/jira');
const api = require('@forge/api');
const SET = require(process.argv[2] === '2' ? './heldout2' : './heldout');
const { SEED } = require('../src/demo/seed');

(async () => {
  let start = 0;
  start = (await require('./sample-helper').loadAllDirect(api.asUser(), require('../src/service/demo').confirmDemo, loadDemoBatch, 'DEMO')).next;
  let found = 0, known = 0, none = 0, noneOk = 0, rcOk = 0, falseGone = 0, missedGone = 0;
  for (const p of SET) {
    const res = await svc.findPriorArt(api.asUser(), { summary: p.summary, projectKey: 'DEMO', limit: 3 });
    const confident = res.matches.filter((m) => m.confidence !== 'Possibly related');
    if (p.expect === null) {
      none++;
      const ok = confident.length === 0 && res.verdict.kind !== 'unblocked';
      if (ok) noneOk++;
      if (res.verdict.kind === 'unblocked') falseGone++;
      console.log(`${ok ? 'PASS' : 'FAIL'} none   | ${p.summary} -> ${res.verdict.kind}${confident.length ? ` (${confident[0].summary})` : ''}`);
      continue;
    }
    known++;
    const top = res.matches[0];
    const hit = top && top.summary === SEED[p.expect].summary && top.confidence !== 'Possibly related';
    if (hit) found++;
    const status = hit ? top.recheck.status : null;
    if (status === p.recheck) rcOk++;
    if (res.verdict.kind === 'unblocked' && p.recheck !== 'may-be-gone') falseGone++;
    if (p.recheck === 'may-be-gone' && res.verdict.kind !== 'unblocked') missedGone++;
    console.log(`${hit && status === p.recheck ? 'PASS' : 'FAIL'} match  | ${p.summary} -> ${top ? top.summary : 'nothing'} [${top ? top.confidence : '-'}] re-check: ${status} (wanted ${p.recheck})`);
  }
  console.log(`\nHeld-out matching: ${found}/${known} found the right past decision`);
  console.log(`Held-out "nothing found": ${noneOk}/${none} correctly said nothing matched`);
  console.log(`Re-check verdict right: ${rcOk}/${known}`);
  console.log(`False "blocker may be gone": ${falseGone} | Missed "blocker may be gone": ${missedGone}`);
})().catch((e) => { console.error(e); process.exit(1); });
