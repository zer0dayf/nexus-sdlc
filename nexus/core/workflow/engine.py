from __future__ import annotations

import os
import re
import tempfile
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, AsyncIterator

from nexus.core.agents.base_agent import BaseAgent, AgentOutput
from nexus.core.agents.roles import RoleLibrary, RoleType
from nexus.core.agents.tiers import AgentTier
from nexus.core.agents.perspectives import PerspectiveLibrary, PerspectiveType
from nexus.core.consensus.board import ConsensusBoard
from nexus.core.human_loop.steering import DirectiveStore
from nexus.core.logging.audit import AuditLogger, AuditEntry, DecisionType
from nexus.core.logging.blame_graph import BlameGraph, BlameNode
from nexus.core.logging.cost_logger import CostLogger
from nexus.core.workflow.template import WorkflowTemplate, StageConfig


class _DefaultDict(dict):
    """dict subclass that returns empty string for missing format keys."""
    def __missing__(self, key: str) -> str:
        return ""


class StageStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    WAITING_APPROVAL = "waiting_approval"
    SKIPPED = "skipped"


@dataclass
class StageResult:
    stage_name: str
    status: StageStatus
    agent_output: AgentOutput | None
    next_stage: str | None
    started_at: str = ""
    completed_at: str = ""
    error: str | None = None
    artifact_zip: str | None = None  # absolute path to downloadable zip

    def __post_init__(self) -> None:
        if not self.started_at:
            self.started_at = datetime.now(timezone.utc).isoformat()


@dataclass
class WorkflowState:
    workflow_id: str
    template_id: str
    input: str
    context: dict[str, Any] = field(default_factory=dict)
    stage_results: list[StageResult] = field(default_factory=list)
    current_stage: str = ""
    status: str = "pending"
    final_output: str = ""
    started_at: str = ""
    completed_at: str = ""
    total_cost_usd: float = 0.0
    error: str | None = None
    artifacts: dict[str, str] = field(default_factory=dict)  # stage_name -> zip_path

    def __post_init__(self) -> None:
        if not self.started_at:
            self.started_at = datetime.now(timezone.utc).isoformat()


