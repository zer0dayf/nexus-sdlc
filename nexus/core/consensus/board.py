from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import AsyncIterator

from nexus.core.agents.base_agent import BaseAgent, AgentMessage, AgentOutput
from nexus.core.agents.tiers import AgentTier


@dataclass
class DiscussionTurn:
    turn_id: str
    agent_id: str
    agent_name: str
    tier: str
    content: str
    timestamp: str = ""

    def __post_init__(self) -> None:
        if not self.timestamp:
            self.timestamp = datetime.now(timezone.utc).isoformat()


@dataclass
class ConsensusResult:
    session_id: str
    topic: str
    decision: str
    confidence: str  # "high" | "medium" | "low"
    rationale: str
    dissenting_views: list[str]
    discussion_log: list[DiscussionTurn]
    total_cost_usd: float
    participants: list[str]


class ConsensusBoard:
    """
    Multi-agent consensus engine ("The Boardroom").

    A moderator (Senior) facilitates a structured discussion between N agents.
    Each participant analyzes the previous outputs, adds arguments, and the
    moderator synthesizes a final decision with full discussion log.
    """

    def __init__(
        self,
        moderator: BaseAgent,
        participants: list[BaseAgent],
        max_rounds: int = 2,
    ) -> None:
        if moderator.tier != AgentTier.SENIOR:
            raise ValueError("Consensus moderator must be a Senior-tier agent.")

        self.session_id = str(uuid.uuid4())
        self.moderator = moderator
        self.participants = participants
        self.max_rounds = max_rounds
        self.discussion_log: list[DiscussionTurn] = []
        self._total_cost = 0.0

    async def deliberate(
        self,
        topic: str,
        context: str | None = None,
    ) -> ConsensusResult:
        """
        Run the full consensus protocol:
        1. Each participant states their position.
        2. Each participant responds to others (max_rounds times).
        3. Moderator synthesizes the final decision.
        """
        all_outputs: list[AgentOutput] = []

        # Round 1: Initial positions
        for agent in self.participants:
            prompt = (
                f"You are participating in a team decision-making session.\n\n"
                f"**Topic:** {topic}\n\n"
                f"State your position clearly. Be concise but thorough. "
                f"Reference specific technical or domain concerns."
            )
            output = await agent.run(
                task=prompt,
                context=context,
                task_id=f"{self.session_id}_round1_{agent.id}",
            )
            all_outputs.append(output)
            self._total_cost += output.cost_usd
            self.discussion_log.append(
                DiscussionTurn(
                    turn_id=str(uuid.uuid4()),
                    agent_id=agent.id,
                    agent_name=agent.name,
                    tier=agent.tier.value,
                    content=output.content,
                )
            )

        # Rounds 2..N: Cross-examination
        for round_num in range(2, self.max_rounds + 2):
            prior_discussion = self._format_prior_discussion()
            for agent in self.participants:
                prompt = (
                    f"**Topic:** {topic}\n\n"
                    f"**Prior Discussion:**\n{prior_discussion}\n\n"
                    f"Round {round_num}: Respond to the arguments above. "
                    f"Challenge any reasoning you disagree with. "
                    f"Defend or revise your position with new arguments."
                )
                output = await agent.run(
                    task=prompt,
                    context=context,
                    task_id=f"{self.session_id}_round{round_num}_{agent.id}",
                )
                all_outputs.append(output)
                self._total_cost += output.cost_usd
                self.discussion_log.append(
                    DiscussionTurn(
                        turn_id=str(uuid.uuid4()),
                        agent_id=agent.id,
                        agent_name=agent.name,
                        tier=agent.tier.value,
                        content=output.content,
                    )
                )

        # Final synthesis by moderator
        synthesis_prompt = (
            f"You are the moderator of a technical decision-making session.\n\n"
            f"**Topic:** {topic}\n\n"
            f"**Full Discussion:**\n{self._format_prior_discussion()}\n\n"
            f"Synthesize the discussion and produce a final decision. "
            f"Your response MUST follow this exact structure:\n\n"
            f"**DECISION:** [One clear sentence stating the final decision]\n\n"
            f"**CONFIDENCE:** [high/medium/low]\n\n"
            f"**RATIONALE:** [2-4 sentences explaining why this decision was reached]\n\n"
            f"**DISSENTING VIEWS:** [List any significant opposing arguments that were not fully resolved]\n\n"
        )

        moderator_output = await self.moderator.run(
            task=synthesis_prompt,
            task_id=f"{self.session_id}_synthesis",
        )
        self._total_cost += moderator_output.cost_usd
        self.discussion_log.append(
            DiscussionTurn(
                turn_id=str(uuid.uuid4()),
                agent_id=self.moderator.id,
                agent_name=f"[MODERATOR] {self.moderator.name}",
                tier=self.moderator.tier.value,
                content=moderator_output.content,
            )
        )

        decision, confidence, rationale, dissent = self._parse_synthesis(moderator_output.content)

        return ConsensusResult(
            session_id=self.session_id,
            topic=topic,
            decision=decision,
            confidence=confidence,
            rationale=rationale,
            dissenting_views=dissent,
            discussion_log=self.discussion_log,
            total_cost_usd=self._total_cost,
            participants=[a.name for a in [self.moderator] + self.participants],
        )

    def _format_prior_discussion(self) -> str:
        parts = []
        for turn in self.discussion_log:
            parts.append(f"**{turn.agent_name}** ({turn.tier}):\n{turn.content}")
        return "\n\n---\n\n".join(parts)

    def _parse_synthesis(self, text: str) -> tuple[str, str, str, list[str]]:
        """Parse the structured moderator synthesis output."""
        import re

        def extract(label: str) -> str:
            pattern = rf"\*\*{label}:\*\*\s*(.*?)(?=\*\*[A-Z]|\Z)"
            match = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
            return match.group(1).strip() if match else ""

        decision = extract("DECISION")
        confidence = extract("CONFIDENCE").lower().strip() or "medium"
        rationale = extract("RATIONALE")
        dissent_raw = extract("DISSENTING VIEWS")
        dissent = [
            line.lstrip("- •").strip()
            for line in dissent_raw.splitlines()
            if line.strip() and not line.strip() == "None"
        ]

        return decision or text[:200], confidence, rationale, dissent

    async def stream_discussion(
        self, topic: str, context: str | None = None
    ) -> AsyncIterator[DiscussionTurn]:
        """Yield turns as they are generated (for real-time UI streaming)."""
        result = await self.deliberate(topic, context)
        for turn in result.discussion_log:
            yield turn
