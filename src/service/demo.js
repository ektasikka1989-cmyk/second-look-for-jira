'use strict';
/**
 * Loads the fictional demo history into a project the user picks, a few issues
 * per call so each call stays well inside Forge's time limit.
 */
const { route } = require('@forge/api');
const { jira } = require('./jira');
const { SEED, SHIPPED } = require('../demo/seed');

const DEMO_LABEL = 'prior-art-demo';
const OUTCOME_LABEL = { "Won't Do": 'wont-do', Declined: 'declined', Cancelled: 'cancelled', Rejected: 'rejected' };

const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const day = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);

async function pickIssueType(who, projectKey) {
  const data = await jira(who, route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  const types = (data.issueTypes || data.values || []).filter((t) => !t.subtask);
  return (types.find((t) => /^task$/i.test(t.name)) || types.find((t) => /story|request/i.test(t.name)) || types[0]).id;
}

/** Move an issue to a Done-category status, preferring a "won't do"-style one. */
async function closeIssue(who, key, dead, beforePost = null) {
  const data = await jira(who, route`/rest/api/3/issue/${key}/transitions?expand=transitions.fields`);
  const done = (data.transitions || []).filter((t) => t.to && t.to.statusCategory && t.to.statusCategory.key === 'done');
  if (!done.length) return false;
  const pref = dead ? /won.?t|cancel|reject|declin|not do/i : /^(done|closed|resolved|complete)/i;
  const t = done.find((x) => pref.test(x.to.name) || pref.test(x.name)) || done[0];
  const body = { transition: { id: t.id } };
  const resField = t.fields && t.fields.resolution;
  if (resField && resField.allowedValues) {
    const want = dead ? /won.?t|declin|cancel|reject/i : /^(done|fixed)/i;
    const v = resField.allowedValues.find((a) => want.test(a.name));
    if (v) body.fields = { resolution: { id: v.id } };
  }
  // (v33) The sample loader passes its fence here, so a worker that was taken over stops before the transition is sent.
  if (beforePost) await beforePost();
  await jira(who, route`/rest/api/3/issue/${key}/transitions`, { method: 'POST', body: JSON.stringify(body) });
  return true;
}

/**
 * (v31) The older demo set, on the same safe engine as "Load sample data" (sampleload.js): confirmed for the
 * project, one run per project, safe to retry, and the only link it can delete is its own wrong-way Blocks link.
 * No button calls it any more; the tests use it to build their sample projects.
 */
const loader = {
  name: 'demo',
  label: DEMO_LABEL,
  plan: () => {
    const seed = SEED.map((s, n) => ({ id: `seed-${n}`, summary: s.summary, description: s.description, comments: s.comments || [], dead: true, labels: [...(s.labels || []), ...(OUTCOME_LABEL[s.resolution] ? [OUTCOME_LABEL[s.resolution]] : [])] }));
    const shipped = SHIPPED.map((s, n) => {
      const target = s.blocks ? seed.find((x) => x.summary === s.blocks) : null;
      return { id: `shipped-${n}`, summary: s.summary, description: s.description || 'Completed.', comments: [], dead: false, labels: [], blocks: target ? target.id : null };
    });
    return [...seed, ...shipped];
  },
  // "Name (Role), YYYY-MM-DD: text" lets Second Look credit the person and date even though the app posts it.
  fill: (item, c) => `${c[0]}, ${day(c[2])}: ${c[1]}`,
  pickIssueType,
  closeIssue,
};

/** Returns { done, total, next } so the caller can call again with `start: next`. */
async function loadDemoBatch(who, { projectKey, start = 0, runId = null, confirmId = null, accountId = null }) {
  return require('./sampleload').runBatch(who, loader, { projectKey, start, runId, confirmId, accountId });
}
/** (v32) The server's one-time confirmation for the demo set, as for the graveyard set. */
async function confirmDemo(who, { projectKey, accountId = null, includeExisting = false }) {
  return require('./sampleload').issueConfirmation(who, loader, { projectKey, accountId, includeExisting });
}

module.exports = { loadDemoBatch, confirmDemo, loader, DEMO_LABEL, closeIssue, pickIssueType, OUTCOME_LABEL, adf, day };
