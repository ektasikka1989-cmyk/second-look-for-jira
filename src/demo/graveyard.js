'use strict';
/**
 * The sample data: 28 ideas a made-up company turned down, for testing Second Look on a fresh site.
 *   10 whose blocker was really fixed since          -> expect Blocker may be gone
 *    3 where something changed but nothing proves the blocker is gone -> expect Worth checking
 *      (2 name a date that has now passed, 1 has a comment after it was closed)
 *   10 whose reason still stands (3 of them are linked to a blocker that was CANCELLED, not fixed)
 *                                                    -> expect Still applies
 *    5 with no usable reason                         -> expect No reason written
 * People and the company are fictional. "{B}" in a reason becomes the blocker's real key, and "{DATE:n}"
 * becomes the date n days before the sample is loaded, so a "date has passed" reason works whenever it is loaded.
 * "after" comments are posted after the item is closed.
 */

// Work items that were finished for real (resolution Done). They remove old blockers.
const FIXED = [
  { id: 'android-keys', summary: 'Android 15 hardware-backed key storage in the mobile app', description: 'The app now keeps signing keys in hardware-backed storage on Android 15 devices.' },
  { id: 'payments-3ds', summary: 'Upgrade payment library to v5 with 3-D Secure 2', description: 'Payment library v5 is live and supports 3-D Secure 2 for stored cards.' },
  { id: 'eu-region', summary: 'EU hosting region for customer data', description: 'Customer data for EU accounts is now stored only in the Frankfurt region.' },
  { id: 'bulk-api', summary: 'Bulk orders API endpoint', description: 'Partners can fetch up to 5,000 orders per call.' },
  { id: 'search-cluster', summary: 'Move search to the new cluster', description: 'Search runs on the new cluster with room to index file contents.' },
  { id: 'a11y', summary: 'Accessibility fixes in the design system', description: 'Colour contrast and keyboard navigation now pass WCAG 2.1 AA.' },
  { id: 'soc2', summary: 'SOC 2 Type II report', description: 'The auditor issued our SOC 2 Type II report.' },
  { id: 'webhook-retry', summary: 'Retry queue for webhooks', description: 'Webhooks to slow endpoints are now retried for 24 hours instead of dropped.' },
  { id: 'image-cdn', summary: 'Image CDN with automatic resizing', description: 'Images are resized for each device by the CDN.' },
  { id: 'customer-id', summary: 'One customer ID across web and mobile', description: 'Web and mobile now share one customer ID.' },
];

// Work items that were closed WITHOUT being done. Linked as blockers, they must never count as a fix.
const CANCELLED = [
  { id: 'map-licence', summary: 'Licence offline map tiles from a map vendor', outcome: "Won't Do", comments: [['Ravi Menon (Operations Head)', 'Not doing this because the map vendor wanted a five-year contract we cannot commit to.', 300]] },
  { id: 'speech-vendor', summary: 'Contract with a speech-to-text vendor', outcome: 'Cancelled', comments: [['Asha Rao (Support Lead)', 'Cancelled because none of the vendors could keep recordings inside India, which our customers require.', 250]] },
  { id: 'pune-courier', summary: 'Courier partnership in Pune', outcome: 'Declined', comments: [['Ravi Menon (Operations Head)', 'Declined because the courier cannot cover our pin codes before 6 pm, so same-day is not possible.', 200]] },
];

const G = (expect, summary, outcome, comments, link, linkInText, after) => ({ expect, summary, outcome, comments, link, linkInText, after });

