# Marketplace readiness

Status: **not submitted, not approved, not published.** This document tracks what is needed.

## Draft listing

**App name:** ReleaseGuard AI

**Short description (draft):** Evidence-backed release readiness for Jira. See what could block your release, why, and what to fix first.

**Long description (draft):**
ReleaseGuard AI analyses a Jira release before you ship it. It reads the release's issues, priorities, due dates and blocking links, then scores release risk with transparent, deterministic rules: no black-box AI scoring. Every finding links to the Jira issue behind it, explains why it matters and recommends what to do. ReleaseGuard reports what it could not check instead of guessing, and it only ever shows data the current user can already see in Jira.

**Key features (implemented today):**
- Release risk score (0–100) with low / moderate / high / critical classification and readiness status.
- Findings for critical and high-priority unresolved issues, overdue work and blocked dependencies, each with evidence links.
- Dependency view built from Jira "Blocks" links, including the longest blocking chain.
- Prioritised recommendations.
- Analysis history with score changes.

**Target audience:** engineering managers, tech leads, release managers and CTOs at software teams of roughly 5–50 engineers using Jira (and later Confluence).

## Information the developer must provide

- [ ] Vendor / company name and Marketplace partner account
- [ ] Support contact (email or service desk URL)
- [ ] Privacy policy URL
- [ ] End-user terms / EULA URL
- [ ] Pricing model and tiers
- [ ] Logo and app icon (the manifest currently uses a generic Forge icon)
- [ ] Documentation site URL

## Screenshots checklist

- [ ] Overview with a real analysed release (score, readiness, top blockers)
- [ ] Risk analysis with expanded finding and evidence link
- [ ] Dependencies with a blocking chain
- [ ] Recommendations
- [ ] Activity history showing a score change
- [ ] Empty state (project with no releases)

Use a demo project with realistic, clearly fictional issues. Never use customer data.

## Technical requirements still to verify

- [ ] Current Marketplace app review checklist and security requirements for Forge apps
- [ ] "Runs on Atlassian" eligibility (the Forge CLI reports the app as eligible; re-check after adding any egress)
- [ ] Production environment deploy and install test
- [ ] Licensing (`licensing` in the manifest) for a paid app
- [ ] Accessibility review of the UI
- [ ] Data residency statement
