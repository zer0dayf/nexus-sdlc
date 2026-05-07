# Nexus-SDLC

AI-powered Software Development Lifecycle orchestration platform. Define multi-agent workflows on a visual canvas, dispatch tasks to tiered AI agents (Junior → Mid → Senior), and ship code with built-in human-in-the-loop approvals, cost tracking, and audit logging.

---

## What It Does

Nexus treats your SDLC as a directed graph of stages. Each stage is handled by an AI agent at the right cost tier — cheap fast models for boilerplate, powerful reasoning models for architecture and security. You can:

- **Design workflows visually** on a ReactFlow canvas or pick a ready-made template
- **Execute multi-stage pipelines** (design → implement → test → review → deploy)
- **Pause for human approval** at any stage before proceeding
- **Track costs in real-time** per agent tier
- **Audit every agent decision** with a full blame graph

---

## Architecture

```
ui/                     Next.js 14 frontend (ReactFlow canvas, SSE streaming)
nexus/
  api/                  FastAPI backend
    routes/             REST + SSE endpoints (workflows, agents, approvals, audit)
  core/
    agents/             Agent tiers (Junior/Mid/Senior), roles, perspectives
    workflow/           LangGraph engine, stage templates (YAML)
    tools/              GitHub, sandbox, security, communication tools
    human_loop/         Approval queue & directive steering
    logging/            Audit trail, blame graph, cost logger
  db/                   SQLAlchemy async models
  cache/                Redis client (SSE streaming fallback)
```

**Agent Tiers**

| Tier   | Default Models                        | Token Budget | Use Cases                              |
|--------|---------------------------------------|--------------|----------------------------------------|
| Junior | gpt-4o-mini, ollama/llama3:8b         | 2 048        | Unit tests, boilerplate, CSS/HTML      |
| Mid    | gemini-1.5-flash, mistral-large       | 8 192        | API dev, docs, standard bugfixes       |
| Senior | claude-sonnet-4-6, gpt-4o             | 32 768       | Architecture, security audits, complex debug |

---

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 18+
- Docker & Docker Compose (for Postgres + Redis)

### 1. Clone & configure

```bash
git clone https://github.com/YOUR_USERNAME/nexus-sdlc.git
cd nexus-sdlc
cp .env.example .env
# Edit .env and fill in your API keys
```

### 2. Start infrastructure

```bash
docker-compose up -d postgres redis
```

### 3. Backend

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn nexus.api.main:app --reload --port 8000
```

The API will be available at `http://localhost:8000`.  
Interactive docs: `http://localhost:8000/docs`

### 4. Frontend

```bash
cd ui
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## Configuration

All settings are read from environment variables (or `.env`).  
Copy `.env.example` to `.env` and fill in your values:

```env
# LLM Providers — at least one required
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=...

# Database & cache
DATABASE_URL=postgresql+asyncpg://nexus:nexus@localhost:5432/nexus
REDIS_URL=redis://localhost:6379/0

# GitHub integration (optional)
GITHUB_TOKEN=ghp_...

# Slack notifications (optional)
SLACK_BOT_TOKEN=xoxb-...
SLACK_CHANNEL_ID=C...

# Security scanning (optional)
SNYK_TOKEN=...
SONARQUBE_URL=http://localhost:9000
SONARQUBE_TOKEN=...

# App
NEXUS_ENV=development          # set to 'production' in prod
NEXUS_SECRET_KEY=change-me     # generate a strong random key in prod
NEXUS_LOG_LEVEL=INFO
```

> **Production note:** Set `NEXUS_ENV=production` to enable strict CORS. Generate a strong `NEXUS_SECRET_KEY` (`openssl rand -hex 32`). The default Postgres password in `docker-compose.yml` (`nexus`) is for local development only — use a secret manager in production.

---

## Workflow Templates

Ready-made YAML templates live in `nexus/core/workflow/templates/`:

| Template            | Description                                                  |
|---------------------|--------------------------------------------------------------|
| `indie_hacker`      | Single Senior agent — full MVP in one pass, fast & cheap    |
| `security_first_dev`| Security-focused pipeline with dedicated audit stage         |
| `refactor_expert`   | Structured refactor with QA and regression checks            |
| `testing`           | Test-first pipeline generating full test suites              |

Custom templates can be added as YAML files in the same directory and are auto-loaded on startup.

---

## Development

```bash
# Run tests
pytest

# Lint & format
ruff check . --fix
ruff format .

# Type check
mypy nexus/
```

---

## Project Structure Notes

- Active code is in `nexus/` — the root-level `api/` and `core/` directories are legacy stubs.
- The frontend (`ui/`) is a standalone Next.js app with its own `package.json`.
- Workflow state is persisted in Postgres when available; falls back to in-memory if Postgres is down.
- Redis enables real-time SSE streaming; falls back to direct SSE without it.

---

## License

MIT
