'use strict';
// v23: every tool quotes the written reason only, exactly as the Second Look page has it,
// even after a reconsideration note (which quotes the old reason) is posted on the item.
const Module = require('module');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  if (req === '@forge/react') return require('./ui/forge-react-mock');
  if (req === '@forge/bridge') return require('./ui/bridge-mock');
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const { decisionReceipt } = require('../src/engine/decision');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const clean = (q) => typeof q === 'string' && !/Taking a second look|It was turned down on|In Jira it was closed|is this worth reopening/i.test(q);

(async () => {
  // The engine on its own: our note and a comment after closing are never the reason.
  const issue = { fields: { summary: 'X', resolutiondate: '2026-02-01T00:00:00.000Z', comment: { comments: [
    { author: { displayName: 'Arjun' }, created: '2026-01-20T00:00:00.000Z', body: 'Not doing this because web and mobile use different customer IDs, so a cart cannot follow the shopper.' },
    { author: { displayName: 'Alex Kim' }, created: '2026-12-16T00:00:00.000Z', body: 'Taking a second look at this one. It was turned down because web and mobile use different customer IDs. Is this worth reopening?' },
    { author: { displayName: 'Alex Kim' }, created: '2026-12-17T00:00:00.000Z', body: 'We decided to revisit because the blocker is done, so let us reopen this.' },
  ] } } };
  const q = decisionReceipt(issue, { closedAt: '2026-02-01T00:00:00.000Z' }).reason.quote;
  ok(q === 'Not doing this because web and mobile use different customer IDs, so a cart cannot follow the shopper.', `engine: the reason is the comment from before closing only (${q})`);
  ok(clean(decisionReceipt(issue).reason.quote), 'engine: without a closing time, our own note is still never the reason');

  let start = 0;
  start = (await require('./sample-helper').loadAllVia(defs, 'DEMO')).next; // (v32) server-issued confirmation, server run id
  const page = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  const row = page.rows.find((r) => r.state === 'blocker-may-be-gone' && !r.copyOf);
  // Post the ready note on it, as the page does, and an edited note that doesn't start with our words.
  // Two presses, like the page: Prepare, then Post.
  const postTwoStep = async (text) => {
    const p = await defs.prepareReconsider({ payload: { key: row.key, text }, context: { accountId: 'u1' } });
    return defs.postReconsider({ payload: { key: row.key, text: p.text, proposalId: p.proposalId, confirmedWeak: true }, context: { accountId: 'u1' } });
  };
  await postTwoStep(row.draft);
  await postTwoStep(`Hi team, we decided to look again because ${row.reason}`);

  const rc = await app.decisionReceiptData({ issueKey: row.key });
  ok(rc.reasonQuote === rc.secondLook.originalReason && clean(rc.reasonQuote), `get-decision-receipt: reasonQuote is the written reason only, the same as secondLook.originalReason ("${String(rc.reasonQuote).slice(0, 60)}…")`);
  const fp = await app.findPriorArtData({ idea: row.summary, projectKey: 'DEMO' });
  const hit = fp.matches.find((m) => m.issue === row.key);
  ok(hit && hit.reasonQuote === hit.secondLook.originalReason && clean(hit.reasonQuote), 'find-prior-art: reasonQuote is the written reason only, the same as secondLook.originalReason');
  ok(fp.matches.every((m) => !m.secondLook || m.reasonQuote === (m.secondLook.originalReason || null)), 'find-prior-art: every match quotes the same reason as its Second Look check');
  const rv = await app.revisitData({ projectKey: 'DEMO' });
  const cand = rv.candidates.find((c) => c.issue === row.key);
  ok(cand && cand.originalReason === row.reason && clean(cand.originalReason), 'find-revisit-candidates: originalReason is the written reason only');
  const again = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  const after = again.rows.find((r) => r.key === row.key);
  ok(after && after.reason === row.reason && after.state === row.state, 'the page: posting notes changes neither the reason nor the verdict');
  const panel = await defs.panel({ context: { extension: { issue: { key: row.key }, project: { key: 'DEMO' } } } });
  ok(panel.row && panel.row.reason === row.reason, 'the work item panel quotes the same reason');

  // The 3 tools as MCP clients and Rovo get them: a readable answer first, then the same fields as JSON.
  const present = require('../src/service/present');
  const noJson = (t) => !/\{"|\[\{|"[A-Za-z]+":|\u2014/.test(t);
  const tools = [
    ['get-decision-receipt', () => app.decisionReceiptAction({ issueKey: row.key }), () => app.decisionReceiptData({ issueKey: row.key })],
    ['find-revisit-candidates', () => app.revisitAction({ projectKey: 'DEMO' }), () => app.revisitData({ projectKey: 'DEMO' })],
    ['find-prior-art', () => app.findPriorArtAction({ idea: row.summary, projectKey: 'DEMO' }), () => app.findPriorArtData({ idea: row.summary, projectKey: 'DEMO' })],
  ];
  const shown = {};
  for (const [name, text, data] of tools) {
    const out = await text();
    const want = await data();
    const readable = present.readableOf(out);
    shown[name] = readable;
    ok(typeof out === 'string' && readable.length > 40 && noJson(readable), `${name}: the answer starts with readable text, with no raw JSON and no em-dash`);
    const back = present.fieldsOf(out);
    ok(back && JSON.stringify(Object.keys(back)) === JSON.stringify(Object.keys(want)), `${name}: the same fields as before follow in one JSON block`);
  }
  ok(shown['get-decision-receipt'].startsWith(`**${row.key} · ${row.summary}**\n\nVerdict: **Blocker may be gone**. `) && /\*\*Why it was turned down\*\*\n- "/.test(shown['get-decision-receipt']) && /\*\*How it was closed\*\*/.test(shown['get-decision-receipt']) && /\*\*Draft note \(not posted\)\*\*/.test(shown['get-decision-receipt']), 'get-decision-receipt: bold title with key and summary, the verdict first, then the quoted reason, how it was closed and the draft note');
  ok(/\n1\. \*\*[A-Z]+-\d+ · /.test(shown['find-revisit-candidates']) && /\*\*Ready to reopen: the blocker may be gone\*\*/.test(shown['find-revisit-candidates']) && /_Order: /.test(shown['find-revisit-candidates']), 'find-revisit-candidates: grouped by verdict, a numbered list with one bold title per idea, and the order said');
  ok(new RegExp(`\\n1\\. \\*\\*${row.key} · `).test(shown['find-prior-art']) && /: Blocker may be gone/.test(shown['find-prior-art']), 'find-prior-art: a numbered list, one bold title per idea with its verdict');
  const bad = await app.decisionReceiptAction({ issueKey: 'DROP TABLE' });
  ok(/^\*\*Second Look could not answer\*\*/.test(bad) && present.fieldsOf(bad).error, 'a bad key gives a readable error, with the error field kept');
  const h = await defs.healthCheck({ payload: { part: 'actions', sample: { key: row.key, summary: row.summary, project: 'DEMO', state: row.state, reasonBy: row.reasonBy, reasonOn: row.reasonOn, closedOn: row.closedOn } }, context: { accountId: 'u1' } });
  const hr = (h.features || []).find((f) => /get-decision-receipt/.test(f.name));
  ok(hr && hr.pass && hr.output.some((l) => /^Readable answer first: yes/.test(l)), 'health: the receipt tool is checked through the real handler, readable answer first');
  if (process.env.SHOW) console.log(`\n${shown['get-decision-receipt']}\n\n${shown['find-revisit-candidates']}\n\n${shown['find-prior-art']}\n`);

  console.log(fails ? `v23: ${fails} FAILED` : 'v23: all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
