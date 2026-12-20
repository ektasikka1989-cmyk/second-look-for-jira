'use strict';
/**
 * The decision timeline for one turned-down idea: every dated fact Second Look used, oldest first.
 * Each event says where its date came from: Jira's own records, or a date written in the reason comment's text.
 * An event with no date is left out rather than guessed.
 */
const ORDER = { created: 0, reason: 1, posted: 2, closed: 3, comment: 4, blocker: 5, checked: 6 };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** [{ day, kind, text, key?, commentId? }] for a Second Look row. checkedOn is the day it was checked ('YYYY-MM-DD'). */
function decisionTimeline(row, { checkedOn = null } = {}) {
  const r = row || {};
  const ev = r.evidence || {};
  const out = [];
  const add = (day, kind, text, extra = {}) => { if (day && DAY.test(String(day))) out.push({ day: String(day), kind, text, ...extra }); };
  add(r.createdOn, 'created', `${r.key} was filed`);
  if (r.reason && r.reasonSource === 'text') {
    // The comment names its own author and date: say so, and add Jira's own record of when it was posted.
    add(r.reasonOn, 'reason', `Reason dated in the comment text${r.reasonBy ? `, which names ${r.reasonBy}` : ''}${r.reasonDateFromText ? '' : ' (date from Jira)'}`);
    if (r.reasonPostedOn && r.reasonPostedOn !== r.reasonOn) add(r.reasonPostedOn, 'posted', `Reason comment posted in Jira${r.reasonPostedBy ? ` by ${r.reasonPostedBy}` : ''}`);
  } else if (r.reason) add(r.reasonOn, 'reason', `Reason written${r.reasonBy ? ` by ${r.reasonBy}` : ''} (Jira comment)`);
  add(r.closedOn, 'closed', `${r.closedHow ? r.closedHow.charAt(0).toUpperCase() + r.closedHow.slice(1) : 'Closed'}${r.closedBy ? ` by ${r.closedBy}` : ''}`);
  for (const c of r.laterComments || []) {
    const isEvidence = ev.kind === 'comment' && ev.commentId && ev.commentId === c.commentId;
    add(c.on, 'comment', `${c.who || 'Someone'} commented after it was closed${isEvidence ? ' (this is the evidence)' : ''}`, { commentId: c.commentId || null });
  }
  if ((ev.kind === 'link' || ev.kind === 'condition') && ev.key) add(ev.resolvedOn, 'blocker', `${ev.key} "${ev.summary || ''}" was finished`.replace(' ""', ''), { key: ev.key });
  add(checkedOn, 'checked', 'Second Look checked it');
  return out.sort((a, b) => a.day.localeCompare(b.day) || ORDER[a.kind] - ORDER[b.kind]);
}

/** Plain lines, for AI answers: "2026-01-20: Reason written by Priya, PM". */
const timelineLines = (row, opts) => decisionTimeline(row, opts).map((e) => `${e.day}: ${e.text}`);

module.exports = { decisionTimeline, timelineLines };
