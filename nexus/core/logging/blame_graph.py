from __future__ import annotations

import json
from dataclasses import dataclass, asdict, field
from datetime import datetime, timezone
from pathlib import Path
from enum import Enum


class BlameSeverity(str, Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


@dataclass
class BlameNode:
    """
    A single node in the blame graph: who touched this artifact and what they said.
    """

    node_id: str
    workflow_id: str
    artifact: str  # e.g., "auth_middleware.py", "payment_schema", "deploy_config"
    stage_name: str
    agent_id: str
    agent_name: str
    tier: str
    action: str  # "wrote", "reviewed", "approved", "flagged", "missed"
    comment: str  # what they said about it
    timestamp: str = ""

    def __post_init__(self) -> None:
        if not self.timestamp:
            self.timestamp = datetime.now(timezone.utc).isoformat()


@dataclass
class BugReport:
    bug_id: str
    workflow_id: str
    artifact: str
    description: str
    severity: BlameSeverity
    reported_at: str = ""

    def __post_init__(self) -> None:
        if not self.reported_at:
            self.reported_at = datetime.now(timezone.utc).isoformat()


@dataclass
class BlameResult:
    bug: BugReport
    chain: list[BlameNode]
    root_cause_hypothesis: str
    improvement_suggestions: list[str]


class BlameGraph:
    """
    Tracks the full audit trail for every artifact through the pipeline.
    When a bug hits production, blame_bug() reconstructs the chain:
    who wrote it, who reviewed it, and who approved it — with their reasoning.
    """

    def __init__(self, log_dir: str | Path = ".nexus/logs") -> None:
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self._blame_path = self.log_dir / "blame_graph.jsonl"
        self._nodes: list[BlameNode] = []

    async def record(self, node: BlameNode) -> None:
        self._nodes.append(node)
        with open(self._blame_path, "a") as f:
            f.write(json.dumps(asdict(node)) + "\n")

    def blame_bug(self, bug: BugReport) -> BlameResult:
        """
        Given a bug report, reconstruct the full chain of agents
        that touched the affected artifact, ordered chronologically.
        """
        chain = [
            n for n in self._nodes
            if n.workflow_id == bug.workflow_id and n.artifact == bug.artifact
        ]
        chain.sort(key=lambda n: n.timestamp)

        improvement_suggestions = self._generate_improvement_suggestions(chain, bug)
        root_cause = self._hypothesize_root_cause(chain, bug)

        return BlameResult(
            bug=bug,
            chain=chain,
            root_cause_hypothesis=root_cause,
            improvement_suggestions=improvement_suggestions,
        )

    def _hypothesize_root_cause(self, chain: list[BlameNode], bug: BugReport) -> str:
        if not chain:
            return "No agent history found for this artifact."

        missed = [n for n in chain if n.action == "missed"]
        approved_without_flag = [n for n in chain if n.action == "approved"]
        authors = [n for n in chain if n.action == "wrote"]

        parts = []
        if authors:
            author_names = ", ".join(n.agent_name for n in authors)
            parts.append(f"Artifact was authored by: {author_names}.")
        if missed:
            missed_names = ", ".join(f"{n.agent_name} ({n.tier})" for n in missed)
            parts.append(f"Issue was not caught during review by: {missed_names}.")
        if approved_without_flag:
            approver_names = ", ".join(n.agent_name for n in approved_without_flag)
            parts.append(f"Artifact was approved by: {approver_names} without flagging this issue.")

        return " ".join(parts) if parts else "Chain analysis inconclusive."

    def _generate_improvement_suggestions(
        self, chain: list[BlameNode], bug: BugReport
    ) -> list[str]:
        suggestions = []
        tiers_involved = {n.tier for n in chain}

        if "junior" in tiers_involved and "senior" not in tiers_involved:
            suggestions.append(
                "This artifact was only reviewed by Junior/Mid agents. "
                "Consider adding a Senior review gate for this artifact type."
            )

        if bug.severity in (BlameSeverity.CRITICAL, BlameSeverity.HIGH):
            suggestions.append(
                "Critical/high severity bug reached production. "
                "Add a Security Architect perspective to the QA stage for this workflow template."
            )

        if not any(n.action == "reviewed" for n in chain):
            suggestions.append(
                "No review step found in the pipeline for this artifact. "
                "Add a Code Reviewer stage before the deployment gate."
            )

        return suggestions

    def render_blame_report(self, result: BlameResult) -> str:
        lines = [
            f"# Blame Report: {result.bug.bug_id}",
            f"**Artifact:** {result.bug.artifact}",
            f"**Severity:** {result.bug.severity.value.upper()}",
            f"**Description:** {result.bug.description}",
            "",
            "## Agent Chain",
        ]

        for i, node in enumerate(result.chain, 1):
            lines.append(
                f"{i}. **{node.agent_name}** ({node.tier}) @ {node.stage_name}: "
                f"*{node.action}* — {node.comment}"
            )

        lines += [
            "",
            "## Root Cause Hypothesis",
            result.root_cause_hypothesis,
            "",
            "## Improvement Suggestions",
        ]
        for s in result.improvement_suggestions:
            lines.append(f"- {s}")

        return "\n".join(lines)
