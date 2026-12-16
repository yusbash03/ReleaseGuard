# Setup, build and deployment

## Prerequisites

- Node.js 22 or 24 (the Forge CLI officially supports only these; Node 26 works but prints a warning).
- Forge CLI (`npm install -g @forge/cli`), logged in with `forge login`.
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

1. In Jira, open **Rovo** (Ask Rovo / Chat in the top bar).
2. Open the agent selector and choose **ReleaseGuard AI**.
3. Ask, for example, "Is release v1.0 in project RD ready to ship?"

The agent is read-only. It answers from the same analysis as the project page, but chat analyses are not saved to history.

## Logs

```bash
forge logs -e development --since 15m
```
