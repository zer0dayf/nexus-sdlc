from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

router = APIRouter()


def _get_store(request: Request):
    return getattr(request.app.state, "history_store", None)


@router.get("/")
async def list_runs(
    request: Request,
    limit: int = Query(default=30, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[dict]:
    store = _get_store(request)
    if not store:
        return []
    # Try DB first if available
    if getattr(request.app.state, "db_available", False):
        try:
            from sqlalchemy.ext.asyncio import AsyncSession
            from nexus.db import get_session
            from nexus.db.repositories.workflow import WorkflowRepository
            # Can't easily use Depends here, fall through to memory store
        except Exception:
            pass
    runs = store.list_recent(limit=limit, offset=offset)
    return [
        {
            "id": r.id,
            "template_id": r.template_id,
            "status": r.status,
            "total_cost_usd": r.total_cost_usd,
            "total_tokens": 0,
            "stage_count": r.stage_count,
            "started_at": r.started_at,
            "completed_at": r.completed_at,
            "input_preview": r.input_preview,
        }
        for r in runs
    ]


@router.get("/stats")
async def get_stats(request: Request) -> dict:
    store = _get_store(request)
    if not store:
        return {"total_runs": 0, "completed_runs": 0, "total_cost_usd": 0.0, "cost_by_tier": {}}
    return store.stats()


@router.get("/{workflow_id}")
async def get_run(workflow_id: str, request: Request) -> dict:
    store = _get_store(request)
    if not store:
        raise HTTPException(status_code=503, detail="History unavailable.")
    run = store.get(workflow_id)
    if not run:
        raise HTTPException(status_code=404, detail="Workflow run not found.")
    return {
        "id": run.id,
        "template_id": run.template_id,
        "status": run.status,
        "input_text": run.input_text,
        "final_output": run.final_output,
        "total_cost_usd": run.total_cost_usd,
        "total_tokens": 0,
        "error": run.error,
        "started_at": run.started_at,
        "completed_at": run.completed_at,
        "stages": [
            {
                "stage_name": s.stage_name,
                "status": s.status,
                "agent_name": s.agent_name,
                "tier": s.tier,
                "output_preview": s.full_output[:500],
                "cost_usd": s.cost_usd,
                "latency_ms": s.latency_ms,
                "next_stage": s.next_stage,
            }
            for s in run.stages
        ],
    }


@router.delete("/{workflow_id}")
async def delete_run(workflow_id: str, request: Request) -> dict:
    store = _get_store(request)
    if not store or not store.delete(workflow_id):
        raise HTTPException(status_code=404, detail="Workflow run not found.")
    return {"status": "deleted", "workflow_id": workflow_id}
