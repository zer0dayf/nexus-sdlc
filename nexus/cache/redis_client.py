from __future__ import annotations

import json
from typing import Any

import redis.asyncio as aioredis

from nexus.core.config import settings

_redis: aioredis.Redis | None = None


async def get_redis() -> aioredis.Redis:
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(
            settings.redis_url,
            encoding="utf-8",
            decode_responses=True,
        )
    return _redis


async def close_redis() -> None:
    global _redis
    if _redis:
        await _redis.aclose()
        _redis = None


class RedisClient:
    """
    Convenience wrapper around Redis for Nexus-specific operations:
    - Workflow state caching
    - Real-time stage event pub/sub (for SSE streaming without DB polling)
    - Template caching
    """

    WORKFLOW_STATE_TTL = 3600      # 1 hour
    TEMPLATE_CACHE_TTL = 300       # 5 minutes
    STAGE_EVENT_TTL = 86400        # 24 hours

    def __init__(self, redis: aioredis.Redis) -> None:
        self._r = redis

    # ── Workflow state ───────────────────────────────────────────────────────

    async def set_workflow_state(self, workflow_id: str, state: dict[str, Any]) -> None:
        await self._r.setex(
            f"nexus:workflow:{workflow_id}:state",
            self.WORKFLOW_STATE_TTL,
            json.dumps(state),
        )

    async def get_workflow_state(self, workflow_id: str) -> dict[str, Any] | None:
        raw = await self._r.get(f"nexus:workflow:{workflow_id}:state")
        return json.loads(raw) if raw else None

    async def delete_workflow_state(self, workflow_id: str) -> None:
        await self._r.delete(f"nexus:workflow:{workflow_id}:state")

    # ── Stage events (pub/sub for real-time streaming) ───────────────────────

    STAGE_CHANNEL = "nexus:workflow:{workflow_id}:stages"

    async def publish_stage_event(self, workflow_id: str, event: dict[str, Any]) -> None:
        channel = self.STAGE_CHANNEL.format(workflow_id=workflow_id)
        await self._r.publish(channel, json.dumps(event))

        # Also append to a list so late subscribers can replay missed events
        list_key = f"nexus:workflow:{workflow_id}:stage_log"
        await self._r.rpush(list_key, json.dumps(event))
        await self._r.expire(list_key, self.STAGE_EVENT_TTL)

    async def get_stage_log(self, workflow_id: str) -> list[dict[str, Any]]:
        list_key = f"nexus:workflow:{workflow_id}:stage_log"
        raw_list = await self._r.lrange(list_key, 0, -1)
        return [json.loads(r) for r in raw_list]

    async def subscribe_stages(self, workflow_id: str) -> aioredis.client.PubSub:
        channel = self.STAGE_CHANNEL.format(workflow_id=workflow_id)
        pubsub = self._r.pubsub()
        await pubsub.subscribe(channel)
        return pubsub

    # ── Template cache ───────────────────────────────────────────────────────

    async def cache_template(self, template_id: str, data: dict[str, Any]) -> None:
        await self._r.setex(
            f"nexus:template:{template_id}",
            self.TEMPLATE_CACHE_TTL,
            json.dumps(data),
        )

    async def get_cached_template(self, template_id: str) -> dict[str, Any] | None:
        raw = await self._r.get(f"nexus:template:{template_id}")
        return json.loads(raw) if raw else None

    async def invalidate_template(self, template_id: str) -> None:
        await self._r.delete(f"nexus:template:{template_id}")

    # ── Health ───────────────────────────────────────────────────────────────

    async def ping(self) -> bool:
        try:
            return await self._r.ping()
        except Exception:
            return False

    # ── Approval notifications ───────────────────────────────────────────────

    async def notify_approval_needed(self, workflow_id: str, request_id: str, summary: str) -> None:
        await self._r.publish(
            "nexus:approvals",
            json.dumps({"workflow_id": workflow_id, "request_id": request_id, "summary": summary}),
        )
