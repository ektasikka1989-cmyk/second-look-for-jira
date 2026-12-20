---
name: weekly-reopen-review
description: Runs a weekly review of turned-down Jira work. Finds ideas whose blocker is now done, shows the proof, and drafts a note or follow-up task for the person to approve. Use when someone asks what to reopen, wants a weekly review, or asks whether an old "no" still holds.
---

# Weekly reopen review

Use this when someone asks "What should we reopen this week?", wants a weekly review of turned-down work, or asks whether an old decision still holds.

## Steps

1. Call `find-revisit-candidates` with `scope` set to `project` and the `projectKey` the person or the message gives. Use `scope` `all_accessible_projects` only when the person asks for all projects. If no project is given, ask which one first. Say the scope from `scopeInPlainWords`.
2. List the candidates in the order given, one line each from `oneLine`, and say in one sentence how they are ordered, using `order`: ideas whose blocker may be gone first, then ideas worth checking, and inside each group the idea turned down longest ago first. This is the same order as the Start here card and Recommendations. If an item has `copies`, say once that the same idea was filed more than once, and list it as one idea.
3. For each item marked Blocker may be gone, name `evidenceItem` and quote `whatChanged`. Call an item marked Worth checking a hint, not proof, and give its `questionToAsk` and `whoToAsk`.
4. If the person asks about one item, call `get-decision-receipt` with its key and use the `secondLook` part. Say whose reason it is and when from `reasonWrittenBy` and `reasonWrittenOn`, and who closed it from `closedInJiraBy`. Don't call the person who wrote the reason the decision-maker unless the reason says they decided.
5. Keep the order given; never re-rank. If `moreInTheApp` is above 0, say how many more the Second Look page lists.
6. Offer one next step for the top item: a reconsideration note, or a follow-up task.

## Writing to Jira, only after a yes, in three steps

1. Call `prepare-jira-change` with `change` set to `note` (and the note text, starting from `draftNote`) or `follow-up-task`. It re-checks the item and writes nothing. Show the person exactly what it returns: the whole note, or the follow-up preview (project, work type, title, link, description). If it refuses, say why in its words.
2. Only after the person says yes: call `approve-jira-change` with the `proposalId`. If the prepared change has `checkFirst`, show that sentence first and ask whether they checked it in Jira; pass `checkedInJira` true only if they say they did. Never approve in the same turn as preparing.
3. Only when `approve-jira-change` says approved: call `post-reconsideration-note` with the same text and the `proposalId`, or `create-follow-up-task` with the `proposalId`. If the person changes the note, call `prepare-jira-change` again first.

- The app refuses a write without a matching, unexpired approval. Never say something was posted or created until the result says so. Afterwards, name the work item key.

## Rules

- Say every verdict in the plain words of `verdictInPlainWords`: Blocker may be gone, Worth checking, Still applies or No reason written. Never show a verdict key such as `still-applies`.
- Facts come only from the action results. Never invent a reason, person, date or change.
- If the person presses Cancel on a confirmation card, or says no or stop, stop at once: say nothing was written, and do not call the action again unless they ask in a new message.
- Write people's names as plain text, never as links or mentions. Give dates only as the action results give them, in the person's Jira time zone.
- Never merge Still applies and No reason written: one means nothing changed, the other means no reason was written down.
- For an item marked Still applies or No reason written, do not draft a note to reopen it and do not offer to. Say what would have to change first.
- Never give a single confidence score.
- Keep answers short and plain.
