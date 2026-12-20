'use strict';
// Unit traps for the four-state classifier, including the branches the sample graveyard doesn't reach.
const { classify } = require('../src/engine/classify');
const now = new Date('2026-12-15T00:00:00Z');
const R = (text) => ({ text, who: 'Maya Chen', role: 'Head of Product' });
const B = (o) => ({ key: 'X-1', summary: 'Blocker work', done: true, resolution: 'Done', labels: [], accessible: true, ...o });
const cases = [
  // (v38) A fix counts as "since the no" only when both dates are known: the decision and when the blocker was done.
  // (v39) The comparison uses Jira's decision date only; a dated reason with no decision date proves nothing.
  ['fixed blocker', { rationale: { ...R('Rejected because the payment library cannot do 3-D Secure 2.'), when: '2025-01-10T00:00:00Z' }, decidedAt: '2025-01-10T00:00:00Z', blockers: [B({ resolved: '2025-06-01T00:00:00Z' })] }, 'blocker-may-be-gone'],
  ['fixed blocker, dated reason but no Jira decision date', { rationale: { ...R('Rejected because the payment library cannot do 3-D Secure 2.'), when: '2025-01-10T00:00:00Z' }, blockers: [B({ resolved: '2025-06-01T00:00:00Z' })] }, 'worth-checking'],
  ['fixed blocker, undated reason, Jira decision date known', { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), decidedAt: '2025-01-10T00:00:00Z', blockers: [B({ resolved: '2025-06-01T00:00:00Z' })] }, 'blocker-may-be-gone'],
  ['fixed blocker, dates unknown', { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), blockers: [B()] }, 'worth-checking'],
  ['fixed blocker, done before the decision', { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), decidedAt: '2025-06-10T00:00:00Z', blockers: [B({ resolved: '2025-01-01T00:00:00Z' })] }, 'still-applies'],
  ['blocker closed as Duplicate', { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), blockers: [B({ resolution: 'Duplicate' })] }, 'still-applies'],
  ["blocker closed as Won't Do", { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), blockers: [B({ resolution: "Won't Do" })] }, 'still-applies'],
  ['blocker Done but labelled cancelled', { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), blockers: [B({ labels: ['cancelled'] })] }, 'still-applies'],
  ['blocker you cannot see', { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), blockers: [{ key: 'X-9', accessible: false }] }, 'still-applies'],
  ['blocker done, no resolution', { rationale: R('Rejected because the payment library cannot do 3-D Secure 2.'), blockers: [B({ resolution: null })] }, 'worth-checking'],
  ['date passed', { rationale: R('Postponed because of the code freeze. Look again in March 2026 when the freeze ends.') }, 'worth-checking'],
  ['date not reached', { rationale: R('Postponed because of the code freeze until March 2027.') }, 'still-applies'],
  ['waiting on open linked work', { rationale: R('Blocked until the new billing service ships, we cannot invoice per seat.'), blockers: [B({ done: false, resolution: null })] }, 'worth-checking'],
  ['later comment says fixed', { rationale: R('Rejected because exports time out on large accounts.'), laterComments: [{ text: 'Heads up: the export timeout was fixed in the November release.', who: 'Arjun Rao' }] }, 'worth-checking'],
  ['condition met by finished work', { rationale: R('Declined because theming needs colour tokens. Revisit after design system v3.'), conditionMatch: { key: 'X-5', summary: 'Design system v3' } }, 'worth-checking'],
  ['no reason', { rationale: null }, 'inconclusive'],
  ['short reason', { rationale: R('Not now.') }, 'inconclusive'],
  ['reason states no blocker', { rationale: R('We talked it over in the review and decided to leave it as it is.') }, 'inconclusive'],
  ['a shipped key mentioned, not a blocker', { rationale: R('Rejected because SMS codes are open to SIM swap attacks. We shipped authenticator codes in ENG-212 instead.'), blockers: [] }, 'still-applies'],
];
let pass = 0;
for (const [name, input, want] of cases) {
  const r = classify({ ...input, now });
  const ok = r.state === want;
  if (ok) pass++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${r.label}${ok ? '' : ` (wanted ${want})`} | ${r.why}`);
}
console.log(`Classifier traps: ${pass}/${cases.length}`);
if (pass !== cases.length) process.exit(1);
