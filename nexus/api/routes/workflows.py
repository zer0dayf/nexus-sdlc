from __future__ import annotations

import asyncio
import json
import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

from nexus.core.workflow.engine import WorkflowEngine, WorkflowState
from nexus.core.workflow.persistent_engine import PersistentWorkflowEngine
from nexus.core.workflow.template import WorkflowTemplate
from nexus.core.human_loop.steering import StageDirective

router = APIRouter()


class RunWorkflowRequest(BaseModel):
    template_id: str
    input: str
    context: dict[str, Any] = {}
    workflow_id: str | None = None
    directives: list[dict[str, Any]] = []  # [{stage, content, sector_context?}]
    provider_config: dict[str, Any] = {}  # {tiers: {junior/mid/senior: {model,api_key,base_url}}}


class WorkflowSummary(BaseModel):
    workflow_id: str
    template_id: str
    status: str
    total_cost_usd: float
    stage_count: int
    final_output: str


def _get_engine(request: Request) -> WorkflowEngine:
    # Use persistent engine when DB+Redis are available
    if getattr(request.app.state, "db_available", False) and request.app.state.redis:
        from nexus.db.session import AsyncSessionLocal
        # Note: session lifecycle handled inside PersistentWorkflowEngine per request
        session = AsyncSessionLocal()
        return PersistentWorkflowEngine(
            session=session,
            redis=request.app.state.redis,
            directive_store=request.app.state.directive_store,
            audit_logger=request.app.state.audit_logger,
            blame_graph=request.app.state.blame_graph,
            cost_logger=request.app.state.cost_logger,
        )
    return WorkflowEngine(
        directive_store=request.app.state.directive_store,
        audit_logger=request.app.state.audit_logger,
        blame_graph=request.app.state.blame_graph,
        cost_logger=request.app.state.cost_logger,
    )


def _load_template(template_id: str) -> WorkflowTemplate:
    from pathlib import Path
    templates_dir = Path(__file__).parent.parent.parent / "core" / "workflow" / "templates"

    # Try YAML file
    yaml_path = templates_dir / f"{template_id}.yaml"
    if yaml_path.exists():
        return WorkflowTemplate.from_yaml(yaml_path)

    # Try hub
    hub_path = Path(__file__).parent.parent.parent / "hub" / f"{template_id}.yaml"
    if hub_path.exists():
        return WorkflowTemplate.from_yaml(hub_path)

    raise HTTPException(status_code=404, detail=f"Template '{template_id}' not found.")


@router.post("/run", response_model=WorkflowSummary)
async def run_workflow(body: RunWorkflowRequest, request: Request) -> WorkflowSummary:
    """Execute a workflow synchronously and return the final state."""
    template = _load_template(body.template_id)
    engine = _get_engine(request)
    wf_id = body.workflow_id or str(uuid.uuid4())

    # Register directives
    for d in body.directives:
        request.app.state.directive_store.add_directive(
            StageDirective.create(
                workflow_id=wf_id,
                stage_name=d["stage"],
                content=d["content"],
                sector_context=d.get("sector_context"),
            )
        )

    state = await engine.run(
        template, body.input, body.context,
        workflow_id=wf_id,
        provider_config=body.provider_config,
    )

    return WorkflowSummary(
        workflow_id=state.workflow_id,
        template_id=state.template_id,
        status=state.status,
        total_cost_usd=state.total_cost_usd,
        stage_count=len(state.stage_results),
        final_output=state.final_output,
    )


