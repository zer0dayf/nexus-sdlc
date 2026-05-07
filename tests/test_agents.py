import pytest
from unittest.mock import AsyncMock, patch, MagicMock

from nexus.core.agents.base_agent import BaseAgent, AgentOutput
from nexus.core.agents.tiers import AgentTier
from nexus.core.agents.roles import RoleType, RoleLibrary
from nexus.core.agents.perspectives import PerspectiveLibrary, PerspectiveType


def test_role_library_all_roles():
    roles = RoleLibrary.all()
    assert len(roles) > 0
    types = {r.type for r in roles}
    assert RoleType.ARCHITECT in types
    assert RoleType.QA_TESTER in types


def test_perspective_injection_builds_prompt():
    agent = BaseAgent(role=RoleType.QA_TESTER)
    agent.add_perspective(PerspectiveLibrary.get(PerspectiveType.SECURITY_ARCHITECT))

    prompt = agent._build_system_prompt()
    assert "Security Architect" in prompt
    assert "SQL injection" in prompt


def test_agent_name_includes_perspectives():
    agent = BaseAgent(role=RoleType.QA_TESTER)
    assert "Security Architect" not in agent.name

    agent.add_perspective(PerspectiveLibrary.get(PerspectiveType.SECURITY_ARCHITECT))
    assert "Security Architect" in agent.name


def test_tier_config_cost_multiplier():
    from nexus.core.agents.tiers import TIER_CONFIGS
    assert TIER_CONFIGS[AgentTier.JUNIOR].cost_multiplier == 1.0
    assert TIER_CONFIGS[AgentTier.SENIOR].cost_multiplier == 25.0


def test_stage_directive_injected():
    agent = BaseAgent(role=RoleType.BACKEND_DEV)
    prompt = agent._build_system_prompt(stage_directive="Use MIL-STD standards.")
    assert "MIL-STD" in prompt
    assert "STAGE DIRECTIVE" in prompt


@pytest.mark.asyncio
async def test_agent_run_mocked():
    mock_response = MagicMock()
    mock_response.choices = [MagicMock(message=MagicMock(content="Hello from agent"))]
    mock_response.usage = MagicMock(prompt_tokens=10, completion_tokens=20, total_tokens=30)

    with patch("nexus.core.agents.base_agent.acompletion", new=AsyncMock(return_value=mock_response)):
        agent = BaseAgent(role=RoleType.BACKEND_DEV, tier=AgentTier.JUNIOR)
        output = await agent.run(task="Write a hello world function.")

    assert output.content == "Hello from agent"
    assert output.tier == AgentTier.JUNIOR
    assert output.token_usage["total_tokens"] == 30
