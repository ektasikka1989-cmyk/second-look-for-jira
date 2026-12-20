# About Second Look for Jira

## Inspiration

Every Jira backlog has a pile of ideas closed as Won't Do, and most were turned down for a good reason: "blocked until we move to the new identity provider", "not until the API gateway ships", "wait for the new budget in Q2". Months later the blocker is finished, often in another project, and nobody connects the two. The idea stays closed. Finding it again means opening every closed idea, reading every comment and checking every blocker by hand, so nobody does it.

Teams have good systems for active work, but almost none for revisiting past decisions when the circumstances behind them change.

**What if Jira could tell you which of your old "no"s deserve a second look?**

## What it does

Second Look reads the ideas your team closed without doing, finds the reason someone wrote, and checks that reason against what has happened in Jira since. Each idea gets one of four states from fixed rules, never a score:

- **Blocker may be gone:** the reason names a blocker, and Jira shows it was finished after the "no". The finished item is linked as proof.
- **Worth checking:** something changed, such as a date in the reason passing, but Jira does not prove the blocker is gone.
- **Still applies:** nothing shows the blocker changed. A cancelled blocker never counts as done.
- **No reason written:** there is nothing to re-check, so Second Look says so instead of guessing.

Every card is a receipt: the original decision quoted from Jira, what happened afterwards, a dated decision timeline, and the numbered rule steps behind the state.

From a card, a person can prepare a reconsideration note to the people who wrote the reason, or a linked follow-up task. They see the exact text, where it goes and who will see it, and nothing is written until they confirm. Second Look refuses to write for ideas that still apply or have no reason.

It shows up in four places:

- **Ideas to reopen:** the queue, counts by state, search, filters and charts.
- **Recommendations:** this week's plan, ranked, with "why this rank" for each idea.
- **Check an idea:** type a new idea and see whether something like it was turned down before, and why.
- **Work item panel:** the same receipt inside any Jira work item.

**Second Look Investigator (Rovo agent).** Ask "What should we reopen this week?" and it lists the candidates with their proof. It can explain any decision and draft a note, but every write goes through a separate approval on Rovo's confirm card. A reusable weekly-reopen-review skill packages the routine.

**Atlassian MCP.** Three read-only tools (find similar past decisions, get a decision receipt, list ideas to revisit) are exposed through Atlassian's MCP server, so other AI clients get the same answers, with the asking person's own Jira permissions.

## How we built it

- **Forge + UI Kit:** a Jira global page, a work item panel, seven Rovo actions, a Rovo agent, a Rovo skill and a `rovo:mcp` module.
- **Four permissions only:** read and write Jira work, read Jira users, and app storage. Every Jira call runs as the person using the app. No scheduled jobs, no outside APIs and no AI model inside the app: verdicts come from fixed rules, and Rovo only explains and drafts.
- **Server-enforced approvals:** each write is a one-time proposal tied to one person, one item and the exact text, expiring after 15 minutes, with the evidence re-checked before writing.
- **Safe retries:** each change carries an operation id stored on the Jira comment or task, so a retry never posts twice.
- **Setup tab:** a live health check (34 checks), data readiness counts, and a one-click sample loader that asks for confirmation first.
- **Testing:** about 1,170 automated checks run on every build.

Our guiding principle: **Rules classify. Rovo investigates. Humans approve.**

## Challenges we ran into

- **What counts as the decision date.** Comments carry their own dates, but the real "no" is Jira's resolution date. Getting this wrong made blockers look finished *before* the decision.
- **Reasons buried in long threads.** The reason is often one sentence deep in a comment thread, mixed with later replies that quote or contradict it.
- **Trust in a "maybe".** A score felt like a black box, so we replaced it with four named states and the rule steps behind each one.
- **Writes from an AI agent.** Rovo can draft, but we had to make sure it could never write on its own, so approval is checked on the server, not just in the chat.
- **Race conditions.** A slow scan finishing after a newer one could show one project's ideas under another project's name. We reproduced it in a test and fixed it.

## Accomplishments that we're proud of

- On a project that Second Look's sample loader did not create, 4 of its 13 turned-down ideas came back as **Blocker may be gone**. One, "Single sign-on for contractor accounts", was turned down on 5 Feb 2025; the migration it waited on was finished on 21 Oct 2025, eight months later, and the idea had stayed closed. Second Look found the link and the proof in one screen. *(Test-site figures, not a customer result.)*
- **Tested on public data:** we replayed real turned-down Apache Spark and Solr issues, copied word for word from Apache's public Jira, into a test project. Second Look flagged SPARK-28453 "Support recursive view syntax", closed as Won't Fix in 2019, as **Blocker may be gone**: the work it was blocked by, SPARK-24497 "ANSI SQL: Recursive query", has since been finished. *(Test-project dates are replay dates; the order matches Apache's history.)*
- **Measured accuracy** on the sample sets: 10 of 10 unblocked ideas found, 0 of 10 still-blocked ideas wrongly flagged, 19 of 19 classifier traps passed. On held-out sets written after the rules: 19 of 20 related decisions found, and 9 of 11 unrelated ideas correctly given no match.
- **34 of 34** health checks passing on the live site.
- Forge reported this version as eligible for the **Runs on Atlassian** program.

## What we learned

People trust a "maybe" more when it comes with its receipt. Writing down what the app *cannot* tell turned out to matter as much as what it can. We also learned that the safest AI feature is one where the agent explains and drafts, and a person approves every change.

## What's next for Second Look for Jira

- A pilot on a real team's backlog.
- Confluence decision pages as a source of reasons.
- Linking ideas to team goals.
- Scans beyond 200 turned-down items per run, and duplicate matching across projects.
- Personal data reporting through Atlassian's API, then a Marketplace listing.

Yesterday's constraints shouldn't permanently define tomorrow's roadmap. Good ideas deserve a second look.
