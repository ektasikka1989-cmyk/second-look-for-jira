import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Stack, Inline, Box, Heading, Text, Textfield, Select, Button, Spinner, Tabs, TabList, Tab, TabPanel,
  SectionMessage, Label, Toggle, Icon, Code, Lozenge, Form, xcss,
} from '@forge/react';
import { SecondLook, SampleLoader, QueueCard } from './secondlook';
import { view } from '@forge/bridge';
import { AskAI, ErrorNote, ErrorBoundary, asList, call, shapeOf } from './common';
import { Stats, Panel, TabIntro, AiPanel, Hero, STEPS } from './ui';
import { Recommendations, Activity } from './plan';
import { HealthCheck, DataReadiness } from './health';

// (v37) What each of this site's real resolutions means to Second Look.
const RES_MEANS = { completed: 'done', rejected: 'turned down', withdrawn: 'withdrawn, counts as turned down', ambiguous: 'not counted: no set meaning' };

/** The shared words or topics a match rests on, so a 'Likely related' result says why it is there. */
const matchedOn = (m) => (Array.isArray(m && m.why) ? m.why : []).map((w) => (w && w.label) || (typeof w === 'string' ? w : '')).filter(Boolean).slice(0, 4).join(', ');
const PLATFORM_WORDS = new Set(['app', 'apps', 'mobil', 'mobile', 'web', 'websit', 'website', 'site', 'android', 'io', 'ios', 'phone', 'page', 'user', 'customer', 'featur', 'feature', 'new', 'support']);
export const platformOnly = (m) => { const w = Array.isArray(m && m.why) ? m.why : []; return w.length > 0 && w.every((x) => x && x.kind === 'word' && PLATFORM_WORDS.has(String(x.label || '').toLowerCase())); };
const pad = xcss({ paddingBlock: 'space.200' });
// (v40) Each tab sits on a soft grey stage, so white cards and panels stand out instead of everything being one white.
const stage = xcss({ backgroundColor: 'elevation.surface.sunken', padding: 'space.200', borderRadius: 'border.radius.300', marginBlockStart: 'space.150' });
const Stage = ({ children }) => <Box xcss={stage}>{children}</Box>;
const sectionBox = xcss({ borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius.200', padding: 'space.150' });
const adminBox = xcss({ borderColor: 'color.border.discovery', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius.200', padding: 'space.150' });

/** One Setup section: a title and one line when folded; the full section, which has its own heading, when open. */
export const SetupSection = ({ title, name, glyph, hint, badge, admin, startOpen = false, children }) => {
  const [open, setOpen] = useState(startOpen);
  const what = name || `${title.charAt(0).toLowerCase()}${title.slice(1)}`;
  return (
    <Box xcss={admin ? adminBox : sectionBox}>
      {open ? (
        <Stack space="space.100">
          {children}
          <Inline><Button appearance="subtle" spacing="compact" onClick={() => setOpen(false)}>{`Hide ${what}`}</Button></Inline>
        </Stack>
      ) : (
        <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
          <Stack space="space.025">
            <Inline space="space.100" alignBlock="center">
              {glyph ? <Icon glyph={glyph} label="" color={admin ? 'color.icon.discovery' : 'color.icon.subtle'} /> : null}
              <Heading size="small">{title}</Heading>
              {badge ? <Lozenge appearance={admin ? 'new' : 'default'}>{badge}</Lozenge> : null}
            </Inline>
            {hint ? <Text size="small" color="color.text.subtle">{hint}</Text> : null}
          </Stack>
          <Button spacing="compact" onClick={() => setOpen(true)}>{`Show ${what}`}</Button>
        </Inline>
      )}
    </Box>
  );
};
const EXAMPLES = ['Shared cart between web and app', 'Offline maps for delivery drivers', 'Voice notes on support tickets'];

const projectOptions = (projects, allowAll) => [
  ...(allowAll ? [{ label: 'All projects I can see', value: '' }] : []),
  ...asList(projects, 'values').filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key })),
];

/** Before starting something new: did we turn this down before, and does that reason still hold? */
const CheckIdea = ({ projects }) => {
  const [summary, setSummary] = useState('');
  // (v35) The box is uncontrolled (defaultValue): a controlled UI Kit Textfield drops letters while you type.
  // Pressing an example puts it in the box by remounting it with the new text.
  const [boxKey, setBoxKey] = useState(0);
  const [project, setProject] = useState({ label: 'All projects I can see', value: '' });
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [asked, setAsked] = useState('');
  const [error, setError] = useState(null);

  const [hint, setHint] = useState(false);
  const run = (text) => {
    const s = (text || summary).trim();
    if (!s) { setHint('Type an idea first, or press one of the examples.'); return; }
    // (v34) One letter or a stray key isn't an idea: ask for a real word before checking.
    if (!/[\p{L}\p{N}]{3,}/u.test(s)) { setHint('Type a few words about the idea, such as "log in with a company account".'); return; }
    setHint(false);
    if (text) { setSummary(s); setBoxKey((n) => n + 1); }
    setShowWeak(false);
    setBusy(true);
    setError(null);
    call('checkIdea', { summary: s, projectKey: project.value })
      .then((r) => { setRes(r); setAsked(s); })
      .catch(setError)
      .finally(() => setBusy(false));
  };
  const [showWeak, setShowWeak] = useState(false);
  const found = asList(res && res.matches).filter((m) => m.row);
  // A weak match shares only a word or two with the idea, so it is listed apart and never counted as "turned down before".
  // (v34) A match that rests only on platform words ("app", "mobile", "web") is weak too: it isn't counted as
  // "turned down before" in the headline, and stays listed below as a weak match.
  const matches = found.filter((m) => !m.weak && !platformOnly(m));
  const weak = found.filter((m) => m.weak || platformOnly(m));
  const gone = matches.filter((m) => m.row && m.row.state === 'blocker-may-be-gone').length;

  const still = matches.filter((m) => m.row && m.row.state === 'still-applies').length;
  const aiPrompt = (idea) => `We're thinking about this idea: "${idea}". Has our team turned down anything like it before? For each match, quote why it was turned down and say whether that reason still holds now. Then suggest the smallest version we could try, and who to ask first.`;

  return (
    <Box xcss={pad}>
      <Stack space="space.300">
        <TabIntro
          tone="blue"
          glyph="search"
          title="Did we turn this down before?"
          text="Before you start something new, type the idea in plain words. Second Look finds similar work your team closed without doing, quotes why, and says whether that reason still holds."
          steps={STEPS.check}
        />
        <Stack space="space.100">
          {/* A form, so pressing Enter in the box checks the idea too. */}
          <Form onSubmit={() => run()}>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Box xcss={xcss({ minWidth: '360px', flexGrow: 1 })}>
                <Textfield key={`idea-${boxKey}`} id="idea" name="idea" defaultValue={summary} placeholder="e.g. Let customers log in with their company account" onChange={(e) => setSummary(e.target.value)} />
              </Box>
              <Box xcss={xcss({ minWidth: '220px' })}>
                <Select inputId="where" value={project} onChange={setProject} options={projectOptions(projects, true)} />
              </Box>
              <Button type="submit" appearance="primary" iconBefore="search" isDisabled={busy}>Check this idea</Button>
            </Inline>
          </Form>
          {hint ? <Text color="color.text.danger">{hint === true ? 'Type an idea first, or press one of the examples.' : hint}</Text> : null}
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text>Try an example:</Text>
            {EXAMPLES.map((e) => <Button key={e} spacing="compact" onClick={() => run(e)}>{e}</Button>)}
          </Inline>
        </Stack>
        {busy ? <Inline space="space.100"><Spinner label="Loading" /><Text>Reading closed work…</Text></Inline> : null}
        {error ? <ErrorNote error={error} title="Second Look couldn't check this idea" /> : null}
        {!res && !busy ? (
          <Panel>
            <Stack space="space.150">
              <Heading size="small">What you'll get</Heading>
              <Text>{'1.  Similar ideas your team turned down before, even when the words are different.'}</Text>
              <Text>{'2.  Why each one was turned down, quoted from the work item, with who wrote the reason and when.'}</Text>
              <Text>{'3.  Whether that reason still holds, with the Jira work that proves it.'}</Text>
            </Stack>
          </Panel>
        ) : null}
        {!res && !busy ? (
          <AiPanel text="Not sure how to word it? Ask Rovo. It uses the same check, so its answers rest on your Jira data, and it changes nothing in Jira.">
            <AskAI primary label="Has our team turned down offline maps before?" prompt={aiPrompt('Offline maps for delivery drivers')} />
            <AskAI label="What did we turn down last year, and why?" prompt="What ideas did our team turn down in the last 12 months? Group them by reason, and say which reasons may no longer hold." />
          </AiPanel>
        ) : null}
        {res && !busy && !matches.length ? (
          <SectionMessage appearance="success" title="Nothing like this was turned down before">
            <Stack space="space.100">
              <Text>{`Second Look read ${res.scanned || 0} closed items that were never done and found none that look like "${asked}". You're starting fresh.${weak.length ? ` ${weak.length === 1 ? 'One item shares' : `${weak.length} items share`} a word or two with it, listed below as weak matches.` : ''}`}</Text>
              <Inline><AskAI label="Ask Rovo to look wider" prompt={aiPrompt(asked)} /></Inline>
            </Stack>
          </SectionMessage>
        ) : null}
        {res && !busy && matches.length ? (
          <Stack space="space.200">
            <Stack space="space.050">
              <Heading size="medium">{`Your team turned down ${matches.length === 1 ? 'something' : `${matches.length} things`} like this before`}</Heading>
              <Text color="color.text.subtle">{gone ? `What blocked ${gone === 1 ? 'one of them' : `${gone} of them`} is now done, so this may be a good time to try again.` : 'Read why before you start, so you don\'t hit the same wall.'}</Text>
            </Stack>
            <Stats items={[
              { value: matches.length, label: 'similar ideas turned down' },
              { value: gone, label: 'Blocker may be gone', lozenge: 'inprogress', zeroText: 'None of these' },
              { value: still, label: 'Still applies', lozenge: 'moved', zeroText: 'None of these' },
            ]} />
            <AiPanel text="Rovo explains these results and suggests a small first version and who to ask. It changes nothing in Jira.">
              <AskAI primary label="Sum this up for me" prompt={aiPrompt(asked)} />
              <AskAI label="What's the smallest version we could try?" prompt={`We're thinking about "${asked}". Given what our team turned down before and why, what is the smallest version we could try now, and what would we need to check first?`} />
            </AiPanel>
            {matches.map((m) => <QueueCard key={m.key} row={m.row} extra={m.confidence ? [<Lozenge key="match" appearance={m.confidence === 'Strong match' ? 'inprogress' : 'default'}>{m.confidence}</Lozenge>, ...(matchedOn(m) ? [<Text key="why" size="small" color="color.text.subtle">{`Matched on: ${matchedOn(m)}`}</Text>] : [])] : null} />)}
          </Stack>
        ) : null}
        {res && !busy && weak.length ? (
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge>Weak match</Lozenge>
              <Text color="color.text.subtle">{`${weak.length} more item${weak.length === 1 ? '' : 's'} share${weak.length === 1 ? 's' : ''} only a word or two with your idea, so ${weak.length === 1 ? 'it is' : 'they are'} probably not the same idea.`}</Text>
              <Button spacing="compact" appearance="subtle" onClick={() => setShowWeak(!showWeak)}>{showWeak ? 'Hide weak matches' : `Show ${weak.length} weak match${weak.length === 1 ? '' : 'es'}`}</Button>
            </Inline>
            {showWeak ? weak.map((m) => <QueueCard key={m.key} row={m.row} extra={[<Lozenge key="match">Weak match</Lozenge>]} />) : null}
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
};

/** The sample data, and where the work item panel looks. */
const APP_ID = '3a4c46bc-382e-4283-bae3-59522d6749f2';

/** How to let AI tools outside Jira use Second Look, through the Atlassian MCP server. */
const McpSetup = () => {
  const [appId, setAppId] = useState(APP_ID);
  useEffect(() => {
    view.getContext().then((c) => {
      const m = JSON.stringify(c || {}).match(/(?:app|extension)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/);
      if (m) setAppId(m[1]);
    }).catch(() => {});
  }, []);
  return (
    <Panel>
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center">
          <Icon glyph="link" label="" color="color.icon.discovery" />
          <Heading size="small">Use Second Look from other AI tools (MCP)</Heading>
        </Inline>
        <Text>Three read-only tools, the same checks as this page: find ideas worth reopening, get the decision receipt for one work item, and find prior art for a new idea. They run as the person asking, so nobody sees more than they can in Jira.</Text>
        <Text>{'1.  A site admin opens admin.atlassian.com > Apps > Sites > this site > Connected apps > Second Look > Tools, and turns the tools on.'}</Text>
        <Text>{'2.  In your MCP client, add this server address:'}</Text>
        <Code>{`https://mcp.atlassian.com/forge/${appId}`}</Code>
        <Text>{'3.  Sign in with your Atlassian account when the client asks, then ask "Which turned-down ideas are worth reopening?"'}</Text>
      </Stack>
    </Panel>
  );
};

const joinList = (a) => asList(a).join(', ');

/** What counts as turned down: one sentence for everyone; a Jira admin can press Change and edit three plain lists. */
export const TeamRules = () => {
  const [v, setV] = useState(null);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ resolutions: '', labels: '', ignoreResolutions: '' });
  const [formKey, setFormKey] = useState(0); // (v35) remounts the uncontrolled fields when saved rules load
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  const [loadError, setLoadError] = useState(null); // (v33) a load failure is shown as one, never as "Not saved"
  const load = () => { setLoadError(null); return call('getTurnedDownRules').then((x) => {
    setV(x);
    const r = (x && x.rules) || {};
    setForm({ resolutions: joinList(r.resolutions), labels: joinList(r.labels), ignoreResolutions: joinList(r.ignoreResolutions) });
    setFormKey((n) => n + 1);
  }).catch((e) => { setV(null); setLoadError(e); }); };
  useEffect(() => { load(); }, []);
  const save = async () => {
    setBusy(true); setError(null); setSaved(false);
    try {
      const r = await call('setTurnedDownRules', { ...form, baseUpdatedAt: (v && v.updatedAt) || null });
      setV({ ...v, rules: r.rules, text: r.text, updatedAt: r.updatedAt });
      setEdit(false); setSaved(true);
    } catch (e) { setError(e); }
    setBusy(false);
  };
  const field = (id, label, hint) => (
    <Stack space="space.050">
      <Label labelFor={id}>{label}</Label>
      <Textfield key={`${id}-${formKey}`} id={id} defaultValue={form[id]} placeholder={hint} onChange={(e) => { const value = e.target.value; setForm((f) => ({ ...f, [id]: value })); }} />
    </Stack>
  );
  const when = v && v.updatedAt ? new Date(v.updatedAt) : null;
  const whenText = when && !Number.isNaN(when.getTime()) ? when.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <Stack space="space.100">
      <Heading size="small">What counts as turned down</Heading>
      <Text size="small" color="color.text.subtle">These rules decide which closed work Second Look treats as turned down. They apply to every project on this site and to everyone who uses Second Look. Only a Jira admin can change them.</Text>
      {!v && !loadError ? <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>Loading the current rules…</Text></Inline> : null}
      {loadError ? (
        <Stack space="space.100">
          <ErrorNote error={loadError} title="The current rules couldn't be loaded" />
          <Text size="small">Second Look does not fall back to other rules while this is unavailable: scans stop with a message instead. Nothing was changed.</Text>
          <Inline><Button onClick={load}>Try again</Button></Inline>
        </Stack>
      ) : null}
      {v ? <Text>{`Current rules: ${v.text}`}</Text> : null}
      {v ? <Text size="small" color="color.text.subtle">{v.state === 'none' || !whenText ? 'No team rules saved yet: only the built-in rules apply.' : `Last changed ${whenText}.`}</Text> : null}
      {v && !edit ? (
        <Text size="small" color="color.text.subtle">{`Built in: resolutions such as Won't Do, Declined, Cancelled or Rejected, and the labels ${joinList(v.builtIn && v.builtIn.labels)}. A built-in label never outranks a Done, Fixed or Resolved resolution; only a label your admin adds here does.`}</Text>
      ) : null}
      {v && !edit && Array.isArray(v.siteResolutions) ? (
        <Text size="small" color="color.text.subtle">{`This site's resolutions, read from Jira: ${v.siteResolutions.map((x) => `${x.name} (${RES_MEANS[x.means] || x.means})`).join(', ')}.`}</Text>
      ) : null}
      {v && !edit && v.siteResolutions === null ? <Text size="small" color="color.text.subtle">This site's resolution list could not be read from Jira just now.</Text> : null}
      {saved ? <SectionMessage appearance="success" title="Team rules saved"><Text>Everyone's next scan uses these rules.</Text></SectionMessage> : null}
      {v && v.canEdit && !edit ? (
        <Inline><Button iconBefore="edit" onClick={() => { setEdit(true); setSaved(false); }}>Change the rules</Button></Inline>
      ) : null}
      {v && !v.canEdit ? <Text size="small" color="color.text.subtle">Only a Jira admin can change this. You can see the current rules.</Text> : null}
      {edit ? (
        <Stack space="space.150">
          {field('resolutions', 'Also count these resolutions', "e.g. Not needed, Parked")}
          {field('labels', 'Also count these labels', 'e.g. parked, not-now')}
          {field('ignoreResolutions', 'Stop counting these built-in resolutions', 'e.g. Obsolete')}
          <Text size="small" color="color.text.subtle">Separate names with commas. Saving changes what every person on this site sees in Second Look. If another admin saved first, nothing is saved and you'll be asked to reload.</Text>
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save team rules'}</Button>
            <Button appearance="subtle" isDisabled={busy} onClick={() => { setEdit(false); load(); }}>Cancel</Button>
          </Inline>
        </Stack>
      ) : null}
      {error ? <ErrorNote error={error} title="The team rules were not saved" /> : null}
    </Stack>
  );
};

const Setup = ({ projects, onLoaded }) => {
  const [scope, setScope] = useState('project');
  const [error, setError] = useState(null);
  useEffect(() => { call('getSettings').then((s) => setScope((s && s.scope) || 'project')).catch(() => {}); }, []);
  const saveScope = (site) => {
    const s = site ? 'site' : 'project';
    setScope(s);
    call('setSettings', { scope: s }).catch(setError);
  };
  return (
    <Box xcss={pad}>
      <Stack space="space.300">
        <TabIntro tone="gray" glyph="settings" title="Setup" text="Load the sample data to try Second Look. The other settings are folded below; open the one you need." steps={STEPS.setup} />
        <ErrorBoundary name="Sample data"><SampleLoader projects={projects} onLoaded={onLoaded} /></ErrorBoundary>
        <Stack space="space.150">
          <SetupSection title="Data readiness" glyph="graph-bar" hint="How much of a project's history Second Look can check. Read-only.">
            <ErrorBoundary name="Data readiness"><DataReadiness projects={projects} /></ErrorBoundary>
          </SetupSection>
          <SetupSection title="Where the work item panel looks" glyph="search" hint={scope === 'site' ? 'Every project the viewer can see.' : 'Only the same project.'}>
            <Stack space="space.100">
              <Heading size="small">Where the work item panel looks</Heading>
              <Inline space="space.100" alignBlock="center">
                <Toggle id="scope" isChecked={scope === 'site'} onChange={(e) => saveScope(e.target.checked)} />
                <Label labelFor="scope">{scope === 'site' ? 'Every project the viewer can see' : 'Only the same project'}</Label>
              </Inline>
              <Text size="small" color="color.text.subtle">This is your own setting: it changes only what your panel searches, not anyone else's. Matches you hide are hidden for you only. People only ever see work they already have permission to see, because Second Look reads Jira as the person looking.</Text>
              {error ? <ErrorNote error={error} /> : null}
            </Stack>
          </SetupSection>
          <SetupSection title="What counts as turned down" glyph="settings" badge="Jira admins" admin hint="Built-in resolutions and labels, plus any your Jira admin adds.">
            <ErrorBoundary name="Turned-down rules"><TeamRules /></ErrorBoundary>
          </SetupSection>
          <SetupSection title="Use from other AI tools (MCP)" name="MCP setup" glyph="link" hint="Three read-only tools on Atlassian's MCP server.">
            <ErrorBoundary name="MCP"><McpSetup /></ErrorBoundary>
          </SetupSection>
          <SetupSection title="Health check" glyph="check-circle" hint="Runs every feature on your data and gives a report you can copy.">
            <ErrorBoundary name="Health check"><HealthCheck projects={projects} /></ErrorBoundary>
          </SetupSection>
        </Stack>
      </Stack>
    </Box>
  );
};

const App = () => {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTabRaw] = useState(0);
  // (v34) Every tab change counts as a visit, so Recommendations and Activity read the log again when opened.
  const [visit, setVisit] = useState(0);
  const setTab = (t) => { setTabRaw(t); setVisit((v) => v + 1); };
  const [focus, setFocus] = useState(null);
  const onLoaded = (p) => { if (p && p.value) { setFocus({ ...p, n: Date.now() }); setTab(0); } };
  useEffect(() => {
    call('projects')
      .then((p) => {
        const list = asList(p, 'values');
        if (!Array.isArray(p) && !(p && Array.isArray(p.values))) setError(new Error(`Your project list came back in an unexpected form (${shapeOf(p)}). Reload the page; if it stays, send me a screenshot.`));
        setProjects(list);
      })
      .catch((e) => { setError(e); setProjects([]); });
  }, []);
  if (!projects) {
    return <Inline space="space.100" alignBlock="center"><Spinner label="Loading" /><Text>Loading Second Look…</Text></Inline>;
  }
  return (
    <Stack space="space.200">
      <Hero />
      {error ? <ErrorNote error={error} title="Second Look couldn't read your project list" /> : null}
      <Tabs id="second-look-tabs" selected={tab} onChange={setTab}>
        <TabList>
          <Tab>Ideas to reopen</Tab>
          <Tab>Recommendations</Tab>
          <Tab>Check an idea</Tab>
          <Tab>Activity</Tab>
          <Tab>Setup</Tab>
        </TabList>
        <TabPanel><Stage><ErrorBoundary name="Second Look"><SecondLook projects={projects} focus={focus} /></ErrorBoundary></Stage></TabPanel>
        <TabPanel><Stage><ErrorBoundary name="Recommendations"><Recommendations projects={projects} focus={focus} visit={tab === 1 ? visit : 0} /></ErrorBoundary></Stage></TabPanel>
        <TabPanel><Stage><ErrorBoundary name="Check an idea"><CheckIdea projects={projects} /></ErrorBoundary></Stage></TabPanel>
        <TabPanel><Stage><ErrorBoundary name="Activity"><Activity onGo={setTab} visit={tab === 3 ? visit : 0} /></ErrorBoundary></Stage></TabPanel>
        <TabPanel><Stage><ErrorBoundary name="Setup"><Setup projects={projects} onLoaded={onLoaded} /></ErrorBoundary></Stage></TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(<ErrorBoundary><App /></ErrorBoundary>);
