import React, { useEffect, useRef, useState } from 'react';
import { Stack, Inline, Box, Heading, Text, Button, Spinner, Lozenge, Link, Icon, User, Select, Label, xcss } from '@forge/react';
import { AskAI, ErrorNote, asList, call, useBrowse } from './common';
import { Stats, Panel, TabIntro, AiPanel, STEPS } from './ui';
import { shortDate, projectOptions, bestProject, perProjectIdeas, dayInZone, zoneNote } from './secondlook';
import { reopenOrder, turnedDownAt } from '../engine/order';

/* ---------- Recommendations: this week's plan, ranked by fixed rules from what Second Look found ---------- */

const rowBox = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});
const firstName = (s) => String(s || '').split(',')[0].trim();
const monthsWaiting = (iso) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, Math.round((Date.now() - t) / (30.4 * 86400000)));
};

/** Pure: the ranked list of next actions. Exported for tests. */
const same = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** One row per idea: later work items with the same summary become its copies. Keeps the order. */
// One line per idea, using the server's copy marks (same project, filed first is the idea), so the plan matches the Ideas tab.
const ideaOf = (r) => (r.copyOf !== undefined ? (r.copyOf || r.key) : `${String(r.key || '').split('-')[0]}|${same(r.summary) || r.key}`);
const oneEach = (rows) => {
  const seen = new Map();
  const out = [];
  for (const r of rows) {
    const k = ideaOf(r);
    const g = seen.get(k);
    if (g) {
      if (!r.copyOf && g.copyOf) { const x = { ...r, copyKeys: [g.key, ...g.copyKeys] }; out[out.indexOf(g)] = x; seen.set(k, x); } else g.copyKeys.push(r.key);
      continue;
    }
    const x = { ...r, copyKeys: [] };
    out.push(x);
    seen.set(k, x);
  }
  return out;
};
const copyText = (r) => (r.copyKeys.length ? ` The same idea was also filed as ${r.copyKeys.join(', ')}.` : '');

/** The people who wrote the reason for an idea ready to reopen: the High rows. Exported for the Health check. */
export const talkTo = (recs) => [...new Set(asList(recs).filter((r) => r.priority === 'High' && r.who).map((r) => r.who))];

/** Ideas already marked Reopened or Turned down again in Activity are done with, so the plan leaves them out. "Later" stays in. */
export const settled = (rows, outcomes) => {
  const marks = outcomes || {};
  const done = (k) => marks[k] === 'reopened' || marks[k] === 'turned-down-again';
  return asList(rows).filter((r) => done(r.key) || (r.copyOf && done(r.copyOf)));
};

const sentOf = (r, sent, tz) => {
  const at = (sent || {})[r.key] || (r.copyOf && (sent || {})[r.copyOf]);
  return at ? shortDate(dayInZone(at, tz || 'UTC')) : null;
};
/** (v34) Notes already posted, from Activity: work item key -> the newest note's time. Exported for tests. */
export const notesSent = (entries) => {
  const out = {};
  asList(entries).forEach((e) => { if (e && e.type === 'note' && e.key && e.at && (!out[e.key] || e.at > out[e.key])) out[e.key] = e.at; });
  return out;
};

