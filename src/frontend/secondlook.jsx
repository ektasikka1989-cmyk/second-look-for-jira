import React, { useEffect, useRef, useState } from 'react';
import {
  Stack, Inline, Box, Heading, Text, Select, Button, Spinner, SectionMessage, Link, Lozenge, ProgressBar, TextArea, Icon, DynamicTable, Checkbox, Textfield, Label, Tooltip, Strong, xcss,
} from '@forge/react';
import { AskAI, ErrorNote, asList, call, useBrowse } from './common';
import { Stats, Eyebrow, Panel, Overview, TabIntro, AiPanel } from './ui';
import { STATE, STATE_ORDER, stateOf, canWrite, SOURCE, FILTERS, SORTS, DEFAULT_VIEW, PAGE_SIZE, viewRows, stateCounts, isDefaultView, DATA, byData, whyNotListed } from './design';
import { reopenOrder, turnedDownAt } from '../engine/order';
import { isRevisitCandidate, markedDoneIn } from '../engine/eligibility';
import { decisionTimeline } from '../engine/timeline';
const noTeamRules = (r) => !r || (!asList(r.resolutions).length && !asList(r.labels).length && !asList(r.ignoreResolutions).length);

/** When a write rests on weak evidence: the one sentence and one tick box, right above the button. */
export const CheckFirst = ({ text, checked, onChange, id }) => (
  <SectionMessage appearance="warning" title="Check this in Jira first">
    <Stack space="space.075">
      <Text>{text}</Text>
      <Checkbox id={id} label="I checked this in Jira" isChecked={checked} onChange={(e) => onChange(!!(e && e.target ? e.target.checked : !checked))} />
    </Stack>
  </SectionMessage>
);

/* ---------- Second Look: the queue of turned-down ideas, re-checked against what changed in Jira ---------- */

const cardBase = {
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
  backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised',
};
// (v40) Colour by state: each card has a coloured left edge, and its "what happened afterwards" box and its
// assessment take the state's soft tint and border. The state's name is still written out on every card.
const byState = (make) => Object.fromEntries(STATE_ORDER.map((k) => [k, xcss(make(STATE[k]))]));
const cardOf = byState((st) => ({ ...cardBase, borderInlineStartWidth: '4px', borderInlineStartColor: st.edge }));
const quote = xcss({ backgroundColor: 'color.background.neutral', borderRadius: 'border.radius', padding: 'space.150' });
const halfBase = { flexGrow: 1, flexBasis: '260px', minWidth: '220px', borderRadius: 'border.radius.200', padding: 'space.150' };
// (v33) Facts from Jira sit on one neutral surface whatever the state: only the state lozenge carries colour.
const beforeBox = xcss({ ...halfBase, backgroundColor: 'color.background.neutral.subtle' });
const nowOf = byState((st) => ({ ...halfBase, backgroundColor: st.tint }));

/** (v33) The four states, from the shared design tokens in design.js, so every screen uses the same names, colours and meanings. */
export const STATES = STATE_ORDER.map((k) => ({ key: k, label: STATE[k].name, lozenge: STATE[k].lozenge, blurb: STATE[k].meaning }));

/** A state lozenge with its meaning on hover and focus. The name is always written out, so colour is never the only signal. */
export const StateTag = ({ state }) => {
  const st = stateOf(state);
  return <Tooltip content={st.meaning}><Lozenge appearance={st.lozenge}>{st.name}</Lozenge></Tooltip>;
};
const LOOK = Object.fromEntries(STATES.map((s) => [s.key, s]));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** The Jira time zone the dates are in, in plain words: "New York time (America/New_York)". */
export const zoneLabel = (tz) => {
  const z = String(tz || '').trim();
  if (!z || z === 'UTC' || z === 'Etc/UTC') return 'UTC';
  const city = z.split('/').pop().replace(/_/g, ' ');
  return `${city} time (${z})`;
};
/** The day an exact time falls on in a time zone, as YYYY-MM-DD. Falls back to the UTC day. */
export const dayInZone = (iso, tz) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  } catch (e) {
    return d.toISOString().slice(0, 10);
  }
};
export const zoneNote = (tz) => `Dates are in your Jira time zone, ${zoneLabel(tz)}. You can change it in your Atlassian account settings.`;
const minutesAgo = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? 'just now' : m === 1 ? '1 minute ago' : m < 60 ? `${m} minutes ago` : `${Math.round(m / 60)} hours ago`;
};

/** What the scan covered, in one line: how many it found, read, and could only partly read. Items you can't open in Jira are never counted. */
export const scanSummary = (scan) => {
  if (!scan || !scan.turnedDownFound) return null;
  const bits = [`Scan: ${scan.checked} of ${scan.turnedDownFound} turned-down item${scan.turnedDownFound === 1 ? '' : 's'} checked`];
  if (scan.notChecked) bits.push(`${scan.notChecked} not checked because of the scan limit`);
  // (v38) History is reported by kind, never as one lump: not read (past the per-scan limit), partly read, or failed.
  const h = scan.history || null;
  if (h) {
    if (h['not-read']) bits.push(`${h['not-read']} whose change history was not read (past the per-scan limit)`);
    if (h.partial) bits.push(`${h.partial} with change history only partly read`);
    if (h.failed) bits.push(`${h.failed} whose change history could not be read`);
  } else if (scan.historyPartial) bits.push(`${scan.historyPartial} without full change history`);
  if (scan.commentsPartial) bits.push(`${scan.commentsPartial} with comments not all read`);
  const cut = scan.searchLimitReached ? ' Jira has more turned-down work than one scan reads, so this is a partial scan: pick one project to see all of its older work.' : '';
  return `${bits.join(' · ')}. Items you can't open in Jira are not counted.${cut}`;
};

export const projectOptions = (projects, allowAll) => [
  ...(allowAll ? [{ label: 'All projects I can see', value: '' }] : []),
  ...asList(projects, 'values').filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key })),
];

