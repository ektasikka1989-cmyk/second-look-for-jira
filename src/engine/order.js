'use strict';
/**
 * The one order Second Look uses everywhere: the Start here card, the Ideas tab, Recommendations,
 * the Rovo agent and the MCP tool. Fixed rules, no score:
 * ready to reopen first, then worth checking, then still applies, then no reason written;
 * inside each group, the idea turned down longest ago first; ties go to the item filed first.
 */
const RANK = { 'blocker-may-be-gone': 0, 'worth-checking': 1, 'still-applies': 2, inconclusive: 3 };
const ORDER_TEXT = 'Ideas whose blocker may be gone come first, then ideas worth checking. Inside each group, the idea turned down longest ago comes first, because it has waited longest.';

// (v39) Turned down = Jira's decision (decisionEvent), the same date every screen and the agent use. The reason's own
// date is when the reason was written and never stands in for it.
const turnedDownAt = (r) => (r && (r.decidedOn || r.decidedAt || r.closedOn || r.closedAt)) || '';
const when = (r) => {
  const t = Date.parse(String(turnedDownAt(r)).slice(0, 10));
  return Number.isNaN(t) ? Infinity : t;
};
const keyNo = (r) => {
  const m = String((r && r.key) || '').match(/-(\d+)$/);
  return m ? Number(m[1]) : Infinity;
};
const rankOf = (r) => (r && r.state in RANK ? RANK[r.state] : 4);

function compareIdeas(a, b) {
  const x = when(a);
  const y = when(b);
  return rankOf(a) - rankOf(b) || (x === y ? 0 : x < y ? -1 : 1) || keyNo(a) - keyNo(b) || String(a.key || '').localeCompare(String(b.key || ''));
}
const reopenOrder = (rows) => [...(Array.isArray(rows) ? rows : [])].sort(compareIdeas);

module.exports = { reopenOrder, compareIdeas, turnedDownAt, ORDER_TEXT };
