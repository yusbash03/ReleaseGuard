# ReleaseGuard AI: Codegeist 2026 submission

**Know before you release.** ReleaseGuard AI is a Forge app for Jira that tells a release manager whether a release is ready to ship, why, and what to fix first. Every point of its risk score comes from a published rule, and every finding links to the Jira record behind it.

> **Deadline: Tuesday 22 December 2026, 12:00 pm Pacific Time.** Placeholder to fill in before submitting: `<VIDEO_URL>`.

### Submission checklist (from the official rules)

- [ ] Category selected: **Apps for Software Teams**
- [ ] Bonus prizes selected, each with its write-up below (Best Agents, Best app with Atlassian MCP, Best apps with Teamwork Graph integration)
- [x] Installation link (production environment, sharing enabled, Jira): [installation link](https://developer.atlassian.com/console/install/b71d77a3-e0df-45ac-864b-db8780664d40?signature=AYABePNPYAg9REJ7ZWJEK3asjUcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBu1XMj9zFmNsGbmWfRZ1p6gAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOfJcZi%2Bz2e6%2BHMNagIBEIA7VagZHtr6shSoe7BdRiBj3k89%2B3G0SbvOhUOBKBAoL7WBA4jhpPXNaVVXWcbeaPdBnrgfJ1NCWZEHMK8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGMipoGQy4Yj9eUmhBou8%2FyAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMW3nCaRiB602lB%2FXtAgEQgDujvJIg%2Bs%2FcGzpPM3yBfIgSQ9VV8axJo9bljEMNP2k01AVsdwvs6wzSD%2BqEp6SKWQ8D5%2FEMngAvuxFFWAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaoDYjUUApsc2GHuoKnmMdIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxoGyj2k3h49UTnOJ4CARCAO0gnd7eZ6xQBdtOg6nujJnqfRPRYTdnB12hScwySJiM%2BPnDxLRqC3kp6vgHLvakwIZ9TfmlnD0CeDOGOAgAAAAAMAAAQAAAAAAAAAAAAAAAAAI%2FY0aeBAaqHytpPxLB5KaD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKi%2FzaoF8sktlxmtOY%2B03IZih5IyMW2ZAWtzv7jGcX4UKeobpbgusyfTGssOq0Gmx8ffkpWL8QN4OiDtlKhOkQUwvQ%3D&product=jira)
- [ ] Demo video **under 5 minutes**, **public on YouTube**, no third-party trademarks or copyrighted music: `<VIDEO_URL>`
- [ ] Text description (this document) and an explanation of the technology requirement
- [ ] Judge setup and testing instructions, covering every configuration step and integration (below)
- [x] All materials in English
- [x] New Forge app built during the submission period, with a Forge manifest and Forge modules

## Inspiration

Release decisions usually happen in a meeting where someone scrolls through a Jira filter and asks "are we good?". The answer depends on who is in the room. Blockers hide in issue links, "Done" work turns out to have unmerged code, and nobody can say afterwards why the call was made. We wanted that answer to be fast, repeatable and backed by evidence, and we wanted AI to explain the evidence, not invent it.

## What it does

Open a Jira project, select **ReleaseGuard AI**, choose a release and click **Analyze release**:

- **Risk score (0–100), classification and readiness**, computed by a deterministic, versioned rule engine (`rules-2026.12.3`). The same data always gives the same score.
- **Findings with evidence.** Critical and high-priority unresolved work, overdue work, blocked dependencies (from Jira "Blocks" links, including the longest blocking chain), and **Done issues whose pull request is still unmerged**. Each finding has its points, owner, recommendation and links to the evidence.
- **Honest gaps.** Checks it cannot run, such as approvals, release requirements and documentation, are shown as *not evaluated*, never as passed.
- **No double counting.** One root cause scores once. Remediation issues ReleaseGuard created are shown as "in progress", not scored again.
- **Remediation actions with human confirmation.** Comment on an issue, or create a linked remediation issue in the release. Each action is previewed exactly, permission-checked, protected against duplicates and verified after writing.
- **History.** Score changes between analyses ("+15 since yesterday").
- **Rovo agent.** *ReleaseGuard AI* answers "Is our next release ready to ship?" in Rovo Chat using the same engine. It is read-only.
- **MCP tools.** The same two read-only actions are exposed through `rovo:mcp` for Rovo Studio agents and MCP clients.


## How it meets the technology requirement

ReleaseGuard AI is built entirely on **Atlassian Forge** (no external backend; eligible for Runs on Atlassian). It integrates with several Atlassian products and platform capabilities:

| Requirement | How ReleaseGuard meets it |
|---|---|
| Forge app | `manifest.yml` with `jira:projectPage` (Custom UI), Forge functions and resolvers, `rovo:agent`, two `action` modules, `rovo:mcp`, Forge Key-Value Storage |
| **Jira** | Reads projects, versions, issues, priorities, due dates, issue links and development information through the Jira REST API v3 with `asUser()`. Writes comments, remediation issues and issue links only after explicit user confirmation. |
| **Rovo** | `rovo:agent` "ReleaseGuard AI" with two reusable `action` modules; opened from the page with the Forge bridge `rovo.open` |
| **Atlassian MCP** | `rovo:mcp` exposes the same actions as MCP tools for Rovo Studio agents and third-party MCP clients, with an open-source skill file ([skills/releaseguard/SKILL.md](../skills/releaseguard/SKILL.md)) |
| **Teamwork Graph** | Consumes the Teamwork Graph API (curated `jiraWorkItemLinkedExternalPullRequests` query, `read:graph:issue:jira`, `read:graph:pull-request:external`) to find pull requests linked to Done issues |

## Category and bonus prizes

**Category: Apps for Software Teams.** ReleaseGuard gives development teams the context to ship with confidence: issue triage that understands what blocks a release, and deployment awareness from the code side ("Done" issues whose pull requests are not merged).

### Bonus: Best Agents (Rovo)

The **ReleaseGuard AI** `rovo:agent` answers release-readiness questions ("Is v1.0 in RD ready to ship?") by calling two reusable, read-only `action` modules, *List releases* and *Get release risk*, which run the same deterministic engine as the app page. The agent therefore never invents a score: it explains the evidence returned by the action (score, classification, top findings with links and owners, blocking chain, checks not evaluated). Inputs extracted by the LLM are validated and never used for authorization; every Jira call runs as the chatting user. A button on the ReleaseGuard page opens Rovo Chat on this agent with the question already filled in. Verified on a live site: the agent's answer matched the app (90/100, Critical, Not ready), and the logs show the action call.

### Bonus: Best app with Atlassian MCP

The `rovo:mcp` module exposes the same two actions as MCP tools, so a team's own agents in Rovo Studio, or third-party MCP clients connected to `https://mcp.atlassian.com/forge/<app id>`, can ask ReleaseGuard whether a release is ready. We also publish an open-source skill file, [skills/releaseguard/SKILL.md](../skills/releaseguard/SKILL.md), that teaches any agent how to call the tools and read the results: lead with the score, cite evidence links, and report unevaluated checks as "not evaluated", never as passed. `app.rovo` discovery metadata (tag `rguard`) is set so agents can find the tools.

### Bonus: Best apps with Teamwork Graph integration

ReleaseGuard consumes the Teamwork Graph API to connect Jira work with code. For every Done issue in a release it queries the curated `jiraWorkItemLinkedExternalPullRequests` field (batched with GraphQL aliases, `asUser()`, zod-validated). A Done issue whose linked pull request is still open or a draft becomes a high-severity finding: Jira says the work is finished, but the code has not been merged. On our test site, Teamwork Graph (Preview) found the issue → pull request relationship but returned the pull request node as null (`NullValueInNonNullableField`). ReleaseGuard reports that clearly and falls back to Jira's development information (JQL `development[pullrequests].open > 0`), so the check still works. It also re-checks an empty Teamwork Graph answer, because restricted access returns empty results rather than an error.
## How we built it

- **Forge Custom UI** (`jira:projectPage`, React + TypeScript) with a TypeScript backend. There is no external backend, so it is eligible for *Runs on Atlassian*.
- **A layered modular monolith:** a pure domain engine, application services, infrastructure adapters and resolvers. The page, the Rovo agent and the MCP tools all call the same services, so they always agree.
- **Permission-aware by design.** Every Jira and Teamwork Graph call uses `asUser()`. The project comes from the trusted Forge context. All inputs, including LLM-extracted Rovo inputs, are validated with zod and never used for authorization.
- **Atlassian Teamwork Graph** (curated `jiraWorkItemLinkedExternalPullRequests` query) supplies the pull requests linked to Done issues. Jira's own development information (JQL `development[pullrequests].open > 0`) is the fallback, so the check keeps working when Teamwork Graph cannot answer.
- **Forge Key-Value Storage** holds the content-free analysis history and atomic action claims (`FAIL_IF_EXISTS`) to prevent duplicate writes.
- **141 automated tests** (Vitest) cover the engine, Jira and Teamwork Graph adapters, resolvers, actions and agent handlers. Strict TypeScript, ESLint and `forge lint` are clean.

## Challenges we ran into

- **Teamwork Graph (Preview) returned linked pull requests as `null`.** It found the issue → pull request link but returned the pull request node as null (`NullValueInNonNullableField`), even with both scopes granted and a public repository. We kept Teamwork Graph as the primary source, explained the situation in the UI, and added a documented Jira fallback. The check works today and will switch to full pull request details once Teamwork Graph returns them.
- **Fixing a risk made the score worse.** A remediation issue inherited the project's default "Critical" priority and was scored as a new risk. We added a rule that remediation work is tracked, not re-scored.
- **"No results" is not "no risk".** Teamwork Graph returns empty results, not an error, when access is restricted, so an empty answer is double-checked with Jira before a check counts as passed.
- **Platform currency.** `rovo:mcp` needed the new `app.rovo` metadata, which required a newer Forge CLI. Running React 16 Custom UI with TypeScript 5 needed a careful npm `overrides` setup.

## Accomplishments we're proud of

- The score is fully explainable: every point traces to a rule and a Jira record, and the rules are versioned with each stored result.
- The AI agent and the UI cannot disagree, because they run the same engine.
- Consequential actions always require explicit human confirmation and are verified after they run.

## What we learned

Treat optional data sources as optional: degrade to "not evaluated" with a reason instead of failing or guessing. And design AI features so the model explains facts rather than producing them.

## What's next

- Confluence release decisions and documentation as evidence (approvals, release notes consistency).
- Project-level settings for weights and required approvals.
- Pull request titles and links in findings once Teamwork Graph returns pull request details.
- React 18 and Atlaskit components.

## Built with

Atlassian Forge · Custom UI · Rovo agent (`rovo:agent`, `action`) · `rovo:mcp` · Atlassian Teamwork Graph · Jira Cloud REST API v3 · Forge Key-Value Storage · TypeScript · React · zod · Vitest

## Installation and testing instructions for judges

**Install:** [installation link](https://developer.atlassian.com/console/install/b71d77a3-e0df-45ac-864b-db8780664d40?signature=AYABePNPYAg9REJ7ZWJEK3asjUcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBu1XMj9zFmNsGbmWfRZ1p6gAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOfJcZi%2Bz2e6%2BHMNagIBEIA7VagZHtr6shSoe7BdRiBj3k89%2B3G0SbvOhUOBKBAoL7WBA4jhpPXNaVVXWcbeaPdBnrgfJ1NCWZEHMK8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGMipoGQy4Yj9eUmhBou8%2FyAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMW3nCaRiB602lB%2FXtAgEQgDujvJIg%2Bs%2FcGzpPM3yBfIgSQ9VV8axJo9bljEMNP2k01AVsdwvs6wzSD%2BqEp6SKWQ8D5%2FEMngAvuxFFWAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaoDYjUUApsc2GHuoKnmMdIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxoGyj2k3h49UTnOJ4CARCAO0gnd7eZ6xQBdtOg6nujJnqfRPRYTdnB12hScwySJiM%2BPnDxLRqC3kp6vgHLvakwIZ9TfmlnD0CeDOGOAgAAAAAMAAAQAAAAAAAAAAAAAAAAAI%2FY0aeBAaqHytpPxLB5KaD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKi%2FzaoF8sktlxmtOY%2B03IZih5IyMW2ZAWtzv7jGcX4UKeobpbgusyfTGssOq0Gmx8ffkpWL8QN4OiDtlKhOkQUwvQ%3D&product=jira). **Source:** https://github.com/yusbash03/ReleaseGuard

### 1. Requirements

- A Jira Cloud site where you are a **site admin**. Installing an app with Teamwork Graph scopes needs an **organization admin**; on a free developer site you are both.
- **Rovo enabled** on the site (needed only for the Rovo agent and MCP tests).
- ReleaseGuard requests these scopes: `read:jira-work`, `write:jira-work` (only for user-confirmed remediation actions), `storage:app`, `read:graph:issue:jira`, `read:graph:pull-request:external`.

### 2. Install

Open the installation link, choose your site and **Jira**, and approve the scopes.

### 3. Create test data (about 5 minutes)

ReleaseGuard analyses a **release** (Jira version) and the issues whose **Fix version** is that release.

**Option A, script (recommended):** in Jira, create a software project (for example "ReleaseGuard Demo"). Then, with Node.js 22+:

```bash
git clone https://github.com/yusbash03/ReleaseGuard.git && cd ReleaseGuard
mkdir -p ~/.config/releaseguard
printf 'JIRA_EMAIL=you@example.com\nJIRA_API_TOKEN=<token from https://id.atlassian.com/manage-profile/security/api-tokens>\n' > ~/.config/releaseguard/jira-demo.env
chmod 600 ~/.config/releaseguard/jira-demo.env
node scripts/seed-demo-data.mjs --site <your-site>.atlassian.net --project "ReleaseGuard Demo"
```

This creates release **v1.0** (due in 6 days) and six clearly fictional issues: a Highest-priority issue, an unassigned High-priority issue, an overdue issue, a blocked issue and its blocker, and a Done issue. Dates are relative to today. The script prints the expected result: **75 / Critical / Not ready**.

**Option B, manual:** create a version and add issues to it (Fix version) that include: one unresolved **Highest** priority issue, one unresolved **High** priority issue, one unresolved issue with a **due date in the past**, and two issues where one **is blocked by** the other (Jira "Blocks" link).

### 4. Optional: pull request check (GitHub)

1. In Jira: **Apps → Explore more apps → GitHub for Atlassian → Get app**, connect a GitHub account and give it access to a repository.
2. Open a pull request whose title and branch contain the key of a **Done** issue in the release (for example `RD-6: Migrate order history database`) and leave it **open**.
3. Once the pull request shows in that issue's Development panel, re-analyze. The Done issue gets the finding "…is Done but has an unmerged pull request" (+15 points; 75 → 90 with the seeded data).

### 5. What to test

1. Open the project → **ReleaseGuard AI** tab → choose the release → **Analyze release**: score, classification and readiness.
2. **Risk analysis:** each finding with its points, owner, recommendation and evidence links. The **Not evaluated** section lists checks that were not run (approvals, requirements, documentation).
3. **Dependencies:** the blocked issue and the longest blocking chain.
4. **Recommendations / findings:** click **Comment on <issue>** or **Create remediation issue**, review the exact preview and **confirm**. Check the change in Jira and in the **Activity** tab. Clicking the same action again is refused (duplicate protection). After a remediation issue is created, re-analyze: it is listed as "remediation in progress", not scored again.
5. **Rovo:** click **Ask ReleaseGuard AI in Rovo**. Rovo Chat opens on the ReleaseGuard AI agent with "Is release v1.0 in project <KEY> ready to ship?". The answer matches the page.
6. **MCP (optional):** enable the tools in Atlassian Administration → Apps → Sites → your site → Connected apps → ReleaseGuard AI → Tools. Then add them to a Rovo Studio agent, or connect an MCP client to `https://mcp.atlassian.com/forge/b71d77a3-e0df-45ac-864b-db8780664d40` and use [skills/releaseguard/SKILL.md](../skills/releaseguard/SKILL.md).

## Demo video script (about 3 minutes; must stay under 5 minutes)

Upload it to **YouTube as Public**. Show only the Jira and ReleaseGuard screens (Atlassian is the sponsor), use no copyrighted music, and keep the GitHub page brief or leave it out.


| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Jira release page with 7 issues | "Is v1.0 ready? Today that's a judgement call in a meeting." |
| 0:20–0:50 | ReleaseGuard tab → Analyze | "ReleaseGuard scores the release from published rules: 90, critical, not ready." |
| 0:50–1:30 | Findings, evidence links, blocking chain | "Every point has a reason and a link. RD-6 is Done in Jira, but its pull request isn't merged." |
| 1:30–1:50 | Not evaluated section | "What it can't check, it says so, instead of pretending." |
| 1:50–2:25 | Comment on RD-2 → preview → confirm → Activity | "Fixes are one click, previewed exactly, permission-checked and verified." |
| 2:25–2:50 | Rovo Chat with the ReleaseGuard AI agent | "The same engine answers in Rovo. AI explains the evidence; it doesn't invent the score." |
| 2:50–3:00 | Overview | "Know before you release." |

## Honest status (at submission)

See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

- Verified on a real Jira Cloud site:
  - analysis
  - findings
  - dependencies
  - remediation actions
  - history
  - the unmerged pull request check, via the Jira fallback
- Teamwork Graph: integrated and authorised, but it returns pull request nodes as null on our site, so the Jira fallback is used.
- Rovo agent: verified in Rovo Chat (its answer matched the engine: 90, Critical, Not ready). MCP tools: deployed, not yet tested from an MCP client.
- Confluence integration: not implemented.