/** After the note is posted: say so, and offer the natural next step, a task to actually do it. */
const Posted = ({ row, posted }) => {
  const browse = useBrowse();
  const [task, setTask] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [checkedIt, setCheckedIt] = useState(false);
  // Two presses, like every write: see exactly what will be created, then confirm it.
  const look = async () => {
    setBusy(true);
    setError(null);
    try {
      setPreview(await call('followUpPreview', { key: row.key }));
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      // The preview's fingerprint goes back with the press: the task is created only if it is still exactly this one.
      setTask(await call('followUp', { key: row.key, proposalId: preview.proposalId, payloadHash: preview.payloadHash, confirmedWeak: checkedIt }));
      setPreview(null);
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  // (v31) A real retry for a link that failed: only the task Second Look made and its approved Relates link.
  const retryLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await call('retryFollowUpLink', { key: row.key });
      // (v34) Count the tries, so a second failure shows its own line instead of an unchanged page.
      setTask({ ...task, linked: r.linked, note: r.note, tries: (task.tries || 0) + 1 });
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const p = preview && preview.preview;
  const commentId = posted && posted.commentId;
  return (
    <Stack space="space.150">
    <SectionMessage appearance="success" title={posted && posted.alreadyPosted ? `Already posted on ${row.key}` : `Note posted on ${row.key}`}>
      <Stack space="space.100">
        <Text>{posted && posted.alreadyPosted ? `This exact note was already on ${row.key}, so it was not posted again.` : `Your note is now a comment on ${row.key}, posted as you. It is recorded in Activity.`}</Text>
        {commentId ? <Link href={`${browse(row.key)}?focusedCommentId=${encodeURIComponent(commentId)}`} openNewTab>Open the comment in Jira</Link> : <Link href={browse(row.key)} openNewTab>{`Open ${row.key} in Jira`}</Link>}
      </Stack>
    </SectionMessage>
    <Stack space="space.100">
        <Heading size="xsmall">Follow-up task (optional)</Heading>
        {task && task.key && task.linked !== false ? (
          <SectionMessage appearance="success" title={task.created ? `Follow-up task ${task.key} created` : `Follow-up task ${task.key} already existed`}>
            <Text>
              <Link href={browse(task.key)} openNewTab>{task.key}</Link>
              {` is linked to ${row.key} (relates to), with the original reason and what changed in its description.`}
            </Text>
          </SectionMessage>
        ) : null}
        {task && task.key && task.linked === false ? (
          <SectionMessage appearance="warning" title={`${task.key} was created, but the link is pending`}>
            <Stack space="space.100">
              <Text>
                <Link href={browse(task.key)} openNewTab>{task.key}</Link>
                {` exists, but it is not linked to ${row.key} yet. Retrying is safe: it only adds the approved relates-to link between these two items, and never creates another task.`}
              </Text>
              {task.tries ? <Text weight="semibold">{`Tried again${task.tries > 1 ? ` (${task.tries} times)` : ''}: still not linked. You can link them in Jira instead: open ${task.key}, then Link work item.`}</Text> : null}
              <Inline space="space.100" alignBlock="center">
                <Button isDisabled={busy} onClick={retryLink}>{busy ? 'Linking…' : 'Retry the link'}</Button>
              </Inline>
            </Stack>
          </SectionMessage>
        ) : null}
        {task && task.key ? null : p ? (
          <Stack space="space.075">
            <Text weight="semibold">{`Confirming creates a new work item in project ${p.project}, as you:`}</Text>
            <Text size="small">{`Project: ${p.project}`}</Text>
            <Text size="small">{`Work type: ${p.issueType}`}</Text>
            <Text size="small">{`Summary: ${p.title}`}</Text>
            {asList(p.description).length ? (
              <Box xcss={quote}>
                <Stack space="space.050">
                  <Text size="small" weight="semibold">Description</Text>
                  {asList(p.description).map((l, i) => <Text key={i} size="small">{String(l || ' ')}</Text>)}
                </Stack>
              </Box>
            ) : null}
            {p.label ? <Text size="small">{`Label: ${p.label}`}</Text> : null}
            <Text size="small">{`Link: ${p.linkTo} relates to the new item${p.linkType ? ` (${p.linkType})` : ''}`}</Text>
            {p.existing ? <Text size="small">{`A follow-up task already exists (${p.existing}), so confirming returns it instead of creating another.`}</Text> : null}
            {preview.checkFirst ? <CheckFirst id={`check-task-${row.key}`} text={preview.checkFirst} checked={checkedIt} onChange={setCheckedIt} /> : null}
            <Inline space="space.100" alignBlock="center">
              <Button appearance="primary" isDisabled={busy || (!!preview.checkFirst && !checkedIt)} onClick={make}>{busy ? 'Creating…' : 'Create this task'}</Button>
              <Button appearance="subtle" isDisabled={busy} onClick={() => setPreview(null)}>Cancel</Button>
            </Inline>
          </Stack>
        ) : (
          <Inline space="space.100" alignBlock="center">
            <Button isDisabled={busy} onClick={look}>{busy ? 'Preparing…' : 'Create a follow-up task'}</Button>
            <Text size="small" color="color.text.subtle">You'll see exactly what will be created before anything is made.</Text>
          </Inline>
        )}
        {error ? <ErrorNote error={error} title={task && task.key ? "The link wasn't added" : "The task wasn't created"} /> : null}
    </Stack>
    </Stack>
  );
};

/** The note on the old work item, in two separate presses, like every write:
    1. edit the draft and press Prepare: the app re-checks the idea and holds exactly this text;
    2. read the prepared note (and tick "I checked this in Jira" on weak evidence), then press Post. */
const Reconsider = ({ row, onClose }) => {
  const [text, setText] = useState(row.draft || '');
  const [prepared, setPrepared] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);
  const [checkedIt, setCheckedIt] = useState(false);
  const prepare = async () => {
    setBusy(true);
    setError(null);
    try {
      setPrepared(await call('prepareReconsider', { key: row.key, text }));
      setCheckedIt(false);
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const post = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await call('postReconsider', { key: row.key, text: prepared.text, proposalId: prepared.proposalId, confirmedWeak: checkedIt });
      setDone(r && typeof r === 'object' ? r : { ok: true });
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  if (done) return <Posted row={row} posted={done} />;
  if (prepared) {
    const weak = prepared.checkFirst;
    return (
      <Stack space="space.100">
        <Text size="small" weight="semibold">{`This exact note will be posted on ${row.key}, as you`}</Text>
        <Box xcss={quote}>
          <Stack space="space.050">
            {String(prepared.text || '').split('\n').map((l, i) => <Text key={i}>{l || ' '}</Text>)}
          </Stack>
        </Box>
        <Stack space="space.025">
          <Text size="small">{`Where: a comment on ${row.key}`}</Text>
          <Text size="small">Posted as: you, with your Jira account</Text>
          <Text size="small">{`Who sees it: anyone who can view ${row.key}. Jira notifies watchers by your site's notification settings.`}</Text>
          <Text size="small">When you press Post: Second Look checks the evidence again first. If anything changed, nothing is posted.</Text>
          <Text size="small">Afterwards: the note is recorded in Activity. You can then create a follow-up task.</Text>
          {prepared.evidenceQuality ? <Text size="small">{`Evidence: ${prepared.evidenceQuality}`}</Text> : null}
        </Stack>
        {weak ? <CheckFirst id={`check-note-${row.key}`} text={weak} checked={checkedIt} onChange={setCheckedIt} /> : null}
        <Inline space="space.100" alignBlock="center">
          <Button appearance="primary" isDisabled={busy || (!!weak && !checkedIt)} onClick={post}>{busy ? 'Posting…' : `Post as comment on ${row.key}`}</Button>
          <Button appearance="subtle" isDisabled={busy} onClick={() => { setPrepared(null); setError(null); }}>Edit</Button>
        </Inline>
        {error ? <ErrorNote error={error} title="The comment wasn't posted" /> : null}
        {/* (v34) An approval lasts 15 minutes: one press prepares the same note again, and Post stays a separate press. */}
        {error && /expired|prepare (it|the change) again/i.test(String(error.message || error)) ? (
          <Inline><Button isDisabled={busy} onClick={prepare}>{busy ? 'Checking…' : 'Prepare again'}</Button></Inline>
        ) : null}
      </Stack>
    );
  }
  return (
    <Stack space="space.100">
      <Label labelFor={`draft-${row.key}`}>{`Draft note for the people on ${row.key} (edit it as you like)`}</Label>
      <TextArea id={`draft-${row.key}`} value={text} minimumRows={7} resize="vertical" onChange={(e) => setText(e.target.value)} />
      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" isDisabled={busy || text.trim().length < 10} onClick={prepare}>{busy ? 'Checking…' : 'Prepare to post'}</Button>
        <Button appearance="subtle" isDisabled={busy} onClick={onClose}>Cancel</Button>
      </Inline>
      <Text size="small" color="color.text.subtle">Prepare re-checks Jira and shows the exact note and where it goes. Nothing is posted until you press Post.</Text>
      {error ? <ErrorNote error={error} title="The note wasn't prepared" /> : null}
    </Stack>
  );
};

const gap = (fromIso, toIso) => {
  const a = new Date(fromIso);
  const b = new Date(toIso);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return null;
  const days = Math.round((b - a) / 86400000);
  if (days < 1) return 'the same day';
  if (days < 45) return `${days} day${days === 1 ? '' : 's'} later`;
  const months = Math.round(days / 30.4);
  return months < 18 ? `${months} months later` : `${Math.round(months / 12)} years later`;
};

/** How long the idea waited: (v39) from Jira's decision to the day the blocker was done.
    Sample data has made-up reason dates and blockers finished on the day it was loaded, so it gets no wait. */
export const waitText = (row) => {
  const ev = row && row.evidence;
  if (!ev || ev.kind !== 'link' || row.sample) return null;
  const from = turnedDownDay(row);
  const to = finishedDay(ev);
  return from && to ? gap(from, to) : null;
};

/** Days as the server worked them out, in the viewer's Jira time zone, so every screen shows the same date. */
const turnedDownDay = (row) => turnedDownAt(row) || null; // (v39) one shared rule: engine/order.js
const closedDay = (row) => row.closedOn || row.closedAt || null;
const finishedDay = (ev) => (ev ? ev.resolvedOn || ev.resolved || null : null);

/** What the NOW box says about the linked item. A blocker closed without being done never reads as finished. */
export const nowLine = (ev) => {
  if (!ev) return null;
  if (ev.kind === 'cancelled') {
    const how = String(ev.how || '');
    const label = how.match(/label "([^"]+)"/);
    const as = how.match(/^closed as (.+)$/);
    return `Closed without being done${label ? ` (label "${label[1]}")` : as ? ` (closed as ${as[1]})` : ''}`;
  }
  if (ev.kind === 'open-link') return 'Not done yet';
  if (ev.kind === 'link-no-resolution') return "Marked done, but Jira doesn't say it was fixed";
  const done = shortDate(finishedDay(ev));
  return done ? `Finished on ${done}` : 'Finished in Jira';
};

/** Turned down, then the wait, then the blocker done: a small coloured timeline. */
const Timeline = ({ row, full = false }) => {
  const ev = row.evidence;
  const from = turnedDownDay(row);
  const to = ev && (ev.kind === 'link' || ev.kind === 'condition') ? finishedDay(ev) : null;
  const said = shortDate(from);
  const done = shortDate(to);
  const wait = waitText(row);
  if (!said || !done) return null;
  // The dates on one line; where they come from in one small footnote under it, so the line never wraps into notes.
  const foot = [row.timeZone ? `Dates in ${zoneLabel(row.timeZone)}` : null, row.sample ? 'sample data: the reason dates are made up, and the blocker was finished when the sample was loaded' : null].filter(Boolean).join(' · ');
  return (
    <Stack space="space.050">
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Icon glyph="calendar" label="" color="color.icon.subtle" />
      <Text size="small" weight="semibold">{`Turned down ${said}`}</Text>
      <Icon glyph="arrow-right" label="" color="color.icon.subtle" />
      {wait ? <Text size="small" color="color.text.subtle">{wait}</Text> : null}
      {wait ? <Icon glyph="arrow-right" label="" color="color.icon.subtle" /> : null}
      <Text size="small" weight="semibold">{`${ev.kind === 'link' ? 'Blocker done' : 'Related work finished'} ${done}`}</Text>
    </Inline>
    {foot && (full || row.sample) ? <Text size="small" color="color.text.subtlest">{`${full ? foot : foot.replace(/^Dates in [^·]*· /, '')}.`}</Text> : null}
    </Stack>
  );
};

/** Before and now, side by side: why it was turned down, and what is different today. */
const BeforeNow = ({ row, full = false }) => {
  const browse = useBrowse();
  const ev = row.evidence;
  const when = shortDate(turnedDownDay(row));
  // Who and when as the comment's text states them are never shown as if they were Jira's own record.
  const byLine = row.reasonSource === 'text'
    ? [row.reasonBy ? `The reason names ${row.reasonBy}` : null, row.reasonDateFromText && (row.reasonWrittenOn || row.reasonOn) ? `dated ${shortDate(row.reasonWrittenOn || row.reasonOn)} in the text` : null, row.reasonPostedBy || row.reasonPostedOn ? `posted in Jira${row.reasonPostedBy ? ` by ${row.reasonPostedBy}` : ''}${row.reasonPostedOn ? ` on ${shortDate(row.reasonPostedOn)}` : ''}` : null].filter(Boolean).join(' · ')
    : [row.reasonBy ? `Reason written by ${row.reasonBy}` : null, row.reasonBy ? shortDate(row.reasonWrittenOn || row.reasonOn) : null].filter(Boolean).join(' · ');
  const closer = row.closedBy && (!row.reasonBy || !String(row.closedBy).toLowerCase().startsWith(String(row.reasonWho || row.reasonBy).toLowerCase()))
    ? `Closed in Jira by ${row.closedBy}${closedDay(row) ? ` on ${shortDate(closedDay(row))}` : ''}` : null;
  const tone = nowOf[row.state] || beforeBox;
  return (
    <Inline space="space.150" shouldWrap alignBlock="stretch">
      <Box xcss={beforeBox}>
        <Stack space="space.075">
          <Eyebrow>{`Original decision · ${SOURCE.jira}`}</Eyebrow>
          <Text>{row.reason ? `"${row.reason}"` : 'No reason was written down.'}</Text>
          {full && (row.closedHow || row.outcome) ? <Text size="small" color="color.text.subtle">{`How it was closed: ${row.closedHow || `closed as ${row.outcome}`}${row.jira ? `. In Jira: status ${row.jira.status || 'none'}, resolution ${row.jira.resolution || 'none'}` : ''}`}</Text> : null}
          {byLine ? <Text size="small" color="color.text.subtle">{byLine}</Text> : null}
          {full && closer ? <Text size="small" color="color.text.subtle">{closer}</Text> : null}
        </Stack>
      </Box>
      <Box xcss={tone}>
        <Stack space="space.075">
          <Eyebrow>{`What happened afterwards · ${SOURCE.jira}`}</Eyebrow>
          {ev && ev.key ? (
            <Stack space="space.050">
              <Text weight="semibold"><Link href={browse(ev.key)} openNewTab>{ev.key}</Link>{` ${ev.summary || ''}`}</Text>
              <Text size="small" color="color.text.subtle">{nowLine(ev)}</Text>
            </Stack>
          ) : ev && ev.sentence ? <Text>{ev.sentence}</Text> : <Text color="color.text.subtle">Second Look found nothing in Jira since the decision that bears on the reason.</Text>}
          {row.evidenceQuality && (row.state === 'blocker-may-be-gone' || row.state === 'worth-checking') ? (
            <Text size="small" color="color.text.subtle">{`Evidence: ${row.evidenceQuality}`}</Text>
          ) : null}
          {ev && ev.kind === 'comment' && ev.commentId ? (
            <Link href={`${browse(row.key)}?focusedCommentId=${encodeURIComponent(ev.commentId)}`} openNewTab>Open the comment in Jira</Link>
          ) : null}
        </Stack>
      </Box>
    </Inline>
  );
};

const dotTone = { created: 'color.icon.subtle', reason: 'color.icon.subtle', posted: 'color.icon.subtle', closed: 'color.icon.danger', comment: 'color.icon.discovery', blocker: 'color.icon.success', checked: 'color.icon.information' };
const dotGlyph = { created: 'add', reason: 'comment', posted: 'comment', closed: 'cross-circle', comment: 'comment', blocker: 'check-circle', checked: 'search' };

/** Every dated fact Second Look used, oldest first: one short line each. */
export const DecisionTimeline = ({ row }) => {
  const browse = useBrowse();
  const events = decisionTimeline(row, { checkedOn: row.checkedOn || null });
  if (events.length < 2) return null;
  return (
    <Stack space="space.050">
      <Text size="small" weight="semibold">Decision timeline</Text>
      {events.map((e, i) => (
        <Inline key={i} space="space.100" alignBlock="center" shouldWrap>
          <Icon glyph={dotGlyph[e.kind] || 'calendar'} label="" color={dotTone[e.kind] || 'color.icon.subtle'} size="small" />
          <Text size="small" color="color.text.subtle">{shortDate(e.day)}</Text>
          <Text size="small">{e.text}</Text>
          {e.kind === 'comment' && e.commentId ? <Link href={`${browse(row.key)}?focusedCommentId=${encodeURIComponent(e.commentId)}`} openNewTab>Open</Link> : null}
          {e.kind === 'blocker' && e.key ? <Link href={browse(e.key)} openNewTab>Open</Link> : null}
        </Inline>
      ))}
    </Stack>
  );
};

/** "May be the same idea as …": one line under the title, with links. A suggestion, never merged. */
export const PossibleDuplicate = ({ row }) => {
  const browse = useBrowse();
  const d = asList(row.possibleDuplicates);
  if (!d.length) return null;
  return (
    <Inline space="space.050" alignBlock="center" shouldWrap>
      <Icon glyph="copy" label="" color="color.icon.warning" size="small" />
      <Text size="small" color="color.text.subtle">May be the same idea as</Text>
      {d.map((x, i) => <Link key={x.key} href={browse(x.key)} openNewTab>{`${x.key}${i < d.length - 1 ? ',' : ''}`}</Link>)}
      <Text size="small" color="color.text.subtle">{`(titles share ${asList(d[0].shared).map((w) => `"${w}"`).join(', ')}). Check before reopening both.`}</Text>
    </Inline>
  );
};

const assessOf = byState((st) => ({ borderColor: st.edge, borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius.200', padding: 'space.150', backgroundColor: 'elevation.surface' }));

/** (v33) One turned-down idea, in four labelled parts that answer, in order: what was rejected and why (from Jira),
    what happened afterwards (from Jira), what Second Look's fixed rules make of it and what they can't tell, and what
    you can do next (your decision). Notes and follow-up tasks are offered only for the two states the server allows. */
export const QueueCard = ({ row, extra, spotlight }) => {
  const browse = useBrowse();
  const [drafting, setDrafting] = useState(false);
  const [details, setDetails] = useState(false);
  const ev = row.evidence;
  const wait = waitText(row);
  const st = stateOf(row.state);
  const writable = canWrite(row.state) && !!row.draft;
  return (
    <Box xcss={cardOf[row.state] || cardOf['still-applies']}>
      <Stack space="space.200">
        <Stack space="space.075">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <StateTag state={row.state} />
            <Link href={browse(row.key)} openNewTab>{row.key}</Link>
            {row.project ? <Text size="small" color="color.text.subtlest">{`Project ${row.project}`}</Text> : null}
            {row.sample ? <Text size="small" color="color.text.subtlest">Sample data</Text> : null}
          </Inline>
          <Heading size="small">{row.summary}</Heading>
          {asList(row.copies).length ? <Text size="small" color="color.text.subtle">{`Same idea also filed as ${asList(row.copies).join(', ')}`}</Text> : null}
          <PossibleDuplicate row={row} />
        </Stack>
        <BeforeNow row={row} full={details || spotlight} />
        <Timeline row={row} full={details || spotlight} />
        <Box xcss={assessOf[row.state] || assessOf['still-applies']}>
          <Stack space="space.075">
            <Eyebrow>{`Second Look's assessment · ${SOURCE.rules}`}</Eyebrow>
            <Text><Strong>{`${st.name}. `}</Strong>{st.meaning}</Text>
            {spotlight && row.state === 'blocker-may-be-gone' && ev && ev.key ? (
              <Text>{`Why it qualifies: ${row.key} was turned down because of ${ev.key}. ${ev.sentence || `${ev.key} is now done.`}${wait ? ` That happened ${wait}.` : ''}`}</Text>
            ) : row.why ? <Text size="small">{row.why}</Text> : null}
            {asList(row.notes).map((n, i) => <Text key={i} size="small" color="color.text.warning">{n}</Text>)}
            {/* (v34) The limit is said in full on the suggested card and when evidence is open, not on every card in a long list. */}
            {spotlight || details ? <Text size="small" color="color.text.subtle">{`What Second Look can't tell: ${st.uncertain}`}</Text> : null}
          </Stack>
        </Box>
        {details ? (
          <Stack space="space.100">
            {asList(row.steps).length ? (
              <Stack space="space.050">
                <Text size="small" weight="semibold">How the rules reached this state</Text>
                {asList(row.steps).map((x, i) => <Text key={i} size="small">{`${i + 1}. ${x}`}</Text>)}
              </Stack>
            ) : null}
            <DecisionTimeline row={row} />
          </Stack>
        ) : null}
        {drafting ? <Reconsider row={row} onClose={() => setDrafting(false)} /> : (
          <Stack space="space.075">
            <Eyebrow>{`Next step · ${SOURCE.you}`}</Eyebrow>
            <Text size="small" color="color.text.subtle">{row.noteSentOn ? `A note from Second Look went on ${row.key} on ${shortDate(row.noteSentOn)}. Wait for the answer, then mark the outcome in Activity.` : st.next}</Text>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button appearance={writable ? 'default' : 'primary'} onClick={() => setDetails(!details)}>{details ? 'Hide evidence' : 'Review evidence'}</Button>
              {writable ? <Button appearance={row.noteSentOn ? 'default' : 'primary'} onClick={() => setDrafting(true)}>{row.noteSentOn ? 'Prepare another note' : 'Prepare a reconsideration note'}</Button> : null}
              <Link href={browse(row.key)} openNewTab>{`Open ${row.key} in Jira`}</Link>
              <AskAI label={`Ask Rovo about ${row.key}`} prompt={canWrite(row.state)
                ? `Look at ${row.key}. Why was it turned down, and what has changed since? Suggest the smallest first version we could build now, and who to ask.`
                : `Why was ${row.key} turned down, and does that reason still hold today?`} />
              {asList(extra)}
            </Inline>
            {!canWrite(row.state) && details ? <Text size="small" color="color.text.subtlest">{`Notes and follow-up tasks are offered only for Blocker may be gone and Worth checking. Second Look's server refuses them for ${st.name} too.`}</Text> : null}
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

/** (v38) Looks one work item up in Jira, read-only, when a search for its key finds nothing in the scan. */
const KeyLookup = ({ issueKey }) => {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const go = async () => { setBusy(true); setErr(null); try { setRes(await call('lookupKey', { key: issueKey })); } catch (e) { setErr(e); } setBusy(false); };
  if (res) return <Text>{res.text}</Text>;
  return (
    <Inline space="space.100" alignBlock="center">
      <Button onClick={go} isDisabled={busy}>{`Look up ${issueKey} in Jira`}</Button>
      {busy ? <Spinner label="Looking it up" /> : null}
      {err ? <Text color="color.text.danger">{`It couldn't be looked up: ${err.message || err}`}</Text> : null}
    </Inline>
  );
};

/** (v33) The ideas a view shows, a page at a time. */
const Cards = ({ rows, belowTop = false }) => {
  const [n, setN] = useState(PAGE_SIZE);
  useEffect(() => { setN(PAGE_SIZE); }, [rows.length]);
  const shown = rows.slice(0, n);
  return (
    <Stack space="space.200">
      {shown.map((r) => <QueueCard key={r.key} row={r} />)}
      {rows.length > n ? (
        <Inline space="space.100" alignBlock="center">
          <Button onClick={() => setN(n + PAGE_SIZE)}>{`Show ${Math.min(PAGE_SIZE, rows.length - n)} more`}</Button>
          <Text size="small" color="color.text.subtle">{`Showing the first ${shown.length} of the ${rows.length} in this list${belowTop ? ', below the suggested idea' : ''}`}</Text>
        </Inline>
      ) : null}
    </Stack>
  );
};

/** Ideas whose reason still holds, or has none written down: one line each, under the default view. */
const Others = ({ rows }) => {
  const browse = useBrowse();
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  const still = rows.filter((r) => r.state === 'still-applies').length;
  const none = rows.length - still;
  const parts = [still ? `${still} Still applies` : null, none ? `${none} No reason written` : null].filter(Boolean).join(' and ');
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text color="color.text.subtle">{`Also checked: ${parts}. These need no action now.`}</Text>
        <Button appearance="subtle" spacing="compact" onClick={() => setOpen(!open)}>{open ? 'Hide' : `Show all ${rows.length}`}</Button>
      </Inline>
      {open ? (
        <DynamicTable
          head={{ cells: [{ key: 'v', content: 'State' }, { key: 'k', content: 'Work item' }, { key: 's', content: 'Idea' }] }}
          rows={rows.map((r) => ({ key: r.key, cells: [
            { key: 'v', content: <Lozenge appearance={stateOf(r.state).lozenge}>{stateOf(r.state).name}</Lozenge> },
            { key: 'k', content: <Link href={browse(r.key)} openNewTab>{r.key}</Link> },
            { key: 's', content: r.summary },
          ] }))}
        />
      ) : null}
      {open && none ? <Text size="small" color="color.text.subtle">Writing a reason when you close work lets Second Look check it later.</Text> : null}
    </Stack>
  );
};

/**
 * "Load sample data": for a judge on an empty site. (v31) After choosing a project, the page shows what is in it and
 * exactly what will be added, and the person ticks that this is a sample-data load for that project. The server
 * checks the same things again on every batch; the page text is never the only check.
 */
export const SampleLoader = ({ projects, onLoaded, compact }) => {
  const [project, setProject] = useState(null);
  const [facts, setFacts] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [nonEmptyOk, setNonEmptyOk] = useState(false);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const running = useRef(false); // set at once, so a fast second press can't start a second copy
  const [needProject, setNeedProject] = useState(false);
  // (v32) The server checks the project and issues a one-time confirmation id; the page never sends counts or yes/no.
  const target = async (p, includeExisting) => {
    try {
      setFacts(await call('sampleTarget', { projectKey: p.value, includeExisting }));
    } catch (e) {
      setError(e);
    }
  };
  const choose = async (p) => {
    setProject(p);
    setFacts(null);
    setConfirmed(false);
    setNonEmptyOk(false);
    setError(null);
    setProgress(null);
    if (!p) return;
    await target(p, false);
  };
  const tickNonEmpty = async (on) => {
    setNonEmptyOk(on);
    if (on && project) await target(project, true);
  };
  const others = facts ? facts.otherItems : 0;
  const blocked = facts && facts.blocked;
  const ready = !!(project && facts && facts.confirmId && confirmed && (!others || nonEmptyOk) && !blocked);
  const load = async () => {
    if (running.current) return;
    if (!project) { setNeedProject(true); return; }
    if (!ready) return;
    setNeedProject(false);
    running.current = true;
    setBusy(true);
    setError(null);
    setProgress({ done: 0, total: facts.adds.items, next: 0, notes: [] });
    let start = 0;
    let runId = null;
    try {
      while (start !== null) {
        const r = await call('loadGraveyard', start === 0 ? { projectKey: project.value, start, confirmId: facts.confirmId } : { projectKey: project.value, start, runId }, 60000);
        setProgress(r);
        runId = r.runId;
        start = r.next;
      }
      if (onLoaded) onLoaded(project);
    } catch (e) {
      setError(e);
      // The confirmation was used up; ask the server for a fresh one so the next press can carry on.
      setConfirmed(false);
      await target(project, nonEmptyOk);
    }
    running.current = false;
    setBusy(false);
  };
  const finished = progress && progress.next === null && !busy;
  const adds = facts && facts.adds;
  return (
    <Stack space="space.150">
      {!compact ? <Heading size="small">Sample data</Heading> : null}
      <Text>Adds 28 ideas a made-up team turned down, each with its reason, plus the 13 pieces of work they were waiting on. This creates real work items, so use an empty test project. It loads only once per project.</Text>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Box xcss={xcss({ minWidth: '300px' })}>
          <Select inputId={compact ? 'sampleproject-empty' : 'sampleproject'} placeholder="Choose an empty test project" value={project} onChange={choose} options={projectOptions(projects, false)} isDisabled={busy} />
        </Box>
        <Button appearance="primary" isDisabled={busy || !ready} onClick={load}>{busy ? 'Loading…' : 'Load sample data'}</Button>
      </Inline>
      {needProject && !project ? <Text color="color.text.danger">Choose an empty test project first.</Text> : null}
      {blocked === 'already-loaded' && !progress ? <Text color="color.text.danger">{`${facts.project} already has sample data, so it won't be loaded again. Choose a new empty project.`}</Text> : null}
      {blocked === 'other-run' ? <Text color="color.text.danger">{`Someone else is loading sample data into ${facts.project}. Choose another empty project.`}</Text> : null}
      {blocked === 'not-empty' ? <Text color="color.text.danger">{`${facts.project} has a lot of work of its own. Choose an empty test project.`}</Text> : null}
      {facts && !blocked && !progress ? (
        <Stack space="space.075">
          <Text size="small">{`${facts.project} has ${others} work item${others === 1 ? '' : 's'} of its own. Loading adds ${adds.items} work items with the label "second-look-demo", about ${adds.comments} comments and about ${adds.links} links, as you. It closes only the items it creates, and changes nothing else.${facts.resume ? ' Your earlier load here stopped part way; this carries it on.' : ''}`}</Text>
          <Checkbox id="sample-confirm" label={`Yes, add sample data to ${facts.project}`} isChecked={confirmed} onChange={(e) => setConfirmed(!!(e && e.target ? e.target.checked : !confirmed))} />
          {others ? <Checkbox id="sample-nonempty" label={`${facts.project} is not empty: add the sample next to its ${others} work item${others === 1 ? '' : 's'} anyway`} isChecked={nonEmptyOk} onChange={(e) => tickNonEmpty(!!(e && e.target ? e.target.checked : !nonEmptyOk))} /> : null}
        </Stack>
      ) : null}
      {progress ? <ProgressBar value={progress.total ? progress.done / progress.total : 0} ariaLabel="Loading sample data" appearance={finished ? 'success' : 'default'} /> : null}
      {asList(progress && progress.notes).length ? <Text size="small">{asList(progress.notes).join(' ')}</Text> : null}
      {finished && !error ? <Text size="small">Done. It loads only once per project, so this project won't get a second copy.</Text> : null}
      {error ? <ErrorNote error={error} /> : null}
    </Stack>
  );
};

const spotBox = xcss({ backgroundColor: 'color.background.neutral.subtle', borderRadius: 'border.radius.200', padding: 'space.200' });

/** Why the Start here card shows this idea, in the same words Recommendations uses. Pure, exported for tests. */
export const whyThisOne = (row, rows, outcomes = {}) => {
  if (!row) return null;
  const same = asList(rows).filter((r) => r.state === row.state && !markedDone(r, outcomes));
  const skipped = asList(rows).filter((r) => markedDone(r, outcomes) && (r.state === 'blocker-may-be-gone' || r.state === 'worth-checking'));
  const day = shortDate(turnedDownDay(row));
  const group = row.state === 'blocker-may-be-gone' ? 'ideas in Blocker may be gone' : 'ideas in Worth checking';
  const lead = same.length > 1 ? `Of the ${same.length} ${group}, it was turned down longest ago${day ? ` (${day})` : ''}, so it has waited longest.` : `It is the only one of the ${group}${day ? `, turned down ${day}` : ''}.`;
  const marked = skipped.length ? ` Left out because you marked ${skipped.length === 1 ? 'it' : 'them'} in Activity: ${skipped.map((r) => r.key).join(', ')}.` : '';
  return `Why this one: ${lead}${marked} Recommendations lists ideas in the same order.`;
};

/** The idea that has waited longest of those ready to reopen, up top, with its proof and the main button. */
const Spotlight = ({ row, rows, justLoaded, outcomes }) => (
  <Box xcss={spotBox}>
    <Stack space="space.150">
      {justLoaded ? <Text weight="semibold">Sample data loaded. The idea below has waited longest.</Text> : null}
      <Heading size="small">{row.state === 'blocker-may-be-gone' ? 'Suggested first: Blocker may be gone, waited longest' : 'Suggested first: Worth checking, waited longest'}</Heading>
      <Text size="small" color="color.text.subtle">{whyThisOne(row, rows, outcomes)}</Text>
      <QueueCard row={row} spotlight />
      <Text size="small" color="color.text.subtle">{`Also on every work item: open ${row.key} and look in the right column for Second Look.`}</Text>
    </Stack>
  </Box>
);

/** Each idea once, in the server's order: rows marked as a copy of another are left out. */
export const distinctIdeas = (rows) => asList(rows).filter((r) => !r.copyOf);
/** Each idea once per project: a copy in the same project is left out, a copy in another project counts for that project. Used to pick a project. */
export const perProjectIdeas = (rows) => asList(rows).filter((r) => !r.copyOf || String(r.copyOf).split('-')[0] !== String(r.key || '').split('-')[0]);

/** The page's small print, in one quiet block under the toolbar instead of loose lines. */
const notesBox = xcss({ backgroundColor: 'color.background.neutral.subtle', borderRadius: 'border.radius', padding: 'space.100' });
const PageNotes = ({ notes }) => {
  const list = notes.filter(Boolean);
  if (!list.length) return null;
  return (
    <Box xcss={notesBox}>
      <Stack space="space.050">
        {list.map((n) => (
          <Inline key={n} space="space.075" alignBlock="start">
            <Icon glyph="info" label="" size="small" color="color.icon.subtle" />
            <Text size="small" color="color.text.subtle">{n}</Text>
          </Inline>
        ))}
      </Stack>
    </Box>
  );
};

const leftOut = (data, allRows, rows) => {
  const blockers = (data && data.blockersLeftOut) || 0;
  const copies = allRows.length - rows.length;
  const parts = [blockers ? `${blockers} item${blockers === 1 ? '' : 's'} that block${blockers === 1 ? 's' : ''} another idea` : null, copies ? `${copies} cop${copies === 1 ? 'y' : 'ies'} of an idea filed twice` : null].filter(Boolean);
  return parts.length ? `Not counted as ideas: ${parts.join(' and ')}.` : null;
};

const projectOf = (r) => r.project || String(r.key || '').split('-')[0];
/** The project with the most ideas to reopen; on a tie, the one with the newest proof. */
/** (v35) Activity entries -> work item key -> the newest note's time. */
export const noteTimes = (entries) => {
  const out = {};
  asList(entries).forEach((e) => { if (e && e.type === 'note' && e.key && e.at && (!out[e.key] || e.at > out[e.key])) out[e.key] = e.at; });
  return out;
};

/** True when Activity marks the idea (or the idea it copies) Reopened or Turned down again. Same rule as Recommendations. */
// (v38) The shared rule (engine/eligibility.js), so the page, Recommendations, the agent and the health check agree.
export const markedDone = (r, outcomes) => markedDoneIn(r, outcomes || {});

/** The idea the Start here card shows: in the shared order, the first ready one, else the first worth checking. */
export const startHere = (rows, outcomes = {}) => {
  // (v35) Ideas marked Reopened or Turned down again in Activity are done with: Recommendations and the agent skip them too.
  const list = reopenOrder(asList(rows)).filter((r) => isRevisitCandidate({ ...r, copyOf: null }, outcomes || {}) && !markedDone(r, outcomes));
  return list.find((r) => r.state === 'blocker-may-be-gone') || list.find((r) => r.state === 'worth-checking') || null;
};

export const bestProject = (rows) => {
  const by = new Map();
  for (const r of asList(rows)) {
    const p = projectOf(r);
    if (!p) continue;
    const c = by.get(p) || { gone: 0, all: 0, newest: 0 };
    c.all += 1;
    if (r.state === 'blocker-may-be-gone') {
      c.gone += 1;
      c.newest = Math.max(c.newest, new Date((r.evidence && r.evidence.resolved) || 0).getTime() || 0);
    }
    by.set(p, c);
  }
  if (by.size < 2) return null;
  return [...by.entries()].sort((a, b) => b[1].gone - a[1].gone || b[1].newest - a[1].newest || b[1].all - a[1].all)[0][0];
};

/** The main screen: the idea that has waited longest first, then the figures, the AI and the charts, then the rest. */
export const SecondLook = ({ projects, focus }) => {
  const [project, setProject] = useState({ label: 'All projects I can see', value: '' });
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [charts, setCharts] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [view, setView] = useState(DEFAULT_VIEW); // (v33) search, state filter and sort
  const [justLoaded, setJustLoaded] = useState(false); // right after Load sample data: show Start here first
  const [searchKey, setSearchKey] = useState(0); // (v35) remounts the uncontrolled search box on Reset filters
  const [sent, setSent] = useState({}); // (v35) newest note from Second Look on each item, from Activity
  const [marks, setMarks] = useState({}); // (v35) Activity marks, so the suggested idea skips ideas already marked
  const picked = useRef(false); // once the person picks a project, never switch it for them
  // (v40, C-01) Each read gets a number. A slow answer that arrives after a newer read started is dropped, so one
  // project's ideas can never show under another project's name.
  const latest = useRef(0);
  const load = async (refresh, key = project.value) => {
    const mine = ++latest.current;
    const current = () => mine === latest.current;
    setBusy(true);
    setError(null);
    try {
      const d = await call('secondLook', { projectKey: key, refresh: !!refresh }, 60000);
      if (!current()) return;
      // Read-only; if it fails, the card falls back to the plain order.
      call('activity').then((a) => { if (!current()) return; setMarks((a && a.outcomes) || {}); setSent(noteTimes(a && a.entries)); }).catch(() => { if (!current()) return; setMarks({}); setSent({}); });
      setData(d);
      if (!key && !picked.current) {
        picked.current = true;
        const best = bestProject(perProjectIdeas(d && d.rows));
        const p = best && asList(projects, 'values').find((x) => x && x.key === best);
        if (best) setProject({ label: p ? `${p.name || p.key} (${p.key})` : best, value: best });
      }
    } catch (e) {
      if (!current()) return;
      setError(e);
    }
    if (current()) setBusy(false);
  };
  useEffect(() => { setData(null); load(false); }, [project.value]);
  const choose = (p) => { picked.current = true; setJustLoaded(false); setProject(p); };
  // After the sample loads on the Setup tab, show that project here, read fresh.
  useEffect(() => {
    if (!focus || !focus.value) return;
    picked.current = true;
    setJustLoaded(true);
    if (focus.value === project.value) load(true, focus.value);
    else setProject({ label: focus.label, value: focus.value });
  }, [focus && focus.n]);

  // The day it was checked goes on each row, so its decision timeline ends with "Second Look checked it".
  const checkedOn = data && data.checkedAt ? dayInZone(data.checkedAt, data.timeZone) : null;
  const allRows = asList(data && data.rows).map((r) => {
    const at = sent[r.key];
    const x = at ? { ...r, noteSentOn: dayInZone(at, data.timeZone || 'UTC') } : r;
    return checkedOn ? { ...x, checkedOn } : x;
  });
  // One idea filed twice is one idea: copies are listed on its card, not counted again.
  // (v38) The data choice (real work, sample, or both) applies once, here, so counts, the card, charts and the list agree.
  const rows = byData(reopenOrder(distinctIdeas(allRows)), view.data);
  const counts = stateCounts(rows);
  const top = startHere(rows, marks);
  const plainView = isDefaultView(view);
  // The default view shows the suggested idea on its own card above the list, so the list leaves it out.
  const listed = viewRows(rows, view).filter((r) => !(plainView && top && r === top));
  const rest = rows.filter((r) => !canWrite(r.state));
  const afterLoad = (p) => {
    setJustLoaded(true);
    if (p && p.value !== project.value) { picked.current = true; setProject(p); }
    else load(true, p ? p.value : project.value);
  };
  const where = project.value ? ` in ${project.value}` : '';
  const filterOptions = FILTERS.map((f) => ({ value: f.value, label: `${f.label} (${f.value === 'all' ? rows.length : f.value === 'open' ? counts['blocker-may-be-gone'] + counts['worth-checking'] : counts[f.value]})` }));
  const pickOf = (opts, v) => opts.find((o) => o.value === v) || opts[0];

  return (
    <Stack space="space.300">
      <TabIntro
        title="Ideas to reopen"
        text={`Work your team turned down${where}, re-checked against what has happened in Jira since. Each idea gets one of four states from fixed rules, with the evidence.`}
      />
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Box xcss={xcss({ minWidth: '260px' })}>
          <Select inputId="slproject" value={project} onChange={choose} options={projectOptions(projects, true)} />
        </Box>
        <Button iconBefore="refresh" isDisabled={busy} onClick={() => load(true)}>Refresh</Button>
        {busy && data ? <Inline space="space.050" alignBlock="center"><Spinner size="small" label="Re-reading Jira" /><Text size="small">Re-reading Jira…</Text></Inline> : null}
        {data && data.checkedAt && !busy ? <Text size="small" color="color.text.subtlest">{`Checked ${minutesAgo(data.checkedAt)}, ${data.fromCache ? 'saved copy' : 'live from Jira'}`}</Text> : null}
        {data && data.checkedAt ? <Button appearance="subtle" spacing="compact" onClick={() => setScanOpen(!scanOpen)}>{scanOpen ? 'Hide scan details' : 'Scan details'}</Button> : null}
      </Inline>
      {data && !scanOpen && data.scan && (data.scan.notChecked || data.scan.historyPartial || data.scan.commentsPartial || data.scan.searchLimitReached) ? (
        <SectionMessage appearance="warning" title={data.scan.searchLimitReached ? 'This is a partial scan' : 'Some evidence is incomplete'}>
          <Text>{scanSummary(data.scan)}</Text>
        </SectionMessage>
      ) : null}
      {data && scanOpen ? (
        <Stack space="space.050">
          <Text size="small" color="color.text.subtle">{`${data.fromCache ? 'Saved copy; Refresh reads Jira again. ' : ''}${data.scanned || 0} turned-down items read${data.scan && data.scan.searchLimitReached ? ' (partial scan)' : ''} · ${rows.length} distinct idea${rows.length === 1 ? '' : 's'}${view.data === 'live' ? ', real work only' : view.data === 'sample' ? ', sample data only' : ''}`}</Text>
          {scanSummary(data.scan) ? <Text size="small" color="color.text.subtle">{scanSummary(data.scan)}</Text> : null}
          <PageNotes notes={[
            leftOut(data, allRows, rows),
            data.timeZone && allRows.length ? zoneNote(data.timeZone) : null,
            data.rules && !noTeamRules(data.rules) ? data.rules.text : null,
          ]} />
        </Stack>
      ) : null}
      {error ? <ErrorNote error={error} title="Second Look couldn't read the turned-down work" /> : null}
      {busy && !data ? <Inline space="space.100" alignBlock="center"><Spinner label="Loading" /><Text>Reading closed work and checking what changed…</Text></Inline> : null}
      {data && !rows.length && !busy ? (
        <Panel>
          <Stack space="space.200">
            <Heading size="medium">No turned-down ideas here yet</Heading>
            <Text>{`Second Look reads work closed as won't do, declined, cancelled or rejected${project.value ? ` in ${project.label}` : ''}, and there's none yet. To see how it works, load a small sample into an empty project. It takes about a minute.`}</Text>
            <SampleLoader projects={projects} onLoaded={afterLoad} compact />
          </Stack>
        </Panel>
      ) : null}
      <PageNotes notes={[
        // (v36) Say so whenever any idea here is sample data, not only when all are.
        rows.some((r) => r.sample) ? (rows.every((r) => r.sample) ? 'Sample data: these ideas were made by Load sample data to show how Second Look works. They are not your team\'s real history.' : `Sample data: ${rows.filter((r) => r.sample).length} of the ${rows.length} ideas here were made by Load sample data to show how Second Look works. They are not your team's real history.`) : null,
      ]} />
      {rows.length ? (
        <Stack space="space.300">
          <Stack space="space.100">
            <Stats items={STATE_ORDER.map((k) => ({ value: counts[k], label: STATE[k].name, lozenge: STATE[k].lozenge, tint: STATE[k].tint, edge: STATE[k].edge, zeroText: 'None in this project' }))} />
            <Text size="small" color="color.text.subtlest">{`Counts cover all ${rows.length} idea${rows.length === 1 ? '' : 's'} on this page. An idea filed more than once counts once.`}</Text>
          </Stack>
          {top && plainView ? <Spotlight row={top} rows={rows} justLoaded={justLoaded} outcomes={marks} /> : null}
          <Stack space="space.150">
            <Inline space="space.150" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ minWidth: '240px', flexGrow: 1 })}>
                <Stack space="space.050">
                  <Label labelFor="sl-search">Search</Label>
                  <Textfield key={`sl-search-${searchKey}`} id="sl-search" name="sl-search" defaultValue={view.q} placeholder="Key, summary, reason or person" onChange={(e) => { const q = e.target.value; setView((v) => ({ ...v, q })); }} />
                </Stack>
              </Box>
              <Box xcss={xcss({ minWidth: '260px' })}>
                <Stack space="space.050">
                  <Label labelFor="sl-state">State</Label>
                  <Select inputId="sl-state" value={pickOf(filterOptions, view.filter)} options={filterOptions} onChange={(o) => setView({ ...view, filter: o.value })} />
                </Stack>
              </Box>
              <Box xcss={xcss({ minWidth: '220px' })}>
                <Stack space="space.050">
                  <Label labelFor="sl-data">Data</Label>
                  <Select inputId="sl-data" value={pickOf(DATA, view.data || 'all')} options={DATA} onChange={(o) => setView({ ...view, data: o.value })} />
                </Stack>
              </Box>
              <Box xcss={xcss({ minWidth: '240px' })}>
                <Stack space="space.050">
                  <Label labelFor="sl-sort">Sort by</Label>
                  <Select inputId="sl-sort" value={pickOf(SORTS, view.sort)} options={SORTS} onChange={(o) => setView({ ...view, sort: o.value })} />
                </Stack>
              </Box>
              <Button appearance="subtle" isDisabled={plainView} onClick={() => { setView(DEFAULT_VIEW); setSearchKey((n) => n + 1); }}>Reset filters</Button>
            </Inline>
            <Text size="small" color="color.text.subtle">{`${listed.length + (plainView && top ? 1 : 0)} of ${rows.length} ideas match these filters${plainView && top ? ': the suggested one above and the list below' : ''}.`}</Text>
          </Stack>
          {listed.length ? <Cards rows={listed} belowTop={!!(plainView && top)} /> : !(plainView && top) ? (
            <Panel>
              <Stack space="space.100">
                <Heading size="small">No ideas match these filters</Heading>
                <Text>{whyNotListed(view, allRows, data && data.scanned) || 'Try other words, or show all four states.'}</Text>
                <Inline space="space.100" shouldWrap>
                  <Button onClick={() => { setView(DEFAULT_VIEW); setSearchKey((n) => n + 1); }}>Reset filters</Button>
                  {/^[A-Z][A-Z0-9_]+-\d+$/i.test(String(view.q || '').trim()) ? <KeyLookup issueKey={String(view.q).trim().toUpperCase()} /> : null}
                </Inline>
              </Stack>
            </Panel>
          ) : null}
          {plainView ? <Others rows={rest} /> : null}
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center">
              <Heading size="xsmall">Charts</Heading>
              <Button appearance="subtle" spacing="compact" onClick={() => setCharts(!charts)}>{charts ? 'Hide charts' : 'Show charts'}</Button>
            </Inline>
            {charts ? <Overview rows={rows} /> : null}
          </Stack>
          <AiPanel>
            <AskAI label="What should we reconsider first?" prompt={project.value ? `Which ideas we turned down in project ${project.value} (project key ${project.value}) are worth reopening? Use only project ${project.value}. Show the top 5 in Second Look's order with the proof for each.` : 'Which ideas we turned down across all projects I can see (scope: all projects) are worth reopening? Show the top 5 in Second Look\'s order with the proof for each.'} />
            {top ? <AskAI label={`Why was ${top.key} turned down?`} prompt={`Why was ${top.key} turned down, and does that reason still hold today?`} /> : null}
            {top ? <AskAI label={`Prepare a note for ${top.key}`} prompt={`Draft a note to reopen ${top.key}. Quote the original reason and what changed. Don't post it until I say yes.`} /> : null}
          </AiPanel>
        </Stack>
      ) : null}
    </Stack>
  );
};
