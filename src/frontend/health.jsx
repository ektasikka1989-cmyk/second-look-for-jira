import React, { useRef, useState } from 'react';
import { Stack, Inline, Heading, Text, Button, Spinner, Select, Label, Lozenge, Icon, TextArea } from '@forge/react';
import { rovo } from '@forge/bridge';
import { ErrorNote, asList, call } from './common';
import { Panel, chartData } from './ui';
import { recommend, talkTo } from './plan';
import { startHere, distinctIdeas, STATES, markedDone } from './secondlook';
import { turnedDownAt } from '../engine/order';
import { ideaId } from '../engine/copies';

const LABEL = { 'blocker-may-be-gone': 'Blocker may be gone', 'worth-checking': 'Worth checking', 'still-applies': 'Still applies', inconclusive: 'No reason written' };

/** The checks that need the page's own code: Recommendations, Insights and the Start here pick. Pure, exported for tests. */
export const pageChecks = (rows, sampleKey, outcomes = {}) => {
  const all = asList(rows);
  // The page counts each idea once; copies are folded into their idea.
  const list = distinctIdeas(all);
  const out = [];
  {
    // (v36) The app's one rule (engine/copies.js): the same wording in the same project is one idea; other projects stay separate.
    const named = all.filter((r) => ideaId(r.summary, r.key));
    const distinct = new Set(named.map((r) => ideaId(r.summary, r.key))).size + (all.length - named.length);
    const tiles = STATES.map((st) => ({ label: st.label, n: list.filter((r) => r.state === st.key).length }));
    const sum = tiles.reduce((n, x) => n + x.n, 0);
    out.push({ name: 'Ideas tab tiles count each idea once', pass: sum === distinct, output: [
      `Tiles: ${tiles.map((x) => `${x.label} ${x.n}`).join(', ')} (total ${sum}). Distinct ideas: ${distinct}. Turned-down work items listed: ${all.length}, copies included.`,
      sum === distinct ? `${all.length - list.length} copy work item(s) folded into their idea.` : 'The tiles count copies of the same idea more than once.',
    ] });
  }
  try {
    // (v35) Like the page: ideas marked Reopened or Turned down again in Activity are left out of the plan.
    const recs = recommend(list, outcomes);
    const live = list.filter((r) => !markedDone(r, outcomes));
    const markedKeys = list.filter((r) => markedDone(r, outcomes) && (r.state === 'blocker-may-be-gone' || r.state === 'worth-checking')).map((r) => r.key);
    const high = recs.filter((r) => r.priority === 'High');
    const med = recs.filter((r) => r.priority === 'Medium');
    const t = (r) => { const v = Date.parse(String(turnedDownAt(r)).slice(0, 10)); return Number.isNaN(v) ? Infinity : v; };
    const goneRows = live.filter((r) => r.state === 'blocker-may-be-gone');
    const distinct = (rs) => new Set(rs.map((r) => ideaId(r.summary, r.key) || r.key)).size;
    const order = high.map((h) => goneRows.find((g) => g.key === h.key)).filter(Boolean);
    const highOnce = distinct(order) === order.length;
    const copies = high.reduce((n, h) => n + asList(h.copies).length, 0);
    const oldestFirst = order.every((r, i) => i === 0 || t(order[i - 1]) <= t(r));
    const highFirst = recs.slice(0, high.length).every((r) => r.priority === 'High');
    const pass = high.length === distinct(goneRows) && med.length === distinct(live.filter((r) => r.state === 'worth-checking')) && highOnce && recs.every((r) => r.rank) && oldestFirst && highFirst;
    out.push({ name: 'Recommendations (this week’s plan)', pass, output: [
      `${recs.length} step(s): ${high.length} High, ${med.length} Medium, ${recs.length - high.length - med.length} Low. Ready ideas ${oldestFirst ? 'are' : 'are NOT'} oldest first; ${recs.every((r) => r.rank) ? 'every row has' : 'some rows lack'} a rank reason.`,
      `${highOnce ? 'Each idea appears once' : 'The same idea appears more than once'}${copies ? `; ${copies} copy work item(s) folded into their idea's row` : ''}.${markedKeys.length ? ` Left out because they are marked in Activity: ${markedKeys.join(', ')}.` : ''}`,
      ...recs.slice(0, 3).map((r, i) => `#${i + 1} ${r.priority}: ${r.title}. Why this rank: ${r.rank || 'missing'}`),
    ] });
  } catch (e) { out.push({ name: 'Recommendations (this week’s plan)', pass: false, output: [`Error: ${e.message}`] }); }
  try {
    const cd = chartData(list);
    const sum = cd.byState.reduce((n, x) => n + x.count, 0);
    const match = cd.byState.every((x) => x.count === list.filter((r) => LABEL[r.state] === x.label).length);
    const people = talkTo(recommend(list));
    const sameTalk = cd.groupBy !== 'person' || (people.length === cd.groupsWithReady.length && people.every((p) => cd.groupsWithReady.includes(p)));
    out.push({ name: 'Insights charts', pass: sum === list.length && match && sameTalk, output: [
      `Pie: ${cd.byState.map((x) => `${x.label} ${x.count}`).join(', ') || 'empty'} (total ${sum} of ${list.length}).`,
      `Turned down by month: ${cd.monthCount} month(s).`,
      cd.groupBy === 'person'
        ? (cd.groupCount > cd.groupNames.length ? `"Who wrote the reasons" chart: ${cd.groupCount} people wrote a reason, and the chart shows the ${cd.groupNames.length} with the most ideas ready: ${cd.groupNames.join(', ')}.` : `"Who wrote the reasons" chart: all ${cd.groupCount} people who wrote a reason: ${cd.groupNames.join(', ') || 'none'}.`)
        : `"Ideas ready by project" chart: ${cd.groupCount} project(s): ${cd.groupNames.join(', ') || 'none'}.`,
      ...(cd.groupBy === 'person' ? [`${people.length} of them wrote the reason for an idea in Blocker may be gone: ${people.join(', ') || 'none'}. These are Recommendations' "people to talk to", and they ${sameTalk ? 'match' : 'do NOT match'} the blue bars.`] : []),
    ] });
  } catch (e) { out.push({ name: 'Insights charts', pass: false, output: [`Error: ${e.message}`] }); }
  const openCount = (st) => list.filter((r) => r.state === st && !markedDone(r, outcomes)).length;
  const top = startHere(list, outcomes);
  const first = recommend(list, outcomes).find((r) => r.key);
  const agree = !top || !first || first.key === top.key || asList(first.copies).includes(top.key);
  out.push({ name: 'Start here pick on the page', pass: (!openCount('blocker-may-be-gone') || (!!top && top.state === 'blocker-may-be-gone')) && agree, output: [
    top ? `The page shows ${top.key} "${top.summary}" (${LABEL[top.state]}).${sampleKey ? ` ${top.key === sampleKey ? 'Same idea the checks above used.' : `The checks above used ${sampleKey}; the page may be showing saved results.`}` : ''}` : 'No idea is ready or worth checking, so the card is not shown.',
    first ? `Recommendations #1 is ${first.key}: ${agree ? 'the same idea, because both use one order (ready first, turned down longest ago first, skipping ideas marked in Activity)' : 'a DIFFERENT idea'}.` : 'Recommendations has no idea to reopen or check.',
  ] });
  return out;
};

