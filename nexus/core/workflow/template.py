from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field, model_validator

from nexus.core.agents.tiers import AgentTier
from nexus.core.agents.roles import RoleType


class ConditionOperator(str, Enum):
    EQUALS = "eq"
    NOT_EQUALS = "neq"
    GREATER_THAN = "gt"
    LESS_THAN = "lt"
    CONTAINS = "contains"
    EXISTS = "exists"


class BranchCondition(BaseModel):
    field: str
    operator: ConditionOperator
    value: Any = None
    next_stage: str

    def evaluate(self, state: dict[str, Any]) -> bool:
        actual = state.get(self.field)
        if self.operator == ConditionOperator.EXISTS:
            return actual is not None
        if self.operator == ConditionOperator.EQUALS:
            return actual == self.value
        if self.operator == ConditionOperator.NOT_EQUALS:
            return actual != self.value
        if self.operator == ConditionOperator.GREATER_THAN:
            return actual is not None and actual > self.value
        if self.operator == ConditionOperator.LESS_THAN:
            return actual is not None and actual < self.value
        if self.operator == ConditionOperator.CONTAINS:
            return self.value in (actual or "")
        return False


class StageConfig(BaseModel):
    name: str
    description: str = ""
    role: RoleType
    tier: AgentTier | None = None
    model_override: str | None = None
    perspectives: list[str] = Field(default_factory=list)
    token_budget: int | None = None
    directive_key: str | None = None
    requires_approval: bool = False
    approval_timeout_seconds: float = 300.0
    branches: list[BranchCondition] = Field(default_factory=list)
    default_next_stage: str | None = None
    is_consensus_stage: bool = False
    consensus_participants: list[dict[str, Any]] = Field(default_factory=list)
    task_template: str = "{input}"
    output_field: str = "output"
    execute: bool = False
    execute_language: str = "pytest"  # "pytest" | "python" | "bash"
    build_project: bool = False
    build_command: str | None = None  # None = auto-detect from project files


class WorkflowTemplate(BaseModel):
    id: str
    name: str
    description: str = ""
    version: str = "1.0.0"
    author: str = "nexus"
    tags: list[str] = Field(default_factory=list)
    entry_stage: str
    stages: dict[str, StageConfig]
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_entry_stage(self) -> "WorkflowTemplate":
        if self.entry_stage not in self.stages:
            raise ValueError(f"entry_stage '{self.entry_stage}' not found in stages.")
        return self

    @classmethod
    def from_yaml(cls, path: str | Path) -> "WorkflowTemplate":
        with open(path) as f:
            data = yaml.safe_load(f)
        return cls.model_validate(data)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "WorkflowTemplate":
        return cls.model_validate(data)

    def to_yaml(self, path: str | Path) -> None:
        with open(path, "w") as f:
            yaml.dump(self.model_dump(), f, default_flow_style=False)

    def get_stage(self, name: str) -> StageConfig:
        if name not in self.stages:
            raise ValueError(f"Stage '{name}' not found in workflow '{self.id}'.")
        return self.stages[name]
