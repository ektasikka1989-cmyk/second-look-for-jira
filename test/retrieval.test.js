'use strict';
const { rank } = require('../src/engine/rank');
const { decisionReceipt, changedSince, isDead } = require('../src/engine/decision');
const { SEED } = require('../src/demo/seed');
const PROPOSALS = require('./proposals');

const now = Date.now();
const issues = SEED.map((d, i) => ({
  key: `DEMO-${i + 1}`,
  fields: {
    summary: d.summary,
    description: d.description,
    resolution: { name: d.resolution },
    status: { name: 'Done' },
    labels: d.labels,
    resolutiondate: new Date(now - d.comments[d.comments.length - 1][2] * 86400000).toISOString(),
    comment: { comments: d.comments.map(([who, text, days]) => ({ author: { displayName: 'Second Look app' }, created: new Date(now - days * 86400000).toISOString(), body: `${who}: ${text}` })) },
  },
}));
const docs = issues.map((it) => ({
  key: it.key,
  summary: it.fields.summary,
  text: [it.fields.description, ...it.fields.comment.comments.map((c) => c.body)].join('\n'),
}));

let pass = 0;
for (const p of PROPOSALS) {
  const res = rank({ summary: p.summary, text: p.description || '' }, docs, { limit: 3 });
  const top = res[0];
  const confident = res.filter((r) => r.confidence !== 'Possibly related');
  let ok;
  if (p.expect === null) ok = confident.length === 0;
  else ok = top && top.key === `DEMO-${p.expect + 1}`;
  if (ok) pass++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  "${p.summary}"`);
  for (const r of res) {
    const s = SEED[Number(r.key.split('-')[1]) - 1].summary;
    console.log(`       ${r.key} ${r.score.toFixed(2)} [${r.confidence}] ${s}  why: ${r.why.map((w) => w.label).join(', ')}`);
  }
}
console.log(`\nRetrieval: ${pass}/${PROPOSALS.length}`);

// Every seeded issue must be recognised as dead and get a real reason and owner.
let receipts = 0;
for (const it of issues) {
  const r = decisionReceipt(it);
  if (isDead(it.fields) && r.reason && r.decidedBy && r.decidedBy.name !== 'Second Look app') receipts++;
  else console.log('RECEIPT GAP', it.key, JSON.stringify(r));
}
console.log(`Receipts with reason + owner: ${receipts}/${issues.length}`);
const sample = decisionReceipt(issues[0]);
console.log('\nSample receipt:', JSON.stringify(sample, null, 2), changedSince(sample));
if (pass < 8 || receipts < issues.length) process.exitCode = 1;
