'use strict';
// Held-out set, written AFTER the engine was frozen and not used to tune it.
// expect = index in SEED (null = nothing should match); recheck = what the re-check should say about that match.
module.exports = [
  // Known past decision, reason still holds (or can't be checked from Jira)
  { summary: 'Post a message in our Slack channel whenever someone places an order', expect: 7, recheck: 'still-applies' },
  { summary: 'Containerise the backend and deploy it with Kubernetes', expect: 24, recheck: 'check-yourself' },
  { summary: 'Free tier for university students to drive adoption', expect: 18, recheck: 'still-applies' },
  { summary: 'Move our build pipeline off Jenkins onto GitHub Actions', expect: 12, recheck: 'still-applies' },
  { summary: 'Short tutorial videos embedded on each screen of the app', expect: 19, recheck: 'still-applies' },
  { summary: 'Let reseller partners put their own logo on the portal', expect: 14, recheck: 'check-yourself' },
  { summary: 'Send promotional SMS offers to our whole customer base', expect: 27, recheck: 'still-applies' },
  { summary: 'Two sales reps editing one quote at the same time', expect: 11, recheck: 'still-applies' },
  { summary: 'Store customer attachments in Google Drive instead of S3', expect: 16, recheck: 'still-applies' },
  { summary: 'Support agents work four days a week as a trial', expect: 21, recheck: 'check-yourself' },
  // Known past decision where the blocker really has gone away since
  { summary: 'Give partners an API so they can fetch stock levels', expect: 8, recheck: 'may-be-gone' },
  { summary: 'A theme switcher with a dark colour palette', expect: 1, recheck: 'may-be-gone' },
  { summary: 'Field app should keep working in basements with no signal', expect: 2, recheck: 'may-be-gone' },
  // Nothing should match
  { summary: 'Add a parking spot booking page for the office', expect: null },
  { summary: 'Rename the staging environment to preview', expect: null },
  { summary: 'Fix the typo on the pricing page footer', expect: null },
  { summary: 'Quarterly offsite planning for the design team', expect: null },
  { summary: 'Upgrade the database server to the next minor version', expect: null },
];
