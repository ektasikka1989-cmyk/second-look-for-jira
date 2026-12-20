'use strict';
/**
 * "Load sample data": creates the 28-idea test set (plus the 13 blocker items it links to)
 * in a project the user picks, a few items per call so each call stays inside Forge's time limit.
 * Loads once per project: a second load is refused. (v31) It runs on sampleload.js: confirmed by the person for this
 * project, refused on a project with work of its own unless they confirmed that too, one run per project, safe to retry.
 */
const { quoteKey } = require('./jira');
const { closeIssue, pickIssueType, OUTCOME_LABEL, day } = require('./demo');
const { runBatch, issueConfirmation } = require('./sampleload');
const { FIXED, CANCELLED, GRAVEYARD } = require('../demo/graveyard');

const LABEL = 'second-look-demo';

function plan() {
  return [
    ...FIXED.map((b) => ({ ...b, kind: 'fixed', comments: [] })),
    ...CANCELLED.map((b) => ({ ...b, kind: 'cancelled', description: 'Closed without being done.', comments: b.comments || [] })),
    ...GRAVEYARD.map((g) => ({ ...g, kind: 'idea', description: 'An idea the team turned down.' })),
  ];
}

/** (v31) The loader as the sample engine runs it. */
const loader = {
  name: 'graveyard',
  label: LABEL,
  plan: () => plan().map((i, n) => ({
    ...i,
    id: i.id || `idea-${n}`,
    dead: i.kind !== 'fixed',
    labels: i.kind !== 'fixed' && OUTCOME_LABEL[i.outcome] ? [OUTCOME_LABEL[i.outcome]] : [],
    blockedBy: i.link || null,
  })),
  fill: (item, c, blockerKey, after = false) => `${c[0]}, ${day(after ? 0 : c[2])}: ${fill(c[1], blockerKey)}`,
  pickIssueType,
  closeIssue,
};

/** Read only: what "Load sample data" would add to this project, and what is in it now. Shown before the confirm. */
async function sampleTargetFacts(who, projectKey, { accountId = null, includeExisting = false } = {}) {
  quoteKey(projectKey);
  // (v32) Read the project and, when loading is allowed, issue the one-time server confirmation for this person.
  return issueConfirmation(who, loader, { projectKey, accountId, includeExisting });
}

/**
 * Returns { done, total, next, notes, runId } so the page can call again with `start: next` and that run id.
 * The first batch needs the confirmation id from sampleTargetFacts; every batch needs the trusted account id.
 * See sampleload.js for every check.
 */
async function loadGraveyardBatch(who, { projectKey, start = 0, runId = null, confirmId = null, accountId = null }) {
  return runBatch(who, loader, { projectKey, start, runId, confirmId, accountId });
}

/** "{B}" becomes the blocker's key; "{DATE:n}" becomes the day n days ago, written as YYYY-MM-DD. */
function fill(text, blockerKey) {
  return String(text).replace('{B}', blockerKey || 'the platform work').replace(/\{DATE:(\d+)\}/g, (m, n) => day(Number(n)));
}

module.exports = { loadGraveyardBatch, sampleTargetFacts, loader, GRAVEYARD_LABEL: LABEL };
