'use strict';
// A tiny in-memory Jira, just enough to exercise Second Look's code paths offline.
const Module = require('module');

function makeJira() {
  const issues = [];
  let seq = 0;
  const statuses = { todo: { name: 'To Do', statusCategory: { key: 'new' } }, done: { name: 'Done', statusCategory: { key: 'done' } }, wont: { name: "Won't do", statusCategory: { key: 'done' } } };
  const calls = [];
  const settings = { timeZone: 'Asia/Kolkata' };
  function matchJql(jql, i) {
    const kin = jql.match(/^key in \(([^)]*)\)/);
    if (kin) return kin[1].split(',').map((x) => x.trim().replace(/"/g, '')).includes(i.key);
    const p = jql.match(/project = "([A-Z0-9_]+)"/);
    // fake.leakScope simulates a search that ignores its project clause, to prove the app filters again.
    if (p && !fake.leakScope && i.fields.project.key !== p[1]) return false;
    const lab = jql.match(/labels = "([^"]+)"/);
    if (lab && !i.fields.labels.includes(lab[1])) return false;
    const one = jql.match(/^key = "([^"]+)"/);
    if (one) return i.key === one[1];
    // v38: the targeted turned-down query: done and not a completion resolution (or a turned-down status), or a label.
    if (/resolution not in \(/.test(jql)) {
      const list = (re) => ((jql.match(re) || [])[1] || '').split(',').map((x) => x.trim().replace(/^"|"$/g, '').replace(/\\"/g, '"').toLowerCase()).filter(Boolean);
      const done = list(/resolution not in \(([^)]*)\)/);
      const sts = list(/status in \(([^)]*)\)/);
      const labs = list(/labels in \(([^)]*)\)/);
      const res = i.fields.resolution && i.fields.resolution.name ? i.fields.resolution.name.toLowerCase() : null;
      const isDone = i.fields.status.statusCategory.key === 'done';
      return (isDone && (!res || !done.includes(res) || sts.includes(String(i.fields.status.name || '').toLowerCase()))) || i.fields.labels.some((l) => labs.includes(String(l).toLowerCase()));
    }
    if (/statusCategory = Done OR labels in/.test(jql)) {
      const listed = (jql.match(/labels in \(([^)]*)\)/)[1] || '').split(',').map((x) => x.trim().replace(/"/g, '').toLowerCase());
      return i.fields.status.statusCategory.key === 'done' || i.fields.labels.some((l) => listed.includes(String(l).toLowerCase()));
    }
    if (/statusCategory = Done AND resolved >=/.test(jql)) {
      const since = jql.match(/resolved >= "([^"]+)"/)[1];
      return i.fields.status.statusCategory.key === 'done' && (i.fields.resolutiondate || '') >= since;
    }
    return true;
  }
  async function requestJira(path, init = {}) {
    const method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push(`${method} ${path}`);
    // v33 hook: beforeRequest(method, path, body) is awaited before any request is handled, so a test can hold a
    // write that was already sent (Jira hasn't acted on it yet) while another worker takes over.
    if (fake.beforeRequest) await fake.beforeRequest(method, path, body);
    const ok = (data, status = 200) => ({ ok: true, status, text: async () => JSON.stringify(data) });
    // Jira failing: fake.failAll = 429 answers every call with that status; 'timeout' never answers.
    if (fake.failAll) {
      if (fake.failAll === 'timeout') throw new Error('network timeout');
      return { ok: false, status: fake.failAll, text: async () => JSON.stringify({ errorMessages: ['fake failure'] }) };
    }
    let m;
    if (path.startsWith('/rest/api/3/search/jql')) {
      if (fake.failSearchIf && String(body.jql).includes(fake.failSearchIf)) return { ok: false, status: 503, text: async () => '{}' };
      // v31: fake.searchLagMs hides work items created less than that long ago, like Jira's search index catching up.
      const hits = issues.filter((i) => matchJql(body.jql, i)).filter((i) => !fake.searchLagMs || !i.fields.created || Date.now() - Date.parse(i.fields.created) >= fake.searchLagMs);
      const start = body.nextPageToken ? Number(body.nextPageToken) : 0;
      const page = hits.slice(start, start + body.maxResults);
      return ok({ issues: page, nextPageToken: start + body.maxResults < hits.length ? String(start + body.maxResults) : undefined });
    }
    // v38: the site's statuses. fake.statusList replaces it.
    if (path === '/rest/api/3/status') return ok(fake.statusList || [{ id: '1', name: 'To Do' }, { id: '3', name: 'In Progress' }, { id: '10002', name: 'Done' }, { id: '10007', name: 'Cancelled' }]);
    // v37: the site's resolution list, as Jira returns it. fake.resolutions replaces it.
    if (path === '/rest/api/3/resolution') return ok(fake.resolutions || [{ id: '10000', name: 'Done' }, { id: '10001', name: "Won't Do" }, { id: '10004', name: 'Declined' }]);
    // v31: fake.issueTypes replaces the work types a project offers.
    if ((m = path.match(/^\/rest\/api\/3\/issue\/createmeta\/([^/]+)\/issuetypes/))) return ok({ issueTypes: fake.issueTypes || [{ id: '1', name: 'Epic', subtask: false }, { id: '2', name: 'Task', subtask: false }] });
    if (path === '/rest/api/3/issue' && method === 'POST') {
      fake.issueCreates = (fake.issueCreates || 0) + 1;
      if (fake.createDelayMs) await new Promise((r) => setTimeout(r, fake.createDelayMs));
      const key = `${body.fields.project.key}-${++seq}`;
      issues.push({ key, _props: Object.fromEntries((body.properties || []).map((p) => [p.key, p.value])), fields: { ...body.fields, project: { key: body.fields.project.key }, status: statuses.todo, resolution: null, comment: { comments: [] }, resolutiondate: null, created: new Date().toISOString() } });
      if (fake.loseNextCreateAnswer) { fake.loseNextCreateAnswer = false; throw new Error('socket hang up'); }
      return ok({ key }, 201);
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/properties\/([^/?]+)$/)) && method === 'GET') {
      // v31: fake.failPropGet = 500 makes reading a property fail (not "not set").
      if (fake.failPropGet) return { ok: false, status: fake.failPropGet, text: async () => '{}' };
      const it = issues.find((i) => i.key === m[1]);
      const v = it && it._props && it._props[decodeURIComponent(m[2])];
      if (v === undefined) return { ok: false, status: 404, text: async () => '{}' };
      return ok({ key: decodeURIComponent(m[2]), value: v });
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/comment\?startAt=(\d+)&maxResults=(\d+)/)) && method === 'GET') {
      const it = issues.find((i) => i.key === m[1]);
      const all = (it && (it._allComments || it.fields.comment.comments)) || [];
      const a = Number(m[2]); const n = Number(m[3]);
      return ok({ startAt: a, maxResults: n, total: all.length, comments: all.slice(a, a + n) });
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/comment$/))) {
      if (fake.failNextComment) { const f = fake.failNextComment; fake.failNextComment = null; if (f === 'timeout') throw new Error('socket hang up'); return { ok: false, status: f, text: async () => '{}' }; }
      // Like real Jira: an ADF text node may not be empty.
      const bad = JSON.stringify(body.body || {}).includes('"text":""');
      if (bad) return { ok: false, status: 400, text: async () => '{"errorMessages":["INVALID_INPUT: empty text node"]}' };
      // v30: a slow Jira. storeLateMs waits before the comment is stored (the worst case); holdNextCommentMs stores it at once
      // and holds the answer back.
      if (fake.storeLateMs) { const w = fake.storeLateMs; fake.storeLateMs = 0; await new Promise((r) => setTimeout(r, w)); }
      fake.cseq = (fake.cseq || 10000) + 1; const cid = String(fake.cseq);
      issues.find((i) => i.key === m[1]).fields.comment.comments.push({ id: cid, author: { displayName: 'Alex Kim', accountId: fake.me || 'u1' }, created: new Date().toISOString(), body: body.body, properties: Array.isArray(body.properties) ? body.properties : [] });
      fake.commentPosts = (fake.commentPosts || 0) + 1;
      if (fake.holdNextCommentMs) { const w = fake.holdNextCommentMs; fake.holdNextCommentMs = 0; await new Promise((r) => setTimeout(r, w)); }
      if (fake.loseNextCommentAnswer) { fake.loseNextCommentAnswer = false; throw new Error('socket hang up'); }
      return ok({ id: cid }, 201);
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/transitions/))) {
      if (method === 'GET') return ok({ transitions: [{ id: '31', name: 'Done', to: statuses.done }, { id: '41', name: "Won't do", to: statuses.wont }] });
      const it = issues.find((i) => i.key === m[1]);
      it.fields.status = body.transition.id === '41' ? statuses.wont : statuses.done;
      it.fields.resolution = { name: body.transition.id === '41' ? "Won't Do" : 'Done' };
      it.fields.resolutiondate = new Date().toISOString();
      it._closedAt = it.fields.resolutiondate;
      return { ok: true, status: 204, text: async () => '' };
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/changelog/))) {
      const it = issues.find((i) => i.key === m[1]);
      const vals = (it && it._history) || [{ author: { displayName: 'Alex Kim', accountId: 'u1' }, created: (it && it._closedAt) || new Date().toISOString(), items: [{ field: 'resolution', toString: 'Done' }] }];
      const q = path.match(/startAt=(\d+)/); const a = q ? Number(q[1]) : 0;
      // (v39.1) A history read that fails part way: pages from _historyFailAt on answer with a server error.
      if (it && Number.isFinite(it._historyFailAt) && a >= it._historyFailAt) return { ok: false, status: 500, text: async () => '{}' };
      const page = vals.slice(a, a + 100);
      fake.changelogCalls = (fake.changelogCalls || 0) + 1;
      return ok({ startAt: a, maxResults: 100, total: vals.length, isLast: a + page.length >= vals.length, values: page });
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/properties\/([^/?]+)$/)) && method === 'PUT') {
      const it = issues.find((i) => i.key === m[1]);
      if (it) (it._props = it._props || {})[decodeURIComponent(m[2])] = body;
      return { ok: true, status: 204, text: async () => '' };
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/properties\//))) return { ok: true, status: 204, text: async () => '' };
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)/))) {
      const it = issues.find((i) => i.key === decodeURIComponent(m[1]));
      return it ? ok(it) : { ok: false, status: 404, text: async () => '{"errorMessages":["Issue does not exist or you do not have permission to see it."]}' };
    }
    if ((m = path.match(/^\/rest\/api\/3\/project\/([A-Z0-9_]+)$/))) {
      const known = ['DEMO', 'HR'].includes(m[1]) || issues.some((i) => i.fields.project && i.fields.project.key === m[1]);
      return known ? ok({ key: m[1], name: m[1] }) : { ok: false, status: 404, text: async () => '{}' };
    }
    // fake.isAdmin: true / false, or 'error' to make the permission check fail.
    if (path.startsWith('/rest/api/3/mypermissions')) {
      if (fake.isAdmin === 'error') return { ok: false, status: 500, text: async () => '{}' };
      return ok({ permissions: { ADMINISTER: { key: 'ADMINISTER', havePermission: fake.isAdmin === true } } });
    }
    if (path === '/rest/api/3/myself') return ok({ accountId: 'me-1', displayName: 'Test Person', timeZone: settings.timeZone });
    if (path.startsWith('/rest/api/3/project/search')) {
      const list = fake.projectList || [{ key: 'DEMO', name: 'Demo', style: 'next-gen' }, { key: 'HR', name: 'People', style: 'classic' }];
      const q = path.match(/startAt=(\d+)/); const a = q ? Number(q[1]) : 0;
      const page = list.slice(a, a + 100);
      return ok({ startAt: a, total: list.length, isLast: a + page.length >= list.length, values: page });
    }
    if (path === '/rest/api/3/issueLink' && method === 'POST') {
      if (fake.failLinks) return { ok: false, status: 500, text: async () => '{}' };
      // v32 hook: beforeLinkPost(body) is awaited before the link is handled, so a test can hold one request mid-way.
      if (fake.beforeLinkPost) await fake.beforeLinkPost(body);
      // v31 hooks: failNextLink answers an error before anything is made; loseNextLinkAnswer makes the link and
      // loses the answer; flipNextLink stores the next link the other way round (as real Jira can seem to); a number flips that many.
      if (fake.failNextLink) { const f = fake.failNextLink; fake.failNextLink = null; return { ok: false, status: f, text: async () => '{}' }; }
      if (fake.flipNextLink) { fake.flipNextLink = typeof fake.flipNextLink === 'number' ? fake.flipNextLink - 1 : false; const t = body.inwardIssue; body.inwardIssue = body.outwardIssue; body.outwardIssue = t; }
      fake.linkPosts = (fake.linkPosts || 0) + 1;
      // Real Jira: inwardIssue <outward verb> outwardIssue, e.g. A blocks B.
      const A = issues.find((i) => i.key === body.inwardIssue.key);
      const B = issues.find((i) => i.key === body.outwardIssue.key);
      const id = String(++seq);
      const type = { name: body.type.name, inward: body.type.name === 'Blocks' ? 'is blocked by' : 'relates to', outward: body.type.name === 'Blocks' ? 'blocks' : 'relates to' };
      // Like real Jira, the same link (same type, same two items, same way round) is not added twice.
      const dup = A && (A.fields.issuelinks || []).some((l) => l.type && l.type.name === type.name && l.outwardIssue && l.outwardIssue.key === (B && B.key));
      if (A && B && !dup) {
        (A.fields.issuelinks = A.fields.issuelinks || []).push({ id, type, outwardIssue: { key: B.key } });
        (B.fields.issuelinks = B.fields.issuelinks || []).push({ id, type, inwardIssue: { key: A.key } });
      }
      if (fake.loseNextLinkAnswer) { fake.loseNextLinkAnswer = false; throw new Error('socket hang up'); }
      if (dup && fake.dupLinkAnswer) return { ok: false, status: fake.dupLinkAnswer, text: async () => '{"errorMessages":["link exists"]}' };
      return ok({}, 201);
    }
    if ((m = path.match(/^\/rest\/api\/3\/issueLink\/(.+)$/)) && method === 'DELETE') {
      fake.linkDeletes = [...(fake.linkDeletes || []), m[1]];
      for (const i of issues) i.fields.issuelinks = (i.fields.issuelinks || []).filter((l) => l.id !== m[1]);
      return { ok: true, status: 204, text: async () => '' };
    }
    throw new Error('fake jira: unhandled ' + method + ' ' + path);
  }
  const route = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? encodeURIComponent(vals[i]) : ''), '');
  const store = new Map();
  const api = { route, asUser: () => ({ requestJira }), asApp: () => ({ requestJira }), default: {} };
  api.default = api;
  // Like Forge storage: keyPolicy FAIL_IF_EXISTS makes a set fail when the key is already there, atomically.
  // v31: fake.kvsFailGet / fake.kvsFailSet are functions of the key; when they return true, storage fails for it.
  // Values are stored and returned as copies, as real storage does, so code can't rely on a shared object.
  // v34: like Forge storage, a key must be 1 to 500 characters of letters, digits, colon, dot, underscore,
  // space, hyphen or #. A bad key fails on get, set and delete, so a test now catches what only the live site did.
  const KVS_KEY_RE = /^(?!\s+$)[a-zA-Z0-9:._\s\-#]{1,500}$/;
  const checkKey = (k) => { if (typeof k !== 'string' || !KVS_KEY_RE.test(k)) { const e = new Error(`Invalid key: ${k}`); e.code = 'INVALID_KEY'; fake.badKeys = (fake.badKeys || []).concat(String(k)); throw e; } };
  const kvs = { kvs: {
    get: async (k) => { checkKey(k); if (fake.kvsFailGet && fake.kvsFailGet(k)) throw new Error('storage unavailable'); const v = store.get(k); return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); },
    set: async (k, v, o) => { checkKey(k); if (fake.kvsFailSet && fake.kvsFailSet(k)) throw new Error('storage unavailable'); if (o && o.keyPolicy === 'FAIL_IF_EXISTS' && store.has(k)) { const e = new Error('Key already exists'); e.code = 'KEY_ALREADY_EXISTS'; throw e; } store.set(k, v === undefined ? v : JSON.parse(JSON.stringify(v))); },
    delete: async (k) => { checkKey(k); return store.delete(k); },
  } };
  const fake = { api, kvs, issues, calls, settings, store };
  return fake;
}

function install() {
  const fake = makeJira();
  const orig = Module._load;
  Module._load = function (req, ...rest) {
    if (req === '@forge/api') return fake.api;
    if (req === '@forge/kvs') return fake.kvs;
    return orig.call(this, req, ...rest);
  };
  return fake;
}
module.exports = { install };
