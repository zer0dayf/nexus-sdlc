from __future__ import annotations

import uuid
import time
from dataclasses import dataclass, field
from typing import Any

from litellm import acompletion, token_counter
from litellm.utils import ModelResponse

from nexus.core.agents.tiers import AgentTier, TIER_CONFIGS
from nexus.core.agents.roles import AgentRole, RoleType, RoleLibrary
from nexus.core.agents.perspectives import Perspective
from nexus.core.logging.cost_logger import CostLogger, TaskCostEntry


@dataclass
class AgentMessage:
    role: str  # "system" | "user" | "assistant"
    content: str


@dataclass
class AgentOutput:
    agent_id: str
    agent_name: str
    role: RoleType
    tier: AgentTier
    content: str
    reasoning: str | None
    token_usage: dict[str, int]
    cost_usd: float
    latency_ms: float
    perspectives_applied: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


class BaseAgent:
    """
    A Nexus agent: combines a Role, an optional set of Perspective masks,
    and a Tier (which determines the model and budget).
    """

    def __init__(
        self,
        role: AgentRole | RoleType,
        tier: AgentTier | None = None,
        model_override: str | None = None,
        api_key_override: str | None = None,
        base_url_override: str | None = None,
        perspectives: list[Perspective] | None = None,
        token_budget_override: int | None = None,
        agent_id: str | None = None,
        workflow_id: str | None = None,
    ) -> None:
        self.id = agent_id or str(uuid.uuid4())
        self.workflow_id = workflow_id

        self.role: AgentRole = RoleLibrary.get(role) if isinstance(role, RoleType) else role
        self.tier: AgentTier = tier or self.role.default_tier
        self.tier_config = TIER_CONFIGS[self.tier]

        self.model = model_override or self.tier_config.default_models[0]
        self.api_key: str | None = api_key_override
        self.base_url: str | None = base_url_override
        self.perspectives: list[Perspective] = perspectives or []
        self.token_budget = token_budget_override or self.tier_config.token_budget

        self._cost_logger = CostLogger()

    @property
    def name(self) -> str:
        parts = [self.role.name]
        if self.perspectives:
            masks = ", ".join(p.name for p in self.perspectives)
            parts.append(f"[{masks}]")
        return " ".join(parts)

    def _build_system_prompt(self, stage_directive: str | None = None) -> str:
        parts = [self.role.base_system_prompt]

        for perspective in self.perspectives:
            parts.append(f"\n\n--- PERSPECTIVE: {perspective.name.upper()} ---")
            parts.append(perspective.system_prompt_injection)

        if stage_directive:
            parts.append(f"\n\n--- STAGE DIRECTIVE ---")
            parts.append(stage_directive)

        return "\n".join(parts)

    async def run(
        self,
        task: str,
        context: str | None = None,
        stage_directive: str | None = None,
        conversation_history: list[AgentMessage] | None = None,
        task_id: str | None = None,
    ) -> AgentOutput:
        system_prompt = self._build_system_prompt(stage_directive)

        messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]

        if conversation_history:
            for msg in conversation_history:
                messages.append({"role": msg.role, "content": msg.content})

        user_content = task
        if context:
            user_content = f"## Context\n{context}\n\n## Task\n{task}"

        messages.append({"role": "user", "content": user_content})

        start_time = time.monotonic()

        # Cap token budget to the model's actual max output tokens
        effective_budget = self._cap_token_budget(self.token_budget)

        # Build kwargs for LiteLLM — only pass non-None keys/urls
        litellm_kwargs: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "max_tokens": effective_budget,
        }
        if self.api_key:
            litellm_kwargs["api_key"] = self.api_key
        if self.base_url:
            litellm_kwargs["api_base"] = self.base_url

        response: ModelResponse = await acompletion(**litellm_kwargs)
        latency_ms = (time.monotonic() - start_time) * 1000

        choice = response.choices[0]
        content = choice.message.content or ""

        usage = response.usage
        token_usage = {
            "prompt_tokens": usage.prompt_tokens if usage else 0,
            "completion_tokens": usage.completion_tokens if usage else 0,
            "total_tokens": usage.total_tokens if usage else 0,
        }

        cost_usd = self._estimate_cost(token_usage)

        output = AgentOutput(
            agent_id=self.id,
            agent_name=self.name,
            role=self.role.type,
            tier=self.tier,
            content=content,
            reasoning=None,
            token_usage=token_usage,
            cost_usd=cost_usd,
            latency_ms=latency_ms,
            perspectives_applied=[p.type.value for p in self.perspectives],
        )

        await self._cost_logger.log(
            TaskCostEntry(
                task_id=task_id or str(uuid.uuid4()),
                workflow_id=self.workflow_id or "standalone",
                agent_id=self.id,
                agent_name=self.name,
                tier=self.tier.value,
                model=self.model,
                prompt_tokens=token_usage["prompt_tokens"],
                completion_tokens=token_usage["completion_tokens"],
                cost_usd=cost_usd,
                latency_ms=latency_ms,
            )
        )

        return output

    def _cap_token_budget(self, budget: int) -> int:
        """Cap token budget to the model's actual max output token limit."""
        try:
            import litellm
            info = litellm.get_model_info(self.model)
            model_max = info.get("max_output_tokens") or info.get("max_tokens")
            if model_max and isinstance(model_max, int):
                return min(budget, model_max)
        except Exception:
            pass
        return budget

    def _estimate_cost(self, token_usage: dict[str, int]) -> float:
        """Rough USD cost estimate using litellm's cost data."""
        try:
            import litellm
            cost = litellm.completion_cost(
                model=self.model,
                prompt_tokens=token_usage["prompt_tokens"],
                completion_tokens=token_usage["completion_tokens"],
            )
            return float(cost)
        except Exception:
            # Fallback: estimate based on tier multiplier
            total = token_usage.get("total_tokens", 0)
            base_rate = 0.000001  # $0.001 per 1000 tokens baseline
            return total * base_rate * self.tier_config.cost_multiplier

    def add_perspective(self, perspective: Perspective) -> "BaseAgent":
        """Attach a perspective mask to this agent (returns self for chaining)."""
        if perspective not in self.perspectives:
            self.perspectives.append(perspective)
        return self

    def remove_perspective(self, perspective: Perspective) -> "BaseAgent":
        self.perspectives = [p for p in self.perspectives if p.type != perspective.type]
        return self

    def __repr__(self) -> str:
        return f"<Agent {self.name} | {self.tier.value} | {self.model}>"
