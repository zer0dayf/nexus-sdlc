from __future__ import annotations

import json
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path

import httpx

from nexus.core.config import settings


class Severity(str, Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    INFO = "info"


@dataclass
class SecurityIssue:
    id: str
    title: str
    severity: Severity
    description: str
    file_path: str | None = None
    line_number: int | None = None
    cve: str | None = None
    remediation: str | None = None


@dataclass
class SecurityScanResult:
    tool: str
    issues: list[SecurityIssue] = field(default_factory=list)
    passed: bool = True
    summary: str = ""

    def __post_init__(self) -> None:
        self.passed = not any(
            i.severity in (Severity.CRITICAL, Severity.HIGH) for i in self.issues
        )
        counts = {s.value: 0 for s in Severity}
        for issue in self.issues:
            counts[issue.severity.value] += 1
        self.summary = (
            f"{len(self.issues)} issues: "
            + ", ".join(f"{v} {k}" for k, v in counts.items() if v > 0)
        )


class SecurityTool:
    """
    Integrates with Snyk and SonarQube to run security scans
    and parse results into a normalized format for agents to consume.
    """

    def __init__(
        self,
        snyk_token: str | None = None,
        sonarqube_url: str | None = None,
        sonarqube_token: str | None = None,
    ) -> None:
        self._snyk_token = snyk_token or settings.snyk_token
        self._sonarqube_url = sonarqube_url or settings.sonarqube_url
        self._sonarqube_token = sonarqube_token or settings.sonarqube_token

    async def scan_with_snyk(self, project_path: str | Path) -> SecurityScanResult:
        """Run snyk test on a local project and parse JSON output."""
        import asyncio
        import sys

        proc = await asyncio.create_subprocess_exec(
            "snyk", "test", "--json", str(project_path),
            env={"SNYK_TOKEN": self._snyk_token, **__import__("os").environ},
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await proc.communicate()

        try:
            data = json.loads(stdout.decode())
        except json.JSONDecodeError:
            return SecurityScanResult(tool="snyk", summary="Failed to parse Snyk output")

        issues = []
        for vuln in data.get("vulnerabilities", []):
            issues.append(SecurityIssue(
                id=vuln.get("id", ""),
                title=vuln.get("title", "Unknown"),
                severity=Severity(vuln.get("severity", "info").lower()),
                description=vuln.get("description", ""),
                cve=vuln.get("identifiers", {}).get("CVE", [None])[0],
                remediation=vuln.get("fixedIn", [""])[0] if vuln.get("fixedIn") else None,
            ))

        return SecurityScanResult(tool="snyk", issues=issues)

    async def get_sonarqube_issues(self, project_key: str) -> SecurityScanResult:
        """Fetch issues from SonarQube for a given project."""
        if not self._sonarqube_token:
            return SecurityScanResult(tool="sonarqube", summary="SonarQube not configured")

        async with httpx.AsyncClient() as client:
            resp = await client.get(
                f"{self._sonarqube_url}/api/issues/search",
                params={"projectKeys": project_key, "ps": 500, "severities": "CRITICAL,MAJOR,MINOR"},
                auth=(self._sonarqube_token, ""),
            )
            resp.raise_for_status()
            data = resp.json()

        severity_map = {
            "CRITICAL": Severity.CRITICAL,
            "MAJOR": Severity.HIGH,
            "MINOR": Severity.MEDIUM,
            "INFO": Severity.INFO,
        }

        issues = []
        for issue in data.get("issues", []):
            issues.append(SecurityIssue(
                id=issue.get("key", ""),
                title=issue.get("message", ""),
                severity=severity_map.get(issue.get("severity", "INFO"), Severity.INFO),
                description=issue.get("message", ""),
                file_path=issue.get("component", "").split(":")[-1],
                line_number=issue.get("line"),
            ))

        return SecurityScanResult(tool="sonarqube", issues=issues)

    def format_for_agent(self, result: SecurityScanResult) -> str:
        """Format scan results as a structured report for agent consumption."""
        lines = [
            f"# Security Scan Report ({result.tool})",
            f"**Status:** {'PASSED' if result.passed else 'FAILED'}",
            f"**Summary:** {result.summary}",
            "",
        ]

        for sev in [Severity.CRITICAL, Severity.HIGH, Severity.MEDIUM, Severity.LOW]:
            issues = [i for i in result.issues if i.severity == sev]
            if not issues:
                continue
            lines.append(f"## {sev.value.upper()} ({len(issues)})")
            for issue in issues:
                lines.append(f"- **{issue.title}** (ID: {issue.id})")
                if issue.file_path:
                    loc = f"{issue.file_path}"
                    if issue.line_number:
                        loc += f":{issue.line_number}"
                    lines.append(f"  Location: `{loc}`")
                if issue.cve:
                    lines.append(f"  CVE: {issue.cve}")
                if issue.remediation:
                    lines.append(f"  Fix: {issue.remediation}")
            lines.append("")

        return "\n".join(lines)
