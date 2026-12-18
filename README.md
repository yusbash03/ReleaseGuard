# ReleaseGuard AI

**Know before you release.** ReleaseGuard AI is an Atlassian Forge app for Jira that analyses a release before you ship it. It scores release risk with transparent, deterministic rules, explains every finding, and links each one to the Jira evidence behind it.

## What it does today

- Opens as a page inside any Jira project.
- Lists the project's releases and the issues in each.
- **Analyze release** produces a 0–100 risk score, a classification and a readiness status, plus findings for critical and high-priority unresolved issues, overdue work and blocked dependencies.
- Shows blocking dependencies (from Jira "Blocks" links), recommendations and analysis history.
- Reports which checks it could not evaluate instead of guessing.
- Adds remediation actions (comment on an issue, create a linked remediation issue), each previewed and confirmed by the user.
- Answers release-readiness questions in Rovo Chat through the read-only **ReleaseGuard AI** agent, using the same deterministic analysis.

See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) for exactly what is built and verified.

## Quick start

```bash
npm install && (cd static/releaseguard && npm install)
npm run check                                    # typecheck, lint, tests
(cd static/releaseguard && npm run build)
forge deploy --non-interactive -e development
forge install --non-interactive --site <site>.atlassian.net --product jira --environment development
```

Full instructions: [docs/setup.md](docs/setup.md).

## Documentation

- [Architecture](docs/architecture.md)
- [API integrations](docs/api-integrations.md)
- [Security and data handling](docs/security.md)
- [Testing](docs/testing.md)
- [Marketplace readiness](docs/marketplace-readiness.md)
- [Implementation status](docs/IMPLEMENTATION_STATUS.md)
- [Codegeist submission](docs/SUBMISSION.md)
- [Agent skill for the MCP tools](skills/releaseguard/SKILL.md)
