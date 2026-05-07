from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nexus.db.models import AuditEntryModel, BlameNodeModel
from nexus.core.logging.audit import AuditEntry
from nexus.core.logging.blame_graph import BlameNode, BugReport, BlameSeverity


class AuditRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save_audit(self, entry: AuditEntry, workflow_run_id: str) -> AuditEntryModel:
        model = AuditEntryModel(
            workflow_run_id=workflow_run_id,
            stage_name=entry.stage_name,
            agent_id=entry.agent_id,
            agent_name=entry.agent_name,
            decision_type=entry.decision_type.value,
            decision=entry.decision,
            reasoning=entry.reasoning,
            alternatives_considered=entry.alternatives_considered,
            chain_of_thought=entry.chain_of_thought,
        )
        self._session.add(model)
        await self._session.flush()
        return model

    async def get_workflow_audit(self, workflow_run_id: str) -> list[AuditEntryModel]:
        stmt = (
            select(AuditEntryModel)
            .where(AuditEntryModel.workflow_run_id == workflow_run_id)
            .order_by(AuditEntryModel.created_at)
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def save_blame_node(self, node: BlameNode, workflow_run_id: str) -> BlameNodeModel:
        model = BlameNodeModel(
            workflow_run_id=workflow_run_id,
            artifact=node.artifact,
            stage_name=node.stage_name,
            agent_id=node.agent_id,
            agent_name=node.agent_name,
            tier=node.tier,
            action=node.action,
            comment=node.comment,
        )
        self._session.add(model)
        await self._session.flush()
        return model

    async def get_blame_chain(self, workflow_run_id: str, artifact: str) -> list[BlameNodeModel]:
        stmt = (
            select(BlameNodeModel)
            .where(
                BlameNodeModel.workflow_run_id == workflow_run_id,
                BlameNodeModel.artifact == artifact,
            )
            .order_by(BlameNodeModel.created_at)
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().all())
