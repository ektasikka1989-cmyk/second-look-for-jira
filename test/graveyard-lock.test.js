'use strict';
// Two sample loaders started at once on the same project (two browser windows): only one may add items.
require('./fake-jira').install();
const api = require('@forge/api');
const { loadGraveyardBatch } = require('../src/service/graveyard');
const { search } = require('../src/service/jira');
const run = async (id) => {
  let s = 0;
  try {
    // (v32) Each window gets its own server-issued confirmation, then follows the run id the server returns.
    const h = require('./sample-helper');
    s = (await h.loadAllDirect(api.asUser(), h.graveConfirm, loadGraveyardBatch, 'DEMO', { accountId: 'u1' })).next;
    void id;
    return 'finished';
  } catch (e) {
    return 'stopped';
  }
};
(async () => {
  const res = await Promise.all([run('a'), run('b')]);
  const count = async () => (await search(api.asUser(), 'project = "DEMO" AND labels = "second-look-demo"', ['summary'], 200)).length;
  const n1 = await count();
  const again = await run('c');
  const n2 = await count();
  const ok = res.filter((x) => x === 'finished').length === 1 && n1 === 41 && again === 'stopped' && n2 === 41;
  console.log(`${ok ? 'PASS' : 'FAIL'} side-by-side loaders: ${res.join(' + ')}, ${n1} items; a later rerun is refused (${again}) and keeps ${n2}`);
  if (!ok) process.exit(1);
})();
