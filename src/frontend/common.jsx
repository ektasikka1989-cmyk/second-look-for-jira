import React, { useEffect, useState } from 'react';
import { explainError } from './design';
import { invoke, rovo } from '@forge/bridge';
import {
  useProductContext, Box, Stack, Inline, Text, Lozenge, Tag, TagGroup, Link, Strong, Em, SectionMessage, Button, Heading, xcss,
} from '@forge/react';

const card = xcss({
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.150',
});
const quote = xcss({ backgroundColor: 'color.background.neutral', borderRadius: 'border.radius', padding: 'space.100' });
const tile = xcss({ backgroundColor: 'color.background.neutral', borderRadius: 'border.radius.200', padding: 'space.200', minWidth: '150px' });

/* ---------- AI: opens the Second Look Investigator in Rovo chat with a ready-made question ---------- */
const AGENT = { type: 'forge', agentName: 'Second Look Investigator', agentKey: 'prior-art-librarian' };

export const useRovo = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    rovo.isEnabled().then((v) => setOn(!!v)).catch(() => setOn(false));
  }, []);
  return on;
};

// (v33) Rovo is a helper, never the main action on a screen, so its buttons are never primary. `primary` is kept for callers and ignored.
export const AskAI = ({ label, prompt }) => {
  const on = useRovo();
  const [err, setErr] = useState(null);
  if (!on) return null;
  return (
    <Stack space="space.050">
      <Button appearance="default" iconBefore="lightbulb" spacing="compact" onClick={() => rovo.open({ ...AGENT, prompt }).catch(setErr)}>
        {label}
      </Button>
      {err ? <Text size="small" color="color.text.danger">Rovo chat couldn't open here.</Text> : null}
    </Stack>
  );
};

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null);

export const useBrowse = () => {
  const ctx = useProductContext();
  const base = (ctx && ctx.siteUrl) || '';
  return (key) => `${base}/browse/${key}`;
};

const whoText = (r) => (r.decidedBy ? [r.decidedBy.name, r.decidedBy.role].filter(Boolean).join(', ') : null);
const lower = (s) => String(s || '').toLowerCase();

/** "because the cost is too high" or ": Only 2% of sessions..." */
const becauseText = (short) => {
  if (!short) return null;
  return short.charAt(0) === short.charAt(0).toLowerCase() ? `because ${short}` : `: ${short}`;
};

/* ---------- Re-check: does the old reason still hold? ---------- */
const RECHECK_LOOK = {
  'may-be-gone': { box: 'information', lozenge: 'inprogress', label: 'Blocker may be gone' },
  // (v33) The same four names as everywhere else: a date not reached yet means the reason still applies; a condition Jira can't track is worth checking.
  'still-applies': { box: 'warning', lozenge: 'moved', label: 'Still applies' },
  'not-yet': { box: 'information', lozenge: 'moved', label: 'Still applies' },
  'check-yourself': { box: 'information', lozenge: 'default', label: 'Worth checking' },
};
export const RecheckLozenge = ({ rc }) => (rc ? <Lozenge appearance={(RECHECK_LOOK[rc.status] || {}).lozenge || 'default'}>{(RECHECK_LOOK[rc.status] || {}).label || rc.status}</Lozenge> : null);

/** The result of a re-check, with its evidence and every step it took, so anyone can verify it. */
export const RecheckResult = ({ data, idea }) => {
  const browse = useBrowse();
  const rc = data.recheck;
  const r = data.receipt;
  const look = RECHECK_LOOK[rc.status] || RECHECK_LOOK['still-applies'];
  const who = whoText(r);
  const ev = rc.evidence;
  return (
    <SectionMessage appearance={look.box} title={rc.title}>
      <Stack space="space.150">
        <Text>{rc.summary}</Text>
        <Stack space="space.050">
          <Text size="small" weight="semibold">The old reason</Text>
          <Box xcss={quote}>
            <Stack space="space.050">
              <Text><Em>{r.reason ? `"${r.reason.quote}"` : 'No reason was written down.'}</Em></Text>
              <Text size="small" color="color.text.subtle">
                {[who ? `Reason written by ${who}` : null, data.ago].filter(Boolean).join(' · ')} on <Link href={browse(data.key)} openNewTab>{data.key}</Link>
              </Text>
            </Stack>
          </Box>
        </Stack>
        {ev ? (
          <Stack space="space.050">
            <Text size="small" weight="semibold">What changed</Text>
            <Box xcss={quote}>
              <Stack space="space.050">
                <Text><Em>"{ev.sentence}"</Em></Text>
                {ev.key ? (
                  <Text size="small" color="color.text.subtle">
                    <Link href={browse(ev.key)} openNewTab>{ev.key}</Link> {ev.summary}{ev.resolved ? `, finished ${fmtDate(ev.resolved)}` : ''}
                  </Text>
                ) : null}
              </Stack>
            </Box>
            {ev.matched && ev.matched.length ? (
              <Inline space="space.050" alignBlock="center" shouldWrap>
                <Text size="small">Matched on</Text>
                <TagGroup>{asList(ev.matched).map((w) => <Tag key={w} text={w} color="greenLight" />)}</TagGroup>
              </Inline>
            ) : null}
          </Stack>
        ) : null}
        <Stack space="space.025">
          <Text size="small" weight="semibold">How I checked</Text>
          {asList(rc.steps).map((st, i) => <Text key={i} size="small">{`${i + 1}. ${st}`}</Text>)}
          <Text size="small" color="color.text.subtle">Rule-based, no AI: it only says a blocker may be gone when it can quote the evidence.</Text>
        </Stack>
        <Inline space="space.100" shouldWrap>
          {rc.status === 'may-be-gone' ? (
            <AskAI
              primary
              label={`Ask AI to draft a note to ${r.decidedBy ? r.decidedBy.name : 'the person who wrote the reason'}`}
              prompt={`Re-check the decision on ${data.key}. ${ev && ev.key ? `${ev.key} "${ev.summary}" was finished after it` : rc.summary} Write a short, friendly note I could send to ${who || 'the person who wrote the reason'} asking whether the original reason still holds${idea ? ` now that we want "${idea}"` : ''}. Quote the original reason and the evidence. Under 120 words.`}
            />
          ) : (
            <AskAI
              label="Ask AI what would change this decision"
              prompt={`Re-check the decision on ${data.key}. The re-check says: "${rc.summary}". In 3 short points: what would have to change for this to be worth trying again, who to ask, and a smaller version we could try now.`}
            />
          )}
        </Inline>
      </Stack>
    </SectionMessage>
  );
};