const word = (c) => (c.notChecked ? 'NOT CHECKED' : c.pass ? 'PASS' : 'FAIL');
const lines = (list) => asList(list).flatMap((f) => [`${word(f)}  ${f.name}`, ...asList(f.output).map((o) => `      ${o}`)]);

const checkRow = (c, i) => (
  <Inline key={`${c.name}-${i}`} space="space.100" alignBlock="center" shouldWrap>
    <Lozenge appearance={c.notChecked ? 'default' : c.pass ? 'success' : 'removed'}>{c.notChecked ? 'Not checked' : c.pass ? 'Pass' : 'Fail'}</Lozenge>
    <Text>{c.name}</Text>
    {c.problems && c.problems.length ? <Text size="small" color="color.text.subtle">{c.problems.join(', ')}</Text> : null}
  </Inline>
);

const featureRow = (f, i) => (
  <Stack key={`${f.name}-${i}`} space="space.025">
    {checkRow(f, i)}
    {asList(f.output).slice(0, 2).map((o, j) => <Text key={j} size="small" color="color.text.subtle">{o}</Text>)}
  </Stack>
);

const LEVEL = { good: { tone: 'success', text: 'Ready' }, some: { tone: 'moved', text: 'Partly ready' }, low: { tone: 'moved', text: 'Not much to check yet' } };

