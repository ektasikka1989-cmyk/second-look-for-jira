import React, { useState } from 'react';
import { Stack, Inline, Box, Heading, Text, Button, Lozenge, Strong, PieChart, StackBarChart, HorizontalStackBarChart, xcss } from '@forge/react';
import { turnedDownAt } from '../engine/order';

/* ---------- Small design pieces shared by the page, the queue and Check an idea ---------- */

/** What each tab does, step by step. The banner's "How it works" shows the steps for its own tab. */
export const STEPS = {
  reopen: [
  { glyph: 'search', title: 'Finds turned-down ideas', text: "Reads work your team closed as won't do, declined, cancelled or rejected, with the reason someone wrote." },
  { glyph: 'check-circle', title: 'Re-checks each reason', text: 'Matches each reason to Jira work finished since, and gives one of four states with the evidence.' },
  { glyph: 'lightbulb', title: 'You decide what happens next', text: 'You can prepare a note to the people who wrote the reason and a follow-up task. Each is posted as you, only after you confirm it.' },
  ],
  plan: [
    { glyph: 'check-circle', title: 'Blocker may be gone comes first', text: 'Ideas whose blocker is finished in Jira go on top, the longest-waiting first.' },
    { glyph: 'person', title: 'Names who to talk to', text: 'Each line says who turned the idea down, so you know whom to send a short note.' },
    { glyph: 'list-bulleted', title: 'Then checks and tidying', text: 'Next come ideas that are Worth checking, then closed items with No reason written.' },
  ],
  check: [
    { glyph: 'edit', title: 'You describe the idea', text: 'Type it in your own words, or pick an example. No special keywords needed.' },
    { glyph: 'search', title: 'It finds similar no’s', text: 'Matches your words, and common synonyms, against work your team closed without doing.' },
    { glyph: 'check-circle', title: 'It re-checks each reason', text: 'For every match it quotes why it was turned down and whether that blocker is now done.' },
  ],
  activity: [
    { glyph: 'comment', title: 'Every change to Jira is logged', text: 'Notes posted, follow-up tasks created and links added, from a button or through Rovo.' },
    { glyph: 'person', title: 'Who and how', text: 'Each line shows the person, the date, and whether it came from a button or through Rovo.' },
    { glyph: 'check-circle', title: 'Mark what happened', text: 'Mark each idea Reopened, Turned down again or Later, so you can see what Second Look led to.' },
    { glyph: 'lock-locked', title: 'Private by default', text: 'You only see entries about work items you are allowed to open in Jira.' },
  ],
  setup: [
    { glyph: 'add', title: 'Load the sample', text: 'Creates 28 turned-down ideas and the 13 pieces of work they waited on, in an empty project you choose.' },
    { glyph: 'refresh', title: 'Open Ideas to reopen', text: "Pick that project to see each idea's state, with the evidence." },
    { glyph: 'settings', title: 'Choose the panel’s reach', text: 'Decide whether the work item panel looks in the same project or every project.' },
    { glyph: 'check-circle', title: 'Run the health check', text: 'Tests the rules and your real results, and gives you a report to copy.' },
  ],
};

/* (v33) Restrained enterprise styling: one neutral surface with a hairline border and no decorative badges.
   (v40) Colour still carries meaning only: the four state colours (lozenges, card edges, state tiles) and real warnings. */
