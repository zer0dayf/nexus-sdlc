from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Callable, Awaitable


@dataclass
class StageDirective:
    """
    A human-authored directive injected into a specific workflow stage.
    The agent reads this when it arrives at the stage — no live interruption needed.
    """

    directive_id: str
    workflow_id: str
    stage_name: str
    content: str
    author: str = "human"
    created_at: str = ""
    sector_context: str | None = None  # e.g., "defense", "fintech", "healthcare"

    def __post_init__(self) -> None:
        if not self.created_at:
            self.created_at = datetime.now(timezone.utc).isoformat()

    @classmethod
    def create(
        cls,
        workflow_id: str,
        stage_name: str,
        content: str,
        author: str = "human",
        sector_context: str | None = None,
    ) -> "StageDirective":
        return cls(
            directive_id=str(uuid.uuid4()),
            workflow_id=workflow_id,
            stage_name=stage_name,
            content=content,
            author=author,
            sector_context=sector_context,
        )


class ApprovalStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    TIMED_OUT = "timed_out"


@dataclass
class ApprovalRequest:
    request_id: str
    workflow_id: str
    stage_name: str
    agent_name: str
    summary: str
    full_output: str
    status: ApprovalStatus = ApprovalStatus.PENDING
    reviewer_comment: str = ""
    created_at: str = ""
    resolved_at: str = ""

    def __post_init__(self) -> None:
        if not self.created_at:
            self.created_at = datetime.now(timezone.utc).isoformat()


@dataclass
class ApprovalGate:
    """Result of a human approval check."""

    request: ApprovalRequest
    approved: bool
    comment: str


class DirectiveStore:
    """
    Central store for all human directives and approval requests.

    Directives: pre-authored, injected passively at checkpoint arrival.
    Approvals: blocking gates where a human must approve before the workflow continues.
    """

    def __init__(self) -> None:
        self._directives: dict[str, list[StageDirective]] = {}  # workflow_id -> directives
        self._pending_approvals: dict[str, ApprovalRequest] = {}  # request_id -> request
        self._approval_callbacks: dict[str, asyncio.Event] = {}

    def add_directive(self, directive: StageDirective) -> None:
        key = directive.workflow_id
        if key not in self._directives:
            self._directives[key] = []
        self._directives[key].append(directive)

    def get_directives(self, workflow_id: str, stage_name: str) -> list[StageDirective]:
        return [
            d for d in self._directives.get(workflow_id, [])
            if d.stage_name == stage_name
        ]

    def get_directive_prompt(self, workflow_id: str, stage_name: str) -> str | None:
        """Return a combined directive injection string for the given stage, or None."""
        directives = self.get_directives(workflow_id, stage_name)
        if not directives:
            return None

        parts = ["## Human Directives for This Stage"]
        for d in directives:
            if d.sector_context:
                parts.append(f"[Sector: {d.sector_context}] {d.content}")
            else:
                parts.append(d.content)

        return "\n".join(parts)

    async def request_approval(
        self,
        workflow_id: str,
        stage_name: str,
        agent_name: str,
        summary: str,
        full_output: str,
        timeout_seconds: float = 300.0,
        notify_fn: Callable[[ApprovalRequest], Awaitable[None]] | None = None,
    ) -> ApprovalGate:
        """
        Create a blocking approval gate. Suspends workflow until human approves/rejects
        or timeout is reached (auto-approves on timeout by default).
        """
        request = ApprovalRequest(
            request_id=str(uuid.uuid4()),
            workflow_id=workflow_id,
            stage_name=stage_name,
            agent_name=agent_name,
            summary=summary,
            full_output=full_output,
        )

        event = asyncio.Event()
        self._pending_approvals[request.request_id] = request
        self._approval_callbacks[request.request_id] = event

        if notify_fn:
            await notify_fn(request)

        try:
            await asyncio.wait_for(event.wait(), timeout=timeout_seconds)
        except asyncio.TimeoutError:
            request.status = ApprovalStatus.TIMED_OUT
            request.resolved_at = datetime.now(timezone.utc).isoformat()
            return ApprovalGate(request=request, approved=True, comment="Auto-approved: timeout")
        finally:
            self._approval_callbacks.pop(request.request_id, None)

        approved = request.status == ApprovalStatus.APPROVED
        return ApprovalGate(request=request, approved=approved, comment=request.reviewer_comment)

    def resolve_approval(
        self,
        request_id: str,
        approved: bool,
        comment: str = "",
    ) -> None:
        """Called by the human (via API) to resolve a pending approval."""
        request = self._pending_approvals.get(request_id)
        if not request:
            raise ValueError(f"No pending approval found: {request_id}")

        request.status = ApprovalStatus.APPROVED if approved else ApprovalStatus.REJECTED
        request.reviewer_comment = comment
        request.resolved_at = datetime.now(timezone.utc).isoformat()

        event = self._approval_callbacks.get(request_id)
        if event:
            event.set()

    def list_pending_approvals(self, workflow_id: str | None = None) -> list[ApprovalRequest]:
        pending = [
            r for r in self._pending_approvals.values()
            if r.status == ApprovalStatus.PENDING
        ]
        if workflow_id:
            pending = [r for r in pending if r.workflow_id == workflow_id]
        return pending
