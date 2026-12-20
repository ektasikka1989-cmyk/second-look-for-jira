'use strict';
/**
 * Data readiness: how much of this Jira history Second Look can actually check.
 * Counts only, from the rows Second Look already read. No guesses: an idea counts as having a blocker
 * only when a blocker is linked or named, and as "blocker done" only when the rule check says so.
 */
const { STATES } = require('./classify');

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

function readiness(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const n = list.length;
  const withReason = list.filter((r) => r.hasReason).length;
  const withBlocker = list.filter((r) => r.hasReason && r.hasBlocker).length;
  const doneAfter = list.filter((r) => r.state === STATES.GONE).length;
  const worth = list.filter((r) => r.state === STATES.CHECK).length;
  const sample = list.filter((r) => r.sample).length;

  let level = 'low';
  if (n && pct(withReason, n) >= 50 && pct(withBlocker, n) >= 25) level = 'good';
  else if (n && (pct(withReason, n) >= 25 || withBlocker > 0)) level = 'some';

  const meaning = [];
  if (!n) {
    meaning.push('No ideas closed without being done were found here. Close ideas as Won\'t Do, Declined or Cancelled with a short reason, or load the sample data to try Second Look.');
  } else {
    meaning.push(`${withReason} of ${n} ideas (${pct(withReason, n)}%) have a written reason, and ${withBlocker} (${pct(withBlocker, n)}%) name a blocker Second Look can check.`);
    meaning.push(`${doneAfter} have a blocker that was finished after the "no"${worth ? `, and ${worth} more are worth checking` : ''}. These are chances to take another look, not proof the idea should be built.`);
    if (pct(withReason, n) < 50) meaning.push('To get more from Second Look, write the reason in a comment when you close an idea.');
    if (withReason && withBlocker < withReason / 2) meaning.push('Link what blocks an idea with "is blocked by", so Second Look can check whether it is done.');
    if (level === 'good') meaning.push('There are enough written reasons and blocker links here for Second Look to be useful.');
  }
  if (n && sample === n) meaning.push('All of these ideas are sample data loaded by Second Look, not your team\'s real history.');
  else if (sample) meaning.push(`${sample} of these ideas are sample data loaded by Second Look.`);

  return {
    examined: n,
    withReason,
    withBlocker,
    doneAfter,
    worthChecking: worth,
    sample,
    percent: { withReason: pct(withReason, n), withBlocker: pct(withBlocker, n), doneAfter: pct(doneAfter, n) },
    level,
    meaning,
  };
}

function readinessLines(r) {
  if (!r) return ['  (could not read your data)'];
  return [
    `  Ideas closed without being done: ${r.examined}`,
    `  With a written reason: ${r.withReason} (${r.percent.withReason}%)`,
    `  With a blocker Second Look can check: ${r.withBlocker} (${r.percent.withBlocker}%)`,
    `  Blocker finished after the "no": ${r.doneAfter} (${r.percent.doneAfter}%)`,
    `  Worth checking: ${r.worthChecking}`,
    `  Sample data among them: ${r.sample}`,
    ...r.meaning.map((m) => `  ${m}`),
  ];
}

module.exports = { readiness, readinessLines };
