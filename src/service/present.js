'use strict';
/**
 * What every Second Look tool returns, over MCP and in Rovo: a short answer a person can read as it is,
 * then the same fields as before in one compact JSON block for AI tools. The Forge platform passes the
 * returned text through, so the readable part comes first.
 *
 * One layout for every answer, in plain markdown that also reads cleanly as plain text:
 *   **KEY · Summary**            (bold title)
 *   Verdict: **Plain words**. One line on what it means.
 *   **Section**                  (bold headings, short bullets)
 *   _Dates are in your Jira time zone, X._   (one italic footnote)
 *   Details for AI tools ...     (always last)
 * No em-dashes, no raw keys such as still-applies, no ISO dates in the readable part.
 */
const MARK = 'Details for AI tools (JSON, the same fields as before):';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-01-20" -> "20 Jan 2026"; anything else as it is. */
const day = (d) => {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : (d || null);
};
/** One line of text: no em-dash, no runs of spaces, ISO days as "20 Jan 2026", no stray markdown stars. */
const flat = (s) => String(s == null ? '' : s)
  .replace(/\u2014/g, ', ')
  .replace(/\b(\d{4})-(\d{2})-(\d{2})(?:T[\d:.]+Z?)?\b/g, (x) => day(x))
  .replace(/\*\*/g, '')
  .replace(/\s+/g, ' ')
  .trim();
