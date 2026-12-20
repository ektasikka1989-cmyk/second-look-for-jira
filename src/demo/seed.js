'use strict';
/**
 * Demo data: 30 ideas a made-up company already tried and stopped.
 * People and the company are fictional. Each comment starts with
 * "Name (Role):" so the demo shows who decided even though the app writes it.
 */
const D = (summary, description, resolution, comments, labels = []) => ({ summary, description, resolution, comments, labels });

const SEED = [
  D('Okta SAML single sign-on for enterprise customers',
    'Enterprise prospects keep asking for SSO through their identity provider so staff do not need separate passwords.',
    "Won't Do", [
      ['Arjun Rao (Engineering Manager)', 'Estimate is 6 weeks plus the Okta enterprise connector licence.', 420],
      ['Maya Chen (Head of Product)', 'We decided not to do SSO this year because the connector licence is about $40k a year and only one deal asked for it. Revisit when 3 or more enterprise deals ask for SSO.', 400],
    ]),
  D('Dark mode for the web dashboard',
    'Several customers asked for a dark theme for night shifts.',
    'Declined', [
      ['Lena Novak (Design Lead)', 'Our design system has hard-coded colours, so theming means touching 400 components.', 300],
      ['Lena Novak (Design Lead)', 'Declined for now because the cost is too high on the current design system. Revisit after design system v3 ships with colour tokens.', 290],
    ]),
  D('Offline mode for the field technician mobile app',
    'Technicians lose signal in basements and want to keep filling job sheets.',
    'Cancelled', [
      ['Tom Becker (Mobile Lead)', 'Prototype showed sync conflicts on 18% of jobs when two people edit the same job sheet.', 250],
      ['Sofia Alvarez (Legal Counsel)', 'Storing customer addresses on the device is a problem if a phone is lost. We would need device encryption and remote wipe first.', 245],
      ['Maya Chen (Head of Product)', 'Cancelled because of the sync conflicts and the legal risk. Revisit once mobile device management is rolled out to all technicians.', 240],
    ]),
  D('Export reports to Excel',
    'Finance wants the monthly report as an Excel file instead of copying from the screen.',
    "Won't Do", [
      ['Arjun Rao (Engineering Manager)', 'The Excel library we tested needs a commercial licence for server use.', 380],
      ['Priya Nair (Finance Ops)', 'Fine for us, CSV export already opens in Excel. We decided not to pay for the library because CSV export already opens in Excel.', 375],
    ]),
  D('AI chatbot to answer customer support questions',
    'Use a large language model to reply to common tickets automatically.',
    'Rejected', [
      ['Kwame Mensah (Support Director)', 'In the pilot the bot gave a wrong refund policy answer 7 times out of 200.', 150],
      ['Sofia Alvarez (Legal Counsel)', 'Rejected because we cannot promise refund terms through an unreviewed bot. Revisit when the company AI policy is approved by legal.', 140],
    ]),
  D('Hindi and Tamil translations for the mobile app',
    'Translate the app for regional users.',
    'Cancelled', [
      ['Maya Chen (Head of Product)', 'Only 2% of sessions come from devices set to those languages, and there is no budget for professional translators this year. Cancelled. Revisit if regional sessions pass 10%.', 200],
    ]),
  D('Pay later and instalment option at checkout',
    'Let shoppers split payments into monthly instalments.',
    'Declined', [
      ['Priya Nair (Finance Ops)', 'Partner fees are 4 to 6 percent per order, which wipes out our margin on small baskets.', 330],
      ['Sofia Alvarez (Legal Counsel)', 'Declined because of the partner fees and new lending rules for digital lenders. Revisit if order value goes above 5000 rupees on average.', 320],
    ]),
  D('Slack notifications for every new order',
    'Ops wants a message in a channel when an order arrives.',
    "Won't Do", [
      ['Arjun Rao (Engineering Manager)', 'We decided to ship generic webhooks instead, so teams can send orders to Slack or anything else themselves.', 210],
    ]),
  D('Public REST API for partners',
    'Partners want to read orders and stock programmatically.',
    'Rejected', [
      ['Dev Iyer (Security Lead)', 'Security review failed: no rate limiting and API keys never expire.', 280],
      ['Maya Chen (Head of Product)', 'Rejected for now because the security review failed on rate limits and API keys that never expire. Revisit once the API gateway project lands with rate limits and key rotation.', 275],
    ]),
  D('Self-hosted Docker version for bank customers',
    'Two banks asked to run the product inside their own data centre.',
    "Won't Do", [
      ['Arjun Rao (Engineering Manager)', 'Supporting on-premise versions would need a separate release train and a support engineer per customer.', 500],
      ['Maya Chen (Head of Product)', 'We decided not to offer self-hosting because the support cost is higher than the two deals are worth.', 495],
    ]),
  D('Two-factor authentication by SMS code',
    'Add SMS one-time codes at login.',
    "Won't Do", [
      ['Dev Iyer (Security Lead)', 'SMS codes are open to SIM swap attacks. We shipped authenticator app codes in ENG-212 instead, so this is not needed.', 180],
    ]),
  D('Real-time collaborative editing of quotes',
    'Two sales reps should be able to edit the same quote at once.',
    'Cancelled', [
      ['Tom Becker (Mobile Lead)', 'Needs a CRDT engine and our quote model is not built for it. Too complex for the value.', 160],
      ['Maya Chen (Head of Product)', 'Parked because it is too complex. We added a "someone else is editing" warning instead.', 155],
    ]),
  D('Migrate CI from Jenkins to GitHub Actions',
    'Jenkins is slow and hard to maintain.',
    'Cancelled', [
      ['Dev Iyer (Security Lead)', 'Our compliance audit requires build runners inside our own network, which hosted runners do not meet.', 120],
      ['Arjun Rao (Engineering Manager)', 'Cancelled because our compliance audit needs build runners inside our own network. Revisit when self-hosted runners are approved by security.', 118],
    ]),
  D('Weekly email digest of account activity',
    'Send every user a weekly summary email.',
    "Won't Do", [
      ['Maya Chen (Head of Product)', 'We ran this as an experiment last year and 30% of recipients unsubscribed from all email. Not doing it again.', 365],
    ]),
  D('White-label branding for reseller partners',
    'Resellers want their own logo and colours on the customer portal.',
    'Declined', [
      ['Lena Novak (Design Lead)', 'Same blocker as dark mode: colours are hard-coded.', 260],
      ['Maya Chen (Head of Product)', 'Declined because resellers are 3% of revenue. Revisit if reseller revenue passes 10%.', 258],
    ]),
  D('Customer satisfaction survey after every ticket',
    'Ask a 1 to 5 question after each closed ticket.',
    "Won't Do", [
      ['Kwame Mensah (Support Director)', 'The trial got a 3% response rate and complaints about survey fatigue. We decided to survey a random 10% sample monthly instead.', 90],
    ]),
  D('Move file attachments from S3 to Google Drive',
    'Store customer attachments in Drive so staff can browse them.',
    'Rejected', [
      ['Dev Iyer (Security Lead)', 'Rejected because Drive sharing settings would make it too easy to expose customer files publicly.', 230],
    ]),
  D('Leaderboard and badges for support agents',
    'Gamify ticket handling to boost speed.',
    'Cancelled', [
      ['Kwame Mensah (Support Director)', 'Agents worried it rewards speed over quality, and HR flagged it in the staff survey. Cancelled.', 170],
    ]),
  D('Free plan for students',
    'Offer a free tier to universities to grow early adoption.',
    "Won't Do", [
      ['Priya Nair (Finance Ops)', 'The last free plan had 40% fake sign-ups and hosting cost went up 20%.', 450],
      ['Maya Chen (Head of Product)', 'We decided against a free plan because of abuse and cost. Revisit when sign-up fraud checks are in place.', 445],
    ]),
  D('In-app video tutorials',
    'Embed short how-to videos inside each screen.',
    'Cancelled', [
      ['Lena Novak (Design Lead)', 'Videos go out of date every release and re-recording is expensive. We went with help centre articles instead.', 210],
    ]),
  D('Switch office coffee and snacks vendor',
    'Team voted for a different vendor.',
    'Declined', [
      ['Rhea Kapoor (Office Manager)', 'Declined because our current contract locks us in until March 2027 with a cancellation fee. Revisit in February 2027.', 60],
    ], ['facilities']),
  D('Four-day work week pilot for the support team',
    'Trial 4 days on, 3 off for support agents.',
    'Rejected', [
      ['Kwame Mensah (Support Director)', 'Rejected because we cannot cover the 24 hour SLA with the current headcount. Revisit if we hire 4 more agents.', 100],
    ], ['people']),
  D('Replace our helpdesk tool with a cheaper one',
    'Licence renewal is expensive.',
    'Cancelled', [
      ['Priya Nair (Finance Ops)', 'Migration would cost more than 2 years of the price difference. Cancelled. Revisit at the 2027 renewal.', 140],
    ], ['procurement']),
  D('GPS tracking of delivery drivers on their personal phones',
    'Ops wants to see where drivers are during the day.',
    'Rejected', [
      ['Sofia Alvarez (Legal Counsel)', 'Tracking personal phones needs explicit consent under the data protection law and drivers can refuse. Too risky.', 75],
      ['Maya Chen (Head of Product)', 'Rejected because of the consent and privacy problems. We decided to track the delivery vans with vehicle trackers instead.', 70],
    ]),
  D('Move the monolith to Kubernetes',
    'Containerise everything and run it on Kubernetes.',
    'Cancelled', [
      ['Arjun Rao (Engineering Manager)', 'Cancelled because nobody on the team has run Kubernetes in production and the current setup is stable. Revisit if traffic triples.', 310],
    ]),
  D('Push notifications for price drops',
    'Tell shoppers when an item on their wishlist gets cheaper.',
    "Won't Do", [
      ['Tom Becker (Mobile Lead)', 'Only 11% of users allow notifications, and the last promo push raised uninstalls by 2%. Not worth it.', 130],
    ]),
  D('Delete customer data automatically after 90 days',
    'Reduce privacy risk by keeping less data.',
    'Declined', [
      ['Priya Nair (Finance Ops)', 'Invoices and payment records must be kept for 8 years for tax audits.', 50],
      ['Sofia Alvarez (Legal Counsel)', 'Declined as written because of the tax rule. We could delete non-financial data like chat logs after 90 days instead.', 48],
    ]),
  D('Bulk SMS marketing campaigns',
    'Send offers to all customers by SMS.',
    'Rejected', [
      ['Sofia Alvarez (Legal Counsel)', 'Commercial SMS needs sender registration and template approval with the telecom regulator, and most customers never opted in. Rejected.', 220],
    ]),
  D('Dynamic pricing based on demand',
    'Raise prices automatically when demand spikes.',
    'Rejected', [
      ['Maya Chen (Head of Product)', 'Rejected because the test in one city drew angry reviews about surge prices. Customer trust matters more than the 3% revenue gain.', 340],
    ]),
  D('Voice ordering through smart speakers',
    'Let customers reorder by voice.',
    'Cancelled', [
      ['Tom Becker (Mobile Lead)', 'Cancelled because fewer than 50 users linked the beta skill in 3 months.', 390],
    ]),
];

/**
 * Finished work that later made an old "no" worth a second look. Each one answers a
 * condition someone wrote down, so the re-check has a sentence it can quote.
 * `blocks` also links it in Jira as blocking that old item.
 */
const SHIPPED = [
  { summary: 'Design system v3 with colour tokens', description: 'All 400 components now read their colours from design tokens, so a new theme is a token file instead of a rewrite.', daysAgo: 20 },
  { summary: 'API gateway with rate limits and key rotation', description: 'Every partner key now has a rate limit, and keys rotate automatically every 90 days.', daysAgo: 35 },
  { summary: 'Mobile device management for all technician phones', description: 'Every technician phone is now enrolled in device management, with device encryption and remote wipe turned on.', daysAgo: 10, blocks: 'Offline mode for the field technician mobile app' },
];

module.exports = { SEED, SHIPPED };
