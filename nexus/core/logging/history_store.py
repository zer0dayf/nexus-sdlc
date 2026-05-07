from __future__ import annotations
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any


@dataclass
class HistoryStageEntry:
    stage_name: str
    status: str
    agent_name: str | None
    tier: str | None
    full_output: str
    cost_usd: float
    latency_ms: float
    next_stage: str | None
    error: str | None


@dataclass
class HistoryRun:
    id: str
    template_id: str
    status: str
    input_text: str
    final_output: str
    total_cost_usd: float
    error: str | None
    started_at: str
    completed_at: str | None
    stages: list[HistoryStageEntry] = field(default_factory=list)

    @property
    def stage_count(self) -> int:
        return len(self.stages)

    @property
    def input_preview(self) -> str:
        return self.input_text[:120]


class InMemoryHistoryStore:
    def __init__(self, max_runs: int = 200) -> None:
        self._runs: dict[str, HistoryRun] = {}
        self._order: list[str] = []
        self._max = max_runs

    def record(self, run: HistoryRun) -> None:
        if run.id not in self._runs:
            self._order.append(run.id)
        self._runs[run.id] = run
        if len(self._order) > self._max:
            oldest = self._order.pop(0)
            self._runs.pop(oldest, None)

    def get(self, workflow_id: str) -> HistoryRun | None:
        return self._runs.get(workflow_id)

    def list_recent(self, limit: int = 30, offset: int = 0) -> list[HistoryRun]:
        ids = list(reversed(self._order))
        return [self._runs[i] for i in ids[offset : offset + limit] if i in self._runs]

    def delete(self, workflow_id: str) -> bool:
        if workflow_id not in self._runs:
            return False
        del self._runs[workflow_id]
        self._order.remove(workflow_id)
        return True

    def stats(self) -> dict[str, Any]:
        runs = list(self._runs.values())
        return {
            "total_runs": len(runs),
            "completed_runs": sum(1 for r in runs if r.status == "completed"),
            "total_cost_usd": sum(r.total_cost_usd for r in runs),
            "cost_by_tier": {},
        }
