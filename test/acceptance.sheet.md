# Second Look: classifier acceptance sheet

Run with `node test/acceptance.js` (fake Jira, project SLDEMO). Recorded 18 Dec 2026, app version 2.25.0.

Loaded in 11 calls: 41 items. PASS a second load was refused

| # | Idea | Expected | Got | Evidence or reason |
|---|---|---|---|---|
| 1 | Single sign-on with SAML in the mobile app | Blocker may be gone | Blocker may be gone | SLDEMO-1 "Android 15 hardware-backed key storage in the mobile app" is now done, with the resolution "Done". |
| 2 | Save cards for one-click checkout | Blocker may be gone | Blocker may be gone | SLDEMO-2 "Upgrade payment library to v5 with 3-D Secure 2" is now done, with the resolution "Done". |
| 3 | Sell to German public-sector customers | Blocker may be gone | Blocker may be gone | SLDEMO-3 "EU hosting region for customer data" is now done, with the resolution "Done". |
| 4 | Nightly sync with the partner ERP | Blocker may be gone | Blocker may be gone | SLDEMO-4 "Bulk orders API endpoint" is now done, with the resolution "Done". |
| 5 | Search inside attachments | Blocker may be gone | Blocker may be gone | SLDEMO-5 "Move search to the new cluster" is now done, with the resolution "Done". |
| 6 | Bid for the government accessibility tender | Blocker may be gone | Blocker may be gone | SLDEMO-6 "Accessibility fixes in the design system" is now done, with the resolution "Done". |
| 7 | Enterprise plan for banks | Blocker may be gone | Blocker may be gone | SLDEMO-7 "SOC 2 Type II report" is now done, with the resolution "Done". |
| 8 | Real-time stock alerts to suppliers | Blocker may be gone | Blocker may be gone | SLDEMO-8 "Retry queue for webhooks" is now done, with the resolution "Done". |
| 9 | High-resolution product zoom | Blocker may be gone | Blocker may be gone | SLDEMO-9 "Image CDN with automatic resizing" is now done, with the resolution "Done". |
| 10 | Shared cart between web and app | Blocker may be gone | Blocker may be gone | SLDEMO-10 "One customer ID across web and mobile" is now done, with the resolution "Done". |
| 11 | Same-day pickup for returns | Worth checking | Worth checking | 7 Nov 2026 has passed. |
| 12 | Price-match guarantee | Worth checking | Worth checking | 27 Nov 2026 has passed. |
| 13 | Apple Pay at checkout | Worth checking | Worth checking | Our payment provider announced Apple Pay support for India last week, so this blocker may be resolved. |
| 14 | Offline maps for delivery drivers | Still applies | Still applies | SLDEMO-11 "Licence offline map tiles from a map vendor" was closed as Won't Do, so the blocker was never removed. |
| 15 | Voice notes on support tickets | Still applies | Still applies | SLDEMO-12 "Contract with a speech-to-text vendor" was closed as Won't Do, so the blocker was never removed. |
| 16 | Same-day delivery in Pune | Still applies | Still applies | SLDEMO-13 "Courier partnership in Pune" was closed as Won't Do, so the blocker was never removed. |
| 17 | Accept crypto payments at checkout | Still applies | Still applies | The reason names a blocker, and nothing in Jira shows it changed. |
| 18 | Self-service kiosks in every store | Still applies | Still applies | The reason names a blocker, and nothing in Jira shows it changed. |
| 19 | Customer community forum | Still applies | Still applies | The reason names a blocker, and nothing in Jira shows it changed. |
| 20 | Referral bonus for new customers | Still applies | Still applies | The reason names a blocker, and nothing in Jira shows it changed. |
| 21 | Native Windows desktop app | Still applies | Still applies | The reason names a blocker, and nothing in Jira shows it changed. |
| 22 | 24-hour live chat support | Still applies | Still applies | The reason names a blocker, and nothing in Jira shows it changed. |
| 23 | Automatic translation of support replies | Still applies | Still applies | The reason names a blocker, and nothing in Jira shows it changed. |
| 24 | Loyalty points on every order | No reason written | No reason written | Nobody wrote down why this was stopped. |
| 25 | Gift wrapping option | No reason written | No reason written | The reason is too short to check: "Not now." |
| 26 | Dark patterns review of the sign-up flow | No reason written | No reason written | The reason is too short to check: "Closed, see the meeting." |
| 27 | Shared shopping cart for web and app users | No reason written | No reason written | The reason doesn't say what was in the way, so there's nothing to re-check. |
| 28 | Rename the Pro plan to Plus | No reason written | No reason written | The reason doesn't say what was in the way, so there's nothing to re-check. |

Blocker may be gone: 10/10 (gate: at least 8)
Still applies wrongly called "blocker may be gone": 0/10 (gate: at most 1)   Still applies exactly right: 10/10
Worth checking: 3/3 (gate: 3 of 3)
No reason written: 5/5 (gate: 5 of 5)
Cancelled-blocker traps: Offline maps for delivery drivers -> Still applies; Voice notes on support tickets -> Still applies; Same-day delivery in Pune -> Still applies
GATE: PASS

Queue counts: {"blocker-may-be-gone":10,"worth-checking":3,"still-applies":10,"inconclusive":5}  False "blocker may be gone": 0
