import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Spinner, Button, SectionMessage, Link } from '@forge/react';
import { ErrorNote, ErrorBoundary, asList, call, useBrowse } from './common';
import { QueueCard } from './secondlook';

/* ---------- Issue panel: Second Look for the work item you're on ---------- */

/** A past match: its Second Look card, plus Link and Not relevant. */
const MatchCard = ({ issueKey, m, onHide }) => {
  const browse = useBrowse();
  const [linked, setLinked] = useState(!!m.linked);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState(null);
  // (v32) Link is a write, so it takes two presses: Link shows exactly what will be made, Confirm makes it.
  const confirmLink = () => call('link', { from: issueKey, to: m.key, confirmed: true }).then(() => { setLinked(true); setAsking(false); }).catch(setError);
  const extra = [
    <Button key="link" appearance="subtle" isDisabled={linked || asking} onClick={() => setAsking(true)}>
      {linked ? `Already linked to ${issueKey}` : `Link to ${issueKey}`}
    </Button>,
    <Button key="hide" appearance="subtle" onClick={() => call('hide', { issueKey, match: m.key }).then(onHide).catch(setError)}>
      Not relevant
    </Button>,
  ];
  return (
    <Stack space="space.050">
      {m.row ? (
        <QueueCard row={m.row} extra={extra} />
      ) : (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Link href={browse(m.key)} openNewTab>{m.key}</Link>
          <Text>{m.summary}</Text>
          {extra}
        </Inline>
      )}
      {asking && !linked ? (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>{`Add a "relates to" link from ${issueKey} to ${m.key}, as you? Anyone who can view either item will see it. It is recorded in Activity.`}</Text>
          <Button appearance="primary" onClick={confirmLink}>Confirm link</Button>
          <Button appearance="subtle" onClick={() => setAsking(false)}>Cancel</Button>
        </Inline>
      ) : null}
      {error ? <ErrorNote error={error} title="That change wasn't saved" /> : null}
    </Stack>
  );
};

const Panel = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = () => {
    setData(null);
    setError(null);
    call('panel').then((d) => setData(d && typeof d === 'object' ? d : { mode: 'missing' })).catch(setError);
  };
  useEffect(load, []);

  if (error) return <ErrorNote error={error} title="Second Look couldn't check this item" />;
  if (!data) return <Inline space="space.100" alignBlock="center"><Spinner label="Loading" /><Text>Checking past decisions like this one…</Text></Inline>;

  if (data.mode === 'closed') {
    return (
      data.row ? <QueueCard row={data.row} /> : (
        <SectionMessage appearance="information" title="No history to re-check">
          <Text>Second Look couldn't read this item's history, so it can't re-check the reason it was turned down.</Text>
        </SectionMessage>
      )
    );
  }

  if (data.mode === 'missing') {
    return (
      <SectionMessage appearance="warning" title="Can't read this work item">
        <Text>Second Look couldn't read this work item. You may not have access to it, or it was moved.</Text>
      </SectionMessage>
    );
  }

  const matches = asList(data.matches);
  if (!matches.length) {
    return (
      <SectionMessage appearance="information" title="Nothing like this was turned down before">
        <Text>{`Second Look read ${data.scanned || 0} closed items that were never done and found none that look like ${data.issueKey || 'this'}.`}</Text>
      </SectionMessage>
    );
  }

  const gone = matches.filter((m) => m.row && m.row.state === 'blocker-may-be-gone').length;
  return (
    <Stack space="space.150">
      <Text weight="semibold">
        {`Your team turned down ${matches.length === 1 ? 'something' : `${matches.length} things`} like this before.`}
        {gone ? ` ${gone === 1 ? 'One of them is' : `${gone} of them are`} Blocker may be gone.` : ''}
      </Text>
      {matches.map((m) => <MatchCard key={m.key} issueKey={data.issueKey} m={m} onHide={load} />)}
    </Stack>
  );
};

ForgeReconciler.render(<ErrorBoundary name="Second Look panel"><Panel /></ErrorBoundary>);
