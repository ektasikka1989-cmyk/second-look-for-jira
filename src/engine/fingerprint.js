'use strict';
/**
 * (v31) Deterministic fingerprints for approvals.
 *
 * An approval is a yes to one exact thing. Two fingerprints say what that thing was:
 *   evidence fingerprint: the verdict and the exact Jira facts it rests on (which blocker, which comment,
 *     which resolution and when, which condition, which reason comment). Any change to one of those facts
 *     means the person approved something else, so the write is refused.
 *   payload fingerprint: the whole follow-up task as previewed (project, work type, title, description,
 *     labels, source item, link target and link type). The task is created only if the payload built from
 *     fresh Jira data at write time has the same fingerprint.
 * Both are SHA-256 over canonical JSON (keys sorted, missing values written as null), so the same facts always
 * give the same fingerprint. Display-only details (dates formatted for a time zone, scan steps, author display
 * names, the work item's own "updated" time) are left out on purpose: they change without the evidence changing.
 */
const crypto = require('crypto');

function canonical(v) {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) return v.map(canonical);
  if (typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = canonical(v[k]);
    return out;
  }
  return v;
}
const canon = (v) => JSON.stringify(canonical(v));
const sha = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');

/** The facts an approval rests on, from a classified row (and its eligibility result). */
function evidenceFacts(row, e = null) {
  const ev = (row && row.evidence) || {};
  return {
    verdict: (e && e.verdict) || (row && row.state) || null,
    quality: (row && row.evidenceQuality) || null,
    kind: ev.kind || null,
    sourceKey: ev.key || null,
    commentId: ev.commentId || null,
    resolved: ev.resolved || null,
    resolution: ev.resolution || null,
    sentence: ev.sentence || null,
    phrase: ev.phrase || null,
    condition: ev.condition || null,
    // The reason the draft quotes: which comment it came from and its exact text.
    reasonCommentId: (row && row.reasonCommentId) || null,
    reasonText: row && row.reason ? sha(String(row.reason)) : null,
  };
}
const evidenceFingerprint = (row, e = null) => `ev1:${sha(canon(evidenceFacts(row, e)))}`;

/** The canonical follow-up task: exactly what would be sent to Jira, and the link that would be made. */
function followUpPayload({ projectKey, issueType, title, descriptionLines, sourceKey, linkType = 'Relates', label = 'second-look' }) {
  return {
    project: projectKey || null,
    issueType: issueType ? { id: String(issueType.id), name: issueType.name || null } : null,
    summary: title || null,
    description: Array.isArray(descriptionLines) ? descriptionLines.map(String) : [],
    labels: [label],
    source: sourceKey || null,
    link: { type: linkType, to: sourceKey || null },
  };
}
const payloadFingerprint = (payload) => `pl1:${sha(canon(payload))}`;

module.exports = { canonical, canon, evidenceFacts, evidenceFingerprint, followUpPayload, payloadFingerprint };
