from __future__ import annotations

import uuid
from typing import Any, AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession

from nexus.core.workflow.engine import WorkflowEngine, WorkflowState, StageResult
from nexus.core.workflow.template import WorkflowTemplate
from nexus.core.human_loop.steering import DirectiveStore
from nexus.core.logging.audit import AuditLogger
from nexus.core.logging.blame_graph import BlameGraph
from nexus.core.logging.cost_logger import CostLogger
from nexus.db.repositories.workflow import WorkflowRepository
from nexus.db.repositories.cost import CostRepository
from nexus.db.repositories.audit import AuditRepository
from nexus.cache.redis_client import RedisClient


class PersistentWorkflowEngine(WorkflowEngine):
    """
    Extends WorkflowEngine with:
    - PostgreSQL persistence for all runs, stages, costs, and audit entries
    - Redis pub/sub for real-time stage event streaming
    - Template caching via Redis
    """

    def __init__(
        self,
        session: AsyncSession,
        redis: RedisClient,
        directive_store: DirectiveStore | None = None,
        audit_logger: AuditLogger | None = None,
        blame_graph: BlameGraph | None = None,
        cost_logger: CostLogger | None = None,
    ) -> None:
        super().__init__(
            directive_store=directive_store,
            audit_logger=audit_logger,
            blame_graph=blame_graph,
            cost_logger=cost_logger,
        )
        self._session = session
        self._redis = redis
        self._workflow_repo = WorkflowRepository(session)
        self._cost_repo = CostRepository(session)
        self._audit_repo = AuditRepository(session)

    async def run(
        self,
        template: WorkflowTemplate,
        input_text: str,
        context: dict[str, Any] | None = None,
        workflow_id: str | None = None,
        provider_config: dict[str, Any] | None = None,
    ) -> WorkflowState:
        state = WorkflowState(
            workflow_id=workflow_id or str(uuid.uuid4()),
            template_id=template.id,
            input=input_text,
            context=context or {},
            current_stage=template.entry_stage,
            status="running",
        )

        # Persist initial run record
        await self._workflow_repo.create(state)

        async for _ in self._execute_stages(template, state, provider_config or {}):
            pass

        # Persist final status
        await self._workflow_repo.update_status(
            workflow_id=state.workflow_id,
            status=state.status,
            final_output=state.final_output,
            total_cost_usd=state.total_cost_usd,
            error=state.error,
        )

        return state

    async def stream(
        self,
        template: WorkflowTemplate,
        input_text: str,
        context: dict[str, Any] | None = None,
        workflow_id: str | None = None,
        provider_config: dict[str, Any] | None = None,
    ) -> AsyncIterator[StageResult]:
        state = WorkflowState(
            workflow_id=workflow_id or str(uuid.uuid4()),
            template_id=template.id,
            input=input_text,
            context=context or {},
            current_stage=template.entry_stage,
            status="running",
        )

        await self._workflow_repo.create(state)

        async for result in self._execute_stages(template, state, provider_config or {}):
            # Persist stage result to DB
            await self._workflow_repo.add_stage_result(state.workflow_id, result)

            # Publish to Redis for real-time SSE
            event = {
                "stage": result.stage_name,
                "status": result.status.value,
                "next_stage": result.next_stage,
                "output_preview": (
                    result.agent_output.content[:500]
                    if result.agent_output
                    else ""
                ),
                "cost_usd": result.agent_output.cost_usd if result.agent_output else 0,
            }
            await self._redis.publish_stage_event(state.workflow_id, event)

            # Persist cost entry
            if result.agent_output:
                from nexus.core.logging.cost_logger import TaskCostEntry
                cost_entry = TaskCostEntry(
                    task_id=f"{state.workflow_id}_{result.stage_name}",
                    workflow_id=state.workflow_id,
                    agent_id=result.agent_output.agent_id,
                    agent_name=result.agent_output.agent_name,
                    tier=result.agent_output.tier.value,
                    model=getattr(result.agent_output, "model", "unknown"),
                    prompt_tokens=result.agent_output.token_usage.get("prompt_tokens", 0),
                    completion_tokens=result.agent_output.token_usage.get("completion_tokens", 0),
                    cost_usd=result.agent_output.cost_usd,
                    latency_ms=result.agent_output.latency_ms,
                )
                await self._cost_repo.save(cost_entry, state.workflow_id)

            yield result

        await self._workflow_repo.update_status(
            workflow_id=state.workflow_id,
            status=state.status,
            final_output=state.final_output,
            total_cost_usd=state.total_cost_usd,
            error=state.error,
        )

        # Signal completion via Redis
        await self._redis.publish_stage_event(
            state.workflow_id, {"status": "completed", "workflow_id": state.workflow_id}
        )
