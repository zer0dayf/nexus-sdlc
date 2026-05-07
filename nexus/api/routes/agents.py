from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

from nexus.core.agents.roles import RoleLibrary
from nexus.core.agents.tiers import TIER_CONFIGS
from nexus.core.agents.perspectives import PerspectiveLibrary

router = APIRouter()


@router.get("/roles")
async def list_roles() -> list[dict]:
    return [
        {
            "type": r.type.value,
            "name": r.name,
            "default_tier": r.default_tier.value,
            "responsibilities": r.responsibilities,
        }
        for r in RoleLibrary.all()
    ]


@router.get("/tiers")
async def list_tiers() -> list[dict]:
    return [
        {
            "tier": cfg.tier.value,
            "default_models": cfg.default_models,
            "cost_multiplier": cfg.cost_multiplier,
            "token_budget": cfg.token_budget,
            "description": cfg.description,
            "use_cases": cfg.use_cases,
        }
        for cfg in TIER_CONFIGS.values()
    ]


@router.get("/perspectives")
async def list_perspectives() -> list[dict]:
    return [
        {
            "type": p.type.value,
            "name": p.name,
            "evaluation_criteria": p.evaluation_criteria,
        }
        for p in PerspectiveLibrary.all()
    ]
