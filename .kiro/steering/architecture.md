# Technical Architecture

## Platform
Atlassian Forge

## Frontend
React + TypeScript
Forge Custom UI
@forge/bridge

## Backend
Node.js Forge Functions
TypeScript target
Forge resolvers

## Architecture
Modular monolith.
Separation of domain, application,
infrastructure and presentation layers.

## Integrations
- Jira REST API
- Confluence REST API
- Atlassian Teamwork Graph
- Rovo Agent
- Rovo MCP

## Storage
Forge Storage.
Use Jira and Confluence as authoritative
sources for their respective records.

## Engineering rules
- No business logic inside React components.
- No direct Atlassian API calls from the frontend.
- All external data access must respect
  Forge authentication and permissions.
- Risk scoring must be deterministic.
- AI must not invent evidence.
- Use typed DTOs and interfaces.
- Validate inputs and handle errors centrally.
- Write unit tests for risk calculations.
- Never hardcode app IDs, tenant IDs or secrets.
