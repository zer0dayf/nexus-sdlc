# Nexus-SDLC — Roadmap & Development Suggestions

This document captures planned features, architectural improvements, and open design questions.
Items are grouped by theme. The **n8n-style node model** is the unifying design principle: every
integration — whether it's a search engine, a queue, a vector store, or an external API — should
be a first-class canvas node with typed inputs and outputs that agents (and humans) can wire together.

---

## The n8n-Style Node Model

The core idea: **everything is a node**.

```
[Trigger Node] ──► [Agent Node] ──► [Tool Node] ──► [Condition Node] ──► [Action Node]
   (Webhook,           (Junior /         (FAISS,          (if coverage        (GitHub PR,
   Cron, GitHub)        Mid, Senior)      GitHub, Search)   < 80% → fail)      Slack, Email)
```

Each node has:
- A **typed input schema** (what data it expects)
- A **typed output schema** (what it produces)
- A **runtime adapter** (Python class implementing `execute(inputs) -> outputs`)
- A **canvas component** (React node with config panel)

This makes Nexus composable without code: a user can build a "write code → run tests → check coverage → open PR" pipeline entirely from the canvas.

### Node categories to implement

| Category | Examples |
|----------|---------|
| **Trigger** | Webhook, Cron, GitHub Push, GitHub PR, File Watch |
| **Agent** | Junior, Mid, Senior (existing tiers) |
| **Search** | Google Search, Tavily, Exa, Perplexity, FAISS Semantic Search |
| **Code Quality** | coverage.py Gate, Ruff, Mypy, Snyk, Semgrep |
| **VCS** | GitHub Commit, GitHub PR, GitHub Actions Trigger & Await |
| **Messaging** | Slack Message, Slack Approval, Email (Resend) |
| **Queue** | RabbitMQ Publish, RabbitMQ Consume, Dead Letter Handler |
| **Storage** | S3/R2 Upload, Postgres Query, Redis Get/Set |
| **Control** | Condition/Switch, Parallel Fork, Join, Retry, Timeout |
| **Transform** | JSON Path, Jinja Template, Code (sandboxed Python/JS) |

---

## Infrastructure

### RabbitMQ — Durable Task Queue

Currently Redis handles SSE streaming but has no durability guarantees. RabbitMQ adds:

- **Durable queues** — workflow tasks survive server restarts; in-flight work is never lost
- **Dead letter exchanges (DLX)** — failed stages route to a `nexus.failed` queue for inspection and replay
- **Priority queues** — Senior agent tasks can jump ahead of Junior tasks (cost-aware scheduling)
- **Fan-out exchanges** — broadcast a single workflow event to multiple consumers: SSE handler, Slack notifier, audit logger, cost tracker — all independently, without coupling
- **Delayed message plugin** — implement retry-with-backoff natively in the broker
- **Competing consumers** — horizontally scale agent workers: spin up N processes all consuming from the same queue

**Suggested topology:**

```
nexus.tasks          (direct)     — stage execution tasks
nexus.events         (fanout)     — run-level events (started, completed, failed)
nexus.approvals      (direct)     — human-loop approval requests
nexus.failed         (DLX)        — dead letters for inspection / replay
nexus.delayed        (x-delayed)  — retry queue with configurable backoff
```

