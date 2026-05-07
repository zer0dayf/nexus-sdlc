from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from nexus.api.routes import workflows, agents, approvals, audit, hub, history, upload, fetch
from nexus.core.config import settings
from nexus.core.human_loop.steering import DirectiveStore
from nexus.core.logging.audit import AuditLogger
from nexus.core.logging.blame_graph import BlameGraph
from nexus.core.logging.cost_logger import CostLogger
from nexus.core.logging.history_store import InMemoryHistoryStore

log = logging.getLogger(__name__)

# In-memory singletons (shared across requests)
directive_store = DirectiveStore()
audit_logger = AuditLogger()
blame_graph = BlameGraph()
cost_logger = CostLogger()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Attach in-memory state
    app.state.directive_store = directive_store
    app.state.audit_logger = audit_logger
    app.state.blame_graph = blame_graph
    app.state.cost_logger = cost_logger
    app.state.history_store = InMemoryHistoryStore()
    app.state.redis = None
    app.state.db_available = False

    # Try DB + Redis — graceful degradation if unavailable
    try:
        from nexus.db import engine, Base
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        app.state.db_available = True
        log.info("PostgreSQL connected — persistence enabled")
    except Exception as exc:
        log.warning("PostgreSQL unavailable (%s) — running in memory-only mode", exc)

    try:
        from nexus.cache import get_redis
        from nexus.cache.redis_client import RedisClient
        redis_conn = await get_redis()
        if await redis_conn.ping():
            app.state.redis = RedisClient(redis_conn)
            log.info("Redis connected — real-time streaming enabled")
    except Exception as exc:
        log.warning("Redis unavailable (%s) — falling back to direct SSE", exc)

    yield

    # Cleanup
    try:
        from nexus.cache.redis_client import close_redis
        await close_redis()
    except Exception:
        pass
    try:
        from nexus.db import engine
        await engine.dispose()
    except Exception:
        pass


def create_app() -> FastAPI:
    app = FastAPI(
        title="Nexus-SDLC API",
        description="AI-powered SDLC orchestration framework",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"] if settings.env == "development" else ["https://nexus.example.com"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(workflows.router, prefix="/api/v1/workflows", tags=["Workflows"])
    app.include_router(agents.router, prefix="/api/v1/agents", tags=["Agents"])
    app.include_router(approvals.router, prefix="/api/v1/approvals", tags=["Approvals"])
    app.include_router(audit.router, prefix="/api/v1/audit", tags=["Audit"])
    app.include_router(hub.router, prefix="/api/v1/hub", tags=["Hub"])
    app.include_router(history.router, prefix="/api/v1/history", tags=["History"])
    app.include_router(upload.router, prefix="/api/v1/upload", tags=["Upload"])
    app.include_router(fetch.router, prefix="/api/v1/fetch", tags=["Fetch"])

    @app.get("/health")
    async def health() -> dict:
        return {
            "status": "ok",
            "version": "0.1.0",
            "db": app.state.db_available,
            "redis": app.state.redis is not None,
        }

    return app


app = create_app()
