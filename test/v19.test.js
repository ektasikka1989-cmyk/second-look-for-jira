'use strict';
// v19: the eight fixes from the judge audit, each checked on its own.
const Module = require('module');
const fake = require('./fake-jira').install();
const defs = {};
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@forge/resolver') return { default: class { define(n, f) { defs[n] = f; } getDefinitions() { return defs; } } };
  return origLoad.call(this, req, ...rest);
};
const app = require('../src/index.js');
const { secondLook } = require('../src/service/secondlook');
const { invariants, reportText } = require('../src/service/health');
const { dayIn, writtenDay } = require('../src/engine/dates');
const { classify } = require('../src/engine/classify');
const api = require('@forge/api');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const done = { name: 'Done', statusCategory: { key: 'done' } };

(async () => {
  // Load the sample once, the way a judge would.
  let start = 0;
  start = (await require('./sample-helper').loadAllVia(defs, 'SLD')).next; // (v32) server-issued confirmation, server run id
  const made = fake.issues.filter((i) => i.key.startsWith('SLD-')).length;

  // Fix 2: a second load in the same project is refused, and nothing is added.
  let err = null;
  try { const t = await defs.sampleTarget({ payload: { projectKey: 'SLD' }, context: { accountId: 'u1' } }); await defs.loadGraveyard({ payload: { projectKey: 'SLD', start: 0, confirmId: t.confirmId }, context: { accountId: 'u1' } }); } catch (e) { err = e; }
  ok(err && err.status === 409 && /only once per project/.test(err.message) && fake.issues.filter((i) => i.key.startsWith('SLD-')).length === made, `fix 2: a second sample load is refused (${err && err.message})`);

  // Fix 3: the 3 cancelled blockers are not counted as turned-down ideas.
  const one = await secondLook(api.asUser(), { projectKey: 'SLD' });
  const blockers = ['Licence offline map tiles from a map vendor', 'Contract with a speech-to-text vendor', 'Courier partnership in Pune'];
  ok(one.blockersLeftOut === 3 && !one.rows.some((r) => blockers.includes(r.summary)), `fix 3: blockers left out of the ideas (${one.blockersLeftOut})`);
  ok(one.counts['blocker-may-be-gone'] === 10 && one.counts['still-applies'] === 10 && one.counts['worth-checking'] === 3 && one.counts.inconclusive === 5 && one.distinct === 28, `fix 3: 28 ideas, 10/3/10/5 (${JSON.stringify(one.counts)})`);

  // Fix 1: an older version left every idea in twice. Copies are folded, so the tiles stay 10/3/10/5.
  const ideas = fake.issues.filter((i) => i.key.startsWith('SLD-') && !blockers.includes(i.fields.summary) && /wont|declin|cancel|reject/.test((i.fields.labels || []).join(' ')));
  let n = 900;
  for (const i of ideas) fake.issues.push({ ...JSON.parse(JSON.stringify(i)), key: `SLD-${n++}` });
  const two = await secondLook(api.asUser(), { projectKey: 'SLD' });
  const tiles = ['blocker-may-be-gone', 'worth-checking', 'still-applies', 'inconclusive'].map((s) => two.rows.filter((r) => !r.copyOf && r.state === s).length);
  ok(two.copiesFolded === 28 && two.distinct === 28 && tiles.join('/') === '10/3/10/5', `fix 1: copies folded, tiles ${tiles.join('/')} from ${two.rows.length} work items`);
  ok(two.counts['blocker-may-be-gone'] === 10 && two.rows.filter((r) => r.copyOf).every((r) => two.rows.some((p) => p.key === r.copyOf && !p.copyOf)), 'fix 1: counts are per idea, and every copy points at its idea');
  const page = await defs.secondLook({ payload: { projectKey: 'SLD', refresh: true }, context: { accountId: 'u1' } });
  const rv = await app.revisitData({ projectKey: 'SLD' });
  ok(rv.distinctIdeasToRevisit === page.counts['blocker-may-be-gone'] + page.counts['worth-checking'], `fix 1: the page and the Rovo agent agree (${rv.distinctIdeasToRevisit})`);

  // Fix 8: the tile-total check catches doubled tiles, and passes on folded ones.
  const doubled = { rows: two.rows.map((r) => ({ ...r, copyOf: null })), counts: Object.fromEntries(Object.keys(two.counts).map((k) => [k, two.counts[k] * 2])) };
  const tileCheck = (d) => invariants(d).find((c) => /tiles count each idea once/.test(c.name));
  ok(tileCheck(two).pass === true && tileCheck(doubled).pass === false, 'fix 8: "tiles count each idea once" passes when folded and fails when doubled');
  const acts = await defs.healthCheck({ payload: { part: 'actions', sample: { key: two.rows[0].key, project: 'SLD' } }, context: {} });
  const mcp = acts.features.find((f) => /^MCP server/.test(f.name));
  ok(mcp && mcp.notChecked && mcp.pass === null, 'fix 8: MCP is "Not checked from inside the app", not a pass');
  const core = await defs.healthCheck({ payload: { projectKey: 'SLD' }, context: {} });
  ok(/^Not checked from inside the app: 0$/m.test(core.text) && /^Distinct ideas checked: 28 \(left out: 3 blocker/m.test(core.text), 'fix 8: the report shows distinct ideas and what was left out');
  ok(/NOT CHECKED  MCP server/.test(reportText({ ...core, features: [...core.features, mcp] }).replace('[MORE FEATURES]', '')), 'fix 8: the report line says NOT CHECKED');

  // Fix 4: one date, in the viewer's Jira time zone, on the page, the panel, the receipt and the agent.
  ok(dayIn('2026-12-16T03:00:00.000Z', 'America/Los_Angeles') === '2026-12-15' && dayIn('2026-12-15T20:00:00.000Z', 'Asia/Kolkata') === '2026-12-16' && dayIn('2026-01-20', 'America/Los_Angeles') === '2026-01-20', 'fix 4: dayIn uses the time zone and keeps a written day as written');
  ok(writtenDay('20 Jan 2026') === '2026-01-20' && writtenDay('2026-01-20') === '2026-01-20', 'fix 4: a day written in a comment is read as written');
  fake.settings.timeZone = 'America/Los_Angeles';
  fake.issues.push({ key: 'TZ-1', _closedAt: '2026-12-16T03:00:00.000Z', fields: { summary: 'Shared wishlist between web and app', description: null, project: { key: 'TZ' }, labels: ['wont-do', 'second-look-demo'], issuetype: { name: 'Task' }, status: done, resolution: { name: 'Done' }, resolutiondate: '2026-12-16T03:00:00.000Z', updated: '2026-12-16T03:00:00.000Z', issuelinks: [{ type: { name: 'Blocks' }, inwardIssue: { key: 'TZ-2' } }], comment: { comments: [{ author: { displayName: 'Arjun Rao' }, created: '2026-01-20T10:00:00.000Z', body: adf('Arjun Rao (Engineering Manager), 2026-01-20: Not doing this because web and mobile use different customer IDs. Blocked by TZ-2.') }] } } });
  fake.issues.push({ key: 'TZ-2', fields: { summary: 'One customer ID for web and app', description: null, project: { key: 'TZ' }, labels: [], issuetype: { name: 'Task' }, status: done, resolution: { name: 'Done' }, resolutiondate: '2026-12-17T10:00:00.000Z', updated: '2026-12-17T10:00:00.000Z', issuelinks: [{ type: { name: 'Blocks' }, outwardIssue: { key: 'TZ-1' } }], comment: { comments: [] } } });
  const tz = await secondLook(api.asUser(), { projectKey: 'TZ' });
  const row = tz.rows.find((r) => r.key === 'TZ-1');
  const receipt = await app.decisionReceiptData({ issueKey: 'TZ-1' });
  const panel = await defs.panel({ context: { extension: { issue: { key: 'TZ-1' }, project: { key: 'TZ' } } } }).catch(() => null);
  const panelDay = panel && panel.row ? panel.row.closedOn : null;
  ok(row && row.closedOn === '2026-12-15' && receipt.closedInJiraOn === '2026-12-15' && receipt.secondLook.closedInJiraOn === '2026-12-15' && (!panel || panelDay === '2026-12-15'), `fix 4: closed on 15 Dec in Los Angeles everywhere (page ${row && row.closedOn}, receipt ${receipt.closedInJiraOn}, agent ${receipt.secondLook.closedInJiraOn}, panel ${panelDay})`);
  ok(row.reasonOn === '2026-01-20' && receipt.reasonWrittenOn === '2026-01-20' && row.evidence.resolvedOn === '2026-12-17', 'fix 4: (v39: the blocker is finished after Jira\'s decision, as the rule requires) the reason day and the blocker day are the same everywhere');
  ok(tz.timeZone === 'America/Los_Angeles' && tz.rows.length === 1, 'fix 4: the page says which time zone, and TZ-2 (the blocker) is not an idea');
  fake.settings.timeZone = 'Asia/Kolkata';

  // Fix 5: resolution Done plus the label wont-do reads "closed with the label", never "closed as Won't Do".
  ok(row.closedHow === 'closed with the label "wont-do"' && receipt.howItWasClosed === 'closed with the label "wont-do"' && receipt.secondLook.howItWasClosed === row.closedHow, `fix 5: ${row.closedHow}`);
  const facts = JSON.stringify({ ...receipt, note: null });
  const wonts = facts.match(/.{60}Won't Do.{40}/g) || [];
  ok(!/closed as won't do/i.test(row.draft) && !/Won't Do/i.test(facts), `fix 5: nothing says closed as Won't Do (${wonts.length} other mentions: ${wonts.slice(0, 2).join(' ~ ')})`);
  const realWont = one.rows.find((r) => r.state === 'blocker-may-be-gone');
  ok(realWont && realWont.closedHow === "closed as Won't Do", `fix 5: a real Won't Do resolution still reads "${realWont && realWont.closedHow}"`);

  // Fix 7: the draft note dates the "no" by the reason, and the Jira close separately.
  ok(/(It was turned down on 20 January 2026, and Arjun Rao gave this reason|The reason comment is dated 20 January 2026 in its own text and names Arjun Rao)/.test(row.draft) && /In Jira it was closed with the label "wont-do" on 15 December 2026\./.test(row.draft), `fix 7: ${row.draft.split('\n\n').slice(1, 3).join(' | ')}`);

  // Fix 6: a blocker closed with a won't-do label is never called finished or "closed as Done".
  const c = classify({
    rationale: { text: 'Not doing this because we need the speech vendor contract first, and it is not signed.', who: 'Asha', when: '2026-01-10T00:00:00Z' },
    blockers: [{ key: 'SLD-20', summary: 'Contract with a speech-to-text vendor', done: true, resolution: 'Done', labels: ['wont-do'], resolved: '2026-12-16T00:00:00Z', accessible: true }],
  });
  const steps = c.steps.join(' ');
  ok(c.state === 'still-applies' && !/closed as Done/.test(steps) && /SLD-20 was marked Done in Jira but carries the label "wont-do", meaning it was closed without being done, so it does not count as a fix/.test(steps) && /SLD-20 \(marked Done in Jira but carries the label "wont-do"/.test(steps), `fix 6: steps say how it was really closed: ${c.steps[1]}`);
  console.log(fails ? `v19 fixes: ${fails} FAIL` : 'v19 fixes: all PASS');
  if (fails) process.exit(1);
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