/** The hero button: re-checks the old reason live, then shows the evidence. */
export const RecheckButton = ({ matchKey, idea, primary }) => {
  const [state, setState] = useState({ busy: false, data: null, error: null });
  const run = () => {
    setState({ busy: true, data: null, error: null });
    call('recheck', { key: matchKey })
      .then((data) => setState({ busy: false, data, error: null }))
      .catch((error) => setState({ busy: false, data: null, error }));
  };
  if (state.data) return <RecheckResult data={state.data} idea={idea} />;
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Button appearance={primary ? 'primary' : 'default'} iconBefore="refresh" isDisabled={state.busy} onClick={run}>
          {state.busy ? 'Re-checking…' : 'Re-check this reason'}
        </Button>
        {primary ? <Text size="small" color="color.text.subtle">Does the reason for that "no" still hold today?</Text> : null}
      </Inline>
      {state.error ? <ErrorNote error={state.error} /> : null}
    </Stack>
  );
};

/** The answer at the top: nothing like it turned down before, or tried before with a re-check of the reason. */
export const Verdict = ({ res, idea, issueKey }) => {
  const browse = useBrowse();
  const top = asList(res.matches).find((m) => m.key === (res.verdict && res.verdict.key)) || asList(res.matches)[0];
  const kind = (res.verdict && res.verdict.kind) || (top ? 'tried' : 'new');
  if (kind === 'new') {
    return (
      <SectionMessage appearance="success" title="Nothing like this was turned down before">
        <Stack space="space.100">
          <Text>
            {res.scanned
              ? `I checked ${res.scanned} closed items that weren't done, and none of them is about this. It looks new here.`
              : "There's no closed work marked won't do, declined, cancelled or rejected here yet, so there's nothing to compare with. You can load the demo history from the Second Look page."}
          </Text>
          {idea && res.scanned ? (
            <Inline>
              <AskAI
                label="Ask AI to stress-test this idea"
                prompt={`Check our past decisions for this idea: "${idea}". Nothing matched closely. Based on the reasons our team gave for stopping other ideas, list the 3 objections this idea is most likely to meet, each in one line, and how to answer them.`}
              />
            </Inline>
          ) : null}
        </Stack>
      </SectionMessage>
    );
  }
  if (kind === 'maybe') {
    return (
      <SectionMessage appearance="information" title="Nothing clearly like this was turned down before">
        <Text>I checked {res.scanned} closed items that weren't done. None is clearly the same idea; the loosely related ones are below in case one matters.</Text>
      </SectionMessage>
    );
  }
  const r = top.receipt;
  const who = whoText(r);
  const reason = becauseText(top.short);
  return (
    <Stack space="space.100">
      <SectionMessage appearance="warning" title={`Tried before: ${r.outcome} ${top.ago || ''}`.trim()}>
        <Stack space="space.100">
          <Text>
            {'Stopped: '}
            <Link href={browse(top.key)} openNewTab>{top.key}</Link> "{top.summary}"
            {reason ? ` ${reason}.` : '. No reason was written down.'}{who && reason ? ` Reason written by ${who}.` : ''}
          </Text>
          {r.revisit ? <Text><Strong>They said to look again </Strong>{r.revisit.replace(/^.*?\b(revisit|reconsider)\s+/i, '')}</Text> : null}
        </Stack>
      </SectionMessage>
      <RecheckButton matchKey={top.key} idea={idea || issueKey} primary />
    </Stack>
  );
};

