from __future__ import annotations

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from nexus.db.models import CostEntryModel
from nexus.core.logging.cost_logger import TaskCostEntry


class CostRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save(self, entry: TaskCostEntry, workflow_run_id: str) -> CostEntryModel:
        model = CostEntryModel(
            workflow_run_id=workflow_run_id,
            task_id=entry.task_id,
            agent_id=entry.agent_id,
            agent_name=entry.agent_name,
            tier=entry.tier,
            model=entry.model,
            prompt_tokens=entry.prompt_tokens,
            completion_tokens=entry.completion_tokens,
            cost_usd=entry.cost_usd,
            latency_ms=entry.latency_ms,
        )
        self._session.add(model)
        await self._session.flush()
        return model

    async def get_workflow_summary(self, workflow_run_id: str) -> dict:
        rows = await self._session.execute(
            select(
                CostEntryModel.tier,
                func.sum(CostEntryModel.cost_usd).label("total_cost"),
                func.sum(CostEntryModel.prompt_tokens + CostEntryModel.completion_tokens).label("total_tokens"),
                func.count().label("count"),
            )
            .where(CostEntryModel.workflow_run_id == workflow_run_id)
            .group_by(CostEntryModel.tier)
        )
        by_tier: dict[str, float] = {}
        total_cost = 0.0
        total_tokens = 0
        for row in rows:
            by_tier[row.tier] = float(row.total_cost)
            total_cost += float(row.total_cost)
            total_tokens += int(row.total_tokens)

        agent_rows = await self._session.execute(
            select(
                CostEntryModel.agent_name,
                func.sum(CostEntryModel.cost_usd).label("total_cost"),
            )
            .where(CostEntryModel.workflow_run_id == workflow_run_id)
            .group_by(CostEntryModel.agent_name)
        )
        by_agent = {row.agent_name: float(row.total_cost) for row in agent_rows}

        return {
            "workflow_id": workflow_run_id,
            "total_cost_usd": total_cost,
            "total_tokens": total_tokens,
            "by_tier": by_tier,
            "by_agent": by_agent,
        }

    async def get_global_cost_by_tier(self) -> dict[str, float]:
        rows = await self._session.execute(
            select(
                CostEntryModel.tier,
                func.sum(CostEntryModel.cost_usd).label("total"),
            ).group_by(CostEntryModel.tier)
        )
        return {row.tier: float(row.total) for row in rows}
