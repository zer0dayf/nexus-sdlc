import pytest
from pathlib import Path
from unittest.mock import AsyncMock, patch, MagicMock

from nexus.core.workflow.template import WorkflowTemplate, StageConfig, BranchCondition, ConditionOperator
from nexus.core.workflow.engine import WorkflowEngine, WorkflowState
from nexus.core.agents.roles import RoleType
from nexus.core.agents.tiers import AgentTier


TEMPLATES_DIR = Path(__file__).parent.parent / "core" / "workflow" / "templates"


def test_load_security_first_template():
    t = WorkflowTemplate.from_yaml(TEMPLATES_DIR / "security_first_dev.yaml")
    assert t.id == "security_first_dev"
    assert t.entry_stage == "architecture"
    assert "qa_testing" in t.stages
    assert "bug_fixing" in t.stages


def test_load_indie_hacker_template():
    t = WorkflowTemplate.from_yaml(TEMPLATES_DIR / "indie_hacker.yaml")
    assert t.entry_stage == "design_and_build"


def test_branch_condition_evaluation():
    condition = BranchCondition(
        field="qa_report",
        operator=ConditionOperator.CONTAINS,
        value="FAIL",
        next_stage="bug_fixing",
    )
    assert condition.evaluate({"qa_report": "Test result: FAIL - SQL injection found"})
    assert not condition.evaluate({"qa_report": "Test result: PASS"})
    assert not condition.evaluate({})


def test_branch_condition_gt():
    cond = BranchCondition(
        field="complexity_score",
        operator=ConditionOperator.GREATER_THAN,
        value=7,
        next_stage="senior_review",
    )
    assert cond.evaluate({"complexity_score": 8})
    assert not cond.evaluate({"complexity_score": 5})


def test_template_invalid_entry_stage():
    import pytest
    from pydantic import ValidationError
    with pytest.raises(ValidationError):
        WorkflowTemplate.from_dict({
            "id": "bad",
            "name": "Bad",
            "entry_stage": "nonexistent",
            "stages": {
                "only_stage": {
                    "name": "only_stage",
                    "role": "backend_dev",
                }
            }
        })


@pytest.mark.asyncio
async def test_workflow_engine_runs_stages():
    template = WorkflowTemplate.from_yaml(TEMPLATES_DIR / "indie_hacker.yaml")

    mock_response = MagicMock()
    mock_response.choices = [MagicMock(message=MagicMock(content="MVP code here"))]
    mock_response.usage = MagicMock(prompt_tokens=50, completion_tokens=100, total_tokens=150)

    with patch("nexus.core.agents.base_agent.acompletion", new=AsyncMock(return_value=mock_response)):
        engine = WorkflowEngine()
        state = await engine.run(template, "Build a todo app API")

    assert state.status == "completed"
    assert len(state.stage_results) > 0
    assert state.total_cost_usd >= 0
