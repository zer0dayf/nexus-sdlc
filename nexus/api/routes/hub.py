from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from nexus.core.workflow.template import WorkflowTemplate

router = APIRouter()

# Search both hub (community) and built-in templates directories
HUB_DIR = Path(__file__).parent.parent.parent / "hub"
BUILTIN_DIR = Path(__file__).parent.parent.parent / "core" / "workflow" / "templates"


def _find_template_path(template_id: str) -> Path | None:
    for directory in (HUB_DIR, BUILTIN_DIR):
        path = directory / f"{template_id}.yaml"
        if path.exists():
            return path
    return None


class PublishTemplateRequest(BaseModel):
    template: dict[str, Any]


class PublishYamlRequest(BaseModel):
    yaml_content: str


@router.get("/")
async def list_hub_templates() -> list[dict]:
    """List all templates from both hub and built-in directories."""
    seen: set[str] = set()
    templates = []
    for directory in (BUILTIN_DIR, HUB_DIR):
        for yaml_file in sorted(directory.glob("*.yaml")):
            try:
                t = WorkflowTemplate.from_yaml(yaml_file)
                if t.id not in seen:
                    seen.add(t.id)
                    templates.append({
                        "id": t.id,
                        "name": t.name,
                        "description": t.description,
                        "author": t.author,
                        "tags": t.tags,
                        "version": t.version,
                        "source": "built-in" if directory == BUILTIN_DIR else "hub",
                    })
            except Exception:
                pass
    return templates


@router.get("/{template_id}")
async def get_hub_template(template_id: str) -> dict:
    path = _find_template_path(template_id)
    if not path:
        raise HTTPException(status_code=404, detail=f"Template '{template_id}' not found.")
    t = WorkflowTemplate.from_yaml(path)
    return t.model_dump()


@router.post("/publish")
async def publish_template(body: PublishTemplateRequest) -> dict:
    """Publish a template from a JSON dict. Handles _yaml_raw key for raw YAML."""
    data = body.template

    # If frontend sent raw YAML string, parse it here
    if "_yaml_raw" in data:
        try:
            data = yaml.safe_load(data["_yaml_raw"])
        except yaml.YAMLError as e:
            raise HTTPException(status_code=422, detail=f"Invalid YAML: {e}")

    try:
        t = WorkflowTemplate.from_dict(data)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Invalid template: {e}")

    HUB_DIR.mkdir(parents=True, exist_ok=True)
    output_path = HUB_DIR / f"{t.id}.yaml"
    t.to_yaml(output_path)
    return {"status": "published", "template_id": t.id}


@router.post("/publish/yaml")
async def publish_yaml_template(body: PublishYamlRequest) -> dict:
    """Publish a template from raw YAML string."""
    try:
        data = yaml.safe_load(body.yaml_content)
        t = WorkflowTemplate.from_dict(data)
    except yaml.YAMLError as e:
        raise HTTPException(status_code=422, detail=f"Invalid YAML: {e}")
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Invalid template: {e}")

    HUB_DIR.mkdir(parents=True, exist_ok=True)
    output_path = HUB_DIR / f"{t.id}.yaml"
    t.to_yaml(output_path)
    return {"status": "published", "template_id": t.id}
