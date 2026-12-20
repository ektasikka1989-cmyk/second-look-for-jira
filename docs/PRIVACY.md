# Second Look for Jira: Privacy policy

Last updated: 19 December 2026

## Who we are
Second Look for Jira ("Second Look") is a free Atlassian Forge app made by Ekta. Contact: ektasikka1989@gmail.com.

## How the app reads your data
Second Look runs inside your Atlassian site on Atlassian Forge. It reads Jira as the person using it, so it never sees or changes work that person can't already open in Jira.

## What it changes in Jira
Only what a person presses or approves: a comment on a work item, a new follow-up task, or a link between two items. Each is made as that person. Notes and follow-up tasks are prepared first, then approved by that same person in a separate step, and only then made. On the page the approval is pressing Post or Create after seeing the exact change. With the Rovo agent it is a separate approve step that Rovo runs only after the person presses its confirm card. Two other writes have their own confirm step: the side panel's Link button shows "FROM relates to TO" with both keys and links only after Confirm link, and the sample-data loader adds sample work items only after the person confirms the project on the page. Nothing runs on a schedule and nothing is written in the background.

## What it stores
All of it is kept in Atlassian's own Forge app storage for your site:
- A 30-minute copy of each person's own results (work item keys, titles and the quoted reason), kept under that person's Atlassian account ID and shown only to them. Pressing Refresh clears it.
- A shared team audit trail (the Activity tab) of the last 100 notes, tasks and links the app made: work item keys, the Atlassian account ID of who did it, the time, and whether it came from a button or the AI.
- Outcomes people mark (Reopened, Turned down again, Later) for up to 300 work items.
- A short approval record for each note or follow-up task a person prepares: the work item key, the exact note text or task title, the Atlassian account ID of who prepared and approved it, when it was prepared and approved, whether the person said they checked it in Jira, and when it was used and the Jira comment or task it made. It can be used once, within 15 minutes, and Forge storage deletes it after 7 days.
- For each note posted, a small marker so a retry never posts it twice: an operation code (made from a one-way hash, not readable as a name) and the Jira comment id, kept for 7 days. The same code is saved on the Jira comment itself as a hidden comment property.
- For each follow-up task created, a hidden issue property on that task naming the old item and a random operation code, so an interrupted try can recognise the task it made and never adopts someone else's. A short-lived lock with the task title and that code is kept in app storage while the task is being created.
- While a Relates link is being made, a short lock naming the two work item keys, the time and a random code for the request holding it, so two requests can't make the same link twice. The lock is released when the link is done, and Forge storage deletes these records after 1 day.
- While sample data is loading, a small marker for each change it is about to make in Jira (the sample item, the step and the time), so a second window never repeats it. Forge storage deletes these markers after 1 day.
- Each person's own settings, kept under their Atlassian account ID: which matches they hid on a work item, and whether the side panel searches this space or the whole site. One person's settings never change what anyone else sees.
- If someone loads the sample data: a one-time confirmation record made when they confirm the project (their Atlassian account ID, the space key, which sample set, the counts of work items the app saw, and when it expires: 10 minutes, deleted after 1 day), a record for that space of the load's progress (a random run code, the account ID of who started it, and how far it got, in small numbered progress records), a record for each sample work item (its key and a one-way operation code), and a short marker for each batch. The sample work items, comments and links are made in Jira as that person, each labelled second-look-demo and carrying a hidden property, so they are easy to find and delete. Batch markers are deleted after 1 day.
- The turned-down rules a Jira admin sets on the Setup tab: resolution names and labels, and when they were last saved. No account ID is stored with them.

The Atlassian account ID counts as personal data. Second Look stores no email addresses, names or passwords, and keeps no copy of work item descriptions. The activity list and outcomes are shared by everyone on the site who uses Second Look, as a team audit trail of what it wrote and what it led to, so people using the app can see who made each note or task through it. Each person only sees entries for work items they can open in Jira. Second Look does not yet report stored account IDs through Atlassian's personal data reporting API.

## What it shares
Second Look sends nothing outside Atlassian. It uses no outside AI service and no outside API. It does not sell or share data with anyone.

## How long it keeps data
The results copy lasts 30 minutes. Approval records and retry markers are deleted after 7 days. Locks, sample-data confirmations and sample-data batch markers are deleted after 1 day. The activity list keeps the last 100 entries. Outcomes keep up to 300 work items. Personal settings, team rules and sample-data progress records stay until someone changes them or the app is uninstalled. Anything Second Look made in Jira (comments, tasks, links, sample work items) belongs to your Jira site and stays there until someone deletes it in Jira, even after the app is uninstalled. Uninstalling the app removes all of its app storage, as Forge does for every app.

## Your rights
To ask what Second Look holds about you, or to have it removed, write to ektasikka1989@gmail.com. A site admin can also remove everything by uninstalling the app.

## Changes
If this policy changes, the new version will be posted at this address with a new date.