@router.post("/stream")
async def stream_workflow(body: RunWorkflowRequest, request: Request) -> StreamingResponse:
    """Stream stage results as Server-Sent Events."""
    template = _load_template(body.template_id)
    engine = _get_engine(request)
    wf_id = body.workflow_id or str(uuid.uuid4())

    for d in body.directives:
        request.app.state.directive_store.add_directive(
            StageDirective.create(
                workflow_id=wf_id,
                stage_name=d["stage"],
                content=d["content"],
                sector_context=d.get("sector_context"),
            )
        )

    async def event_generator():
        from datetime import datetime, timezone
        from nexus.core.logging.history_store import HistoryRun, HistoryStageEntry

        collected: list = []
        started_at = datetime.now(timezone.utc).isoformat()

        async for stage_result in engine.stream(
            template, body.input, body.context, wf_id,
            provider_config=body.provider_config,
        ):
            collected.append(stage_result)
            data: dict[str, Any] = {
                "stage": stage_result.stage_name,
                "status": stage_result.status.value,
                "next_stage": stage_result.next_stage,
                "output_preview": (
                    stage_result.agent_output.content
                    if stage_result.agent_output
                    else ""
                ),
                "cost_usd": stage_result.agent_output.cost_usd if stage_result.agent_output else 0,
            }
            if stage_result.error:
                data["error"] = stage_result.error
            if stage_result.artifact_zip:
                data["artifact_url"] = (
                    f"/api/v1/workflows/{wf_id}/stages/"
                    f"{stage_result.stage_name}/artifact"
                )
            yield f"data: {json.dumps(data)}\n\n"

        # Record to in-memory history
        history_store = getattr(request.app.state, "history_store", None)
        if history_store is not None:
            final_output = ""
            total_cost = 0.0
            overall_status = "completed"
            for sr in collected:
                if sr.agent_output:
                    final_output = sr.agent_output.content
                    total_cost += sr.agent_output.cost_usd
                if sr.status.value == "failed":
                    overall_status = "failed"

            stage_entries = [
                HistoryStageEntry(
                    stage_name=sr.stage_name,
                    status=sr.status.value,
                    agent_name=sr.agent_output.agent_name if sr.agent_output else None,
                    tier=sr.agent_output.tier.value if sr.agent_output else None,
                    full_output=sr.agent_output.content if sr.agent_output else "",
                    cost_usd=sr.agent_output.cost_usd if sr.agent_output else 0.0,
                    latency_ms=sr.agent_output.latency_ms if sr.agent_output else 0.0,
                    next_stage=sr.next_stage,
                    error=sr.error,
                )
                for sr in collected
            ]

            history_store.record(HistoryRun(
                id=wf_id,
                template_id=body.template_id,
                status=overall_status,
                input_text=body.input,
                final_output=final_output,
                total_cost_usd=total_cost,
                error=None if overall_status == "completed" else "One or more stages failed.",
                started_at=started_at,
                completed_at=datetime.now(timezone.utc).isoformat(),
                stages=stage_entries,
            ))

        yield 'data: {"status": "completed"}\n\n'

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/templates")
async def list_templates() -> list[dict[str, str]]:
    from pathlib import Path
    templates_dir = Path(__file__).parent.parent.parent / "core" / "workflow" / "templates"
    result = []
    for yaml_file in sorted(templates_dir.glob("*.yaml")):
        try:
            t = WorkflowTemplate.from_yaml(yaml_file)
            result.append({
                "id": t.id,
                "name": t.name,
                "description": t.description,
                "tags": ", ".join(t.tags),
            })
        except Exception:
            pass
    return result


@router.get("/templates/{template_id}")
async def get_template(template_id: str) -> dict:
    """Return a full template by ID (searched in built-in and hub directories)."""
    t = _load_template(template_id)
    return t.model_dump()


@router.get("/{workflow_id}/stages/{stage_name}/output")
async def get_stage_output(workflow_id: str, stage_name: str, request: Request) -> dict:
    history_store = getattr(request.app.state, "history_store", None)
    if not history_store:
        raise HTTPException(status_code=503, detail="History store unavailable.")
    run = history_store.get(workflow_id)
    if not run:
        raise HTTPException(status_code=404, detail="Workflow run not found.")
    stage = next((s for s in run.stages if s.stage_name == stage_name), None)
    if not stage:
        raise HTTPException(status_code=404, detail="Stage not found.")
    return {"stage_name": stage_name, "output": stage.full_output, "error": stage.error}


@router.get("/{workflow_id}/stages/{stage_name}/artifact")
async def download_stage_artifact(workflow_id: str, stage_name: str) -> FileResponse:
    import os
    zip_path = f"/tmp/nexus_artifacts/{workflow_id}/{stage_name}.zip"
    if not os.path.exists(zip_path):
        raise HTTPException(status_code=404, detail="Artifact not found or already cleaned up.")
    filename = f"{stage_name}_project.zip"
    return FileResponse(zip_path, media_type="application/zip", filename=filename)


@router.get("/{workflow_id}/cost")
async def get_workflow_cost(workflow_id: str, request: Request) -> dict:
    summary = request.app.state.cost_logger.summarize_workflow(workflow_id)
    return {
        "workflow_id": summary.workflow_id,
        "total_cost_usd": summary.total_cost_usd,
        "total_tokens": summary.total_tokens,
        "by_tier": summary.entries_by_tier,
        "by_agent": summary.entries_by_agent,
    }