const quoted = (s) => `"${flat(s).replace(/^"|"$/g, '')}"`;
const sentence = (s) => { const t = flat(s); return t && !/[.!?"]$/.test(t) ? `${t}.` : t; };
const cap = (s) => flat(s).replace(/^./, (c) => c.toUpperCase());
const byWhen = (who, on) => [flat(who), day(on)].filter(Boolean).join(', ');
const title = (key, summary) => `**${[key, flat(summary)].filter(Boolean).join(' · ')}**`;
const footer = (tz) => (tz ? `_Dates are in your Jira time zone, ${flat(tz)}._` : null);
/** Of "context. Question?" keep the question, so a list doesn't say the context twice. */
const question = (q) => { const t = flat(q); const m = t.match(/([^.?!]*\?)\s*$/); return m ? m[1].trim() : sentence(t); };

/** What each verdict means, in one line. One meaning per verdict, everywhere. */
const MEANING = {
  'blocker-may-be-gone': 'What blocked it is now done.',
  'worth-checking': 'Something changed since, so the reason needs a quick check.',
  'still-applies': 'The reason still holds, as far as Jira shows.',
  inconclusive: 'Nobody wrote down why it was turned down.',
};
/** The verdict first, then what it rests on: the change Second Look found, or what the verdict means. */
const verdictLine = (sl) => `Verdict: **${flat(sl.verdictInPlainWords)}**. ${sentence(sl.whatChanged) || MEANING[sl.verdict] || ''}`.trim();
/** "The reason mentions ..." reads better lower-cased after a colon. */
const afterColon = (s) => sentence(s).replace(/^(The|This|It|Nothing|Nobody) /, (w) => w.toLowerCase());

function errorText(d, head = 'Second Look could not answer') {
  const msg = sentence(flat(d && d.error) || 'Something went wrong.').replace(/: (The|This|It|Nothing|Nobody) /, (x, w) => `: ${w.toLowerCase()} `);
  return [`**${head}**`, '', msg].join('\n');
}
/** The first name in "Maya Chen, Head of Product". */
const person = (s) => (flat(s).split(',')[0] || '').trim() || null;

/** Join blocks with one blank line between them; a block is an array of lines. */
const blocks = (...bs) => bs.filter((b) => b && b.length).map((b) => b.join('\n')).join('\n\n');
const section = (head, lines) => (lines && lines.length ? [`**${head}**`, ...lines] : null);

function receiptText(d) {
  if (!d || d.error) return errorText(d);
  const sl = d.secondLook;
  const head = [title(d.issue, d.summary)];
  if (!d.isClosedNotDone) {
    return blocks(head, ['Verdict: **Not turned down**. This work item is not closed as turned down, so there is no old reason to re-check.']);
  }
  const verdict = sl ? [verdictLine(sl)] : ['Verdict: **Not checked**. Second Look could not read this work item\'s history.'];

  const why = [];
  if (d.reasonQuote) {
    why.push(`- ${quoted(d.reasonQuote)}`);
    const who = byWhen(d.reasonWrittenBy, d.reasonWrittenOn);
    if (who && d.reasonWhoAndWhenFrom === 'stated in the comment text') {
      why.push(`- The comment names ${[flat(d.reasonWrittenBy), d.reasonWrittenOn ? `and the date ${day(d.reasonWrittenOn)}` : null].filter(Boolean).join(' ')} in its own text.`);
      if (d.reasonCommentPostedInJiraBy || d.reasonCommentPostedInJiraOn) why.push(`- Jira's record: posted${d.reasonCommentPostedInJiraBy ? ` by ${flat(d.reasonCommentPostedInJiraBy)}` : ''}${d.reasonCommentPostedInJiraOn ? ` on ${day(d.reasonCommentPostedInJiraOn)}` : ''}.`);
    } else if (who) why.push(`- Written by ${[flat(d.reasonWrittenBy), d.reasonWrittenOn ? `on ${day(d.reasonWrittenOn)}` : null].filter(Boolean).join(', ')}.`);
  } else {
    why.push('- No reason was written down.');
  }

  const closed = [d.howItWasClosed ? cap(d.howItWasClosed) : 'Closed', d.closedInJiraBy ? `by ${flat(d.closedInJiraBy)}` : null, d.closedInJiraOn ? `on ${day(d.closedInJiraOn)}` : null].filter(Boolean).join(' ');

  // Only the steps that found something: "no condition was written" says nothing a reader can use.
  const steps = ((d.recheck && d.recheck.howChecked) || []).filter((s) => !/^No condition for a second look/i.test(flat(s))).map((s) => `- ${sentence(s)}`);

  const next = [];
  let draft = null;
  const v = sl && sl.verdict;
  if (v === 'blocker-may-be-gone') {
    next.push(`- Post the draft note below on ${d.issue} to ask whether to reopen it. Nothing has been posted yet.`);
    if (sl.draftNote) draft = ['**Draft note (not posted)**', ...String(sl.draftNote).split('\n').filter((l) => l.trim()).map((l) => `> ${flat(l)}`)];
  } else if (v === 'worth-checking') {
    next.push(`- Ask ${flat(sl.whoToAsk) || 'the person who wrote the reason'}: ${question(sl.questionToAsk || 'Does the original reason still hold?')}`);
  } else if (v === 'still-applies') {
    next.push('- Nothing to do now. Second Look will show it again when the reason changes.');
  } else if (v === 'inconclusive') {
    next.push(`- Ask ${person(d.reasonWrittenBy) || flat(d.closedInJiraBy) || 'whoever closed it'} why it was turned down, and add the reason to ${d.issue}.`);
  }

  return blocks(
    head, verdict,
    section('Why it was turned down', why),
    section('How it was closed', [`- ${sentence(closed)}`]),
    section('How Second Look checked', steps),
    section('Decision timeline', ((sl && sl.timeline) || []).map((l) => `- ${day(l.slice(0, 10)) || l.slice(0, 10)}: ${flat(l.slice(12))}`)),
    section('Next step', next),
    draft,
    [footer(d.timeZone)].filter(Boolean),
  );
}

/** One numbered idea: a bold title line, then short bullets under it, indented so markdown nests them. */
function ideaLines(n, x, { ask = true, match = null, showVerdict = true } = {}) {
  const lead = `${n}. `;
  const pad = ' '.repeat(lead.length);
  const sl = x.secondLook || x;
  const verdict = flat(sl.verdictInPlainWords) || 'Not checked';
  const tags = [showVerdict ? verdict : null, match].filter(Boolean).join(' · ');
  const out = [`${lead}**${[x.issue, flat(x.summary)].filter(Boolean).join(' · ')}**${tags ? `: ${tags}` : ''}`];
  const reason = x.reasonQuote !== undefined ? x.reasonQuote : sl.originalReason;
  if (match !== null) {
    out.push(`${pad}- Turned down: ${reason ? `${quoted(reason)}${byWhen(x.reasonWrittenBy, x.reasonWrittenOn) ? ` (${byWhen(x.reasonWrittenBy, x.reasonWrittenOn)})` : ''}` : 'no reason was written down.'}`);
  }
  if (sl.verdict === 'blocker-may-be-gone' && sl.evidenceItem && /was blocking this, and it is now done/.test(sl.whatChanged || '')) out.push(`${pad}- Blocker now done: ${flat(sl.evidenceItem)}`);
  else if (sl.whatChanged && (sl.verdict === 'blocker-may-be-gone' || sl.verdict === 'worth-checking')) out.push(`${pad}- What changed: ${afterColon(sl.whatChanged)}`);
  if (sl.evidenceQuality && (sl.verdict === 'blocker-may-be-gone' || sl.verdict === 'worth-checking')) out.push(`${pad}- Evidence: ${flat(sl.evidenceQuality)}${sl.evidenceComment ? ` (${flat(sl.evidenceComment)})` : ''}`);
  if (ask && sl.verdict === 'worth-checking' && sl.questionToAsk) out.push(`${pad}- Ask ${flat(sl.whoToAsk) || 'the person who wrote the reason'}: ${question(sl.questionToAsk)}`);
  const copies = x.copies || sl.copies || [];
  if (copies.length) out.push(`${pad}- Also filed as ${copies.join(', ')}.`);
  const dups = sl.possibleDuplicates || [];
  if (dups.length) out.push(`${pad}- May be the same idea as ${dups.join(', ')}: check before reopening both.`);
  return out;
}

function revisitText(d) {
  if (!d || d.error) return errorText(d);
  const c = d.candidates || [];
  const n = d.countsInPlainWords || {};
  const ready = n['Blocker may be gone'] || 0;
  const check = n['Worth checking'] || 0;
  const where = d.projectKey ? ` in ${d.projectKey}` : ' across all projects you can see';
  const head = [`**Ideas worth a second look${where}**`];
  const sc = d.scan || {};
  const scanBits = [
    sc.notChecked ? `${sc.notChecked} more turned-down item${sc.notChecked === 1 ? '' : 's'} not checked (scan limit)` : null,
    sc.historyPartial ? `${sc.historyPartial} checked without full change history` : null,
    sc.commentsPartial ? `${sc.commentsPartial} with comments that could not all be read` : null,
  ].filter(Boolean);
  const scanLine = [`_${d.checkedLive ? 'Checked live in Jira just now. ' : ''}Scope: ${d.scopeInPlainWords || (d.projectKey ? `project ${d.projectKey} only` : 'all projects you can see')}.${scanBits.length ? ` ${cap(scanBits.join('; '))}.` : ''}_`];
  const left = [n['Still applies'] ? `${n['Still applies']} that still apply` : null, n['No reason written'] ? `${n['No reason written']} with no reason written` : null].filter(Boolean);
  const read = d.closedItemsRead || 0;
  const summary = [`${ready} ready to reopen and ${check} worth checking, from ${read} closed work item${read === 1 ? '' : 's'}.${left.length ? ` Left out: ${left.join(' and ')}.` : ''}`];
  if (!c.length) {
    if (!read) return blocks(head, ['No work items here are closed as turned down yet, so there is nothing to look at again.']);
    return blocks(head, summary, ['No turned-down idea has a finished blocker or a change worth checking yet. Second Look will list one as soon as its blocker is done.']);
  }
  let i = 0;
  const groups = [];
  const gone = c.filter((x) => x.verdict === 'blocker-may-be-gone');
  const worth = c.filter((x) => x.verdict === 'worth-checking');
  if (gone.length) groups.push(['**Ready to reopen: the blocker may be gone**', ...gone.flatMap((x) => ideaLines(++i, x, { showVerdict: false }))]);
  if (worth.length) groups.push(['**Worth checking: something changed**', ...worth.flatMap((x) => ideaLines(++i, x, { showVerdict: false }))]);
  const more = d.distinctIdeasToRevisit > c.length
    ? [`Showing the first ${c.length} of ${d.distinctIdeasToRevisit}. The Second Look page in Jira lists all of them.`]
    : null;
  return blocks(head, summary, ...groups, more, scanLine,
    [`_Order: ready to reopen first, then worth checking. Inside each group, the idea turned down longest ago comes first.${d.timeZone ? ` Dates are in your Jira time zone, ${flat(d.timeZone)}.` : ''}_`]);
}

function findText(d, idea) {
  if (!d || d.error) return errorText(d);
  const m = d.matches || [];
  const read = d.scannedClosedNotDone || 0;
  const head = [`**Past turned-down ideas like ${quoted(idea)}**`];
  if (!m.length) {
    return blocks(head, [read
      ? `None found, from ${read} turned-down work item${read === 1 ? '' : 's'}. This looks like a new idea here.`
      : 'No work items here are closed as turned down yet, so there is nothing to compare with.']);
  }
  const summary = [`${m.length} found, from ${read} turned-down work item${read === 1 ? '' : 's'} in ${d.scopeInPlainWords || 'all projects you can see'}. Closest match first.`];
  const list = m.flatMap((x, i) => ideaLines(i + 1, x, { match: x.match ? cap(String(x.match).toLowerCase()) : '' }));
  return blocks(head, summary, list, [footer(d.timeZone)].filter(Boolean));
}

function postNoteText(d) {
  if (!d || d.error) return errorText(d, 'No note posted');
  if (d.alreadyPosted) return blocks([`**Already posted on ${d.issue}**`], [`- This approved note was posted on ${d.issue} before, so it was not posted again.`]);
  return blocks([`**Note posted on ${d.issue}**`], [`- The reconsideration note is now a comment on ${d.issue}, posted as you.`, '- Second Look changed nothing else on the work item.']);
}

/** Step 2 of a write: the person's approval was recorded; nothing is written yet. */
function approveText(d) {
  if (!d || d.error) return errorText(d, 'Not approved');
  if (d.alreadyDone) return blocks([`**Already done on ${d.issue}**`], ['- This change was already made, so nothing more will be written.']);
  const what = d.kind === 'note' ? 'post the note' : 'create the follow-up task';
  return blocks([`**Approved for ${d.issue}**`], [
    `- Your approval is recorded for this exact ${d.kind === 'note' ? 'note' : 'task'}${d.checkedInJira ? ', and that you checked it in Jira' : ''}.`,
    `- Nothing is written yet. Next, Second Look will ${what}.`,
  ]);
}

/** Step 1 of a write: exactly what would be written, and that nothing has been written yet. */
function prepareText(d) {
  if (!d || d.error) return errorText(d, 'Nothing prepared');
  if (d.kind === 'note') {
    return blocks([`**Ready to post on ${d.issue}, after your yes**`],
      [`Verdict: **${d.verdictInPlainWords}**.${d.asQuestion ? ' This note asks a question; it does not say the blocker is gone.' : ''}`],
      ...(d.checkFirst ? [[`**Check first:** ${d.checkFirst} Approve only after you've looked in Jira.`]] : []),
      ['Note (not posted yet):', '', ...String(d.text || '').split('\n').map((l) => (l ? `> ${l}` : '>'))],
      ['_Nothing is posted until you say yes and approve it. The approval is for this exact text and lasts 15 minutes._']);
  }
  const p = d.preview || {};
  return blocks([`**Ready to create a follow-up task for ${d.issue}, after your yes**`],
    [`Verdict: **${d.verdictInPlainWords}**.`],
    ...(d.checkFirst ? [[`**Check first:** ${d.checkFirst} Approve only after you've looked in Jira.`]] : []),
    [`- Project: ${p.project}`, `- Work type: ${p.issueType}`, `- Title: ${flat(p.title)}`, `- Linked to: ${p.linkTo} (relates to)`, ...(p.existing ? [`- A follow-up task already exists: ${p.existing}. Confirming returns it instead of creating another.`] : [])],
    ['Description:', ...(p.description || []).map((l) => `- ${flat(l)}`)],
    ['_Nothing is created until you say yes. The approval lasts 15 minutes._']);
}

function followUpText(d) {
  if (!d || d.error) return errorText(d, 'No follow-up task created');
  if (d.created && d.linked === false) {
    return blocks([`**Follow-up task created: ${title(d.key, d.summary).slice(2, -2)}**`], [`- ${flat(d.note)}`]);
  }
  if (d.created) {
    return blocks([`**Follow-up task created: ${title(d.key, d.summary).slice(2, -2)}**`], [
      `- Linked to ${d.linkedTo}, the idea that was turned down.`,
      '- Its description has the original reason and what changed.',
    ]);
  }
  if (d.linked === false) return blocks([`**Follow-up task ${d.key}: link missing**`], [`- ${flat(d.note || `${d.key} exists but is not linked yet.`)}`]);
  return blocks([`**A follow-up task already exists: ${d.key}**`], [`- ${d.key} is linked to ${d.linkedTo || 'the old item'}. Second Look did not create another one.`]);
}

/** The readable answer, then the fields, kept compact and always last. */
const reply = (text, data) => `${text}\n\n---\n${MARK}\n\`\`\`json\n${JSON.stringify(data)}\n\`\`\``;

/** The fields back out of a reply (for the Health check and tests). */
function fieldsOf(r) {
  if (r && typeof r === 'object') return r;
  const s = String(r || '');
  const at = s.indexOf(MARK);
  if (at < 0) return null;
  const m = s.slice(at).match(/```json\n([\s\S]*)\n```\s*$/);
  return m ? JSON.parse(m[1]) : null;
}
const readableOf = (r) => { const s = String(r || ''); const at = s.indexOf(MARK); return (at < 0 ? s : s.slice(0, at)).replace(/\n---\s*$/, '').trim(); };

module.exports = {
  prepareText, approveText, receiptText, revisitText, findText, postNoteText, followUpText, reply, fieldsOf, readableOf, MARK, day, MEANING };
