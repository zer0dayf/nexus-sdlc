from __future__ import annotations

from dataclasses import dataclass
import httpx

from nexus.core.config import settings


@dataclass
class SlackMessage:
    channel: str
    text: str
    blocks: list | None = None


@dataclass
class NotificationResult:
    success: bool
    message_ts: str | None = None
    error: str | None = None


class CommunicationTool:
    """
    Sends notifications to Slack/Teams and can post human-in-the-loop
    approval requests that block the workflow until a response arrives.
    """

    def __init__(
        self,
        slack_token: str | None = None,
        default_channel: str | None = None,
    ) -> None:
        self._token = slack_token or settings.slack_bot_token
        self._channel = default_channel or settings.slack_channel_id

    async def notify(self, text: str, channel: str | None = None) -> NotificationResult:
        """Send a plain text notification to Slack."""
        return await self._post_message(SlackMessage(
            channel=channel or self._channel,
            text=text,
        ))

    async def notify_approval_needed(
        self,
        workflow_id: str,
        stage: str,
        agent_name: str,
        summary: str,
        approval_url: str,
        channel: str | None = None,
    ) -> NotificationResult:
        """Post a rich Slack message requesting human approval."""
        blocks = [
            {
                "type": "header",
                "text": {"type": "plain_text", "text": f"🔔 Approval Required: {stage}"},
            },
            {
                "type": "section",
                "fields": [
                    {"type": "mrkdwn", "text": f"*Workflow:*\n{workflow_id}"},
                    {"type": "mrkdwn", "text": f"*Agent:*\n{agent_name}"},
                ],
            },
            {"type": "section", "text": {"type": "mrkdwn", "text": f"*Summary:*\n{summary}"}},
            {
                "type": "actions",
                "elements": [
                    {
                        "type": "button",
                        "text": {"type": "plain_text", "text": "✅ Approve"},
                        "style": "primary",
                        "url": f"{approval_url}?action=approve",
                    },
                    {
                        "type": "button",
                        "text": {"type": "plain_text", "text": "❌ Reject"},
                        "style": "danger",
                        "url": f"{approval_url}?action=reject",
                    },
                ],
            },
        ]

        return await self._post_message(SlackMessage(
            channel=channel or self._channel,
            text=f"Approval required for workflow {workflow_id} at stage {stage}",
            blocks=blocks,
        ))

    async def _post_message(self, message: SlackMessage) -> NotificationResult:
        if not self._token:
            return NotificationResult(success=False, error="Slack token not configured")

        payload: dict = {"channel": message.channel, "text": message.text}
        if message.blocks:
            payload["blocks"] = message.blocks

        async with httpx.AsyncClient() as client:
            resp = await client.post(
                "https://slack.com/api/chat.postMessage",
                headers={
                    "Authorization": f"Bearer {self._token}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            data = resp.json()
            if data.get("ok"):
                return NotificationResult(success=True, message_ts=data.get("ts"))
            return NotificationResult(success=False, error=data.get("error", "unknown"))
