from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from nexus.core.config import settings


@dataclass
class GitHubFile:
    path: str
    content: str
    sha: str


@dataclass
class PullRequest:
    number: int
    title: str
    body: str
    url: str
    state: str
    head_branch: str
    base_branch: str


@dataclass
class CommitResult:
    sha: str
    message: str
    url: str


class GitHubTool:
    """
    Nexus GitHub integration tool.
    Provides: file reading, commit creation, PR creation and merging.
    """

    BASE_URL = "https://api.github.com"

    def __init__(self, token: str | None = None) -> None:
        self._token = token or settings.github_token
        self._headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    async def get_file(self, repo: str, path: str, ref: str = "main") -> GitHubFile:
        """Fetch file content from a repository."""
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                f"{self.BASE_URL}/repos/{repo}/contents/{path}",
                headers=self._headers,
                params={"ref": ref},
            )
            resp.raise_for_status()
            data = resp.json()

            import base64
            content = base64.b64decode(data["content"]).decode("utf-8")
            return GitHubFile(path=data["path"], content=content, sha=data["sha"])

    async def commit_file(
        self,
        repo: str,
        path: str,
        content: str,
        message: str,
        branch: str = "main",
        existing_sha: str | None = None,
    ) -> CommitResult:
        """Create or update a file in a repository."""
        import base64
        encoded = base64.b64encode(content.encode()).decode()

        payload: dict[str, Any] = {
            "message": message,
            "content": encoded,
            "branch": branch,
        }
        if existing_sha:
            payload["sha"] = existing_sha

        async with httpx.AsyncClient() as client:
            resp = await client.put(
                f"{self.BASE_URL}/repos/{repo}/contents/{path}",
                headers=self._headers,
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            commit = data["commit"]
            return CommitResult(
                sha=commit["sha"],
                message=commit["message"],
                url=commit["html_url"],
            )

    async def create_pull_request(
        self,
        repo: str,
        title: str,
        body: str,
        head: str,
        base: str = "main",
        draft: bool = False,
    ) -> PullRequest:
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                f"{self.BASE_URL}/repos/{repo}/pulls",
                headers=self._headers,
                json={
                    "title": title,
                    "body": body,
                    "head": head,
                    "base": base,
                    "draft": draft,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return PullRequest(
                number=data["number"],
                title=data["title"],
                body=data["body"] or "",
                url=data["html_url"],
                state=data["state"],
                head_branch=data["head"]["ref"],
                base_branch=data["base"]["ref"],
            )

    async def merge_pull_request(
        self, repo: str, pr_number: int, method: str = "squash"
    ) -> dict[str, Any]:
        async with httpx.AsyncClient() as client:
            resp = await client.put(
                f"{self.BASE_URL}/repos/{repo}/pulls/{pr_number}/merge",
                headers=self._headers,
                json={"merge_method": method},
            )
            resp.raise_for_status()
            return resp.json()

    async def list_open_prs(self, repo: str) -> list[PullRequest]:
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                f"{self.BASE_URL}/repos/{repo}/pulls",
                headers=self._headers,
                params={"state": "open", "per_page": 50},
            )
            resp.raise_for_status()
            return [
                PullRequest(
                    number=d["number"],
                    title=d["title"],
                    body=d["body"] or "",
                    url=d["html_url"],
                    state=d["state"],
                    head_branch=d["head"]["ref"],
                    base_branch=d["base"]["ref"],
                )
                for d in resp.json()
            ]
