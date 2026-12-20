'use strict';
// v37: Jira-native outcomes.
//   O  outcomeOf reads Jira's real status category, resolution and labels; only rejected and withdrawn count as a "no"
//   L  a built-in label never outranks a Done resolution (except Second Look's own sample data); an admin's label rule does
//   K  a turned-down item that blocked work which was done stays an idea; a declined linked blocker means Still applies
//   P  the SLPILOT public-data replay classifies the same on the page and for Rovo/MCP
//   M  the SLPILOT migration script only touches SLPILOT and is idempotent
const fs = require('fs');
const path = require('path');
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
const { outcomeOf, isDead } = require('../src/engine/decision');
const teamrules = require('../src/service/teamrules');
const api = require('@forge/api');

let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const NO = { resolutions: [], labels: [], ignoreResolutions: [] };
const done = { name: 'Done', statusCategory: { key: 'done' } };
const f = (resolution, labels = [], status = done) => ({ status, resolution: resolution ? { name: resolution } : null, labels });

(async () => {
  // O: every resolution on the live site (read 18 Dec 2026) has one meaning.
  const SITE = { Done: 'completed', "Won't Do": 'withdrawn', Duplicate: 'ambiguous', 'Cannot Reproduce': 'ambiguous', Declined: 'rejected', 'Known Error': 'ambiguous', 'Hardware failure': 'ambiguous', 'Software failure': 'ambiguous', Resolved: 'completed', 'Wrap-up timed out': 'ambiguous', 'No action required': 'ambiguous', Escalated: 'ambiguous', 'No agent joined': 'ambiguous' };
  const got = Object.fromEntries(Object.keys(SITE).map((r) => [r, outcomeOf(f(r), NO).outcome]));
  ok(Object.keys(SITE).every((r) => got[r] === SITE[r]), `every site resolution maps as documented: ${JSON.stringify(got)}`);
  ok(outcomeOf(f("Won't Fix"), NO).outcome === 'rejected' && outcomeOf(f('Cancelled'), NO).outcome === 'withdrawn' && outcomeOf(f('Abandoned'), NO).outcome === 'withdrawn', "Won't Fix is rejected; Cancelled and Abandoned are withdrawn");
  ok(isDead(f('Declined'), NO) && !isDead(f('Done'), NO), 'rejection and completion are classified differently');
  ok(outcomeOf(f(null), NO).outcome === 'ambiguous' && !isDead(f(null), NO), 'Done with no resolution is ambiguous and not counted');
  ok(outcomeOf(f(null, [], { name: 'Backlog', statusCategory: { key: 'new' } }), NO).outcome === 'unresolved', 'open and never resolved is unresolved');
  ok(outcomeOf(f(null, [], { name: 'Backlog', statusCategory: { key: 'new' } }), NO, { histories: [{ items: [{ field: 'resolution', toString: 'Done' }] }, { items: [{ field: 'resolution', fromString: 'Done', toString: null }] }] }).outcome === 'reopened', 'open with a past resolution is reopened, and not counted');
  const o = outcomeOf(f('Declined'), NO);
  ok(o.status === 'Done' && o.resolution === 'Declined' && o.statusCategory === 'done' && /Declined/.test(o.why), 'the outcome keeps Jira\'s actual status and resolution');

  // L
  ok(outcomeOf(f('Done', ['rejected']), NO).outcome === 'ambiguous' && !isDead(f('Done', ['rejected']), NO), 'a "rejected" label on a Done resolution is not a "no": Jira\'s resolution wins');
  ok(isDead(f('Done', ['rejected', 'second-look-demo']), NO), "Second Look's own sample data keeps its label convention (SLD and SLJD unchanged)");
  ok(isDead(f('Done', ['parked']), { ...NO, labels: ['parked'] }), "an admin's own label rule counts, whatever the resolution");
  ok(isDead(f(null, ['wont-do']), NO) && isDead(f("Won't Do", ['wont-do']), { ...NO, ignoreResolutions: ["Won't Do"] }), 'a label still counts when no resolution says the work was done');
  ok(!isDead(f('Declined'), { ...NO, ignoreResolutions: ['Declined'] }), 'an admin can stop counting a resolution');

  // Site discovery is read from Jira, never made up.
  fake.resolutions = Object.keys(SITE).map((name, i) => ({ id: String(10000 + i), name }));
  const list = await teamrules.resolutionsHere(api.asUser(), NO);
  ok(Array.isArray(list) && list.length === 13 && list.find((x) => x.name === 'Declined').means === 'rejected' && list.find((x) => x.name === 'Done').means === 'completed', 'Setup lists this site\'s real resolutions with what each means');
  const v = await teamrules.view(api.asUser());
  ok(Array.isArray(v.siteResolutions) && v.siteResolutions.length === 13, 'the Setup view carries the real resolution list');
  const before = fake.failAll; fake.failAll = 500;
  ok((await teamrules.resolutionsHere(api.asUser(), NO)) === null, 'if Jira cannot be read, the list is missing, not invented');
  fake.failAll = before;
  ok(/This site's resolutions, read from Jira/.test(fs.readFileSync(path.join(__dirname, '../src/frontend/page.jsx'), 'utf8')), 'the Setup tab shows the list');

  // P: the replay project.
  require('./slpilot-fixture').load(fake);
  const r = await secondLook(api.asUser(), { projectKey: 'SLPILOT' });
  const st = Object.fromEntries(r.rows.map((x) => [x.key, x.state]));
  ok(st['SLPILOT-5'] === 'blocker-may-be-gone', `SPARK-28453 replay: declined, then its linked blocker SPARK-24497 was done: Blocker may be gone (${st['SLPILOT-5']})`);
  // (v38) The quoted SPARK-2243 comment argues against the idea but states no decision, so it is not taken as the reason;
  // without a recorded reason the verdict is No reason written, even with a declined linked blocker (see v38 tests).
  ok(st['SLPILOT-2'] === 'inconclusive', `SPARK-2243 replay: the source comment states no decision, so No reason written (${st['SLPILOT-2']})`);
  ok(st['SLPILOT-3'] === 'inconclusive' && st['SLPILOT-7'] === 'inconclusive', 'SOLR-2490 and SPARK-16878: the source reason names no blocker, so No reason written');
  ok(!st['SLPILOT-4'] && !st['SLPILOT-6'] && !st['SLPILOT-8'], 'completed work (SOLR-3162, SPARK-24497) and reopened work (SOLR-2635) are not ideas');
  ok(!st['SLPILOT-1'] && r.blockersLeftOut === 1, 'SPARK-3148 blocks a turned-down idea, so it is that idea\'s blocker, not an idea of its own');
  ok(!!st['SLPILOT-3'], 'SOLR-2490 blocked work that was done, so it stays an idea of its own');
  const row7 = r.rows.find((x) => x.key === 'SLPILOT-7');
  ok(row7.jira && row7.jira.resolution === "Won't Do" && row7.jira.outcome === 'withdrawn' && row7.closedHow === "closed as Won't Do", 'a withdrawn idea shows Jira\'s real resolution');
  const ideas = r.rows.filter((x) => !x.copyOf).length;
  ok(Object.values(r.counts).reduce((a, b) => a + b, 0) === ideas && ideas === 4, `tiles count each idea once (${ideas})`);
  const rv = await app.revisitData({ projectKey: 'SLPILOT' });
  ok(rv.candidates.length === 1 && rv.candidates[0].issue === 'SLPILOT-5' && rv.candidates[0].verdict === 'blocker-may-be-gone', 'Rovo/MCP find-revisit-candidates agrees with the page');
  const rc = await app.decisionReceiptData({ issueKey: 'SLPILOT-2' });
  ok(rc.secondLook && rc.secondLook.verdict === st['SLPILOT-2'] && rc.secondLook.jiraRecord && rc.secondLook.jiraRecord.resolution === 'Declined', 'Rovo/MCP get-decision-receipt gives the same verdict and Jira\'s record');

  // M: the migration script, run twice against an in-memory Jira.
  const src = fs.readFileSync(path.join(__dirname, '../tools/migrate-slpilot.js'), 'utf8');
  const mem = { seq: 4, issues: {}, links: [], linkSeq: 1, writes: [] };
  const base = (key, res, statusCat) => ({ key, fields: { labels: [], status: { statusCategory: { key: statusCat } }, resolution: res ? { name: res } : null, comment: { comments: [] } } });
  mem.issues['SLPILOT-1'] = base('SLPILOT-1', null, 'new'); mem.issues['SLPILOT-1'].fields.labels = ['source-spark-3148'];
  mem.issues['SLPILOT-2'] = base('SLPILOT-2', null, 'new'); mem.issues['SLPILOT-2'].fields.labels = ['source-spark-2243'];
  mem.issues['SLPILOT-3'] = base('SLPILOT-3', 'Done', 'done'); mem.issues['SLPILOT-3'].fields.labels = ['source-solr-2490', 'rejected'];
  mem.issues['SLPILOT-4'] = base('SLPILOT-4', 'Done', 'done'); mem.issues['SLPILOT-4'].fields.labels = ['source-solr-3162', 'completed'];
  mem.links.push({ id: '1', a: 'SLPILOT-1', b: 'SLPILOT-2' }, { id: '2', a: 'SLPILOT-3', b: 'SLPILOT-4' });
  const RES = { 41: 'Done', 51: 'Declined', 61: "Won't Do" };
  const linksOf = (k) => mem.links.filter((l) => l.a === k || l.b === k).map((l) => (l.a === k ? { id: l.id, type: { name: 'Blocks' }, outwardIssue: { key: l.b } } : { id: l.id, type: { name: 'Blocks' }, inwardIssue: { key: l.a } }));
  const reply = (d, status = 200) => ({ ok: status < 300, status, text: async () => (d === undefined ? '' : JSON.stringify(d)) });
  const fetchMem = async (url, init = {}) => {
    const method = init.method || 'GET'; const body = init.body ? JSON.parse(init.body) : null;
    if (method !== 'GET') mem.writes.push(`${method} ${url}`);
    let m;
    if (url === '/rest/api/3/search/jql') { const l = body.jql.match(/labels = "([^"]+)"/)[1]; return reply({ issues: Object.values(mem.issues).filter((i) => i.fields.labels.includes(l)).map((i) => ({ key: i.key, fields: { labels: [...i.fields.labels] } })) }); }
    if (url === '/rest/api/2/issue' && method === 'POST') { const key = `SLPILOT-${++mem.seq}`; mem.issues[key] = base(key, null, 'new'); mem.issues[key].fields.labels = body.fields.labels; return reply({ key }); }
    if ((m = url.match(/^\/rest\/api\/2\/issue\/([A-Z]+-\d+)\/transitions$/))) { const i = mem.issues[m[1]]; const t = body.transition.id; if (t === '71') { i.fields.status.statusCategory.key = 'new'; i.fields.resolution = null; } else { i.fields.status.statusCategory.key = 'done'; i.fields.resolution = { name: RES[t] }; } return reply(undefined, 204); }
    if ((m = url.match(/^\/rest\/api\/2\/issue\/([A-Z]+-\d+)\/comment$/))) { mem.issues[m[1]].fields.comment.comments.push({ body: body.body }); return reply({}); }
    if ((m = url.match(/^\/rest\/api\/2\/issue\/([A-Z]+-\d+)(\?.*)?$/))) {
      const i = mem.issues[m[1]];
      if (method === 'PUT') { if (body.fields && body.fields.labels) i.fields.labels = body.fields.labels; if (body.update) for (const u of body.update.labels) { if (u.add && !i.fields.labels.includes(u.add)) i.fields.labels.push(u.add); if (u.remove) i.fields.labels = i.fields.labels.filter((x) => x !== u.remove); } return reply(undefined, 204); }
      return reply({ key: i.key, fields: { ...i.fields, issuelinks: linksOf(i.key) } });
    }
    if ((m = url.match(/^\/rest\/api\/2\/issueLink\/(\d+)$/))) { mem.links = mem.links.filter((l) => l.id !== m[1]); return reply(undefined, 204); }
    if (url === '/rest/api/2/issueLink') { mem.links.push({ id: String(++mem.linkSeq + 100), a: body.inwardIssue.key, b: body.outwardIssue.key }); return reply(undefined, 201); }
    return reply({ error: `unexpected ${method} ${url}` }, 500);
  };
  const run = () => new Function('fetch', `return ${src.replace(/^\s*\/\/.*$/gm, '').trim().replace(/;\s*$/, '')}`)(fetchMem);
  const first = await run();
  const after1 = JSON.stringify({ i: mem.issues, l: mem.links.map((l) => `${l.a}>${l.b}`).sort() });
  const w1 = mem.writes.length;
  const second = await run();
  const after2 = JSON.stringify({ i: mem.issues, l: mem.links.map((l) => `${l.a}>${l.b}`).sort() });
  ok(Array.isArray(first) && first.some((x) => /created SLPILOT-5/.test(x)) && Object.keys(mem.issues).length === 8, `migration creates the four new replays once (${Object.keys(mem.issues).length} issues)`);
  ok(after1 === after2 && second.length === 0, `a second run changes nothing (${second.length} changes; writes ${w1} then ${mem.writes.length - w1}, all label/description refreshes)`);
  ok(mem.writes.slice(w1).filter((w) => w !== 'POST /rest/api/3/search/jql').every((w) => /^PUT \/rest\/api\/2\/issue\/SLPILOT-\d+$/.test(w)), 'the second run only reads and re-sends descriptions and labels, never a transition, comment or link');
  const res = Object.fromEntries(Object.values(mem.issues).map((i) => [i.key, i.fields.resolution && i.fields.resolution.name]));
  ok(res['SLPILOT-1'] === 'Declined' && res['SLPILOT-3'] === 'Declined' && res['SLPILOT-4'] === 'Done' && res['SLPILOT-7'] === "Won't Do" && res['SLPILOT-8'] === null, `resolutions match the mapping (${JSON.stringify(res)})`);
  ok(!mem.issues['SLPILOT-3'].fields.labels.includes('rejected') && !mem.issues['SLPILOT-4'].fields.labels.includes('completed'), 'the artificial rejected and completed labels are gone');
  ok(JSON.parse(after2).l.join(',') === ['SLPILOT-1>SLPILOT-2', 'SLPILOT-3>SLPILOT-4', 'SLPILOT-6>SLPILOT-5', 'SLPILOT-8>SLPILOT-4'].sort().join(','), `links match the source direction, no doubles (${JSON.parse(after2).l.join(', ')})`);
  ok(mem.writes.every((w) => !/\/issue\/(SLD|SLJD)-/.test(w)) && /Refusing to touch/.test(src) && /\^SLPILOT-\\d\+\$/.test(src), 'nothing outside SLPILOT is written, and the script refuses any other key');

  console.log(`\n${count - fails}/${count} v37 checks passed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