class WorkflowEngine:
    """
    Core workflow orchestrator.

    Executes a WorkflowTemplate stage by stage, handling:
    - Dynamic agent instantiation per stage
    - Perspective injection
    - Branch condition evaluation
    - Human-in-the-loop approval gates
    - Multi-agent consensus sessions
    - Full audit and blame graph logging
    """

    def __init__(
        self,
        directive_store: DirectiveStore | None = None,
        audit_logger: AuditLogger | None = None,
        blame_graph: BlameGraph | None = None,
        cost_logger: CostLogger | None = None,
    ) -> None:
        self.directive_store = directive_store or DirectiveStore()
        self.audit_logger = audit_logger or AuditLogger()
        self.blame_graph = blame_graph or BlameGraph()
        self.cost_logger = cost_logger or CostLogger()

    async def run(
        self,
        template: WorkflowTemplate,
        input_text: str,
        context: dict[str, Any] | None = None,
        workflow_id: str | None = None,
        provider_config: dict[str, Any] | None = None,
    ) -> WorkflowState:
        """Execute a full workflow and return the final state."""
        state = WorkflowState(
            workflow_id=workflow_id or str(uuid.uuid4()),
            template_id=template.id,
            input=input_text,
            context=context or {},
            current_stage=template.entry_stage,
            status="running",
        )

        async for _ in self._execute_stages(template, state, provider_config or {}):
            pass

        return state

    async def stream(
        self,
        template: WorkflowTemplate,
        input_text: str,
        context: dict[str, Any] | None = None,
        workflow_id: str | None = None,
        provider_config: dict[str, Any] | None = None,
    ) -> AsyncIterator[StageResult]:
        """Stream stage results as they complete (for real-time UI)."""
        state = WorkflowState(
            workflow_id=workflow_id or str(uuid.uuid4()),
            template_id=template.id,
            input=input_text,
            context=context or {},
            current_stage=template.entry_stage,
            status="running",
        )

        async for result in self._execute_stages(template, state, provider_config or {}):
            yield result

    async def _execute_stages(
        self, template: WorkflowTemplate, state: WorkflowState,
        provider_config: dict[str, Any] | None = None,
    ) -> AsyncIterator[StageResult]:
        max_stages = len(template.stages) * 3  # allow revisits (bug-fix loops) but cap
        iterations = 0

        while state.current_stage and iterations < max_stages:
            iterations += 1
            stage_name = state.current_stage

            if stage_name not in template.stages:
                state.status = "failed"
                state.error = f"Unknown stage: {stage_name}"
                break

            stage = template.get_stage(stage_name)
            result = await self._execute_stage(stage, state, template, provider_config or {})
            state.stage_results.append(result)
            state.total_cost_usd += result.agent_output.cost_usd if result.agent_output else 0.0

            yield result

            if result.status == StageStatus.FAILED:
                state.status = "failed"
                state.error = f"Stage '{stage_name}' failed."
                break

            if result.next_stage:
                state.current_stage = result.next_stage
            else:
                # Terminal stage
                state.current_stage = ""
                state.status = "completed"
                if result.agent_output:
                    state.final_output = result.agent_output.content
                break

        if state.status == "running":
            state.status = "completed"

        state.completed_at = datetime.now(timezone.utc).isoformat()

    async def _execute_stage(
        self,
        stage: StageConfig,
        state: WorkflowState,
        template: WorkflowTemplate,
        provider_config: dict[str, Any] | None = None,
    ) -> StageResult:
        result = StageResult(
            stage_name=stage.name,
            status=StageStatus.RUNNING,
            agent_output=None,
            next_stage=None,
        )

        try:
            if stage.is_consensus_stage:
                output = await self._run_consensus_stage(stage, state, provider_config or {})
            else:
                output = await self._run_agent_stage(stage, state, provider_config or {})

            if stage.execute:
                await self._append_execution_result(stage, output)

            if stage.build_project:
                zip_path = await self._build_project_artifact(
                    stage, output, state.workflow_id
                )
                if zip_path:
                    result.artifact_zip = zip_path
                    state.artifacts[stage.name] = zip_path

            result.agent_output = output
            result.status = StageStatus.COMPLETED
            result.completed_at = datetime.now(timezone.utc).isoformat()

            # Store output in state context
            state.context[stage.output_field] = output.content

            # Evaluate branches to determine next stage
            result.next_stage = self._resolve_next_stage(stage, state.context)

            # Blame graph entry
            await self.blame_graph.record(BlameNode(
                node_id=str(uuid.uuid4()),
                workflow_id=state.workflow_id,
                artifact=stage.output_field,
                stage_name=stage.name,
                agent_id=output.agent_id,
                agent_name=output.agent_name,
                tier=output.tier.value,
                action="wrote",
                comment=output.content[:300],
            ))

        except Exception as exc:
            result.status = StageStatus.FAILED
            result.completed_at = datetime.now(timezone.utc).isoformat()
            result.error = str(exc)
            state.context[f"{stage.output_field}_error"] = str(exc)

        return result

    async def _run_agent_stage(
        self, stage: StageConfig, state: WorkflowState,
        provider_config: dict[str, Any] | None = None,
    ) -> AgentOutput:
        role = RoleLibrary.get(stage.role)
        tier = stage.tier or role.default_tier

        # Resolve model/key/base_url from provider_config (UI Settings)
        pc = provider_config or {}
        tiers_cfg = pc.get("tiers", {})
        tier_cfg = tiers_cfg.get(tier.value, {}) if isinstance(tiers_cfg, dict) else {}
        override_model = tier_cfg.get("model") or stage.model_override
        override_api_key = tier_cfg.get("api_key") or None
        override_base_url = tier_cfg.get("base_url") or None

        # Build perspective list from stage config
        perspectives = []
        for p_name in stage.perspectives:
            try:
                p_type = PerspectiveType(p_name)
                perspectives.append(PerspectiveLibrary.get(p_type))
            except ValueError:
                pass

        agent = BaseAgent(
            role=role,
            tier=tier,
            model_override=override_model,
            api_key_override=override_api_key,
            base_url_override=override_base_url,
            perspectives=perspectives,
            token_budget_override=stage.token_budget,
            workflow_id=state.workflow_id,
        )

        # Resolve task from template — missing keys render as empty string
        _fmt_vars: dict[str, str] = {k: v for k, v in state.context.items() if isinstance(v, str)}
        _fmt_vars.setdefault("input", state.input)
        task = stage.task_template.format_map(_DefaultDict(_fmt_vars))

        # Inject human directive if present
        directive = self.directive_store.get_directive_prompt(
            state.workflow_id, stage.name
        )

        output = await agent.run(
            task=task,
            stage_directive=directive,
            task_id=f"{state.workflow_id}_{stage.name}",
        )

        # Audit log
        await self.audit_logger.log(AuditEntry(
            entry_id=str(uuid.uuid4()),
            workflow_id=state.workflow_id,
            stage_name=stage.name,
            agent_id=agent.id,
            agent_name=agent.name,
            decision_type=DecisionType.STAGE_TRANSITION,
            decision=f"Completed stage: {stage.name}",
            reasoning=output.content[:500],
        ))

        return output

    async def _run_consensus_stage(
        self, stage: StageConfig, state: WorkflowState,
        provider_config: dict[str, Any] | None = None,
    ) -> AgentOutput:
        """Instantiate a ConsensusBoard from stage config and run deliberation."""
        if not stage.consensus_participants:
            raise ValueError(f"Consensus stage '{stage.name}' has no participants defined.")

        pc = provider_config or {}
        tiers_cfg = pc.get("tiers", {})

        def _tier_overrides(tier: AgentTier) -> dict[str, Any]:
            cfg = tiers_cfg.get(tier.value, {}) if isinstance(tiers_cfg, dict) else {}
            return {
                "model_override": cfg.get("model") or None,
                "api_key_override": cfg.get("api_key") or None,
                "base_url_override": cfg.get("base_url") or None,
            }

        moderator_cfg = next(
            (p for p in stage.consensus_participants if p.get("is_moderator")),
            stage.consensus_participants[0],
        )
        mod_tier = AgentTier.SENIOR
        moderator = BaseAgent(
            role=RoleLibrary.get(RoleType(moderator_cfg["role"])),
            tier=mod_tier,
            workflow_id=state.workflow_id,
            **_tier_overrides(mod_tier),
        )

        participants = [
            BaseAgent(
                role=RoleLibrary.get(RoleType(p["role"])),
                tier=AgentTier(p.get("tier", "mid")),
                workflow_id=state.workflow_id,
                **_tier_overrides(AgentTier(p.get("tier", "mid"))),
            )
            for p in stage.consensus_participants
            if not p.get("is_moderator")
        ]

        board = ConsensusBoard(moderator=moderator, participants=participants)
        _topic_vars: dict[str, str] = {k: v for k, v in state.context.items() if isinstance(v, str)}
        _topic_vars.setdefault("input", state.input)
        topic = stage.task_template.format_map(_DefaultDict(_topic_vars))
        result = await board.deliberate(topic)

        # Synthesize into a fake AgentOutput for uniform downstream handling
        from nexus.core.agents.base_agent import AgentOutput
        return AgentOutput(
            agent_id=moderator.id,
            agent_name=f"[Consensus Board] {stage.name}",
            role=moderator.role.type,
            tier=AgentTier.SENIOR,
            content=f"**DECISION:** {result.decision}\n\n**RATIONALE:** {result.rationale}",
            reasoning=result.rationale,
            token_usage={},
            cost_usd=result.total_cost_usd,
            latency_ms=0.0,
        )

    async def _append_execution_result(self, stage: StageConfig, output: AgentOutput) -> None:
        """Extract code blocks from LLM output, run them, and append the result."""
        from nexus.core.tools.sandbox import SandboxTool

        lang = stage.execute_language
        content = output.content

        if lang == "bash":
            patterns = [r"```(?:bash|sh)\n(.*?)```"]
        else:
            patterns = [r"```(?:python|py)\n(.*?)```", r"```\n(.*?)```"]

        blocks: list[str] = []
        for pat in patterns:
            blocks.extend(re.findall(pat, content, re.DOTALL))

        if not blocks:
            output.content += (
                "\n\n---\n**⚙ Execution skipped** — no runnable code blocks found in output.\n"
            )
            return

        combined = "\n\n".join(blocks)
        sandbox = SandboxTool()

        tmp_path: str | None = None
        try:
            if lang in ("pytest", "python"):
                fd, tmp_path = tempfile.mkstemp(suffix=".py", prefix="nexus_exec_")
                with os.fdopen(fd, "w") as f:
                    f.write(combined)

                if lang == "pytest":
                    exec_result = await sandbox.run_tests(tmp_path, framework="pytest")
                else:
                    exec_result = await sandbox.run_python_file(tmp_path)
            else:
                exec_result = await sandbox.run_bash(combined)
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.unlink(tmp_path)

        status_icon = "✅ PASSED" if exec_result.success else "❌ FAILED"
        report_lines = [
            "",
            "---",
            f"**⚙ Execution Result ({exec_result.language}) — {status_icon}**"
            f" | exit: {exec_result.exit_code} | {exec_result.duration_ms:.0f}ms",
            "```",
            exec_result.stdout or "(no stdout)",
            "```",
        ]
        if exec_result.stderr.strip():
            report_lines += ["**stderr:**", "```", exec_result.stderr.strip(), "```"]

        output.content += "\n".join(report_lines) + "\n"

    async def _build_project_artifact(
        self, stage: StageConfig, output: AgentOutput, workflow_id: str
    ) -> str | None:
        from nexus.core.tools.project_builder import parse_project_files, build_project

        files = parse_project_files(output.content)
        if not files:
            output.content += (
                "\n\n---\n**📦 Project build skipped** — no `### FILE:` blocks found in output.\n"
            )
            return None

        work_dir_base = f"/tmp/nexus_artifacts/{workflow_id}/{stage.name}"
        result = await build_project(
            files,
            work_dir_base=work_dir_base,
            build_command=stage.build_command or None,
        )

        build_icon = "✅" if result.build_success else "⚠️"
        lines = [
            "",
            "---",
            f"**📦 Project built — {result.file_count} files written**",
            "",
            "Files:",
        ]
        for f in result.files:
            lines.append(f"  - `{f}`")

        if result.build_ran:
            lines += [
                "",
                f"**Build** {build_icon}",
                "```",
                (result.build_stdout or "(no output)").strip(),
                "```",
            ]
            if result.build_stderr.strip():
                lines += ["**stderr:**", "```", result.build_stderr.strip(), "```"]

        output.content += "\n".join(lines) + "\n"
        return result.zip_path

    def _resolve_next_stage(
        self, stage: StageConfig, context: dict[str, Any]
    ) -> str | None:
        for branch in stage.branches:
            if branch.evaluate(context):
                return branch.next_stage
        return stage.default_next_stage
