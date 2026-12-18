# ReleaseGuard AI: Codegeist 2026 submission

**Know before you release.** ReleaseGuard AI is a Forge app for Jira that tells a release manager whether a release is ready to ship, why, and what to fix first. Every point of its risk score comes from a published rule, and every finding links to the Jira record behind it.

> Placeholders to complete before submitting: `<INSTALL_LINK>`, `<VIDEO_URL>`. Check the official Codegeist rules for any required fields not covered here.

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

## Try it

- **Install:** `<INSTALL_LINK>` (Jira Cloud). The app requests `read:jira-work`, `write:jira-work` (only for confirmed remediation actions), `storage:app` and two read-only Teamwork Graph scopes.
- **Source:** https://github.com/yusbash03/ReleaseGuard
- **Demo video:** `<VIDEO_URL>`

### Demo data (optional)

`scripts/seed-demo-data.mjs` creates release **v1.0** with six fictional issues in a project you choose. Expected result: **75 / Critical / Not ready**. Our demo site also has a GitHub repository (`yusbash03/releaseguard-demo`) with an open pull request linked to the Done issue RD-6, which raises the score to **90**. See [setup.md](setup.md).

### What to try (about 3 minutes)

1. Open the project → **ReleaseGuard AI** → choose **v1.0** → **Analyze release**: 90 / Critical / Not ready.
2. **Risk analysis:** five findings, each with points and evidence links. The *Not evaluated* section lists the checks that were not run.
3. **Dependencies:** the RD-5 → RD-4 blocking chain.
4. On the RD-2 finding, click **Comment on RD-2**, review the exact preview and confirm. Then check RD-2 in Jira and the **Activity** tab. (RD-1 already shows ✓ Commented, and the duplicate protection stops a second comment.)
5. **Rovo:** click **Ask ReleaseGuard AI in Rovo** on the page. Rovo Chat opens on the ReleaseGuard AI agent, asking about the selected release.

## Demo video script (about 3 minutes)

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
