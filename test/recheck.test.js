'use strict';
// The re-check must only say "blocker may be gone" with quotable evidence. These are the traps.
const { recheck } = require('../src/engine/recheck');

const R = (revisit, decidedAt = '2026-03-01T00:00:00Z') => ({ revisit, decidedAt, revisitBy: { who: 'Maya Chen', role: 'Head of Product' } });
const W = (key, summary, text = '', resolved = '2026-09-01T00:00:00Z') => ({ key, summary, text, resolved });
const now = new Date('2026-12-15T00:00:00Z');

const cases = [
  // Should flag, with evidence
  ['work condition met', R('Revisit after design system v3 ships with colour tokens.'), [W('D-1', 'Design system v3 with colour tokens', 'All components read colour tokens.')], [], 'may-be-gone'],
  ['linked blocker done', R(null), [], [{ key: 'D-2', summary: 'MDM rollout', done: true, dead: false, resolved: '2026-10-01T00:00:00Z' }], 'may-be-gone'],
  ['date passed', R('Revisit in February 2026.', '2025-06-01T00:00:00Z'), [], [], 'may-be-gone'],
  ['platform version ships', R('Revisit once Android 15 ships hardware key storage.'), [W('D-3', 'Upgrade the app to Android 15 hardware key storage')], [], 'may-be-gone'],
  // Should NOT flag
  ['wrong version', R('Revisit once Android 15 ships hardware key storage.'), [W('D-14', 'Android 14 hardware key storage support')], [], 'still-applies'],
  ['loose word overlap', R('Revisit after design system v3 ships with colour tokens.'), [W('D-4', 'Design review for the mobile app'), W('D-5', 'Colour fix on the login page')], [], 'still-applies'],
  ['two of three words', R('Revisit when the company AI policy is approved by legal.'), [W('D-6', 'Travel policy approved by legal')], [], 'still-applies'],
  ['only one word', R('Revisit when self-hosted runners are approved by security.'), [W('D-7', 'Security approved the new laptop policy')], [], 'still-applies'],
  ['matching work finished BEFORE the decision', R('Revisit after design system v3 ships with colour tokens.'), [W('D-8', 'Design system v3 with colour tokens', '', '2026-01-01T00:00:00Z')], [], 'still-applies'],
  ['words only in the description', R('Revisit once the API gateway lands with rate limits and key rotation.'), [W('D-9', 'Quarterly clean-up', 'Touched the API gateway, rate limits and key rotation docs.')], [], 'still-applies'],
  ['blocker abandoned, not done', R(null), [], [{ key: 'D-10', summary: 'MDM rollout', done: true, dead: true, resolved: '2026-10-01T00:00:00Z' }], 'still-applies'],
  ['blocker still open', R(null), [], [{ key: 'D-11', summary: 'MDM rollout', done: false, dead: false }], 'still-applies'],
  ['no condition at all', R(null), [W('D-12', 'Anything at all')], [], 'still-applies'],
  ['number condition', R('Revisit when 3 or more enterprise deals ask for SSO.'), [W('D-13', 'Three enterprise deals signed for SSO')], [], 'check-yourself'],
  ['traffic triples', R('Revisit if traffic triples.'), [], [], 'check-yourself'],
  ['date not reached', R('Revisit in February 2027.'), [], [], 'not-yet'],
];

let pass = 0;
for (const [name, receipt, completed, blockers, want] of cases) {
  const r = recheck({ receipt, completed, blockers, now });
  const ok = r.status === want && (want !== 'may-be-gone' || (r.evidence && r.evidence.sentence));
  if (ok) pass++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${r.status}${ok ? '' : ` (wanted ${want})`} | ${r.summary}`);
}
console.log(`Re-check: ${pass}/${cases.length}`);
if (pass !== cases.length) process.exit(1);
