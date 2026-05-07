import pytest
import tempfile
from pathlib import Path

from nexus.core.logging.cost_logger import CostLogger, TaskCostEntry
from nexus.core.logging.blame_graph import BlameGraph, BlameNode, BugReport, BlameSeverity
from nexus.core.logging.audit import AuditLogger, AuditEntry, DecisionType


@pytest.mark.asyncio
async def test_cost_logger_records_and_summarizes():
    with tempfile.TemporaryDirectory() as tmpdir:
        logger = CostLogger(log_dir=tmpdir)

        entry = TaskCostEntry(
            task_id="task-1",
            workflow_id="wf-1",
            agent_id="agent-1",
            agent_name="Backend Dev",
            tier="mid",
            model="gpt-4o-mini",
            prompt_tokens=100,
            completion_tokens=200,
            cost_usd=0.005,
            latency_ms=1200.0,
        )
        await logger.log(entry)

        summary = logger.summarize_workflow("wf-1")
        assert summary.total_cost_usd == pytest.approx(0.005)
        assert summary.total_tokens == 300
        assert summary.entries_by_tier["mid"] == pytest.approx(0.005)


@pytest.mark.asyncio
async def test_blame_graph_reconstructs_chain():
    with tempfile.TemporaryDirectory() as tmpdir:
        graph = BlameGraph(log_dir=tmpdir)

        await graph.record(BlameNode(
            node_id="n1", workflow_id="wf-1", artifact="auth.py",
            stage_name="development", agent_id="a1", agent_name="Junior Dev",
            tier="junior", action="wrote", comment="Implemented basic auth"
        ))
        await graph.record(BlameNode(
            node_id="n2", workflow_id="wf-1", artifact="auth.py",
            stage_name="qa_testing", agent_id="a2", agent_name="QA Engineer",
            tier="mid", action="approved", comment="Passed functional tests"
        ))

        bug = BugReport(
            bug_id="bug-001", workflow_id="wf-1",
            artifact="auth.py", description="SQL injection in login",
            severity=BlameSeverity.CRITICAL
        )
        result = graph.blame_bug(bug)

        assert len(result.chain) == 2
        assert "Junior Dev" in result.root_cause_hypothesis
        assert len(result.improvement_suggestions) > 0


@pytest.mark.asyncio
async def test_audit_logger_renders_report():
    with tempfile.TemporaryDirectory() as tmpdir:
        logger = AuditLogger(log_dir=tmpdir)

        await logger.log(AuditEntry(
            entry_id="e1", workflow_id="wf-1",
            stage_name="architecture", agent_id="a1",
            agent_name="Senior Architect",
            decision_type=DecisionType.LIBRARY_SELECTION,
            decision="Use PostgreSQL over MongoDB",
            reasoning="Relational data model fits the domain better",
            alternatives_considered=["MongoDB", "DynamoDB"],
        ))

        report = logger.render_audit_report("wf-1")
        assert "PostgreSQL" in report
        assert "MongoDB" in report
        assert "Senior Architect" in report
