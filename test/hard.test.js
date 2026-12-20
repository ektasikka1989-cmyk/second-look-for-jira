'use strict';
const { rank } = require('../src/engine/rank');
const { SEED } = require('../src/demo/seed');
const docs = SEED.map((d, i) => ({ key: `DEMO-${i + 1}`, summary: d.summary, text: [d.description, ...d.comments.map((c) => c[1])].join('\n') }));
let pass = 0;
for (const p of require('./hard')) {
  const r = rank({ summary: p.summary }, docs, { limit: 3 });
  const ok = r[0] && r[0].key === `DEMO-${p.expect + 1}`;
  if (ok) pass++;
  console.log(ok ? 'PASS' : 'FAIL', p.summary, '->', r.map((x) => `${x.key}:${x.score.toFixed(1)}`).join(' '), '| wanted', `DEMO-${p.expect + 1}`);
}
console.log(`Hard set: ${pass}/10`);
