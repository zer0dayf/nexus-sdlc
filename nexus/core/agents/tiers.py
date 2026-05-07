from enum import Enum
from dataclasses import dataclass, field


class AgentTier(str, Enum):
    JUNIOR = "junior"
    MID = "mid"
    SENIOR = "senior"


@dataclass
class TierConfig:
    tier: AgentTier
    default_models: list[str]
    cost_multiplier: float
    token_budget: int
    description: str
    use_cases: list[str] = field(default_factory=list)


TIER_CONFIGS: dict[AgentTier, TierConfig] = {
    AgentTier.JUNIOR: TierConfig(
        tier=AgentTier.JUNIOR,
        default_models=["gpt-4o-mini", "ollama/llama3:8b"],
        cost_multiplier=1.0,
        token_budget=2048,
        description="Fast, narrow context, instruction-following.",
        use_cases=["unit_test", "simple_refactor", "css_html", "boilerplate"],
    ),
    AgentTier.MID: TierConfig(
        tier=AgentTier.MID,
        default_models=["gemini/gemini-1.5-flash", "mistral/mistral-large-latest"],
        cost_multiplier=5.0,
        token_budget=8192,
        description="Balanced reasoning, medium-scale context.",
        use_cases=["api_development", "documentation", "standard_bugfix", "integration"],
    ),
    AgentTier.SENIOR: TierConfig(
        tier=AgentTier.SENIOR,
        default_models=["claude-sonnet-4-6", "gpt-4o"],
        cost_multiplier=25.0,
        token_budget=32768,
        description="Strategic thinking, complex architecture, zero-shot success.",
        use_cases=["system_design", "security_audit", "complex_debug", "architecture"],
    ),
}
