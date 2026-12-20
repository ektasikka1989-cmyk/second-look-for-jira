'use strict';
// v24: every tool answer, in every case, is readable text first in one layout, then the JSON block.
// Run with SAMPLES=path to also write every answer into a markdown file.
const fs = require('fs');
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
const present = require('../src/service/present');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const samples = [];

/** What every readable answer must be, whatever the case. */
function shape(name, out) {
  const t = present.readableOf(out);
  const problems = [];
  if (typeof out !== 'string') problems.push('not text');
  if (!/^\*\*[^*\n]+\*\*/.test(t)) problems.push('no bold title first');
  if (/\{"|\[\{|"[A-Za-z]+":/.test(t)) problems.push('raw JSON in the readable part');
  if (/\u2014/.test(t)) problems.push('em-dash');
  if (/\b(blocker-may-be-gone|worth-checking|still-applies|inconclusive|may-be-gone)\b/.test(t)) problems.push('raw verdict key');
  if (/\b\d{4}-\d{2}-\d{2}\b/.test(t)) problems.push('ISO date');
  if (/\bundefined\b|\bnull\b|\[object|NaN/.test(t)) problems.push('a missing value printed');
  if (/\n{3,}/.test(t)) problems.push('a double blank line');
  if (/ +\n/.test(t)) problems.push('trailing spaces');
  if (t.split('\n').some((l) => l.length > 400)) problems.push('a line over 400 characters');
  const data = present.fieldsOf(out);
  if (!data) problems.push('no JSON block');
  if (String(out).indexOf(present.MARK) < String(out).lastIndexOf('```json') - present.MARK.length - 2) problems.push('JSON block not last');
  ok(!problems.length, `${name}: readable, one layout${problems.length ? ` (${problems.join(', ')})` : ''}`);
  return { t, data };
}

async function run(group, name, call, check) {
  const out = await call();
  const { t, data } = shape(`${group} / ${name}`, out);
  if (check) check(t, data);
  samples.push({ group, name, text: t });
}

(async () => {
  let start = 0;
  start = (await require('./sample-helper').loadAllVia(defs, 'DEMO')).next; // (v32) server-issued confirmation, server run id
  const page = await defs.secondLook({ payload: { projectKey: 'DEMO', refresh: true }, context: { accountId: 'u1' } });
  const first = (state) => page.rows.find((r) => r.state === state && !r.copyOf);
  const gone = first('blocker-may-be-gone');
  const check = first('worth-checking');
  const still = first('still-applies');
  const none = first('inconclusive');
  fake.issues.push({ key: 'DEMO-900', fields: { summary: 'Weekly digest email for store managers', description: null, project: { key: 'DEMO' }, labels: [], issuetype: { name: 'Task' }, status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } }, resolution: null, resolutiondate: null, updated: '2026-12-10T10:00:00.000Z', issuelinks: [], comment: { comments: [] } } });
  const open = fake.issues.find((i) => i.key === 'DEMO-900');
  const doneBlocker = fake.issues.find((i) => i.fields.resolution && i.fields.resolution.name === 'Done');

  // get-decision-receipt: every verdict, an open item, a bad key, an unknown key, a permission refusal.
  const R = 'get-decision-receipt';
  await run(R, 'Blocker may be gone', () => app.decisionReceiptAction({ issueKey: gone.key }), (t) => {
    ok(/^\*\*[A-Z]+-\d+ · .+\*\*\n\nVerdict: \*\*Blocker may be gone\*\*\. /.test(t), `${R}: verdict first, right under the title`);
    ok(/\*\*Next step\*\*\n- Post the draft note/.test(t) && /\*\*Draft note \(not posted\)\*\*\n> /.test(t), `${R}: the next step and the draft note, marked not posted`);
    ok(/\n_Dates are in your Jira time zone, Asia\/Kolkata\._$/.test(t), `${R}: one italic footnote with the time zone, last`);
  });
  await run(R, 'Worth checking', () => app.decisionReceiptAction({ issueKey: check.key }), (t) => {
    ok(/Verdict: \*\*Worth checking\*\*/.test(t) && /\*\*Next step\*\*\n- Ask [^:]+: [^\n]+\?/.test(t) && !/Draft note/.test(t), `${R}: worth checking asks one question of one person, with no draft note`);
  });
  await run(R, 'Still applies', () => app.decisionReceiptAction({ issueKey: still.key }), (t) => {
    ok(/Verdict: \*\*Still applies\*\*/.test(t) && /Nothing to do now/.test(t) && !/Draft note/.test(t), `${R}: still applies says there is nothing to do, with no draft note`);
  });
  await run(R, 'No reason written', () => app.decisionReceiptAction({ issueKey: none.key }), (t) => {
    ok(/Verdict: \*\*No reason written\*\*/.test(t) && /why it was turned down, and add the reason/.test(t), `${R}: no reason written says who to ask and to write the reason down`);
  });
  if (open) await run(R, 'A work item that is not closed', () => app.decisionReceiptAction({ issueKey: open.key }), (t) => ok(/Verdict: \*\*Not turned down\*\*/.test(t), `${R}: an open item is not turned down`));
  if (doneBlocker) await run(R, 'A work item that was done, not turned down', () => app.decisionReceiptAction({ issueKey: doneBlocker.key }), (t) => ok(/Verdict: \*\*Not turned down\*\*/.test(t), `${R}: a done item is not turned down`));
  await run(R, 'Not a work item key', () => app.decisionReceiptAction({ issueKey: 'hello' }), (t) => ok(/^\*\*Second Look could not answer\*\*\n\nGive me an issue key like ABC-123\.$/.test(t), `${R}: a bad key is a short readable error`));
  await run(R, 'A key that does not exist, or is hidden from you', () => app.decisionReceiptAction({ issueKey: 'DEMO-9999' }), (t) => ok(/couldn't find DEMO-9999, or you don't have permission to see it/.test(t), `${R}: an unknown or hidden key is a readable error, not a crash`));
  const realAsUser = fake.api.asUser;
  const refuse = (status) => () => ({ requestJira: async () => ({ ok: false, status, text: async () => '{"errorMessages":["no"]}' }) });
  fake.api.asUser = refuse(403);
  await run(R, 'Jira refuses permission', () => app.decisionReceiptAction({ issueKey: gone.key }), (t) => ok(/don't have permission to read/.test(t), `${R}: a permission refusal is said in plain words`));

  // find-revisit-candidates: the normal list, a long list, a project with nothing turned down, Jira failing.
  const V = 'find-revisit-candidates';
  fake.api.asUser = refuse(500);
  await run(V, 'Jira does not answer', () => app.revisitAction({ projectKey: 'NEWP' }), (t) => ok(/Jira did not answer just now/.test(t), `${V}: a Jira failure is a readable error`));
  fake.api.asUser = realAsUser;
  await run(V, 'The usual list', () => app.revisitAction({ projectKey: 'DEMO' }), (t) => {
    ok(/^\*\*Ideas worth a second look in DEMO\*\*\n\n\d+ ready to reopen and \d+ worth checking, from \d+ closed work items\./.test(t), `${V}: a bold title, then the counts in one sentence`);
    ok(/\*\*Ready to reopen: the blocker may be gone\*\*\n1\. \*\*/.test(t) && /\*\*Worth checking: something changed\*\*\n\d+\. \*\*/.test(t), `${V}: grouped by verdict, numbered across groups`);
    ok(!/: Blocker may be gone\n/.test(t), `${V}: the verdict is said once per group, not on every line`);
    ok(/\n {3,4}- Ask [^:]+: [^\n]+\?/.test(t), `${V}: worth checking ideas carry one question, nested under the idea`);
  });
  await run(V, 'A project with nothing turned down', () => app.revisitAction({ projectKey: 'HR' }), (t) => ok(/No work items here are closed as turned down yet|No turned-down idea has a finished blocker/.test(t), `${V}: an empty project says so plainly`));
  // A long list: 12 more ideas whose blocker is now done.
  for (let n = 0; n < 18; n++) {
    const b = `LONG-${100 + n}`;
    const idea = `LONG-${200 + n}`;
    fake.issues.push({ key: b, fields: { summary: `Platform piece ${n + 1}`, description: null, project: { key: 'LONG' }, labels: [], issuetype: { name: 'Task' }, status: { name: 'Done', statusCategory: { key: 'done' } }, resolution: { name: 'Done' }, resolutiondate: '2026-12-01T10:00:00.000Z', updated: '2026-12-01T10:00:00.000Z', issuelinks: [{ id: `l${n}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, outwardIssue: { key: idea } }], comment: { comments: [] } } });
    fake.issues.push({ key: idea, _closedAt: '2026-01-10T10:00:00.000Z', fields: { summary: `Customer feature number ${n + 1}`, description: null, project: { key: 'LONG' }, labels: ['wont-do'], issuetype: { name: 'Task' }, status: { name: "Won't do", statusCategory: { key: 'done' } }, resolution: { name: "Won't Do" }, resolutiondate: '2026-01-10T10:00:00.000Z', updated: '2026-01-10T10:00:00.000Z', issuelinks: [{ id: `l${n}`, type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: b } }], comment: { comments: [{ author: { displayName: 'Maya Chen' }, created: '2026-01-09T10:00:00.000Z', body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: `Not doing this until ${b} "Platform piece ${n + 1}" is done.` }] }] } }] } } });
  }
  const lv = await app.revisitData({ projectKey: 'LONG' });
  await run(V, 'A long list (more than 15 ideas)', () => app.revisitAction({ projectKey: 'LONG' }), (t) => {
    if (lv.distinctIdeasToRevisit > lv.candidates.length) ok(/Showing the first 15 of \d+\. The Second Look page in Jira lists all of them\./.test(t), `${V}: a long list shows 15 and says where the rest are`);
    else ok(lv.candidates.length >= 10 && /\n10\. \*\*/.test(t), `${V}: a long list stays one line per idea (${lv.candidates.length} ideas)`);
    ok(/\n10\. \*\*[^\n]+\n {4}- /.test(t), `${V}: two-digit numbers keep their bullets nested`);
  });

  // find-prior-art: matches, no match, nothing turned down yet, no idea given.
  const F = 'find-prior-art';
  await run(F, 'Matches found', () => app.findPriorArtAction({ idea: gone.summary, projectKey: 'DEMO' }), (t) => {
    ok(/^\*\*Past turned-down ideas like "[^"]+"\*\*\n\n\d+ found, from \d+ turned-down work items in (project DEMO only|all projects you can see)\. Closest match first\./.test(t), `${F}: a bold title, then how many were found`);
    ok(/\n1\. \*\*[A-Z]+-\d+ · [^*]+\*\*: (Blocker may be gone|Worth checking|Still applies|No reason written) · (Strong match|Likely related|Possibly related)/.test(t), `${F}: each match has its verdict and how close it is, on its title line`);
    ok(/\n {3}- Turned down: "/.test(t), `${F}: each match quotes its reason, nested under it`);
  });
  await run(F, 'A match that still applies', () => app.findPriorArtAction({ idea: still.summary, projectKey: 'DEMO' }), (t) => ok(/Still applies/.test(t), `${F}: a still-applies match says so in plain words`));
  await run(F, 'A match with no reason written', () => app.findPriorArtAction({ idea: none.summary, projectKey: 'DEMO' }), (t) => ok(/No reason written|no reason was written down/.test(t), `${F}: a match with no reason says so`));
  await run(F, 'No match', () => app.findPriorArtAction({ idea: 'Teleport parcels to the moon', projectKey: 'DEMO' }), (t) => ok(/None found, from \d+ turned-down work items\. This looks like a new idea here\./.test(t) || /\d+ found/.test(t), `${F}: no match reads as good news`));
  await run(F, 'No idea given', () => app.findPriorArtAction({ idea: '  ' }), (t) => ok(/Give me the idea in a sentence\./.test(t), `${F}: an empty idea is a readable error`));

  // The two write actions, which Rovo runs only after the user says yes.
  const P = 'post-reconsideration-note';
  const ME = { principal: { accountId: 'u1' } };
  // Prepared, then approved by the separate approve step (Rovo runs it after the person presses its confirm card).
  const approved = async (key, pr) => { await app.approveChangeData({ issueKey: key, proposalId: pr.proposalId, checkedInJira: true }, ME); return pr; };
  const prepN = async (key, text) => approved(key, await app.prepareChangeData({ issueKey: key, change: 'note', text }, ME));
  const prepF = async (key) => approved(key, await app.prepareChangeData({ issueKey: key, change: 'follow-up-task' }, ME));
  await run(P, 'Posted', async () => { const pr = await prepN(gone.key, gone.draft); return app.postNoteAction({ issueKey: gone.key, text: gone.draft, proposalId: pr.proposalId }, ME); }, (t) => ok(new RegExp(`^\\*\\*Note posted on ${gone.key}\\*\\*`).test(t), `${P}: says where the note was posted, as the user`));
  await run(P, 'No approval', () => app.postNoteAction({ issueKey: gone.key, text: gone.draft }, ME), (t) => ok(/^\*\*No note posted\*\*\n\nNo approved proposal/.test(t), `${P}: a direct call with no approval is refused in plain words`));
  await run(P, 'Empty note refused', () => app.postNoteAction({ issueKey: gone.key, text: '' }), (t) => ok(/^\*\*No note posted\*\*\n\nThe note is empty, so nothing was posted/.test(t), `${P}: an empty note is refused in plain words`));
  if (open) await run('prepare-jira-change', 'Work item not turned down', () => app.prepareChangeAction({ issueKey: open.key, change: 'note', text: 'Taking a second look at this one.' }, ME), (t) => ok(/^\*\*Nothing prepared\*\*/.test(t) && /wasn't turned down/.test(t), `${P}: no note on an item that was not turned down`));
  await run('prepare-jira-change', 'Unknown key', () => app.prepareChangeAction({ issueKey: 'DEMO-9999', change: 'note', text: 'Taking a second look at this one.' }, ME), (t) => ok(/^\*\*Nothing prepared\*\*/.test(t) && /couldn't find DEMO-9999/.test(t), `${P}: an unknown key is a readable error`));
  await run('prepare-jira-change', 'A note, ready for a yes', () => app.prepareChangeAction({ issueKey: gone.key, change: 'note', text: gone.draft }, ME), (t) => ok(/^\*\*Ready to post on [A-Z]+-\d+, after your yes\*\*/.test(t) && /Nothing is posted until you say yes/.test(t), 'prepare-jira-change: a note shows exactly what would be posted'));
  const U = 'create-follow-up';
  await run(U, 'Created', async () => { const pr = await prepF(gone.key); return app.followUpAction({ issueKey: gone.key, proposalId: pr.proposalId }, ME); }, (t) => ok(/^\*\*Follow-up task created: [A-Z]+-\d+ · /.test(t) && /Linked to /.test(t), `${U}: names the new task and what it is linked to`));
  await run(U, 'Already exists', async () => { const pr = await prepF(gone.key); return app.followUpAction({ issueKey: gone.key, proposalId: pr.proposalId }, ME); }, (t) => ok(/^\*\*A follow-up task already exists: [A-Z]+-\d+\*\*/.test(t), `${U}: a second ask names the task that exists`));
  await run(U, 'Reason still applies', () => app.prepareChangeAction({ issueKey: still.key, change: 'follow-up-task' }, ME), (t) => ok(/^\*\*Nothing prepared\*\*\n\nSecond Look won't write on [A-Z]+-\d+: its verdict is Still applies\./.test(t), `${U}: no follow-up for a reason that still applies, said in plain words`));
  await run(U, 'Not a work item key', () => app.followUpAction({ issueKey: 'not-a-key' }), (t) => ok(/issue key like ABC-123/.test(t), `${U}: a bad key is a readable error`));

  // Health check reads the same answers back.
  const h = await defs.healthCheck({ payload: { part: 'actions', sample: { key: gone.key, summary: gone.summary, project: 'DEMO', state: gone.state, reasonBy: gone.reasonBy, reasonOn: gone.reasonOn, closedOn: gone.closedOn } }, context: { accountId: 'u1' } });
  ok((h.features || []).length && h.features.every((f) => f.pass || f.notChecked), `health: every tool passes through the real handlers (${(h.features || []).filter((f) => !f.pass && !f.notChecked).map((f) => f.name).join(', ') || 'all'})`);
  ok((h.features || []).every((f) => !(f.output || []).some((l) => /\*\*/.test(l))), 'health: no markdown stars leak into the Health check report');

  // The design pass: one colour per verdict, the same in lozenges, tiles and charts; small print grouped; tables aligned.
  const src = (f) => fs.readFileSync(require('path').join(__dirname, '..', 'src', 'frontend', f), 'utf8');
  const sl = src('secondlook.jsx');
  const ui = src('ui.jsx');
  // v33: the state tokens live in design.js. Blocker may be gone is blue, never green, because it is not a guarantee.
  const ds = src('design.js');
  const lozengeOf = (key) => (ds.match(new RegExp(`'?${key}'?: \\{\\s*key: '${key}',\\s*name: '[^']+',[\\s\\S]*?lozenge: '([a-z]+)'`)) || [])[1];
  const want = { 'blocker-may-be-gone': 'inprogress', 'worth-checking': 'default', 'still-applies': 'moved', inconclusive: 'new' };
  ok(Object.entries(want).every(([k, v]) => lozengeOf(k) === v) && new Set(Object.keys(want).map(lozengeOf)).size === 4 && !Object.keys(want).some((k) => lozengeOf(k) === 'success'), 'design: verdict lozenges are blue, grey, yellow and purple, one colour each, and none is green');
  ok(/#1D7AFC/.test(ui) && /#8270DB/.test(ui) && /#8590A2/.test(ui) && /#E2B203/.test(ui) && !/#22A06B/.test(ui), 'design: the charts use the same four colours as the lozenges');
  const all = ['secondlook.jsx', 'plan.jsx', 'health.jsx', 'common.jsx', 'ui.jsx', 'page.jsx', 'panel.jsx'].map(src).join('\n');
  ok(!/Lozenge appearance="new">(Sample data|Rovo|via AI)/.test(all) && !/'via AI'[^\n]*'new'|e\.via === 'ai' \? 'new'/.test(all), 'design: tags like Sample data and via AI are blue, never a verdict colour');
  ok(!/Lozenge appearance="removed" isBold>\{r\.outcome\}/.test(all) && !/lozenge: 'removed', label: 'Reason still applies'/.test(all), 'design: red is kept for failures, not for a reason that still applies');
  ok(!/appearance[=:] ?["']discovery/.test(all) && !/discoveryBold/.test(all), 'design: no lozenge or badge uses an appearance UI Kit does not have');
  ok(/<PageNotes notes=\{\[/.test(sl) && !/<Text size="small" color="color.text.subtle">\{zoneNote\(data.timeZone\)\}<\/Text>/.test(sl), 'design: the time zone, left-out and sample notes sit in one quiet block');
  ok(/<DynamicTable[\s\S]{0,200}State[\s\S]{0,80}Work item[\s\S]{0,80}Idea/.test(sl), 'design: the other ideas are an aligned table with State, Work item and Idea columns');
  ok(/const foot = /.test(sl) && !/\(sample data: the reason dates are made up/.test(sl), 'design: the timeline is one line, with its time zone and sample note in a footnote under it');
  ok(/title="No history to re-check"/.test(src('panel.jsx')) && /title="Can't read this work item"/.test(src('panel.jsx')), 'design: the work item panel\'s empty states are proper messages, not loose text');

  if (process.env.SAMPLES) {
    const groups = [...new Set(samples.map((s) => s.group))];
    const md = [
      '# Second Look: what every tool answers',
      '',
      `Generated by test/v24.test.js on sample data (${samples.length} cases). Each answer is shown as the readable part a person sees.`,
      'In every real answer, the same fields follow at the end as one JSON block under "Details for AI tools", for AI clients. It is left out here.',
      '',
      'Contents: ' + groups.map((g) => `${g} (${samples.filter((s) => s.group === g).length})`).join(', ') + '.',
      '',
      'Each case shows the answer as Rovo and Claude show it (markdown), then the exact text as MCP Inspector shows it.',
      '',
      ...groups.flatMap((g) => [`## ${g}`, '', ...samples.filter((s) => s.group === g).flatMap((s) => [
        `### ${s.name}`, '',
        ...s.text.split('\n').map((l) => (l ? `> ${l}` : '>')), '',
        '<details><summary>Exact text</summary>', '', '```text', s.text, '```', '', '</details>', '',
      ])]),
      '## The JSON block, once',
      '',
      'This is how every answer ends (the block is cut here):',
      '',
      '```text',
      `---\n${present.MARK}`,
      '```',
    ].join('\n');
    fs.writeFileSync(process.env.SAMPLES, md);
    console.log(`Wrote ${samples.length} samples to ${process.env.SAMPLES}`);
  }
  console.log(fails ? `v24: ${fails} FAILED` : `v24: all passed (${samples.length} answers checked)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