export const recommend = (rows, outcomes, sent = {}, timeZone = null) => {
  const skip = new Set(settled(rows, outcomes).map((r) => r.key));
  // The same order as the Start here card and the agent: turned down longest ago first.
  const list = reopenOrder(asList(rows).filter((r) => !skip.has(r.key)));
  const out = [];
  const gone = oneEach(list.filter((r) => r.state === 'blocker-may-be-gone'));
  gone.forEach((r, j) => {
    const who = firstName(r.reasonWho || r.reasonBy);
    const ev = r.evidence || {};
    const wait = monthsWaiting(turnedDownAt(r)); // (v39) Jira's decision date
    const order = gone.length === 1 ? 'it is the only idea in Blocker may be gone'
      : j === 0 ? `it has waited longest of the ${gone.length} ideas in Blocker may be gone`
        : `it comes after ${gone[j - 1].key}, which was turned down earlier`;
    // (v35) True again: the Ideas tab's suggested card now skips ideas marked in Activity, as this list does.
    const startNote = gone.length > 1 && j === 0 ? ' It is also the suggested idea on the Ideas to reopen tab.' : '';
    // An idea filed twice is one row here, so the plan never opens with the same idea twice.
    out.push({
      id: `reopen-${r.key}`,
      priority: 'High',
      glyph: 'refresh',
      key: r.key,
      title: `Ask to reconsider ${r.key}: ${r.summary}`,
      why: `${ev.key ? `${ev.key} "${ev.summary}" is done` : 'What blocked it is done'}${wait ? `, after ${wait} month${wait === 1 ? '' : 's'} waiting` : ''}.${copyText(r)}`,
      copies: r.copyKeys,
      rank: `High because it is Blocker may be gone: what blocked it is finished in Jira, and ${order}.${startNote}`,
      who: who || null,
      // (v34) A note already went out from Second Look: the next step is the answer, not a second note.
      sentOn: sentOf(r, sent, timeZone),
      next: sentOf(r, sent, timeZone) ? `Your note went on ${r.key} on ${sentOf(r, sent, timeZone)}. Wait for ${who || 'an answer'}${who ? "'s answer" : ''}, then mark the outcome in Activity.` : who ? `Send ${who} a short note asking to reopen it.` : 'Send the team a short note asking to reopen it.',
      // (v35) After a note went out, the AI button follows up instead of offering a second note.
      ai: sentOf(r, sent, timeZone)
        ? `Has anyone answered on ${r.key} since my reconsideration note on ${sentOf(r, sent, timeZone)}? Summarise any reply, and tell me what to do next. Don't post anything.`
        : `Draft a short, friendly note to ${who || 'the person who wrote the reason'} asking to reopen ${r.key}. Quote the original reason and say what changed. Use Second Look's draft as the base. Don't post it until I say yes.`,
    });
  });
  oneEach(list.filter((r) => r.state === 'worth-checking')).forEach((r) => {
    const who = firstName(r.reasonWho || r.reasonBy);
    out.push({
      id: `check-${r.key}`,
      priority: 'Medium',
      glyph: 'calendar',
      key: r.key,
      title: `Check ${r.key}: ${r.summary}`,
      why: `${(r.evidence && r.evidence.sentence) || r.why}${copyText(r)}`,
      copies: r.copyKeys,
      rank: 'Medium because it is Worth checking: something changed, but it is not proof the blocker is gone, so it comes after Blocker may be gone.',
      next: who ? `Ask ${who} whether the reason still holds.` : 'Ask the team whether the reason still holds.',
      ai: `For ${r.key}, what exactly should I ask ${who || 'the person who wrote the reason'} to find out whether the reason still holds? Keep it to two questions.`,
    });
  });
  const none = list.filter((r) => r.state === 'inconclusive');
  if (none.length) {
    out.push({
      id: 'hygiene-reasons',
      priority: 'Low',
      glyph: 'comment',
      key: null,
      title: `Add a reason to ${none.length} closed idea${none.length === 1 ? '' : 's'}`,
      why: `${none.length === 1 ? 'It was' : 'They were'} closed with no reason written down, so Second Look can't re-check ${none.length === 1 ? 'it' : 'them'} later.`,
      rank: 'Low because it is tidying up: nothing can be re-checked until a reason is written.',
      next: 'Ask the people who closed them to add one line on why.',
      ai: 'Which of our turned-down ideas have no reason written down, and who closed them? Draft a one-line ask for each person.',
    });
  }
  const still = list.filter((r) => r.state === 'still-applies');
  if (still.length) {
    out.push({
      id: 'watch-still',
      priority: 'Low',
      glyph: 'clock',
      key: null,
      title: `Keep ${still.length} idea${still.length === 1 ? '' : 's'} parked`,
      why: 'Their reason still holds today. Second Look will flag each one as soon as what blocked it is done.',
      rank: 'Low because the reason still holds today, so there is nothing to act on yet.',
      next: 'Nothing to do now.',
      ai: null,
    });
  }
  return out;
};

const distinctOf = (rows) => asList(rows).filter((r) => !r.copyOf);
// Priority is not a verdict, so it never borrows a verdict colour: blue for High and Medium, grey for Low.
const TONE = { High: 'inprogress', Medium: 'inprogress', Low: 'default' };

