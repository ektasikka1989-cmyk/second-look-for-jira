'use strict';
// v34: fixes from the live judge walkthrough on 18 Dec 2026 (v33 in production).
//   K  storage keys: Forge refuses "~" in a key, which broke every Relates link live. The fake now refuses bad keys too.
//   L  link failures are logged, so `forge logs` shows why a link was not made
//   D  the follow-up task's description gives the closed day in the person's time zone
//   P  the plan says when a note already went out, and reads Activity again when its tab opens
//   R  the agent prompt: stop after Cancel, plain names, dates as given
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
require('../src/index.js');
const fs = require('fs');
const path = require('path');
const api = require('@forge/api');
const { kvs } = require('@forge/kvs');
const jira = require('../src/service/jira');
const followup = require('../src/service/followup');

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const st = { todo: { name: 'To Do', statusCategory: { key: 'new' } } };
const FORGE_KEY = /^(?!\s+$)[a-zA-Z0-9:._\s\-#]{1,500}$/;

(async () => {
  // K: the fake refuses what Forge refuses, so a bad key fails a test instead of the live site.
  const bad = await kvs.set('link-lock:A-1~B-2', { at: 1 }).then(() => null, (e) => e);
  ok(bad && bad.code === 'INVALID_KEY', 'storage: a key with "~" is refused, as Forge storage refuses it');
  ok(!/\$\{[^}]*\}~|~\$\{|join\('~'\)/.test(read('src/service/jira.js') + read('src/service/sampleload.js')), 'storage: no key in the link or sample code is joined with "~"');

  for (const k of ['KY-1', 'KY-2']) fake.issues.push({ key: k, fields: { summary: k, project: { key: 'KY' }, labels: [], issuetype: { name: 'Task' }, status: st.todo, resolution: null, issuelinks: [], comment: { comments: [] } } });
  fake.badKeys = [];
  const r = await jira.linkRelated(api.asUser(), 'KY-2', 'KY-1').then((v) => ({ v }), (e) => ({ e }));
  ok(r.v && r.v.linked === true, `link: a Relates link is made through the lock (${r.e ? r.e.message : 'linked'})`);
  ok(!(fake.badKeys || []).length, 'link: every storage key the link used is one Forge accepts');
  const lockKeys = [...fake.store.keys()].filter((k) => k.startsWith('link-lock:'));
  ok(lockKeys.length > 0 && lockKeys.every((k) => FORGE_KEY.test(k)) && lockKeys.some((k) => k.startsWith('link-lock:KY-1:KY-2')), `link: the lock key reads link-lock:KY-1:KY-2 (${lockKeys[0]})`);

  // L: a storage failure in the link code writes one log line with its cause.
  for (const k of ['KY-3', 'KY-4']) fake.issues.push({ key: k, fields: { summary: k, project: { key: 'KY' }, labels: [], issuetype: { name: 'Task' }, status: st.todo, resolution: null, issuelinks: [], comment: { comments: [] } } });
  const logged = [];
  const warn = console.warn;
  console.warn = (m) => logged.push(String(m));
  fake.kvsFailGet = (k) => k.startsWith('link-lock:KY-3');
  const f = await jira.linkRelated(api.asUser(), 'KY-3', 'KY-4').then((v) => ({ v }), (e) => ({ e }));
  fake.kvsFailGet = null;
  console.warn = warn;
  ok(f.e && f.e.code === 'link-storage', 'log: a link that storage stops is refused, with nothing posted');
  ok(logged.some((l) => /\[second-look\] link storage read failed/.test(l)), `log: the failure is written to the log (${logged[0] || 'nothing logged'})`);
  ok(/console\.warn\(`\[second-look\] follow-up link/.test(read('src/service/followup.js')), 'log: a failed follow-up link and a failed retry are logged too');

  // D: the follow-up description uses the day in the person's time zone, as the page and the note do.
  const lines = followup.descriptionLines({ key: 'KY-1', summary: 'S', outcome: 'Rejected', closedAt: '2026-12-17T03:00:00.000Z', closedOn: '2026-12-16', why: 'x', state: 'blocker-may-be-gone' });
  ok(/on 16 December 2026/.test(lines[0]) && !/17 December/.test(lines[0]), `follow-up: the closed day is the local one (${lines[0]})`);

  // P: the plan.
  const { esbuild } = require('./esbuild');
  if (!esbuild) console.log('SKIP plan checks: esbuild not available');
  else {
    const out = path.join(__dirname, 'ui/.v34plan-under-test.js');
    esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/frontend/plan.jsx')], bundle: true, platform: 'node', format: 'cjs', jsx: 'transform', loader: { '.jsx': 'jsx' }, external: ['react', '@forge/react', '@forge/bridge'], outfile: out, logLevel: 'error' });
    const { recommend, notesSent } = require(out);
    const rows = [{ key: 'PL-1', summary: 'Idea', state: 'blocker-may-be-gone', reasonWho: 'Maya Chen', reasonAt: '2025-01-01T00:00:00Z', evidence: { key: 'PL-9', summary: 'Blocker' } }];
    const sent = notesSent([{ type: 'note', key: 'PL-1', at: '2026-12-18T10:39:10.000Z' }, { type: 'followup', key: 'PL-1', at: '2026-12-18T11:00:00.000Z' }]);
    ok(sent['PL-1'] === '2026-12-18T10:39:10.000Z', 'plan: notes sent are read from Activity, follow-ups are not notes');
    const before = recommend(rows, {});
    const after = recommend(rows, {}, sent, 'America/New_York');
    ok(/^Send Maya Chen a short note/.test(before[0].next), `plan: before a note, the next step is to send one (${before[0].next})`);
    ok(/^Your note went on PL-1 on 18 Dec 2026\. Wait for Maya Chen's answer, then mark the outcome in Activity\.$/.test(after[0].next), `plan: after a note, the next step is the answer (${after[0].next})`);
    ok(after.length === before.length && after[0].key === 'PL-1', 'plan: a sent note changes the next step, not the rank');
  }
  const page = read('src/frontend/page.jsx');
  const plan = read('src/frontend/plan.jsx');
  ok(/visit=\{tab === 1 \? visit : 0\}/.test(page) && /visit=\{tab === 3 \? visit : 0\}/.test(page) && /useEffect\(\(\) => \{ if \(visit\) readMarks\(\); \}, \[visit\]\)/.test(plan), 'plan and Activity read the log again each time their tab opens');

  // R: the agent.
  const man = read('manifest.yml');
  ok(/presses Cancel on a confirmation card[\s\S]{0,200}do not call that action/.test(man), 'agent: after Cancel it stops and does not call the action again');
  ok(/names as plain text[\s\S]{0,120}never as links/.test(man) && /Never work out a date from a Jira timestamp yourself/.test(man), 'agent: plain names, and dates only as the actions give them');
  ok(!/title: Approval id/.test(man) && (man.match(/title: Second Look reference \(filled in for you\)/g) || []).length === 3, 'agent: the confirmation cards no longer label the reference "Approval id"');
  ok(/Cancel on a confirmation card/.test(read('skills/weekly-reopen-review/SKILL.md')), 'skill: the weekly review skill has the same stop rule');
  const perms = (man.match(/^\s+- (read|write|storage|report)[:a-z-]*$/gm) || []).map((x) => x.trim());
  ok(perms.length === 4, `manifest: still exactly 4 permissions (${perms.join(', ')})`);

  // Page text.
  ok(/\[\\p\{L\}\\p\{N\}\]\{3,\}/.test(page), 'Check an idea: one letter is not checked; it asks for a real word');
  ok(/platformOnly/.test(page), 'Check an idea: a match on "app", "mobile" or "web" alone is listed as weak, not counted');
  ok(/Prepare again/.test(read('src/frontend/secondlook.jsx')) && /Tried again/.test(read('src/frontend/secondlook.jsx')), 'note and link: an expired approval offers Prepare again, and a failed retry says so');

  console.log('\nWhat these checks cannot prove: that live Forge storage accepts the new keys (it documents letters, digits, colon, dot,');
  console.log('underscore, space, hyphen and #), and that Rovo follows the new prompt rules. Both need the live site.');
  console.log(`v34: ${fails ? `${fails} FAILED` : 'all passed'} (${count} checks)`);
  process.exit(fails ? 1 : 0);
})();
