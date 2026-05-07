from __future__ import annotations

import asyncio
import sys
import tempfile
import os
from dataclasses import dataclass
from pathlib import Path


@dataclass
class ExecutionResult:
    success: bool
    stdout: str
    stderr: str
    exit_code: int
    duration_ms: float
    language: str


LANGUAGE_RUNNERS: dict[str, list[str]] = {
    "python": [sys.executable, "-c"],
    "python_file": [sys.executable],
    "bash": ["bash", "-c"],
    "node": ["node", "-e"],
}

# Hard limits to prevent runaway execution
MAX_RUNTIME_SECONDS = 30
MAX_OUTPUT_BYTES = 50_000


class SandboxTool:
    """
    Executes code snippets in an isolated subprocess with strict timeout/output limits.
    Returns stdout, stderr, and exit code for the agent to analyze.
    """

    def __init__(
        self,
        timeout: float = MAX_RUNTIME_SECONDS,
        max_output_bytes: int = MAX_OUTPUT_BYTES,
    ) -> None:
        self.timeout = timeout
        self.max_output_bytes = max_output_bytes

    async def run_python(self, code: str) -> ExecutionResult:
        return await self._run_code(code, "python")

    async def run_bash(self, script: str) -> ExecutionResult:
        return await self._run_code(script, "bash")

    async def run_python_file(self, file_path: str | Path) -> ExecutionResult:
        return await self._run_file(str(file_path), "python_file")

    async def run_tests(self, project_dir: str | Path, framework: str = "pytest") -> ExecutionResult:
        """Run a test suite and capture results."""
        if framework == "pytest":
            cmd = [sys.executable, "-m", "pytest", "--tb=short", "-q", str(project_dir)]
        elif framework == "jest":
            cmd = ["npx", "jest", "--passWithNoTests", str(project_dir)]
        else:
            raise ValueError(f"Unsupported test framework: {framework}")

        return await self._exec(cmd)

    async def _run_code(self, code: str, language: str) -> ExecutionResult:
        import time
        runner = LANGUAGE_RUNNERS.get(language)
        if not runner:
            raise ValueError(f"Unsupported language: {language}")

        cmd = runner + [code]
        return await self._exec(cmd, language=language)

    async def _run_file(self, file_path: str, language: str) -> ExecutionResult:
        runner = LANGUAGE_RUNNERS.get(language, [])
        cmd = runner + [file_path]
        return await self._exec(cmd, language=language)

    async def _exec(self, cmd: list[str], language: str = "unknown") -> ExecutionResult:
        import time
        start = time.monotonic()

        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"},
            )
            try:
                stdout_bytes, stderr_bytes = await asyncio.wait_for(
                    proc.communicate(), timeout=self.timeout
                )
            except asyncio.TimeoutError:
                proc.kill()
                await proc.communicate()
                duration = (time.monotonic() - start) * 1000
                return ExecutionResult(
                    success=False,
                    stdout="",
                    stderr=f"Execution timed out after {self.timeout}s",
                    exit_code=-1,
                    duration_ms=duration,
                    language=language,
                )

            duration = (time.monotonic() - start) * 1000
            stdout = stdout_bytes[: self.max_output_bytes].decode("utf-8", errors="replace")
            stderr = stderr_bytes[: self.max_output_bytes].decode("utf-8", errors="replace")
            exit_code = proc.returncode or 0

            return ExecutionResult(
                success=exit_code == 0,
                stdout=stdout,
                stderr=stderr,
                exit_code=exit_code,
                duration_ms=duration,
                language=language,
            )
        except FileNotFoundError as e:
            duration = (time.monotonic() - start) * 1000
            return ExecutionResult(
                success=False,
                stdout="",
                stderr=f"Executable not found: {e}",
                exit_code=127,
                duration_ms=duration,
                language=language,
            )