/** The same project picker as the Ideas tab: it starts on the project with the most ideas ready, and never mixes projects unless asked. */
export const Recommendations = ({ projects, focus, visit = 0 }) => {
  const browse = useBrowse();
  const [project, setProject] = useState({ label: 'All projects I can see', value: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [all, setAll] = useState(false);
  const [outcomes, setOutcomes] = useState({});
  const [sent, setSent] = useState({});
  const picked = useRef(false); // once the person picks a project, never switch it for them
  // Marks and notes from Activity. (v34) Read again each time the tab is opened, so a change made on Activity shows
  // here without pressing Update plan.
  const readMarks = () => call('activity').then((a) => { setOutcomes((a && a.outcomes) || {}); setSent(notesSent(a && a.entries)); }).catch(() => { setOutcomes({}); setSent({}); });
  const load = (refresh, key = project.value) => {
    setError(null);
    readMarks();
    call('secondLook', { projectKey: key, refresh: !!refresh }, 60000).then((d) => {
      if (!key && !picked.current) {
        picked.current = true;
        const best = bestProject(perProjectIdeas(d && d.rows));
        const p = best && asList(projects, 'values').find((x) => x && x.key === best);
        if (best) { setProject({ label: p ? `${p.name || p.key} (${p.key})` : best, value: best }); return; }
      }
      setData(d);
    }).catch(setError);
  };
  useEffect(() => { setData(null); load(false); }, [project.value]);
  useEffect(() => { if (visit) readMarks(); }, [visit]);
  useEffect(() => {
    if (!focus || !focus.value) return;
    picked.current = true;
    if (focus.value === project.value) load(true, focus.value);
    else setProject({ label: focus.label, value: focus.value });
  }, [focus && focus.n]);
  const choose = (p) => { picked.current = true; setProject(p); };
  // The AI gets the same scope as this tab, by key, so it never widens to other projects.
  const scopeWords = project.value ? `in project ${project.value} (project key ${project.value}, use only this project)` : 'across all projects I can see (scope: all projects)';
  const picker = (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Box xcss={xcss({ minWidth: '260px' })}>
        <Select inputId="planproject" value={project} onChange={choose} options={projectOptions(projects, true)} />
      </Box>
      <Text size="small" color="color.text.subtle">{project.value ? `The plan for ${project.value} only.` : 'The plan across every project you can see.'}</Text>
    </Inline>
  );
  if (error) return <Stack space="space.200">{picker}<ErrorNote error={error} title="The plan couldn't be worked out" /></Stack>;
  if (!data) return <Stack space="space.200">{picker}<Inline space="space.100" alignBlock="center"><Spinner /><Text>Working out this week's plan…</Text></Inline></Stack>;
  const recs = recommend(data.rows, outcomes, sent, data.timeZone);
  const marked = settled(distinctOf(data.rows), outcomes);
  const markedLine = marked.length ? `Left out because you marked them in Activity: ${marked.map((r) => `${r.key} (${outcomes[r.key] === 'reopened' || (r.copyOf && outcomes[r.copyOf] === 'reopened') ? 'Reopened' : 'Turned down again'})`).join(', ')}.` : null;
  const shown = all ? recs : recs.slice(0, 6);
  const high = recs.filter((r) => r.priority === 'High').length;
  if (!recs.length) {
    return (
      <Stack space="space.200">
      {picker}
      <Panel>
        <Stack space="space.100">
          <Heading size="medium">No recommendations yet</Heading>
          <Text>Once there's turned-down work to re-check, this page ranks what to do first. Load the sample data on the Setup tab to try it.</Text>
          <Inline><Button iconBefore="refresh" onClick={() => load(true)}>Update plan</Button></Inline>
        </Stack>
      </Panel>
      </Stack>
    );
  }
  return (
    <Stack space="space.300">
      <TabIntro tone="purple" glyph="lightbulb" title="This week's plan" text="What to do first, ranked by fixed rules: ideas whose blocker is done come first, oldest wait first, then ideas to check with someone, then tidying up." steps={STEPS.plan} />
      {picker}
      {markedLine ? <Text size="small" color="color.text.subtle">{markedLine}</Text> : null}
      <Inline space="space.150" alignBlock="center" shouldWrap>
        <Button iconBefore="refresh" onClick={() => load(true)}>Update plan</Button>
        <Text size="small" color="color.text.subtle">High: Blocker may be gone. Medium: Worth checking. Low: Still applies or No reason written. Fixed rules, not an AI score.</Text>
      </Inline>
      <Stats items={[
        { value: high, label: 'High priority: Blocker may be gone' },
        { value: recs.filter((r) => r.priority === 'Medium').length, label: 'Medium priority: Worth checking' },
        { value: talkTo(recs).length, label: 'people to ask about the High priority ideas' },
      ]} />
      <AiPanel text="Rovo explains the plan and can prepare notes. Nothing is posted until you approve it.">
        <AskAI primary label="Plan my week" prompt={`What should we reopen this week ${scopeWords}? Show the top 5 turned-down ideas worth reopening in Second Look's order, the proof for each, and who wrote each reason.`} />
        <AskAI label="Who should I talk to first?" prompt={`Of the ideas our team turned down ${scopeWords} whose blocker is now done, who wrote the reason for each one? Group them by person, so I know who to talk to first.`} />
      </AiPanel>
      <Stack space="space.150">
        {shown.map((r, i) => (
          <Box key={r.id} xcss={rowBox}>
            <Stack space="space.100">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Text weight="bold" color="color.text.subtlest">{`#${i + 1}`}</Text>
                <Lozenge appearance={TONE[r.priority]} isBold={r.priority === 'High'}>{`${r.priority} priority`}</Lozenge>
                <Icon glyph={r.glyph} label="" color="color.icon.subtle" />
                <Text weight="semibold">{r.title}</Text>
              </Inline>
              <Text>{r.why}</Text>
              {r.rank ? <Text size="small" color="color.text.subtle">{`Why this rank: ${r.rank}`}</Text> : null}
              <Text size="small" color="color.text.subtle">{`Next step: ${r.next}`}</Text>
              {r.key || r.ai ? (
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  {r.key ? <Link href={browse(r.key)} openNewTab>{`Open ${r.key}`}</Link> : null}
                  {r.ai ? <AskAI label={r.priority === 'High' ? (r.sentOn ? 'Ask Rovo for any answer' : 'Ask Rovo to prepare the note') : 'Ask Rovo'} prompt={r.ai} /> : null}
                </Inline>
              ) : null}
            </Stack>
          </Box>
        ))}
      </Stack>
      {recs.length > 6 ? <Inline><Button onClick={() => setAll(!all)}>{all ? 'Show only the top 6' : `Show all ${recs.length}`}</Button></Inline> : null}
    </Stack>
  );
};

/* ---------- Activity: what Second Look did, and who pressed it ---------- */

/* (v33) Activity shows only what changed in Jira, from the app's own log, with who did it and when. Preparing or
   approving a change is not logged here, because nothing in Jira changed at that point. */
const WHAT = {
  note: { label: 'Note posted', line: (e) => `Comment posted on ${e.key}` },
  followup: { label: 'Follow-up created', line: (e) => `Follow-up task ${e.newKey || ''} created from ${e.key}`.replace('  ', ' ') },
  link: { label: 'Link added', line: (e) => `${e.newKey || 'A work item'} linked to ${e.key} (relates to)` },
};
const TYPE_FILTER = [
  { value: '', label: 'All changes' },
  { value: 'note', label: 'Notes posted' },
  { value: 'followup', label: 'Follow-up tasks created' },
  { value: 'link', label: 'Links added' },
];

const OUTCOME_CHOICES = [
  { value: 'reopened', label: 'Reopened' },
  { value: 'turned-down-again', label: 'Turned down again' },
  { value: 'later', label: 'Later' },
];

export const Activity = ({ onGo, visit = 0 }) => {
  const browse = useBrowse();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [marks, setMarks] = useState({});
  const [markError, setMarkError] = useState(null);
  const [type, setType] = useState('');
  const load = () => { setError(null); call('activity').then((d) => { setData(d); setMarks((d && d.outcomes) || {}); }).catch(setError); };
  useEffect(load, []);
  // (v34) Read the log again each time the tab is opened, keeping what is on screen while it loads.
  useEffect(() => { if (visit) call('activity').then((d) => { setData(d); setMarks((d && d.outcomes) || {}); }).catch(() => null); }, [visit]);
  const mark = (key, outcome) => {
    const next = marks[key] === outcome ? null : outcome;
    setMarkError(null);
    setMarks({ ...marks, [key]: next });
    call('setOutcome', { key, outcome: next }).catch((e) => { setMarks(marks); setMarkError(e); });
  };
  if (error) return <Stack space="space.150"><ErrorNote error={error} title="The activity log couldn't be read" /><Inline><Button onClick={load}>Try again</Button></Inline></Stack>;
  if (!data) return <Inline space="space.100" alignBlock="center"><Spinner label="Loading" /><Text>Reading the activity log…</Text></Inline>;
  const all = asList(data.entries);
  const entries = type ? all.filter((e) => e.type === type) : all;
  const firstOf = new Set();
  const showMark = entries.map((e) => { if (firstOf.has(e.key)) return false; firstOf.add(e.key); return true; });
  const countOf = (t) => all.filter((e) => e.type === t).length;
  return (
    <Stack space="space.300">
      <TabIntro title="Activity" text="Every change Second Look made in Jira: notes posted, follow-up tasks created and links added, with who made it, when, and whether it came from a button or through Rovo. This list covers every project on this site, and you only see entries about work you can open. Each entry names its project." steps={STEPS.activity} />
      {all.length ? (
        <Stack space="space.100">
          <Stats items={[
            { value: countOf('note'), label: 'notes posted' },
            { value: countOf('followup'), label: 'follow-up tasks created' },
            { value: countOf('link'), label: 'links added' },
            { value: Object.values(marks).filter((m) => m === 'reopened').length, label: 'ideas marked Reopened', zeroText: 'Mark an idea Reopened below' },
          ]} />
          <Text size="small" color="color.text.subtlest">{`Counted from the ${all.length} most recent entr${all.length === 1 ? 'y' : 'ies'} you can see. The log keeps the last 100 changes on this site.`}</Text>
        </Stack>
      ) : null}
      <Inline space="space.150" alignBlock="end" shouldWrap>
        {all.length ? (
          <Box xcss={xcss({ minWidth: '240px' })}>
            <Stack space="space.050">
              <Label labelFor="activity-type">Show</Label>
              <Select inputId="activity-type" value={TYPE_FILTER.find((o) => o.value === type)} options={TYPE_FILTER} onChange={(o) => setType(o.value)} />
            </Stack>
          </Box>
        ) : null}
        <Button iconBefore="refresh" onClick={load}>Reload</Button>
        {all.length && data.timeZone ? <Text size="small" color="color.text.subtle">{zoneNote(data.timeZone)}</Text> : null}
      </Inline>
      {!all.length ? (
        <Panel>
          <Stack space="space.150">
            <Heading size="small">No activity yet</Heading>
            <Text>When someone posts a reconsideration note, creates a follow-up task or adds a link, it shows here with who did it, when, and whether it came from a button or through Rovo.</Text>
            <Text>To try it: open Ideas to reopen, press Prepare a reconsideration note on the suggested card, then Post.</Text>
            {onGo ? (
              <Inline space="space.100" shouldWrap>
                <Button appearance="primary" onClick={() => onGo(0)}>Go to Ideas to reopen</Button>
                <Button onClick={() => onGo(4)}>Load sample data</Button>
              </Inline>
            ) : null}
          </Stack>
        </Panel>
      ) : !entries.length ? <Text color="color.text.subtle">No changes of this kind yet.</Text> : null}
      {markError ? <ErrorNote error={markError} title="The outcome wasn't saved" /> : null}
      <Stack space="space.100">
        {entries.map((e, i) => (
          <Box key={`${e.at}-${i}`} xcss={rowBox}>
            <Stack space="space.100">
            <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
              <Stack space="space.025">
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Lozenge appearance="default">{WHAT[e.type] ? WHAT[e.type].label : e.type}</Lozenge>
                  <Text weight="semibold">{WHAT[e.type] ? WHAT[e.type].line(e) : e.type}</Text>
                </Inline>
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Lozenge appearance="default">{`Project ${String(e.key || '').split('-')[0]}`}</Lozenge>
                  <Link href={browse(e.key)} openNewTab>{e.key}</Link>
                  {e.newKey ? <Link href={browse(e.newKey)} openNewTab>{e.newKey}</Link> : null}
                  <Text size="small" color="color.text.subtle">{e.summary}</Text>
                </Inline>
              </Stack>
              <Inline space="space.075" alignBlock="center">
                {e.by ? <User accountId={e.by} /> : <Text size="small">Person not recorded</Text>}
                <Text size="small" color="color.text.subtle">{e.via === 'ai' ? 'through Rovo' : 'from a button'}</Text>
                <Text size="small" color="color.text.subtlest">{shortDate(dayInZone(e.at, data.timeZone))}</Text>
              </Inline>
            </Inline>
            {showMark[i] ? (
              <Inline space="space.075" alignBlock="center" shouldWrap>
                <Text size="small" color="color.text.subtle">{`What happened to ${e.key} afterwards? (marked by a person, not by Second Look)`}</Text>
                {OUTCOME_CHOICES.map((o) => (
                  <Button key={o.value} spacing="compact" appearance={marks[e.key] === o.value ? 'primary' : 'default'} isSelected={marks[e.key] === o.value} onClick={() => mark(e.key, o.value)}>{o.label}</Button>
                ))}
              </Inline>
            ) : null}
            </Stack>
          </Box>
        ))}
      </Stack>
    </Stack>
  );
};