**Migration path:** keep Redis for SSE (it's good at pub/sub); add RabbitMQ for task dispatch. The two coexist, each doing what it's best at.

### FAISS — Vector Search & RAG

FAISS (Facebook AI Similarity Search) enables agents to work with context they couldn't fit in a prompt:

- **Codebase RAG** — index the entire repo at workflow start; each agent stage retrieves only the top-k relevant files before generating. A Senior security agent reviewing auth code gets the actual auth files, not just the task description
- **Semantic template search** — find the closest existing workflow template to a natural language description ("I need a pipeline that writes tests and checks coverage")
- **Cross-stage memory** — embed each stage's output; later stages can query "what did the architect decide about the database schema?" without the full history in context
- **Duplicate detection** — before a commit node runs, check if the generated code is too similar to existing code (potential copy-paste or hallucination)

**Integration sketch:**

```python
# nexus/core/tools/vector_store.py
class FAISSVectorStore:
    def index_repo(self, root: Path, embedder: Embedder) -> None: ...
    def retrieve(self, query: str, k: int = 10) -> list[CodeChunk]: ...
    def add_stage_output(self, run_id: str, stage: str, text: str) -> None: ...
    def query_run_memory(self, run_id: str, question: str) -> list[str]: ...
```

Pair with `sentence-transformers` (local, free) or OpenAI `text-embedding-3-small` (fast, cheap).

### coverage.py — Coverage Gate Node

Turn test coverage from a passive metric into an active workflow gate:

- **Coverage Gate node** — runs `pytest --cov` after a test stage; if coverage drops below a configurable threshold (e.g. 80%), the stage branches to a `coverage_fix` agent rather than proceeding
- **Coverage diff** — compare coverage of only the files touched in this run, not the whole repo (avoids legacy debt blocking new features)
- **Coverage as agent input** — pass the XML/JSON report to the next agent so it can see exactly which lines are uncovered and write targeted tests
- **Trend tracking** — store coverage per run in Postgres; surface a trend line in the dashboard

**Canvas node config:**

```yaml
- node: coverage_gate
  threshold: 80           # percent
  scope: changed_files    # 'all' | 'changed_files'
  on_fail: coverage_fix   # next stage if below threshold
  on_pass: open_pr        # next stage if above threshold
```

---

## External Tool Integrations (Action Nodes)

### Search & Knowledge

- **Google Search** — real-time web context for research stages (via Serper or SerpAPI)
- **Tavily** — structured search built for LLMs, returns clean markdown with source citations
- **Exa** — semantic/neural search; best for finding similar codebases, papers, docs
- **Perplexity API** — use as a "research agent" node that returns cited answers

All four should share a common `SearchNode` interface so they're interchangeable on the canvas.

### Version Control

- **GitHub Commit node** — the `GitHubTool` already exists; expose as a canvas node with inputs: `repo`, `branch`, `files[]`, `message`
- **GitHub PR node** — create or update a PR; output is the PR URL passed to downstream nodes
- **GitHub Actions trigger + await** — kick off a CI workflow and block the Nexus pipeline until it passes or fails
- **Branch strategy node** — create feature branch → commit → PR → await review → merge, all as a single reusable sub-workflow

### Communication & Notifications

- **Slack Message node** — post a formatted summary after each major stage
- **Slack Approval node** — send an approval request; the workflow suspends until the user reacts with ✅ or ❌ (replaces the web UI approval for async use)
- **Linear / Jira node** — create or transition tickets as workflow side-effects
- **Email node** (Resend / SendGrid) — send reports or approval requests by email

---

## Core Platform

### Workflow Engine

- **Parallel stage execution** — fork into N concurrent branches, join when all complete (LangGraph supports this; needs canvas representation with Fork/Join nodes)
- **Conditional branching** — YAML `branches` already exists in the engine; surface branch conditions as labeled edges on the canvas
- **Sub-workflow node** — embed one workflow as a reusable node inside another (composability)
- **Retry node** — configurable attempts + backoff; route to DLX after max retries (pairs with RabbitMQ DLX)
- **Timeout node** — hard deadline per stage; on timeout, branch to a `triage` agent

### Agent Intelligence

- **Dynamic tier escalation** — if a Junior/Mid agent signals low confidence (configurable threshold on output), automatically re-run at the next tier up
- **Agent memory scratchpad** — a shared dict persisted in FAISS across stages so agents don't re-derive context (e.g. architecture decisions made in stage 1 are available in stage 5)
- **Multi-agent consensus** — the `ConsensusBoard` already exists; expose it as a canvas node where N agents vote and the majority answer proceeds
- **Custom persona injection** — users can append instructions to any role via the canvas config panel without editing YAML

### Human-in-the-Loop

- **Rich approval UI** — show the agent's full reasoning, the file diff it produced, estimated cost, and confidence score before the user approves
- **Partial approval** — approve some files, reject others; rejected files re-enter the agent with inline feedback
- **Async Slack approval** — workflow suspends, posts to Slack, resumes on reaction (see Slack Approval node above)
- **Approval audit log** — who approved what, when, with what context — stored in Postgres

---

## Frontend / Canvas

- **Node library panel** — searchable list of all available node types, drag onto canvas to add
- **Stage output inspector** — click any completed node to see full agent output, token count, cost, duration
- **Cost heatmap** — color nodes by actual cost; red = expensive, green = cheap
- **Coverage trend widget** — mini chart in the dashboard showing coverage over the last N runs
- **Template marketplace** — browse, fork, and publish YAML templates without leaving the UI
- **Keyboard shortcuts** — space to pan, Delete to remove node, Cmd+D to duplicate, Ctrl+Z undo
- **Sub-workflow collapse** — fold a group of nodes into a single named node for cleaner canvases

---

## Observability & Cost Control

- **Per-run cost budget** — hard cap in dollars/tokens; workflow pauses before exceeding it and asks for approval
- **Cost breakdown by model** — currently tracked by tier; break down to model level and show in dashboard
- **Prometheus `/metrics` endpoint** — run count, token usage, stage latency, queue depth, error rate
- **Grafana dashboard JSON** — ship a pre-built board alongside `docker-compose.yml`
- **RabbitMQ queue depth alert** — surface queue backpressure in the dashboard before it causes timeouts
- **Structured log export** — ship `audit.jsonl` to S3, Loki, or Datadog on a configurable schedule

---

## Developer Experience

- **CLI `nexus run`** — `nexus run --template indie_hacker --input "build a todo API"` for CI use
- **Hot-reload templates** — watch `nexus/core/workflow/templates/` and reload YAML without restart
- **Node SDK** — a `BaseNode` interface so community-built nodes can be installed as Python packages
- **VS Code extension** — trigger a Nexus workflow on the current file or selection from the editor
- **Docker Compose profiles** — `--profile prod` adds Traefik/Caddy, SSL, stronger credentials; `--profile monitoring` adds Prometheus + Grafana
- **OpenAPI client generation** — publish a typed Python + TypeScript client auto-generated from the FastAPI schema

---

## Security & Compliance

- **Secret scanning in agent output** — before writing or committing, scan generated text for API key patterns (regex + entropy check)
- **Sandbox hardening** — add CPU/memory/network limits to the sandbox tool; network off by default, whitelist specific hosts
- **Audit log signing** — HMAC each `audit.jsonl` line so tampering is detectable
- **RBAC** — `viewer` / `operator` / `admin` roles; operators can run workflows, admins can edit templates and manage integrations
- **SSO / OAuth2** — GitHub OAuth or Google login; no bespoke auth system
- **FAISS index encryption** — if the indexed codebase contains secrets (it will), encrypt the FAISS index at rest

---

## Architecture Refactors

- **Remove stale root `api/` and `core/`** — they duplicate `nexus/` and confuse contributors; delete after verifying nothing imports from them
- **Event bus (RabbitMQ fanout)** — replace the current direct SSE approach with fanout exchanges; multiple consumers (SSE, webhooks, Slack, audit) subscribe independently
- **Node plugin registry** — `nexus/core/nodes/registry.py` maps node type strings to Python classes; nodes self-register via entry points so third-party packages can add nodes without forking
- **FAISS as a first-class service** — run as a sidecar container with a gRPC or HTTP interface so multiple agent workers can share the same index
- **Postgres as default** — remove the in-memory fallback for production; it masks bugs and causes split-brain between workers

---

## Open Questions

1. **Multi-tenancy** — single-user local tool or hosted SaaS? Drives RBAC, data isolation, and RabbitMQ vhost strategy
2. **FAISS vs. pgvector** — pgvector keeps everything in Postgres (simpler ops); FAISS is faster at scale. Decision depends on expected codebase size
3. **RabbitMQ vs. Kafka** — Kafka if audit log replay and event sourcing become core features; RabbitMQ if the priority is simplicity and the existing Redis skill set
4. **Workflow versioning** — if a YAML template changes mid-run, which version does the in-flight run use?
5. **Agent identity & reputation** — should agents accumulate a track record (success rate, avg cost, hallucination rate) that influences tier escalation decisions?
6. **Pricing model for hosted version** — per token consumed, per workflow run, or flat subscription?
