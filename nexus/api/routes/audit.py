from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter()


@router.get("/{workflow_id}")
async def get_audit_log(workflow_id: str, request: Request) -> list[dict]:
    entries = request.app.state.audit_logger.get_workflow_audit(workflow_id)
    return [
        {
            "entry_id": e.entry_id,
            "stage_name": e.stage_name,
            "agent_name": e.agent_name,
            "decision_type": e.decision_type.value,
            "decision": e.decision,
            "reasoning": e.reasoning,
            "timestamp": e.timestamp,
        }
        for e in entries
    ]


@router.get("/{workflow_id}/report")
async def get_audit_report(workflow_id: str, request: Request) -> dict:
    report = request.app.state.audit_logger.render_audit_report(workflow_id)
    return {"workflow_id": workflow_id, "report": report}


@router.post("/{workflow_id}/blame")
async def blame_bug(workflow_id: str, request: Request, body: dict) -> dict:
    from nexus.core.logging.blame_graph import BugReport, BlameSeverity
    bug = BugReport(
        bug_id=body.get("bug_id", "unknown"),
        workflow_id=workflow_id,
        artifact=body["artifact"],
        description=body["description"],
        severity=BlameSeverity(body.get("severity", "medium")),
    )
    result = request.app.state.blame_graph.blame_bug(bug)
    report = request.app.state.blame_graph.render_blame_report(result)
    return {
        "bug_id": bug.bug_id,
        "root_cause": result.root_cause_hypothesis,
        "suggestions": result.improvement_suggestions,
        "chain_length": len(result.chain),
        "full_report": report,
    }
