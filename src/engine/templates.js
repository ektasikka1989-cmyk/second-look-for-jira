'use strict';
/**
 * The "Draft reconsideration note": a fixed template filled only from what Second Look found in Jira.
 * No AI and nothing invented. It is written in the first person because the person who presses
 * "Post as comment" posts it as themselves, and they can edit it first.
 */

const { dayIn, longDay } = require('./dates');

/** '20 January 2026'. Rows carry their days already in the viewer's time zone; a bare time falls back to UTC. */
function dateText(isoOrDay) {
  return longDay(dayIn(isoOrDay, 'UTC'));
}

const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** Only for the two states that suggest another look; the others get null. */
function reconsiderationText(row) {
  if (!row || (row.state !== 'blocker-may-be-gone' && row.state !== 'worth-checking')) return null;
  // (v39) Two dates, kept apart: when the reason was written, and when Jira records the decision.
  const written = dateText(row.reasonWrittenOn || row.reasonOn || row.reasonAt);
  const closed = dateText(row.closedOn || row.closedAt);
  const who = row.reasonWho || (row.closedBy ? row.closedBy.replace(/ \(an automation account\)$/, '') : null);
  const how = row.closedHow || (row.outcome ? `closed as ${row.outcome}` : 'closed');
  const lines = [];
  lines.push('Taking a second look at this one.');
  // Worth checking is a hint, not proof, so the note says it is asking, not claiming the blocker is gone.
  if (row.state === 'worth-checking') lines.push('This is a question, not a finding: something may have changed, but Jira does not prove the blocker is gone.');
  let first;
  if (row.reasonSource === 'text' && written) {
    // (v30) The name and date are written inside the comment, not Jira's record of it: say so.
    first = `The reason comment is dated ${written} in its own text`;
    if (who) first += ` and names ${who}`;
    first += '. It says';
  } else {
    first = `It was ${how}${closed ? ` on ${closed}` : ''}`;
    if (who) first += `, and ${who} gave this reason`;
  }
  lines.push(row.reason ? `${first}: "${clip(row.reason, 400)}"` : `${first}.`);
  if (row.reasonSource === 'text' && written && closed && closed !== written) lines.push(`In Jira it was ${how} on ${closed}.`);
  else if (row.reasonSource !== 'text' && row.reason && written && closed && closed !== written) lines.push(`The reason was written on ${written}.`);
  if (row.evidence && row.evidence.sentence) lines.push(`Since then: ${row.evidence.sentence}`);
  else if (row.why) lines.push(`Since then: ${row.why}`);
  lines.push(row.state === 'blocker-may-be-gone'
    ? 'If that was the only thing in the way, is this worth reopening?'
    : 'Does the original reason still hold, or is this worth reopening?');
  return lines.join('\n\n');
}

module.exports = { reconsiderationText, dateText };
