'use strict';
// (v32) Loads a whole sample set the way the page does: the server issues a one-time confirmation for the trusted
// person and project, the first batch brings that id, and later batches bring the run id the server returned.

/** Through the page's resolvers. Returns the last batch's answer, plus the server's target facts. */
async function loadAllVia(defs, projectKey, { accountId = 'u1', includeExisting = false, max = 60 } = {}) {
  const context = { accountId };
  const target = await defs.sampleTarget({ payload: { projectKey, includeExisting }, context });
  let start = 0;
  let runId = null;
  let last = null;
  for (let i = 0; i < max && start !== null; i++) {
    last = await defs.loadGraveyard({ payload: start === 0 ? { projectKey, start, confirmId: target.confirmId } : { projectKey, start, runId }, context });
    runId = last.runId;
    start = last.next;
  }
  return { ...last, target, batches: undefined };
}

/** Straight through a loader module: confirmFn issues the confirmation, batchFn runs one batch. */
async function loadAllDirect(who, confirmFn, batchFn, projectKey, { accountId = 'u1', includeExisting = false, max = 60, onBatch = null } = {}) {
  const target = await confirmFn(who, { projectKey, accountId, includeExisting });
  let start = 0;
  let runId = null;
  let last = null;
  for (let i = 0; i < max && start !== null; i++) {
    last = await batchFn(who, start === 0 ? { projectKey, start, confirmId: target.confirmId, accountId } : { projectKey, start, runId, accountId });
    if (onBatch) onBatch(last);
    runId = last.runId;
    start = last.next;
  }
  return { ...last, target };
}

/** The graveyard set's confirmation, in the same shape as the demo set's. */
const graveConfirm = (who, o) => require('../src/service/graveyard').sampleTargetFacts(who, o.projectKey, o);

module.exports = { loadAllVia, loadAllDirect, graveConfirm };
