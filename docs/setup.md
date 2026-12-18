# Setup, build and deployment

## Prerequisites

- Node.js ^22.23.4, ^24.22.1 or >=26.12.1 (required by Forge CLI 16).
- Forge CLI 16 or later (`npm install -g @forge/cli@latest`), logged in with `forge login`. Older CLIs reject the `app.rovo` manifest field that the `rovo:mcp` module needs.
- A Jira Cloud site where you can install apps.

## Install dependencies

```bash
npm install                          # backend + tooling (repository root)
cd static/releaseguard && npm install # frontend
```

The frontend's `package.json` pins TypeScript through `overrides`, because react-scripts 5 declares TypeScript ^4 and `@forge/bridge` requires >=5. Do not use `--force` or `--legacy-peer-deps`.

## Check and build

```bash
npm run check                        # root: typecheck + ESLint + Vitest
cd static/releaseguard
npm run typecheck                    # syncs contracts, then tsc
npm run build                        # syncs contracts, then production build
```

## Deploy and install (development)

```bash
forge lint
forge deploy --non-interactive -e development
forge install --non-interactive --site <your-site>.atlassian.net --product jira --environment development
```

If the manifest's scopes change, the deploy needs `--approve MAJOR_VERSION_RULE`, and the installation must then be upgraded:

```bash
forge install --non-interactive --upgrade --site <your-site>.atlassian.net --product jira --environment development
```

## Using the app

1. Open a Jira project (Spaces → project).
2. Select **ReleaseGuard AI** in the project's navigation.
3. Choose a release (Jira version) and click **Analyze release**.

The project needs at least one version, with issues whose **Fix version** is set to it.

## Using the Rovo agent

Requires Rovo to be activated on the site (Atlassian Administration). After deploy and install:

- **Quickest:** on the ReleaseGuard page, choose a release and click **Ask ReleaseGuard AI in Rovo**. Rovo Chat opens on the ReleaseGuard AI agent with the question filled in (Forge bridge `rovo.open`). The button only appears when Rovo is enabled on the site.
- **Or:** open **Ask Rovo** in the top bar, click the agent name at the top of the chat panel ("Rovo ⌄"), choose **ReleaseGuard AI**, and ask, for example, "Is release v1.0 in project RD ready to ship?"

The agent is read-only. It answers from the same analysis as the project page, but chat analyses are not saved to history.

## Using the MCP tools

The `rovo:mcp` module exposes the agent's two read-only actions as MCP tools.

- **Rovo Studio:** Ask Rovo → agent selector → Create agent → Tools → Add tools → Connected apps → ReleaseGuard AI.
- **Third-party MCP clients (Preview):** a site or org admin must first enable the tools in Atlassian Administration → Apps → Sites → your site → Connected apps → ReleaseGuard AI → Tools. The endpoint is `https://mcp.atlassian.com/forge/<app id>`, where `<app id>` is the UUID at the end of `app.id` in `manifest.yml`. The client signs in with OAuth as an Atlassian user and sees only what that user can see.

External clients have no Jira page context, so they must pass `projectKey`.

## Logs

```bash
forge logs -e development --since 15m
```
