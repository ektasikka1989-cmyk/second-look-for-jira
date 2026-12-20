'use strict';
// Second held-out set, written after the last engine change (the "two shared words" rule) and run once, untuned.
module.exports = [
  { summary: 'Let users sign in through Okta at large corporate accounts', expect: 0, recheck: 'check-yourself' },
  { summary: 'Chatbot powered by a language model for support replies', expect: 4, recheck: 'still-applies' },
  { summary: 'Text people a one-time code when they log in', expect: 10, recheck: 'still-applies' },
  { summary: 'Weekly summary email of what happened on the account', expect: 13, recheck: 'still-applies' },
  { summary: 'Badges and a leaderboard for the support team', expect: 17, recheck: 'still-applies' },
  { summary: 'Partners want to call our REST API to read orders', expect: 8, recheck: 'may-be-gone' },
  { summary: 'Dark theme for the dashboard used on night shifts', expect: 1, recheck: 'may-be-gone' },
  { summary: 'Add an onboarding checklist for new hires', expect: null },
  { summary: 'Speed up the search results page', expect: null },
  { summary: 'Write release notes for version 4.2', expect: null },
  { summary: 'Order new monitors for the London office', expect: null },
  { summary: 'Add a status page showing uptime', expect: null },
  { summary: 'Translate the help centre into Spanish', expect: null },
];