/** One past decision, compact by default. */
export const DecisionCard = ({ m, actions }) => {
  const browse = useBrowse();
  const [open, setOpen] = useState(false);
  const r = m.receipt;
  const who = whoText(r);
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance="default" isBold>{r.outcome}</Lozenge>
          <Link href={browse(m.key)} openNewTab>{m.key}</Link>
          <Text weight="semibold">{m.summary}</Text>
        </Inline>
        <Stack space="space.025">
          <Text>{m.short ? `"${m.short}"` : 'No reason written down.'}</Text>
          <Text size="small" color="color.text.subtle">{[who ? `Reason written by ${who}` : 'Nobody named in the reason', m.ago].filter(Boolean).join(' · ')}</Text>
        </Stack>
        {open ? (
          <Stack space="space.100">
            {r.reason ? (
              <Box xcss={quote}>
                <Text><Em>"{r.reason.quote}"</Em></Text>
              </Box>
            ) : null}
            {r.revisit ? <Text><Strong>Reconsider if: </Strong>{r.revisit}</Text> : null}
            {m.why && m.why.length ? (
              <Inline space="space.050" alignBlock="center" shouldWrap>
                <Text size="small">Matched on</Text>
                <TagGroup>{asList(m.why).map((w) => <Tag key={w.label} text={w.label} color={w.kind === 'topic' ? 'purpleLight' : 'blueLight'} />)}</TagGroup>
              </Inline>
            ) : null}
          </Stack>
        ) : null}
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {actions || null}
          <Button appearance="subtle" spacing="compact" onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Details'}</Button>
          <Lozenge appearance={m.confidence === 'Strong match' ? 'inprogress' : 'default'}>{m.confidence}</Lozenge>
          <RecheckLozenge rc={m.recheck} />
        </Inline>
        {!open && m.why && m.why.length && m.confidence !== 'Strong match' ? <Text size="small" color="color.text.subtle">{`Matched on: ${asList(m.why).map((w) => w.label).slice(0, 4).join(', ')}`}</Text> : null}
        {open && m.recheck ? <RecheckButton matchKey={m.key} /> : null}
      </Stack>
    </Box>
  );
};

/** Big numbers for the top of the library. */
export const StatTiles = ({ stats }) => (
  <Inline space="space.150" shouldWrap>
    {[
      [stats.total, 'past decisions found'],
      [stats.withReason, 'with a reason written down'],
      [stats.worthRevisit, 'where the blocker may be gone, with evidence'],
    ].map(([n, label]) => (
      <Box key={label} xcss={tile}>
        <Stack space="space.050">
          <Heading size="large">{String(n)}</Heading>
          <Text size="small">{label}</Text>
        </Stack>
      </Box>
    ))}
  </Inline>
);

/** Calls a resolver, but gives up with a clear error instead of spinning forever. */
export const call = (name, payload, ms = 25000) =>
  Promise.race([
    invoke(name, payload),
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Second Look took too long to answer (${name}). Try reloading the page.`)), ms)),
  ]);

/** Always an array: a list, or the list inside an object (e.g. { values: [...] }), or empty. */
export const asList = (x, key) => (Array.isArray(x) ? x : x && key && Array.isArray(x[key]) ? x[key] : []);

/** A short, safe description of an unexpected answer, for error notes. */
export const shapeOf = (x) => {
  if (x === null || x === undefined) return String(x);
  if (Array.isArray(x)) return 'a list';
  if (typeof x !== 'object') return typeof x;
  const said = [x.message, x.error && (x.error.message || x.error)].find((v) => typeof v === 'string');
  return `an object with ${Object.keys(x).slice(0, 6).join(', ') || 'no fields'}${said ? `: "${said.slice(0, 160)}"` : ''}`;
};

/** Shows any rendering error on screen instead of a blank page. With a name, only that part of the page is replaced. */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    const where = this.props.name ? `The ${this.props.name} part hit a problem` : null;
    return <ErrorNote error={this.state.error} title={where} />;
  }
}

/** (v33) Every error says what happened, what it means and what to do, from the shared error map in design.js.
    A raw technical message, stack trace or JSON is never shown. `title` names what failed, such as "The comment wasn't posted". */
export const ErrorNote = ({ error, title }) => {
  const e = explainError(error);
  return (
    <SectionMessage appearance={e.kind === 'duplicate' || e.kind === 'changed' || e.kind === 'expired' || e.kind === 'check-first' ? 'warning' : 'error'} title={title || e.title}>
      <Stack space="space.050">
        <Text>{e.what}</Text>
        <Text size="small">{`What this means: ${e.means}`}</Text>
        <Text size="small">{`What to do: ${e.todo}`}</Text>
      </Stack>
    </SectionMessage>
  );
};
