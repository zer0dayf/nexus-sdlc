from __future__ import annotations

import json
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path


@dataclass
class TaskCostEntry:
    task_id: str
    workflow_id: str
    agent_id: str
    agent_name: str
    tier: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    cost_usd: float
    latency_ms: float
    timestamp: str = ""

    def __post_init__(self) -> None:
        if not self.timestamp:
            self.timestamp = datetime.now(timezone.utc).isoformat()


@dataclass
class WorkflowCostSummary:
    workflow_id: str
    total_cost_usd: float
    total_tokens: int
    entries_by_tier: dict[str, float]  # tier -> total cost
    entries_by_agent: dict[str, float]  # agent_name -> total cost
    entry_count: int


class CostLogger:
    """
    Logs token usage and USD cost per agent task.
    Stores to an append-only JSONL file and provides summary queries.
    """

    def __init__(self, log_dir: str | Path = ".nexus/logs") -> None:
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self._cost_log_path = self.log_dir / "costs.jsonl"
        self._in_memory: list[TaskCostEntry] = []

    async def log(self, entry: TaskCostEntry) -> None:
        self._in_memory.append(entry)
        with open(self._cost_log_path, "a") as f:
            f.write(json.dumps(asdict(entry)) + "\n")

    def summarize_workflow(self, workflow_id: str) -> WorkflowCostSummary:
        entries = [e for e in self._in_memory if e.workflow_id == workflow_id]

        total_cost = sum(e.cost_usd for e in entries)
        total_tokens = sum(e.prompt_tokens + e.completion_tokens for e in entries)

        by_tier: dict[str, float] = {}
        by_agent: dict[str, float] = {}
        for e in entries:
            by_tier[e.tier] = by_tier.get(e.tier, 0.0) + e.cost_usd
            by_agent[e.agent_name] = by_agent.get(e.agent_name, 0.0) + e.cost_usd

        return WorkflowCostSummary(
            workflow_id=workflow_id,
            total_cost_usd=total_cost,
            total_tokens=total_tokens,
            entries_by_tier=by_tier,
            entries_by_agent=by_agent,
            entry_count=len(entries),
        )

    def get_all_entries(self) -> list[TaskCostEntry]:
        return list(self._in_memory)

    def load_from_disk(self) -> list[TaskCostEntry]:
        if not self._cost_log_path.exists():
            return []
        entries = []
        with open(self._cost_log_path) as f:
            for line in f:
                line = line.strip()
                if line:
                    data = json.loads(line)
                    entries.append(TaskCostEntry(**data))
        self._in_memory = entries
        return entries
