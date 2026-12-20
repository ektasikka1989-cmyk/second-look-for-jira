# Second Look for Jira

[![Tests](https://github.com/ektasikka1989-cmyk/second-look-for-jira/actions/workflows/test.yml/badge.svg)](https://github.com/ektasikka1989-cmyk/second-look-for-jira/actions/workflows/test.yml)
![Atlassian Forge](https://img.shields.io/badge/Atlassian-Forge-0052CC)
![Rovo agent](https://img.shields.io/badge/Rovo-agent%20%2B%20skill%20%2B%207%20actions-6554C0)
![Atlassian MCP](https://img.shields.io/badge/Atlassian%20MCP-3%20tools-1F845A)
[![License: MIT](https://img.shields.io/badge/License-MIT-lightgrey)](LICENSE)

**Teams say no to good ideas for good reasons. Second Look tells you when the reason is gone.**

**[▶ Watch the 4:30 demo video](https://youtu.be/dwMgDH7H5Ps)**

Second Look is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app for Jira Cloud, built for Codegeist 2026. It reads the ideas your team closed without doing (Won't Do, Declined, Cancelled, Rejected), finds the reason someone wrote down, and checks that reason against what has happened in Jira since. When the blocker behind an old "no" has been finished, Second Look shows you the idea, the original reason and the finished work as proof.

**Rules classify. Rovo investigates. Humans approve.**

![Ideas to reopen](docs/images/ideas-to-reopen.jpg)

**Judges:** [demo video](https://youtu.be/dwMgDH7H5Ps) · [real-world test](#the-real-world-test) · [install link](https://developer.atlassian.com/console/install/3a4c46bc-382e-4283-bae3-59522d6749f2?signature=AYABePQEYuKeG50e3sRkzfF5l7kAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBwBpMqjdQTprSv9czNf7RmgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDMYHcQq6IgJGd3x4qAIBEIA7An5hhNsV0Vml1kQJ09g1Boyn96K9FUNGLUrXcKkvyPHE1MsEa2AkIP5feovwa3kqHI0ovuIpqmKS1AQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEz2tgnViaNQ9p77KBk%2BsBNAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDe90hy48Wa5dvYqtAgEQgDsp5nooMJBu8zPRUXi09swL7jBvZdEhR%2Bz0iSOKEmSjsM9bPRJ3vkMv1kmslP%2BT%2BvAEW%2FrICsBKB7TASAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAQxnCkdwfR8EwTdGPy62vyYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzGE3YxQqznv%2BjTdl8CARCAO4Df3RChdg8KEIsR4aOKmlXAE5DQa44%2FTI1inXgiw4fnFe52lXUvVuzIqoHYXdNMr3g60Yk3Y9Qidv9NAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFR6c26tIjXS0sj6Wo51E7D%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJgVd8eXV4EmAGHhSHWHwqaRYWHO%2FafJD956M%2FFvDFJczBV2Cp4IhBF%2F4UbZVA6eJsPLJ88NbTJ9KuNnMq9h173ZPw%3D&product=jira) · [try it in 5 minutes](#install-it-judges) · [how the Rovo agent writes safely](#second-look-investigator-rovo-agent) · [MCP tools](#atlassian-mcp) · [architecture](#architecture) · [tests](#run-the-tests)

## Why it matters

Every Jira backlog has a pile of ideas closed as Won't Do, and most were turned down for a good reason: "blocked until we move to the new identity provider", "not until the API gateway ships". Months later the blocker is finished, often in another project, and nobody connects the two.

On a test project that Second Look's own sample loader did not create, 4 of 13 turned-down ideas came back as **Blocker may be gone**. One, "Single sign-on for contractor accounts", was turned down on 5 Feb 2025 because the old identity provider could not issue tokens to external users. The migration it waited on was finished on 21 Oct 2025, and the idea had stayed closed for eight months. Second Look found the link and the proof on one screen.


## The real-world test

We also ran Second Look on real, public project history: turned-down issues from **Apache Spark** and **Apache Solr**, copied word for word from Apache's public Jira (issues.apache.org) into a test project, with their original links between issues.

- **SPARK-28453 "Support recursive view syntax"** was closed as Won't Fix in 2019. In Apache's Jira it is blocked by **SPARK-24497 "ANSI SQL: Recursive query"**.
- SPARK-24497 has since been finished, with the resolution Fixed.
- Second Look flagged SPARK-28453 as **Blocker may be gone**, quoted the original comment, and linked the finished blocker as proof. Other replayed ideas came back as Still applies or No reason written.

![Second Look's panel on the replayed SPARK-28453: Blocker may be gone, because SPARK-24497 is finished](docs/images/real-world-test-spark.jpg)

This is a test on public data, not a team using the app. In the test project, the dates are the dates the issues were copied in; the order of events matches Apache's own history.

## Built for each Codegeist prize

| Prize | What Second Look brings |
|---|---|
| **Codegeist 2026: Jira app on Forge** | A Jira global page and work item panel in UI Kit, four permissions, every call as the signed-in user, nothing sent outside Atlassian. Forge reported it as eligible for the Runs on Atlassian program. |
| **Best Agents** | The Second Look Investigator `rovo:agent`, seven `action` modules and a reusable `rovo:skill`. The agent investigates and drafts; every Jira write needs a server-checked approval. |
| **Best app with Atlassian MCP** | A `rovo:mcp` module that exposes three read-only tools, so any MCP client gets the same verdicts with the user's own Jira permissions. |

## The four states

Each turned-down idea gets one of four states from fixed rules, never a score:

| State | What it means |
|---|---|
| **Blocker may be gone** | The reason names a blocker, and Jira shows that blocker was finished after the "no". The finished item is linked as proof. |
| **Worth checking** | Something changed, such as a date in the reason passing, but Jira does not prove the blocker is gone. |
| **Still applies** | Nothing shows the blocker changed. A cancelled blocker never counts as done. |
| **No reason written** | There is nothing to re-check, so Second Look says so instead of guessing. |

Every card is a receipt: the original decision quoted from Jira, what happened afterwards, a dated decision timeline and the numbered rule steps behind the state.

![An evidence receipt: the original decision, the finished blocker, the rule steps and the decision timeline](docs/images/evidence-receipt.jpg)

## Where it shows up

- **Ideas to reopen** (Jira global page): the queue, counts by state, search, filters and charts.
- **Recommendations**: this week's plan, ranked, with "why this rank" for each idea.
- **Check an idea**: type a new idea and see whether something like it was turned down before, and why.
- **Activity**: what the app wrote to Jira, and the outcome people marked.
- **Setup**: health check, data readiness, the one-click sample loader, team rules for what counts as turned down, and MCP setup.
- **Work item panel**: the same receipt inside any Jira work item.

![This week's plan in Recommendations](docs/images/recommendations.jpg)

| Work item panel | Rovo agent |
|---|---|
| ![Work item panel](docs/images/work-item-panel.jpg) | ![Second Look Investigator in Rovo](docs/images/rovo-agent.jpg) |

### Second Look Investigator (Rovo agent)

Ask "What should we reopen this week?" and the agent lists the candidates in Second Look's order with the proof. It can explain any decision and draft a reconsideration note, but it cannot write on its own. Every write goes through three steps that the server checks:

1. `prepare-jira-change` re-checks the item and returns the exact note or task preview. It writes nothing.
2. `approve-jira-change` records the person's approval after Rovo's confirm card.
3. `post-reconsideration-note` or `create-follow-up-task` writes only with a matching approval: same person, same item, same text, within 15 minutes, used once.

A reusable `weekly-reopen-review` Rovo skill packages the routine.

### Atlassian MCP

Three read-only tools are exposed through the `rovo:mcp` module, so other AI clients connected to Atlassian's MCP server get the same answers, with the asking person's own Jira permissions:

- `find-prior-art`: find similar past decisions for a new idea ("prior art" for an idea, as in patents).
- `get-decision-receipt`: why one work item was turned down, and whether that reason still holds.
- `find-revisit-candidates`: ideas in a project that may be worth reopening.

## Architecture

```mermaid
flowchart LR
  J[(Jira: turned-down work,<br/>comments, links, history)] --> E[Rule engine<br/>src/engine]
  E --> S{Four states<br/>with evidence}
  S --> UI[Jira page + work item panel<br/>UI Kit]
  S --> A[Seven Rovo actions]
  A --> R[Second Look Investigator<br/>rovo:agent + rovo:skill]
  A --> M[rovo:mcp<br/>3 read-only tools]
  R -- prepare --> P[One-time proposal<br/>person, item, exact text, 15 min]
  P -- approve on confirm card --> W[Comment or follow-up task<br/>written as the user]
```

```
manifest.yml            Forge modules, functions and permissions
src/index.js            Resolver and the seven Rovo action handlers
src/engine/             Rules: reason extraction, evidence, classification, ranking, similarity, dates
src/service/            Jira access (as the user), writes with approvals, activity, health check, sample loader
src/frontend/           UI Kit screens: global page, work item panel, setup and health check
skills/                 The weekly-reopen-review Rovo skill
static/icons/           App icon
test/                   Unit, acceptance, held-out, end-to-end and UI tests against a fake Jira
tools/                  Loader for the public-data replay project (real Apache Jira decisions)
```

- **Forge with UI Kit:** `jira:globalPage`, `jira:issueContext`, seven `action` modules, a `rovo:agent`, a `rovo:skill` and a `rovo:mcp` module. Runtime `nodejs24.x`.
- **No AI model inside the app.** The verdicts come from fixed rules in `src/engine/`. Rovo only explains and drafts.
- **No scheduled jobs and no outside APIs.** Nothing leaves Atlassian.
- **Every Jira call runs as the person using the app** (`asUser()`), so nobody sees or changes work they could not already open.
- **Safe retries:** each change carries an operation id stored on the Jira comment or task, so a retry never posts twice.

### Permissions

```yaml
permissions:
  scopes:
    - read:jira-work
    - write:jira-work
    - read:jira-user
    - storage:app
```

`write:jira-work` is used only for what a person confirms: a reconsideration comment, a linked follow-up task, a "relates to" link, or the sample data they choose to load. See [docs/PRIVACY.md](docs/PRIVACY.md) for exactly what is stored and for how long.

## Install it (judges)

**[Install Second Look on your Jira site](https://developer.atlassian.com/console/install/3a4c46bc-382e-4283-bae3-59522d6749f2?signature=AYABePQEYuKeG50e3sRkzfF5l7kAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBwBpMqjdQTprSv9czNf7RmgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDMYHcQq6IgJGd3x4qAIBEIA7An5hhNsV0Vml1kQJ09g1Boyn96K9FUNGLUrXcKkvyPHE1MsEa2AkIP5feovwa3kqHI0ovuIpqmKS1AQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEz2tgnViaNQ9p77KBk%2BsBNAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDe90hy48Wa5dvYqtAgEQgDsp5nooMJBu8zPRUXi09swL7jBvZdEhR%2Bz0iSOKEmSjsM9bPRJ3vkMv1kmslP%2BT%2BvAEW%2FrICsBKB7TASAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAQxnCkdwfR8EwTdGPy62vyYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzGE3YxQqznv%2BjTdl8CARCAO4Df3RChdg8KEIsR4aOKmlXAE5DQa44%2FTI1inXgiw4fnFe52lXUvVuzIqoHYXdNMr3g60Yk3Y9Qidv9NAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFR6c26tIjXS0sj6Wo51E7D%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJgVd8eXV4EmAGHhSHWHwqaRYWHO%2FafJD956M%2FFvDFJczBV2Cp4IhBF%2F4UbZVA6eJsPLJ88NbTJ9KuNnMq9h173ZPw%3D&product=jira)** (opens Atlassian's install page; you need to be a Jira admin).

1. Open the installation link above while signed in as an admin of your Jira Cloud site, pick the site and install Second Look.
2. In Jira, open **Apps**, then **Second Look**.
3. If your site has no turned-down work, go to the **Setup** tab. Under **Load sample data**, pick an empty project, read what will be added (41 work items), tick the box and press **Load sample data**. It takes about a minute.
4. **Ideas to reopen** opens on that project. Start with the suggested card, press **Review evidence**, then try the state filter and **Recommendations**.
5. Open any sample work item and press **Second Look** under **Apps** on the right to see the panel.
6. Rovo: press **Ask Rovo** on a card, or open the **Second Look Investigator** agent and ask "What should we reopen this week?". Rovo must be turned on for your site.
7. **Check an idea:** type "Remember customer cards so they can pay with one tap" to see a match, or any new idea to see that nothing like it was turned down before.
8. **Setup > Health check:** run it to see every check on your own data.
9. MCP (optional): the Setup tab's MCP section shows the server address and the admin step to allow it in your AI client.

Writes (notes and follow-up tasks) always show the exact change first and wait for your confirmation.

![Health check](docs/images/health-check.jpg)

## Deploy it yourself

You need Node.js 22 or later, the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) and a Jira Cloud site where you are an admin.

```bash
npm install -g @forge/cli
forge login
npm ci

# The app id in manifest.yml belongs to the original author's Forge app.
# Register your own copy first; this replaces the id in manifest.yml.
forge register

forge deploy --environment production
forge install --product jira --site <your-site>.atlassian.net --environment production
```

`forge lint` checks the manifest before you deploy.

## Run the tests

The tests run in plain Node against a fake Jira (`test/fake-jira.js`) and mocks of the Forge UI Kit, so they need no Atlassian site.

```bash
npm ci
npm test
```

Measured on 20 December 2026 from a clean copy of this repository with Node.js 22.24.0: `npm ci` installs cleanly and `npm test` exits with code 0, with **1,167 checks passing** across rules, acceptance, held-out, end-to-end, Rovo approval, concurrency and UI tests. The held-out accuracy report also prints each idea it measured, including the ones it did not match, so the numbers below can be checked line by line. The classifier's acceptance results are in [test/acceptance.sheet.md](test/acceptance.sheet.md).

### Accuracy, measured

- Sample sets: 10 of 10 unblocked ideas found, 0 of 10 still-blocked ideas wrongly flagged, 19 of 19 classifier traps passed.
- Held-out sets written after the rules: 19 of 20 related decisions found, and 9 of 11 unrelated ideas correctly given no match.

## Built to be trusted

- **Evidence, not scores.** Every state comes with the quoted reason, the finished work that proves it, and the rule steps behind it.
- **The agent can't write alone.** Approval is enforced on the server, not in the chat: one person, one item, the exact text, 15 minutes, once.
- **Least privilege.** Four scopes, every call as the signed-in user, no outside services, no background jobs.
- **Honest when it can't tell.** If nobody wrote a reason, Second Look says so instead of guessing.

## What's next

- A pilot on a real team's backlog.
- Confluence decision pages as a source of reasons.
- Linking ideas to team goals.
- Scans beyond 200 turned-down items per run, and duplicate matching across projects.
- Personal data reporting through Atlassian's API, then a Marketplace listing.

## Documentation

- [About the project](docs/ABOUT.md): the Codegeist write-up.
- [Privacy policy](docs/PRIVACY.md)
- [Terms of use](docs/TERMS.md)
- [Changelog](CHANGELOG.md)

## License

MIT, as declared in `package.json`. See [LICENSE](LICENSE).
