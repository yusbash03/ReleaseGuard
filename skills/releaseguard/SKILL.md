---
name: releaseguard-release-readiness
description: Decide whether a Jira release (version) is ready to ship using the ReleaseGuard AI MCP tools. Use when the user asks if a release is ready, what blocks it, what its risk is, or what to fix first before shipping.
---

# ReleaseGuard release readiness

ReleaseGuard AI is an Atlassian Forge app. Its MCP server (Atlassian MCP, `rovo:mcp`) exposes two read-only tools. They run with the signed-in user's Jira permissions:

| Tool (as named by your MCP client) | Action key | Inputs |
|---|---|---|
| **List releases** | `releaseguard-list-releases` | `projectKey` (string, e.g. `"RD"`) |
| **Get release risk** | `releaseguard-get-release-risk` | `projectKey` (string), `releaseName` (string, optional: the next unreleased release if omitted) |

## Setup

1. A site admin installs ReleaseGuard AI on the Jira site and enables its MCP tools under Atlassian Administration → Apps → Sites → *your site* → Connected apps → ReleaseGuard AI → Tools.
2. Add the remote MCP server `https://mcp.atlassian.com/forge/b71d77a3-e0df-45ac-864b-db8780664d40` to your client and sign in with OAuth. For example, with Claude Code: `claude mcp add --transport http releaseguard https://mcp.atlassian.com/forge/b71d77a3-e0df-45ac-864b-db8780664d40`.

## How to answer a readiness question

1. If the user does not give a Jira project key, ask for it. External clients have no page context.
2. If the user names no release, call **Get release risk** without `releaseName`; it analyses the next unreleased release. To find release names, call **List releases**.
3. If a tool returns `{ "ok": false, "error": ... }`, explain the error and the next step. Do not retry with invented keys or names; the error lists the valid release names.

## How to read the result (`{ "ok": true, "result": ... }`)

- Lead with `release.name`, `riskScore` (0–100), `riskClassification` and `readinessStatus`.
- List `topFindings` in the order given (highest `riskPoints` first). For each, give `issueKey` linked to `issueUrl`, `owner` and `recommendation`. `relatedEvidence` holds blockers or pull requests, with links.
- Mention `dependencies.longestBlockingChain` when it is not empty.
- Report every entry in `notEvaluatedChecks` as **not evaluated**. Never describe these as passed.
- `remediationInProgress` lists issues already created to fix a finding; present them as fixes under way.
- `pullRequestCheck` says whether pull requests were checked and from which source (`teamwork_graph` or `jira_development`).
- Relay `notes`, especially when `truncated` is true.

## Rules

- Only state facts from tool results. Never invent issues, people, dates, scores or links.
- The score comes from deterministic, versioned rules (`analysisVersion`), not from AI.
- These tools are read-only. To comment on an issue or create a remediation issue, send the user to the **ReleaseGuard AI** tab in the Jira project, where each change is previewed and confirmed.

## Example

> **User:** Is v1.0 in RD ready to ship?
>
> **Agent** (after `Get release risk` with `projectKey: "RD"`, `releaseName: "v1.0"`): **v1.0 is not ready: 90/100, critical risk.** Top findings: RD-1 is a critical unresolved issue (owner: …), resolve it or move it out of the release; RD-4 is blocked by RD-5; RD-6 is Done but has an unmerged pull request. Not evaluated: approvals, release requirements, documentation.