/** The four readiness numbers and what they mean. Shared by Data readiness and the Health check. */
export const ReadinessFigures = ({ r }) => (r ? (
  <Stack space="space.100">
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={(LEVEL[r.level] || LEVEL.low).tone}>{(LEVEL[r.level] || LEVEL.low).text}</Lozenge>
      {r.sample ? <Lozenge appearance="inprogress">{r.sample === r.examined ? 'Sample data' : `${r.sample} sample ideas`}</Lozenge> : null}
    </Inline>
    <Stack space="space.050">
      <Text>{`Ideas closed without being done: ${r.examined}`}</Text>
      <Text>{`With a written reason: ${r.withReason} (${r.percent.withReason}%)`}</Text>
      <Text>{`With a blocker Second Look can check: ${r.withBlocker} (${r.percent.withBlocker}%)`}</Text>
      <Text>{`Blocker finished after the "no": ${r.doneAfter} (${r.percent.doneAfter}%)`}</Text>
    </Stack>
    {asList(r.meaning).map((m, i) => <Text key={i} size="small" color="color.text.subtle">{m}</Text>)}
  </Stack>
) : null);

/** Data readiness: does this Jira history have what Second Look needs? Read-only. */
export const DataReadiness = ({ projects }) => {
  const options = [{ label: 'All projects I can see', value: '' }, ...asList(projects, 'values').filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key }))];
  const [project, setProject] = useState(options[0]);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  const current = useRef('');
  // A result belongs to one project: switching clears it, and an answer for the old project that arrives late is dropped.
  const choose = (o) => {
    const next = o || options[0];
    current.current = next.value || '';
    setProject(next); setRes(null); setError(null); setBusy(false);
  };
  const run = async () => {
    const key = (project && project.value) || '';
    current.current = key;
    setBusy(true); setError(null); setRes(null);
    try {
      const r = await call('dataReadiness', { projectKey: key }, 60000);
      if (current.current === key) setRes(r);
    } catch (e) { if (current.current === key) setError(e); }
    if (current.current === key) setBusy(false);
  };
  return (
    <Panel>
      <Stack space="space.200">
        <Inline space="space.100" alignBlock="center">
          <Icon glyph="graph-bar" label="" color="color.icon.discovery" />
          <Heading size="small">Data readiness</Heading>
        </Inline>
        <Text>Second Look can only check ideas where someone wrote down why, and named or linked what was blocking them. This counts how much of your history it can check. It only reads.</Text>
        <Stack space="space.075">
          <Label labelFor="readiness-project">Space to count</Label>
          <Select inputId="readiness-project" options={options} value={project} onChange={choose} />
        </Stack>
        <Inline space="space.100" alignBlock="center">
          <Button onClick={run} isDisabled={busy}>{`Count ideas in ${project && project.value ? project.value : 'all spaces'}`}</Button>
          {busy ? <Spinner /> : null}
        </Inline>
        {error ? <ErrorNote error={error} /> : null}
        <ReadinessFigures r={res} />
      </Stack>
    </Panel>
  );
};

