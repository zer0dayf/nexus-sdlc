from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select, desc, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nexus.db.models import WorkflowRunModel, StageResultModel
from nexus.core.workflow.engine import WorkflowState, StageResult


class WorkflowRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, state: WorkflowState) -> WorkflowRunModel:
        run = WorkflowRunModel(
            id=state.workflow_id,
            template_id=state.template_id,
            input_text=state.input,
            status=state.status,
            context=state.context,
            started_at=datetime.fromisoformat(state.started_at) if state.started_at else datetime.now(timezone.utc),
        )
        self._session.add(run)
        await self._session.flush()
        return run

    async def update_status(
        self,
        workflow_id: str,
        status: str,
        final_output: str | None = None,
        total_cost_usd: float = 0.0,
        total_tokens: int = 0,
        error: str | None = None,
    ) -> None:
        run = await self._session.get(WorkflowRunModel, workflow_id)
        if not run:
            return
        run.status = status
        run.final_output = final_output
        run.total_cost_usd = total_cost_usd
        run.total_tokens = total_tokens
        run.error = error
        run.completed_at = datetime.now(timezone.utc)
        await self._session.flush()

    async def add_stage_result(
        self,
        workflow_id: str,
        result: StageResult,
    ) -> StageResultModel:
        output = result.agent_output
        stage_model = StageResultModel(
            workflow_run_id=workflow_id,
            stage_name=result.stage_name,
            status=result.status.value,
            agent_id=output.agent_id if output else None,
            agent_name=output.agent_name if output else None,
            tier=output.tier.value if output else None,
            output_preview=(output.content[:500] if output else None),
            full_output=(output.content if output else None),
            next_stage=result.next_stage,
            cost_usd=output.cost_usd if output else 0.0,
            prompt_tokens=output.token_usage.get("prompt_tokens", 0) if output else 0,
            completion_tokens=output.token_usage.get("completion_tokens", 0) if output else 0,
            latency_ms=output.latency_ms if output else 0.0,
        )
        self._session.add(stage_model)
        await self._session.flush()
        return stage_model

    async def get(self, workflow_id: str) -> WorkflowRunModel | None:
        stmt = (
            select(WorkflowRunModel)
            .where(WorkflowRunModel.id == workflow_id)
            .options(selectinload(WorkflowRunModel.stages))
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_recent(
        self,
        limit: int = 20,
        offset: int = 0,
        template_id: str | None = None,
        status: str | None = None,
    ) -> list[WorkflowRunModel]:
        stmt = select(WorkflowRunModel).order_by(desc(WorkflowRunModel.started_at))
        if template_id:
            stmt = stmt.where(WorkflowRunModel.template_id == template_id)
        if status:
            stmt = stmt.where(WorkflowRunModel.status == status)
        stmt = stmt.limit(limit).offset(offset)
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def get_stats(self) -> dict[str, Any]:
        total = await self._session.scalar(select(func.count()).select_from(WorkflowRunModel))
        completed = await self._session.scalar(
            select(func.count()).select_from(WorkflowRunModel).where(WorkflowRunModel.status == "completed")
        )
        total_cost = await self._session.scalar(
            select(func.sum(WorkflowRunModel.total_cost_usd)).select_from(WorkflowRunModel)
        )
        return {
            "total_runs": total or 0,
            "completed_runs": completed or 0,
            "total_cost_usd": float(total_cost or 0),
        }

    async def delete(self, workflow_id: str) -> bool:
        run = await self._session.get(WorkflowRunModel, workflow_id)
        if not run:
            return False
        await self._session.delete(run)
        await self._session.flush()
        return True