const surface = { backgroundColor: 'elevation.surface', borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius.200' };
const introBox = xcss({ paddingBlockEnd: 'space.100' });

/** The top of each tab: its name, one line on what it does, and "How it works" folded away. `tone` and `glyph` are kept for callers and ignored. */
export const TabIntro = ({ title, text, steps = STEPS.reopen }) => {
  const [open, setOpen] = useState(false);
  return (
    <Box xcss={introBox}>
      <Stack space="space.100">
        <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
          <Stack space="space.050">
            <Heading size="medium">{title}</Heading>
            <Text color="color.text.subtle">{text}</Text>
          </Stack>
          <Button appearance="subtle" spacing="compact" onClick={() => setOpen(!open)}>{open ? 'Hide how it works' : 'How it works'}</Button>
        </Inline>
        {open ? (
          <Stack space="space.075">
            {steps.map((st, i) => (
              <Text key={st.title} size="small"><Strong>{`${i + 1}. ${st.title}. `}</Strong>{st.text}</Text>
            ))}
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
};

/** The app's header: its name and what it does, in plain words. */
// (v40) The header sits on a soft blue band with a blue left edge: the app's one accent outside the state colours.
const heroBox = xcss({ backgroundColor: 'color.background.accent.blue.subtlest', borderLeftWidth: '4px', borderLeftStyle: 'solid', borderLeftColor: 'color.border.accent.blue', borderRadius: 'border.radius.200', paddingBlock: 'space.200', paddingInline: 'space.250' });
export const Hero = () => (
  <Box xcss={heroBox}>
    <Stack space="space.050">
      {/* (v34) Jira already shows the app's name above the page, so the page opens with what it does. */}
      <Heading size="large">Turned-down work, re-checked</Heading>
      <Text color="color.text.subtle">Re-checks the reasons your team gave for turning work down, against what has happened in Jira since. Four states from fixed rules, with the evidence for each. Every change to Jira is made as you, after you confirm it.</Text>
    </Stack>
  </Box>
);

const aiBox = xcss({ ...surface, padding: 'space.200' });

/** Rovo, offered as a helper: a few ready questions in a plain bordered section. `children` are the question buttons. */
export const AiPanel = ({ title = 'Ask Rovo', text, children }) => (
  <Box xcss={aiBox}>
    <Stack space="space.100">
      <Heading size="xsmall">{title}</Heading>
      <Text size="small" color="color.text.subtle">{text || 'Rovo answers from what Second Look found. It can prepare a note or a task, but nothing changes in Jira until you approve it.'}</Text>
      <Inline space="space.100" alignBlock="center" shouldWrap>{children}</Inline>
    </Stack>
  </Box>
);

const statBase = { ...surface, paddingBlock: 'space.150', paddingInline: 'space.200', flexGrow: 1, flexBasis: '150px', minWidth: '140px' };
const statBox = xcss(statBase);
// (v40) A state's count sits on that state's soft tint, with a coloured left edge, so the four read at a glance.
const statTinted = {};
const statBoxOf = (tint, edge) => {
  if (!tint || !edge) return statBox;
  const k = `${tint}|${edge}`;
  if (!statTinted[k]) statTinted[k] = xcss({ ...statBase, backgroundColor: tint, borderInlineStartWidth: '4px', borderInlineStartColor: edge });
  return statTinted[k];
};

/** One count. The figure always comes from rows on screen; `zeroText` says what zero means. `tint` and `edge` colour a
    state's tile; `tone` and `glyph` are kept for callers and ignored. */
export const Stat = ({ value, label, zeroText, lozenge, tint, edge }) => {
  const zero = Number(value) === 0;
  return (
    <Box xcss={statBoxOf(tint, edge)}>
      <Stack space="space.050">
        <Heading size={tint ? 'large' : 'medium'}>{String(value)}</Heading>
        {lozenge ? <Inline><Lozenge appearance={lozenge}>{label}</Lozenge></Inline> : <Text size="small" color="color.text.subtle">{label}</Text>}
        {zero ? <Text size="small" color="color.text.subtlest">{zeroText || 'None right now'}</Text> : null}
      </Stack>
    </Box>
  );
};

export const Stats = ({ items }) => (
  <Inline space="space.150" shouldWrap>
    {items.map((s) => <Stat key={s.label} {...s} />)}
  </Inline>
);

/** A small all-caps label over a block, like "TURNED DOWN" or "NOW". */
export const Eyebrow = ({ children, color = 'color.text.subtlest' }) => (
  <Text size="small" weight="bold" color={color}>{String(children).toUpperCase()}</Text>
);

const panelBox = xcss({ ...surface, padding: 'space.300' });

/** A soft panel used for explanations and empty states. */
export const Panel = ({ children }) => <Box xcss={panelBox}>{children}</Box>;

/* ---------- The overview charts: where the turned-down ideas stand ---------- */

export const STATE_NAMES = {
  'blocker-may-be-gone': 'Blocker may be gone',
  'worth-checking': 'Worth checking',
  'still-applies': 'Still applies',
  inconclusive: 'No reason written',
};
export const STATE_COLORS = [
  // (v33) The same colours as the state lozenges: blue, grey, yellow, purple. No green, because no state is a guarantee.
  { key: 'Blocker may be gone', value: '#1D7AFC' },
  { key: 'Worth checking', value: '#8590A2' },
  { key: 'Still applies', value: '#E2B203' },
  { key: 'No reason written', value: '#8270DB' },
];
const ORDER = Object.values(STATE_NAMES);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const chartBox = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.150',
  flexGrow: 1,
  flexBasis: '320px',
  minWidth: '280px',
});
const ChartBox = ({ children }) => <Box xcss={chartBox}>{children}</Box>;

const nameOf = (s) => STATE_NAMES[s] || STATE_NAMES['still-applies'];
/** Who to talk to is the person who wrote the reason, never the account that closed the item: that is often an admin or the one who loaded data.
    Ideas with no written reason have no one to ask, so they are left out of that chart. */
export const personOf = (r) => String(r.reasonWho || r.reasonBy || '').split(',')[0].trim() || null;

/** Pure: turns the queue rows into the three chart data sets. Exported for tests. */
export const chartData = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  const byState = ORDER.map((label) => ({ label, count: list.filter((r) => nameOf(r.state) === label).length })).filter((x) => x.count);
  const months = new Map();
  for (const r of list) {
    const d = new Date(turnedDownAt(r) || ''); // (v39) Jira's decision date
    if (Number.isNaN(d.getTime())) continue;
    const sortKey = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const label = `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
    if (!months.has(sortKey)) months.set(sortKey, { label, counts: {} });
    const m = months.get(sortKey);
    m.counts[nameOf(r.state)] = (m.counts[nameOf(r.state)] || 0) + 1;
  }
  const byMonth = [];
  [...months.keys()].sort((a, b) => a - b).forEach((k) => {
    const m = months.get(k);
    ORDER.forEach((st) => { if (m.counts[st]) byMonth.push({ month: m.label, count: m.counts[st], status: st }); });
  });
  const projects = new Set(list.map((r) => r.project || String(r.key || '').split('-')[0]));
  const groupOf = projects.size > 1 ? (r) => r.project || String(r.key || '').split('-')[0] : personOf;
  const groups = new Map();
  const byPerson = projects.size <= 1;
  for (const r of list) {
    // "Who wrote the reasons" counts only ideas with a written reason: an idea with no usable reason credits no one.
    if (byPerson && r.state === 'inconclusive') continue;
    const g = groupOf(r);
    if (!g) continue;
    if (!groups.has(g)) groups.set(g, {});
    const c = groups.get(g);
    c[nameOf(r.state)] = (c[nameOf(r.state)] || 0) + 1;
  }
  const ready = (c) => (c['Blocker may be gone'] || 0) * 100 + (c['Worth checking'] || 0) * 10 + Object.values(c).reduce((a, b) => a + b, 0);
  const byGroup = [];
  const ranked = [...groups.entries()].sort((a, b) => ready(b[1]) - ready(a[1]) || String(a[0]).localeCompare(String(b[0])));
  // The chart shows up to 8; groupNames and groupCount say exactly who is in it, so a summary can name the same people.
  const shownGroups = ranked.slice(0, 8);
  shownGroups.forEach(([g, c]) => {
    ORDER.forEach((st) => { if (c[st]) byGroup.push({ group: g, count: c[st], status: st }); });
  });
  return {
    byState, byMonth, byGroup, groupBy: projects.size > 1 ? 'project' : 'person', monthCount: months.size,
    groupNames: shownGroups.map(([g]) => g),
    groupCount: ranked.length,
    groupsWithReady: ranked.filter(([, c]) => c['Blocker may be gone']).map(([g]) => g),
  };
};

/** Three charts: status split, when ideas were turned down, and who (or which project) has ideas ready. */
export const Overview = ({ rows }) => {
  const d = chartData(rows);
  if (!d.byState.length) return null;
  const total = d.byState.reduce((a, b) => a + b.count, 0);
  return (
    <Inline space="space.150" shouldWrap alignBlock="stretch">
      <ChartBox>
        <PieChart
          title={`Where your ${total} turned-down ideas stand`}
          subtitle="Each slice is a number of ideas"
          data={d.byState}
          colorAccessor="label"
          labelAccessor="label"
          valueAccessor="count"
          colorPalette={STATE_COLORS}
          showMarkLabels
          height={280}
          showBorder={false}
          hideMenu
        />
      </ChartBox>
      {d.monthCount > 1 ? (
        <ChartBox>
          <StackBarChart
            title="When they were turned down"
            subtitle="Coloured by each idea's state today"
            data={d.byMonth}
            xAccessor="month"
            yAccessor="count"
            colorAccessor="status"
            colorPalette={STATE_COLORS}
            height={280}
            showBorder={false}
            hideMenu
          />
        </ChartBox>
      ) : null}
      {d.byGroup.length ? (
      <ChartBox>
        <HorizontalStackBarChart
          title={d.groupBy === 'project' ? 'Blocker may be gone, by project' : 'Who wrote the reasons'}
          subtitle={d.groupBy === 'project' ? 'Blue bars are Blocker may be gone. A longer blue bar means more ideas ready.' : (d.groupCount > d.groupNames.length ? `The ${d.groupNames.length} people with the most Blocker may be gone, of ${d.groupCount} who wrote a reason. The blue bars are Blocker may be gone. Ideas with no reason written are not counted.` : `All ${d.groupCount} people who wrote a reason. A longer blue bar means more ideas ready. The blue bars are Blocker may be gone. Ideas with no reason written are not counted.`)}
          data={d.byGroup}
          xAccessor="group"
          yAccessor="count"
          colorAccessor="status"
          colorPalette={STATE_COLORS}
          height={280}
          plotMarginRight="space.300"
          showBorder={false}
          hideMenu
        />
      </ChartBox>
      ) : null}
    </Inline>
  );
};