/** Health check: tests the rules and every feature on your real data, read-only, with a report to copy. */
export const HealthCheck = ({ projects }) => {
  const options = [{ label: 'All projects I can see', value: '' }, ...asList(projects, 'values').filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key }))];
  const [project, setProject] = useState(options[0]);
  const [busy, setBusy] = useState('');
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  const run = async () => {
    setBusy('Testing the rules and the page features…'); setError(null); setRes(null);
    const projectKey = (project && project.value) || undefined;
    let on;
    try { on = await rovo.isEnabled(); } catch (e) { on = undefined; }
    try {
      const core = await call('healthCheck', { projectKey }, 60000);
      setBusy('Trying the Rovo actions and MCP tools…');
      let acts = { features: [] };
      try { acts = await call('healthCheck', { part: 'actions', sample: core.sample }, 60000); } catch (e) { acts = { features: [{ name: 'Rovo actions and MCP tools', pass: false, output: [`Error: ${e.message}`] }] }; }
      let page = [];
      try {
        const q = await call('secondLook', { projectKey: projectKey || '' }, 60000);
        const a = await call('activity').catch(() => null); // read-only: the Reopened and Turned down again marks
        page = pageChecks(q && q.rows, core.sample && core.sample.key, (a && a.outcomes) || {});
      } catch (e) { page = [{ name: 'Recommendations and Insights', pass: false, output: [`Error: ${e.message}`] }]; }
      const extra = [...asList(acts.features), ...page];
      const passed = core.passed + extra.filter((f) => f.pass === true).length;
      const total = core.total + extra.filter((f) => !f.notChecked).length;
      const notChecked = (core.notChecked || 0) + extra.filter((f) => f.notChecked).length;
      const failedNames = [...asList(core.rules), ...asList(core.live), ...asList(core.features), ...extra].filter((f) => !f.notChecked && f.pass !== true).map((f) => f.name);
      const text = String(core.text || '')
        .replace(/^Rovo on this site: .*$/m, `Rovo on this site: ${on === undefined ? 'could not tell' : on ? 'yes' : 'no'}`)
        .replace(/^Result: .*$/m, `Result: ${passed} of ${total} checks passed`)
        .replace(/^Failed: .*$/m, `Failed: ${failedNames.length ? `${failedNames.length} (${failedNames.join('; ')})` : 'none'}`)
        .replace(/^Not checked from inside the app: .*$/m, `Not checked from inside the app: ${notChecked}`)
        .replace('[MORE FEATURES]', lines(extra).join('\n'));
      setRes({ ...core, features: [...asList(core.features), ...extra], passed, total, notChecked, failedNames, text });
    } catch (e) { setError(e); }
    setBusy('');
  };
  const ok = res && res.passed === res.total && !asList(res.errors).length;
  return (
    <Panel>
      <Stack space="space.200">
        <Inline space="space.100" alignBlock="center">
          <Icon glyph="check-circle" label="" color="color.icon.success" />
          <Heading size="small">Health check</Heading>
        </Inline>
        <Text>Tests the evidence rules, then tries every feature on your real data: Start here, the work item panel, Check an idea, Recommendations, Insights, Activity, the Rovo actions and the MCP tools. It only reads: nothing in Jira changes.</Text>
        <Stack space="space.075">
          <Label labelFor="health-project">Step 1: choose the space to check</Label>
          <Select inputId="health-project" options={options} value={project} onChange={(o) => setProject(o || options[0])} />
          <Text size="small" color="color.text.subtle">{`Will check: ${project && project.value ? project.label : 'every space you can see'}`}</Text>
        </Stack>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="primary" iconBefore="check-circle" onClick={run} isDisabled={!!busy}>{`Step 2: Run health check on ${project && project.value ? project.value : 'all spaces'}`}</Button>
          {busy ? <Spinner /> : null}
          {busy ? <Text size="small" color="color.text.subtle">{busy}</Text> : null}
        </Inline>
        {error ? <ErrorNote error={error} /> : null}
        {res ? (
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge appearance={ok ? 'success' : 'moved'} isBold>{ok ? 'All good' : 'Needs a look'}</Lozenge>
              <Text weight="semibold">{`${res.passed} of ${res.total} checks passed${asList(res.failedNames).length ? `, ${asList(res.failedNames).length} failed` : ''}${res.notChecked ? `, ${res.notChecked} not checked from inside the app` : ''}`}</Text>
              <Text size="small" color="color.text.subtle">{`Version ${res.version}${res.forgeVersion ? ` (Forge deployment ${res.forgeVersion})` : ''}, ${res.ideas !== undefined ? res.ideas : res.scanned} distinct ideas from ${res.scanned} closed items in ${res.projectKey}`}</Text>
            </Inline>
            {asList(res.failedNames).length ? <Text color="color.text.danger">{`Failed: ${asList(res.failedNames).join('; ')}. The details are in the list below.`}</Text> : null}
            {res.readiness ? (
              <Stack space="space.075">
                <Text weight="semibold">Data readiness</Text>
                <ReadinessFigures r={res.readiness} />
              </Stack>
            ) : null}
            <Stack space="space.075">
              <Text weight="semibold">Rule and matching self-test</Text>
              {asList(res.rules).map(checkRow)}
            </Stack>
            <Stack space="space.075">
              <Text weight="semibold">Checks on your real data</Text>
              {asList(res.live).length ? asList(res.live).map(checkRow) : <Text color="color.text.subtle">Could not read your data. See the errors in the report.</Text>}
            </Stack>
            <Stack space="space.100">
              <Text weight="semibold">{`Features${res.sample ? `, tried on ${res.sample.key}` : ''}`}</Text>
              {asList(res.features).map(featureRow)}
            </Stack>
            <Stack space="space.050">
              <Label labelFor="health-report">Report to copy</Label>
              <TextArea id="health-report" value={res.text} isReadOnly minimumRows={10} resize="vertical" />
              <Text size="small" color="color.text.subtle">Click in the box, press Ctrl+A, then Ctrl+C, and paste it into the chat.</Text>
            </Stack>
          </Stack>
        ) : null}
      </Stack>
    </Panel>
  );
};
