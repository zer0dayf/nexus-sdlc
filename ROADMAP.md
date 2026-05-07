# Nexus-SDLC Roadmap & Development Suggestions

This document captures planned features, architectural improvements, and open design questions. Items are grouped by theme, not priority — pick what matters for your next milestone.

---

## External Tool Integrations (n8n-style Action Nodes)

The biggest unlock is treating external services as first-class workflow **action nodes** that agents can invoke, not just background integrations. Think n8n: each tool is a node on the canvas with typed inputs/outputs.

### High-value integrations to add

**Search & Knowledge**
- **Google Search** — give agents real-time web context for research stages
- **Perplexity / Tavily** — structured search with source citations, better for code-related queries
- **Exa** — semantic search for finding similar codebases, docs, and papers

**Version Control**
- **GitHub Actions** — trigger CI runs from a workflow stage and block on the result
- **GitHub Commits & PRs** — agents already have `GitHubTool`; expose it as a canvas node so non-agent stages can also commit or open PRs
- **GitLab / Bitbucket** parity if needed

**Communication & Notifications**
- **Slack** — already partially wired; expose as a canvas node with configurable message templates
- **Linear / Jira** — create, update, and close tickets as workflow side-effects
- **Email (SendGrid / Resend)** — send reports or approval requests by email

**Code Quality & Security**
- **Snyk / Sonarqube** — already in config; build a stage type that runs the scan and feeds results to the next agent as structured input
- **Semgrep** — fast SAST that can run inside the sandbox

**Data & Storage**
- **PostgreSQL / MySQL query node** — let agents read schema or run safe read-only queries as part of analysis
- **S3 / GCS / R2** — store and retrieve build artifacts between stages

---

## Core Platform

### Workflow Engine
- **Conditional branching on agent output** — the YAML templates already support `branches`; expose this in the canvas UI as visual edges with condition labels
- **Parallel stage execution** — run independent stages concurrently (LangGraph supports this natively; wire it to the UI)
- **Stage retry / fallback** — define a fallback stage if the primary exceeds token budget or returns low-confidence output
- **Timeout per stage** — prevent runaway stages from blocking a pipeline

### Agent System
- **Dynamic tier escalation** — if a Junior agent signals low confidence, automatically re-run with Mid or Senior
- **Agent memory between stages** — a shared scratchpad that persists across stages in the same run (avoids re-deriving context)
- **Custom system prompt injection** — let users append instructions to any role without editing YAML
- **Local model support (Ollama)** — already in tier config; add a UI toggle and connection test

### Human-in-the-Loop
- **Rich approval UI** — show the agent's reasoning, the diff it produced, and the cost before the user approves
- **Async approval via Slack** — send an approval request to Slack; the workflow resumes when the user reacts with ✅
- **Partial approval** — approve some files, reject others; the rejected set re-enters the agent

---

## Frontend / Canvas

- **Stage output preview** — click a completed stage node to see the agent's raw output inline
- **Cost heatmap** — color nodes by actual cost so users can spot expensive stages at a glance
- **Template marketplace** — browse, import, and share YAML templates without leaving the UI
- **Undo/redo on canvas** — basic canvas history
- **Keyboard shortcuts** — space to pan, delete to remove selected node, etc.
- **Mobile-responsive execution view** — the canvas is desktop-only by design, but the execution/approval view should work on phone

---

## Observability & Cost Control

- **Per-run cost budget** — define a hard cap; workflow pauses and asks for approval before exceeding it
- **Cost breakdown by model** — currently tracked by tier; break down to model level
- **Prometheus metrics endpoint** — expose run counts, token usage, latency, error rate
- **Grafana dashboard** — ship a pre-built dashboard JSON alongside docker-compose
- **Structured log export** — ship `audit.jsonl` to an S3 bucket or a logging service (Datadog, Loki)

---

## Developer Experience

- **CLI `nexus run`** — execute a workflow from the terminal with `nexus run --template indie_hacker --input "build a todo API"`; useful in CI
- **VS Code extension** — trigger Nexus workflows directly from the editor on selected files
- **Hot-reload templates** — watch `templates/` directory and reload YAML without restarting the server
- **OpenAPI client generation** — auto-generate a typed Python/TS client from the FastAPI schema and publish it
- **Docker Compose production profile** — add a `--profile prod` that includes Traefik/Caddy, SSL, and stronger Postgres credentials

---

## Security & Compliance

- **Secret scanning in agent output** — before writing a file to disk or committing, run a regex pass for API key patterns
- **Sandbox hardening** — the sandbox tool currently runs code; add resource limits (CPU, memory, network off by default)
- **Audit log signing** — HMAC-sign each `audit.jsonl` line so tampering is detectable
- **RBAC** — multi-user support with roles: `viewer`, `operator`, `admin`
- **SSO / OAuth2** — GitHub OAuth or Google login; do not build a bespoke auth system

---

## Architecture Refactors

- **Remove stale root `api/` and `core/` directories** — they duplicate `nexus/` and confuse contributors; delete after confirming nothing imports from them
- **Persistent workflow state** — currently in-memory with optional Postgres; make Postgres the default and remove the in-memory fallback for production deployments
- **Event bus** — replace the direct SSE approach with an internal event bus (Redis Streams or a simple in-process queue) so multiple consumers (SSE, webhooks, Slack) can subscribe to the same events
- **Plugin system** — define a `ToolPlugin` interface so community tools can be installed as Python packages without forking the core

---

## Open Questions

1. **Multi-tenancy** — is this a single-user local tool or a hosted SaaS? The answer drives RBAC, data isolation, and billing.
2. **Workflow versioning** — if a template changes, how do historical runs reference the old version?
3. **Agent identity** — should agents have persistent identities across runs (memory, reputation score) or be stateless by default?
4. **Pricing model for hosted version** — charge per token consumed, per workflow run, or flat subscription?
