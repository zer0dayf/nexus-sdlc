from __future__ import annotations

import json
from dataclasses import dataclass, asdict, field
from datetime import datetime, timezone
from pathlib import Path
from enum import Enum


class DecisionType(str, Enum):
    LIBRARY_SELECTION = "library_selection"
    ARCHITECTURE_CHOICE = "architecture_choice"
    BRANCHING = "branching"
    CONSENSUS = "consensus"
    ESCALATION = "escalation"
    TOOL_CALL = "tool_call"
    STAGE_TRANSITION = "stage_transition"
    HUMAN_APPROVAL = "human_approval"


@dataclass
class AuditEntry:
    """
    Records the 'why' behind every agent decision.
    Answers the question: "Why was this library/approach chosen?"
    """

    entry_id: str
    workflow_id: str
    stage_name: str
    agent_id: str
    agent_name: str
    decision_type: DecisionType
    decision: str
    reasoning: str
    alternatives_considered: list[str] = field(default_factory=list)
    chain_of_thought: str | None = None
    timestamp: str = ""

    def __post_init__(self) -> None:
        if not self.timestamp:
            self.timestamp = datetime.now(timezone.utc).isoformat()


class AuditLogger:
    """
    Append-only audit trail for all agent decisions.
    Every decision is traceable: what was decided, why, and what was rejected.
    """

    def __init__(self, log_dir: str | Path = ".nexus/logs") -> None:
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self._audit_path = self.log_dir / "audit.jsonl"
        self._entries: list[AuditEntry] = []

    async def log(self, entry: AuditEntry) -> None:
        self._entries.append(entry)
        with open(self._audit_path, "a") as f:
            f.write(json.dumps(asdict(entry)) + "\n")

    def get_workflow_audit(self, workflow_id: str) -> list[AuditEntry]:
        return [e for e in self._entries if e.workflow_id == workflow_id]

    def get_stage_audit(self, workflow_id: str, stage_name: str) -> list[AuditEntry]:
        return [
            e for e in self._entries
            if e.workflow_id == workflow_id and e.stage_name == stage_name
        ]

    def render_audit_report(self, workflow_id: str) -> str:
        entries = self.get_workflow_audit(workflow_id)
        if not entries:
            return f"No audit entries for workflow {workflow_id}"

        lines = [f"# Audit Report: {workflow_id}\n"]
        for e in entries:
            lines.append(f"## [{e.stage_name}] {e.decision_type.value.upper()}")
            lines.append(f"**Agent:** {e.agent_name} | **Time:** {e.timestamp}")
            lines.append(f"**Decision:** {e.decision}")
            lines.append(f"**Reasoning:** {e.reasoning}")
            if e.alternatives_considered:
                lines.append(f"**Alternatives Rejected:** {', '.join(e.alternatives_considered)}")
            if e.chain_of_thought:
                lines.append(f"**Chain of Thought:**\n{e.chain_of_thought}")
            lines.append("")

        return "\n".join(lines)
