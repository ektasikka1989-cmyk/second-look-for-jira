# Changelog

## 2.31.0 (19 December 2026)

- **Colour by state on every screen.** Each card has a coloured left edge, the "What happened afterwards" box takes the state's soft tint, and the assessment box is bordered in the state's colour: blue for Blocker may be gone, grey for Worth checking, yellow for Still applies, purple for No reason written. The state's name is always written out, so colour is never the only signal.
- **Clearer counters.** Each state's count sits on its own tint with a larger number.
- **Calmer page.** A soft header band, and every tab sits on a light stage so cards stand out.
- **Shorter cards.** Closing details ("How it was closed", "Closed in Jira by", the time-zone note) now show with Review evidence and on the suggested card, not on every card in the list.
- **Project switching is race-proof.** A slow scan that finishes after a newer one is dropped, so one project's ideas never show under another. `test/ui/v40race.test.js` reproduces the race and proves the fix.
- **Plain words in the health report.** Results are described in words, and imported items say "Jira did not record who closed it".
- 18 new automated checks (`test/v40.test.js`, `test/ui/v40race.test.js`). Rules, scopes, writes and the manifest are unchanged.
