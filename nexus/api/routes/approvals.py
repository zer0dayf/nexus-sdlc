from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from nexus.core.human_loop.steering import ApprovalRequest, ApprovalStatus

router = APIRouter()


class ResolveApprovalRequest(BaseModel):
    approved: bool
    comment: str = ""


@router.get("/pending")
async def list_pending_approvals(
    request: Request, workflow_id: str | None = None
) -> list[dict]:
    pending = request.app.state.directive_store.list_pending_approvals(workflow_id)
    return [
        {
            "request_id": r.request_id,
            "workflow_id": r.workflow_id,
            "stage_name": r.stage_name,
            "agent_name": r.agent_name,
            "summary": r.summary,
            "created_at": r.created_at,
        }
        for r in pending
    ]


@router.get("/{request_id}")
async def get_approval_detail(request_id: str, request: Request) -> dict:
    pending = request.app.state.directive_store._pending_approvals.get(request_id)
    if not pending:
        raise HTTPException(status_code=404, detail="Approval request not found.")
    return {
        "request_id": pending.request_id,
        "workflow_id": pending.workflow_id,
        "stage_name": pending.stage_name,
        "agent_name": pending.agent_name,
        "summary": pending.summary,
        "full_output": pending.full_output,
        "status": pending.status.value,
        "created_at": pending.created_at,
    }


@router.post("/{request_id}/resolve")
async def resolve_approval(
    request_id: str, body: ResolveApprovalRequest, request: Request
) -> dict:
    try:
        request.app.state.directive_store.resolve_approval(
            request_id, body.approved, body.comment
        )
        return {"status": "resolved", "approved": body.approved}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