const GRAVEYARD = [
  // ---- Blocker may be gone (10) ----
  G('blocker-may-be-gone', 'Single sign-on with SAML in the mobile app', 'Rejected', [
    ['Dev Iyer (Security Lead)', 'Android 9 devices cannot keep the SAML signing key in hardware-backed storage, and we will not accept software keys for login.', 400],
    ['Maya Chen (Head of Product)', 'Rejected because the app cannot store signing keys in hardware on our devices. Blocked until hardware-backed key storage is supported.', 395],
  ], 'android-keys'),
  G('blocker-may-be-gone', 'Save cards for one-click checkout', 'Declined', [
    ['Priya Nair (Finance Ops)', 'Declined because our payment library cannot do 3-D Secure 2, which card networks now require for stored cards.', 300],
  ], 'payments-3ds'),
  G('blocker-may-be-gone', 'Sell to German public-sector customers', 'Rejected', [
    ['Sofia Alvarez (Legal Counsel)', 'Rejected because tenders require customer data to stay in the EU and we only host in the US.', 280],
  ], 'eu-region'),
  G('blocker-may-be-gone', 'Nightly sync with the partner ERP', 'Cancelled', [
    ['Arjun Rao (Engineering Manager)', 'Cancelled because syncing 40,000 orders one call at a time takes 6 hours and hits the rate limit. Blocked by {B}.', 260],
  ], 'bulk-api', true),
  G('blocker-may-be-gone', 'Search inside attachments', "Won't Do", [
    ['Arjun Rao (Engineering Manager)', 'Not doing this now because the old search cluster is out of disk and cannot index file contents. Waiting on {B} first.', 240],
  ], 'search-cluster', true),
  G('blocker-may-be-gone', 'Bid for the government accessibility tender', 'Declined', [
    ['Lena Novak (Design Lead)', 'Declined because we fail the WCAG 2.1 AA audit on colour contrast and keyboard navigation.', 220],
  ], 'a11y'),
  G('blocker-may-be-gone', 'Enterprise plan for banks', 'Rejected', [
    ['Maya Chen (Head of Product)', 'Rejected for now because every bank asked for a SOC 2 Type II report and we do not have one.', 350],
  ], 'soc2'),
  G('blocker-may-be-gone', 'Real-time stock alerts to suppliers', 'Cancelled', [
    ['Tom Becker (Mobile Lead)', 'Cancelled because webhooks are dropped when a supplier endpoint is slow, so alerts would be lost.', 200],
  ], 'webhook-retry'),
  G('blocker-may-be-gone', 'High-resolution product zoom', 'Declined', [
    ['Lena Novak (Design Lead)', 'Declined because full-size images would triple page load time on mobile without resizing.', 180],
  ], 'image-cdn'),
  G('blocker-may-be-gone', 'Shared cart between web and app', "Won't Do", [
    ['Arjun Rao (Engineering Manager)', 'Not doing this because web and mobile use different customer IDs, so a cart cannot follow the shopper.', 330],
  ], 'customer-id'),

  // ---- Worth checking (3) ----
  G('worth-checking', 'Same-day pickup for returns', 'Declined', [
    ['Ravi Menon (Operations Head)', 'Declined until the new Bengaluru warehouse opens on {DATE:40}, because before that we have no space to sort returns on the same day.', 230],
  ]),
  G('worth-checking', 'Price-match guarantee', 'Rejected', [
    ['Priya Nair (Finance Ops)', 'Rejected because our supplier contracts fix our prices until {DATE:20}, so we cannot match a lower price before then.', 250],
  ]),
  G('worth-checking', 'Apple Pay at checkout', "Won't Do", [
    ['Arjun Rao (Engineering Manager)', 'Not doing this because our payment provider does not support Apple Pay in India, and we cannot switch providers this year.', 270],
  ], null, false, [
    ['Priya Nair (Finance Ops)', 'Our payment provider announced Apple Pay support for India last week, so this blocker may be resolved.'],
  ]),

  // ---- Still applies (10) ----
  G('still-applies', 'Offline maps for delivery drivers', "Won't Do", [
    ['Tom Becker (Mobile Lead)', 'Not doing this because we have no licence to store map tiles on phones, and the vendor deal fell through.', 150],
  ], 'map-licence'),
  G('still-applies', 'Voice notes on support tickets', 'Cancelled', [
    ['Kwame Mensah (Support Director)', 'Cancelled because agents cannot listen to calls all day and we have no speech-to-text vendor to transcribe them.', 140],
  ], 'speech-vendor'),
  G('still-applies', 'Same-day delivery in Pune', 'Declined', [
    ['Priya Nair (Finance Ops)', 'Declined because we have no courier partner in Pune and running our own vans costs too much.', 120],
  ], 'pune-courier'),
  G('still-applies', 'Accept crypto payments at checkout', 'Rejected', [
    ['Sofia Alvarez (Legal Counsel)', 'Rejected because the regulator has not said how crypto payments are taxed, and the legal risk is too high.', 210],
  ]),
  G('still-applies', 'Self-service kiosks in every store', 'Declined', [
    ['Priya Nair (Finance Ops)', 'Declined because the hardware costs too much for stores with fewer than 200 orders a day.', 190],
  ]),
  G('still-applies', 'Customer community forum', "Won't Do", [
    ['Kwame Mensah (Support Director)', 'Not doing this because we have no headcount to moderate a public forum, and spam would hurt the brand.', 170],
  ]),
  G('still-applies', 'Referral bonus for new customers', 'Cancelled', [
    ['Priya Nair (Finance Ops)', 'Cancelled because the last referral scheme was 35% fake accounts and the fraud checks cannot tell them apart.', 160],
  ]),
  G('still-applies', 'Native Windows desktop app', 'Rejected', [
    ['Maya Chen (Head of Product)', 'Rejected because only 2% of sessions come from desktop and we cannot staff a third app.', 310],
  ]),
  G('still-applies', '24-hour live chat support', 'Declined', [
    ['Kwame Mensah (Support Director)', 'Declined because night shifts need 6 more agents and there is no budget for them this year.', 130],
  ]),
  G('still-applies', 'Automatic translation of support replies', 'Rejected', [
    ['Sofia Alvarez (Legal Counsel)', 'Rejected because our contracts do not allow sending customer messages to a third-party translation service.', 110],
  ]),

  // ---- No reason written (5) ----
  G('inconclusive', 'Loyalty points on every order', 'Cancelled', []),
  G('inconclusive', 'Gift wrapping option', 'Declined', [['Maya Chen (Head of Product)', 'Not now.', 90]]),
  G('inconclusive', 'Dark patterns review of the sign-up flow', "Won't Do", [['Arjun Rao (Engineering Manager)', 'Closed, see the meeting.', 85]]),
  G('inconclusive', 'Shared shopping cart for web and app users', 'Cancelled', [['Rhea Kapoor (Product Operations)', 'Thanks everyone for the long discussion on this one today, really useful.', 80]]),
  G('inconclusive', 'Rename the Pro plan to Plus', 'Rejected', [['Maya Chen (Head of Product)', 'We talked it over in the pricing review and decided to leave the names as they are.', 70]]),
];

module.exports = { FIXED, CANCELLED, GRAVEYARD };
