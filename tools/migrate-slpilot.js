// Second Look: SLPILOT public-data replay migration. Idempotent: safe to run again.
// Run it in a browser tab signed in to the Jira site (same-origin REST calls), or adapt `api` for a token.
// It only touches issues in project SLPILOT and refuses any other key.
(async () => {
  const PROJECT = 'SLPILOT';
  const RES = { done: 'Done', declined: 'Declined', wontdo: "Won't Do" };
  const T = { complete: '41', decline: '51', withdraw: '61', reopen: '71' };
  const guard = (k) => { if (!/^SLPILOT-\d+$/.test(k)) throw new Error(`Refusing to touch ${k}: only SLPILOT is allowed`); };
  const api = async (method, path, body) => {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Atlassian-Token': 'no-check' }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${t.slice(0, 300)}`);
    return t ? JSON.parse(t) : {};
  };
  const log = [];

  // Public sources, checked against issues.apache.org on 18 Dec 2026. Quotes are word for word from the source comment.
  const DESC = (s) => [
    'PUBLIC-DATA REPLAY. Not a live integration and not a customer deployment.',
    `Original issue: ${s.src} (${s.url})`,
    `Original type: ${s.type}. Original status: ${s.status}. Original resolution: ${s.resolution}.`,
    `Original created: ${s.created}.${s.resolved ? ` Original resolved: ${s.resolved}.` : ''}`,
    s.links ? `Original links: ${s.links}` : null,
    'Local status, resolution and dates in this project are replay scaffolding set with the SLPILOT workflow, not the original history.',
    'The source URL is the authority for the original discussion.',
  ].filter(Boolean).join('\n\n');
  const SOURCES = [
    { src: 'SPARK-3148', key: 'SLPILOT-1', url: 'https://issues.apache.org/jira/browse/SPARK-3148', summary: '[SPARK-3148] Update global variables of HttpBroadcast so that multiple SparkContexts can coexist', type: 'Improvement', status: 'Resolved', resolution: "Won't Fix", created: '2014-08-20', resolved: '2015-01-24', links: 'SPARK-3148 blocks SPARK-2243.', close: 'decline',
      quote: { who: 'Sean R. Owen', day: '2015-01-24', text: 'PR says this is WontFix' } },
    { src: 'SPARK-2243', key: 'SLPILOT-2', url: 'https://issues.apache.org/jira/browse/SPARK-2243', summary: '[SPARK-2243] Support multiple SparkContexts in the same JVM', type: 'New Feature', status: 'Resolved', resolution: "Won't Fix", created: '2014-06-23', resolved: '2016-01-16', links: 'SPARK-2243 is blocked by SPARK-3148.', close: 'decline',
      quote: { who: 'Sean R. Owen', day: '2016-01-16', text: "I don't think this itself is a good argument for lots of contexts. Dynamic allocation fits better." } },
    { src: 'SOLR-2490', key: 'SLPILOT-3', url: 'https://issues.apache.org/jira/browse/SOLR-2490', summary: '[SOLR-2490] PropertiesRequestHandler; encode line.separator', type: 'Improvement', status: 'Resolved', resolution: "Won't Fix", created: '2011-05-03', resolved: '2012-12-21', links: 'SOLR-2490 blocks SOLR-3162.', close: 'decline',
      quote: { who: 'Stefan Matheis', day: '2012-12-21', text: "according to the comment of hoss, we don't change that - the ui gets this information from the raw response and is already able to display that to the user" } },
    { src: 'SOLR-3162', key: 'SLPILOT-4', url: 'https://issues.apache.org/jira/browse/SOLR-3162', summary: '[SOLR-3162] Continue work on new admin UI', type: 'Improvement', status: 'Closed', resolution: 'Fixed', created: '2012-02-24', resolved: '2012-03-07', links: 'SOLR-3162 is blocked by SOLR-2490 and SOLR-2635, among others.', close: 'complete' },
    { src: 'SPARK-28453', url: 'https://issues.apache.org/jira/browse/SPARK-28453', summary: '[SPARK-28453] Support recursive view syntax', type: 'Sub-task', status: 'Resolved', resolution: "Won't Fix", created: '2019-07-19', resolved: '2019-09-12', links: 'SPARK-28453 is blocked by SPARK-24497.', close: 'decline',
      quote: { who: 'Xiao Li', day: '2019-09-12', text: 'This is a very low priority task. Let us do not spend time on it.' } },
    { src: 'SPARK-24497', url: 'https://issues.apache.org/jira/browse/SPARK-24497', summary: '[SPARK-24497] ANSI SQL: Recursive query', type: 'New Feature', status: 'Resolved', resolution: 'Fixed', created: '2018-06-08', resolved: '2025-12-09', links: 'SPARK-24497 blocks SPARK-28453.', close: 'complete' },
    { src: 'SPARK-16878', url: 'https://issues.apache.org/jira/browse/SPARK-16878', summary: '[SPARK-16878] YARN - topology information', type: 'Sub-task', status: 'Closed', resolution: 'Abandoned', created: '2016-08-03', resolved: '2017-03-17', close: 'withdraw',
      quote: { who: 'Shubham Chopra', day: '2017-03-17', text: 'Withdrawing issue. As a stop-gap, a file based topology mapper can be used where needed.' } },
    { src: 'SOLR-2635', url: 'https://issues.apache.org/jira/browse/SOLR-2635', summary: "[SOLR-2635] FieldAnalysisRequestHandler; Expose Filter- & Tokenizer-Settings", type: 'Improvement', status: 'Reopened', resolution: 'Unresolved', created: '2011-07-05', resolved: null, links: 'SOLR-2635 blocks SOLR-3162.', close: 'reopen' },
  ];
  // Blocks links as the source records them: [blocker, blocked].
  const LINKS = [['SPARK-3148', 'SPARK-2243'], ['SOLR-2490', 'SOLR-3162'], ['SPARK-24497', 'SPARK-28453'], ['SOLR-2635', 'SOLR-3162']];
  const ARTIFICIAL_LABELS = ['rejected', 'completed'];

  const srcLabel = (s) => `source-${s.src.toLowerCase()}`;
  const find = async (s) => {
    const r = await api('POST', '/rest/api/3/search/jql', { jql: `project = ${PROJECT} AND labels = "${srcLabel(s)}"`, fields: ['summary', 'status', 'resolution', 'labels', 'issuelinks', 'comment'], maxResults: 5 });
    return r.issues || [];
  };

  // 1. Create missing issues, fix descriptions and labels.
  for (const s of SOURCES) {
    let hits = await find(s);
    if (hits.length > 1) throw new Error(`${s.src} is in SLPILOT ${hits.length} times; fix by hand first`);
    if (!hits.length) {
      const c = await api('POST', '/rest/api/2/issue', { fields: { project: { key: PROJECT }, issuetype: { name: 'Task' }, summary: s.summary, description: DESC(s), labels: ['public-data-replay', 'second-look-showcase', srcLabel(s), s.src.startsWith('SPARK') ? 'apache-spark-source' : 'apache-solr-source', `source-resolution-${s.resolution.toLowerCase().replace(/'/g, '').replace(/[^a-z]+/g, '-')}`] } });
      log.push(`created ${c.key} for ${s.src}`);
      hits = await find(s);
    }
    const iss = hits[0]; guard(iss.key); s.key = iss.key; s.issue = iss;
    const labels = (iss.fields.labels || []).filter((l) => !ARTIFICIAL_LABELS.includes(l));
    await api('PUT', `/rest/api/2/issue/${iss.key}`, { fields: { description: DESC(s), labels } });
    if (labels.length !== (iss.fields.labels || []).length) log.push(`${iss.key}: removed label(s) ${ARTIFICIAL_LABELS.filter((l) => (iss.fields.labels || []).includes(l)).join(', ')}`);
  }
  const bySrc = Object.fromEntries(SOURCES.map((s) => [s.src, s]));
  const state = async (k) => (await api('GET', `/rest/api/2/issue/${k}?fields=status,resolution,comment`)).fields;
  const move = async (k, t) => { guard(k); await api('POST', `/rest/api/2/issue/${k}/transitions`, { transition: { id: T[t] } }); log.push(`${k}: ${t}`); };
  const quoted = (f, s) => (f.comment.comments || []).some((c) => String(c.body || '').includes(s.url));

  // 2. The quoted reason goes on before the item is closed, so it reads as the reason, not a later remark.
  const closeAs = async (s) => {
    const want = { decline: RES.declined, complete: RES.done, withdraw: RES.wontdo }[s.close];
    let f = await state(s.key);
    const now = f.resolution ? f.resolution.name : null;
    if (s.close === 'reopen') {
      // Mirrors the source's Reopened status once: close, reopen (which clears the resolution), then mark it done so a rerun skips it.
      const labels = (await api('GET', `/rest/api/2/issue/${s.key}?fields=labels`)).fields.labels || [];
      if (f.status.statusCategory.key === 'done') await move(s.key, 'reopen');
      else if (!labels.includes('replay-reopened')) { await move(s.key, 'complete'); await move(s.key, 'reopen'); }
      if (!labels.includes('replay-reopened')) await api('PUT', `/rest/api/2/issue/${s.key}`, { update: { labels: [{ add: 'replay-reopened' }] } });
      return;
    }
    if (now === want && f.status.statusCategory.key === 'done' && (!s.quote || quoted(f, s))) return;
    if (f.status.statusCategory.key === 'done') { await move(s.key, 'reopen'); f = await state(s.key); }
    if (s.quote && !quoted(f, s)) {
      await api('POST', `/rest/api/2/issue/${s.key}/comment`, { body: `${s.quote.who} (${s.src.startsWith('SPARK') ? 'Apache Spark Jira' : 'Apache Solr Jira'}), ${s.quote.day}: ${s.quote.text}\n\nWord for word from the public source comment on ${s.url}. Replayed here; not written in this Jira.` });
      log.push(`${s.key}: added the quoted source comment`);
    }
    await move(s.key, s.close);
  };
  // Order mirrors the source: SPARK-28453 was turned down in 2019, SPARK-24497 was fixed in 2025.
  for (const src of ['SPARK-3148', 'SPARK-2243', 'SOLR-2490', 'SOLR-3162', 'SPARK-28453', 'SPARK-24497', 'SPARK-16878', 'SOLR-2635']) await closeAs(bySrc[src]);

  // 3. Blocks links in the source's direction; remove a reversed or doubled one.
  for (const [a, b] of LINKS) {
    const A = bySrc[a].key; const B = bySrc[b].key; guard(A); guard(B);
    const links = (await api('GET', `/rest/api/2/issue/${A}?fields=issuelinks`)).fields.issuelinks.filter((l) => l.type.name === 'Blocks');
    const right = links.filter((l) => l.outwardIssue && l.outwardIssue.key === B);
    const wrong = links.filter((l) => l.inwardIssue && l.inwardIssue.key === B);
    for (const l of [...wrong, ...right.slice(1)]) { await api('DELETE', `/rest/api/2/issueLink/${l.id}`); log.push(`removed reversed or duplicate link ${l.id} between ${A} and ${B}`); }
    if (!right.length) {
      // Make the link, then read it back: A must show "blocks B". If Jira stored it the other way, swap it.
      await api('POST', '/rest/api/2/issueLink', { type: { name: 'Blocks' }, inwardIssue: { key: A }, outwardIssue: { key: B } });
      const after = (await api('GET', `/rest/api/2/issue/${A}?fields=issuelinks`)).fields.issuelinks.filter((l) => l.type.name === 'Blocks');
      if (!after.some((l) => l.outwardIssue && l.outwardIssue.key === B)) {
        for (const l of after.filter((x) => x.inwardIssue && x.inwardIssue.key === B)) await api('DELETE', `/rest/api/2/issueLink/${l.id}`);
        await api('POST', '/rest/api/2/issueLink', { type: { name: 'Blocks' }, inwardIssue: { key: B }, outwardIssue: { key: A } });
      }
      log.push(`linked ${A} blocks ${B}`);
    }
  }
  return log;
})();
