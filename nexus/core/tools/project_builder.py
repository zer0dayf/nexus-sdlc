from __future__ import annotations

import json
import os
import re
import shutil
import sys
import zipfile
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class ProjectBuildResult:
    zip_path: str
    work_dir: str
    file_count: int
    files: list[str]
    build_stdout: str = ""
    build_stderr: str = ""
    build_success: bool = True
    build_ran: bool = False


# Ordered: most explicit first
_FILE_PATTERNS: list[re.Pattern[str]] = [
    # ### FILE: path/to/file.ext
    re.compile(r"###\s+FILE:\s+([^\n]+)\n", re.IGNORECASE),
    # ## File: path  or  # File: path
    re.compile(r"##?\s+File:\s+([^\n]+)\n", re.IGNORECASE),
    # **`path/to/file.ext`**  or  **`path/to/file.ext`:**
    re.compile(r"\*\*`([^`\n]{3,80})`\*\*:?\s*\n"),
    # #### path/to/file.ext
    re.compile(r"####\s+([^\n]{3,80}\.[a-zA-Z0-9]{1,8})\s*\n"),
]

_CODE_BLOCK = re.compile(r"```[^\n]*\n(.*?)```", re.DOTALL)


def parse_project_files(content: str) -> dict[str, str]:
    """
    Extract {filepath: code} from LLM output.

    Tries explicit ### FILE: markers first, then falls back to
    **`path`** patterns. Returns empty dict if no file structure found.
    """
    for header_pat in _FILE_PATTERNS:
        files = _extract_with_pattern(content, header_pat)
        if len(files) >= 2 or (len(files) == 1 and _looks_like_code(next(iter(files.values())))):
            return files

    return {}


def _extract_with_pattern(content: str, header_pat: re.Pattern[str]) -> dict[str, str]:
    files: dict[str, str] = {}
    headers = list(header_pat.finditer(content))
    for i, hdr in enumerate(headers):
        path = hdr.group(1).strip().strip("`").strip()
        # Skip suspiciously long or directory-only paths
        if not path or "/" not in path and "." not in path:
            continue
        segment_start = hdr.end()
        segment_end = headers[i + 1].start() if i + 1 < len(headers) else len(content)
        segment = content[segment_start:segment_end]
        code_match = _CODE_BLOCK.search(segment)
        if code_match:
            files[path] = code_match.group(1)
    return files


def _looks_like_code(text: str) -> bool:
    return len(text.strip()) > 40


def _sanitize_path(base: Path, rel: str) -> Path | None:
    """Resolve path safely inside base directory."""
    try:
        target = (base / rel).resolve()
        if base.resolve() in target.parents or target == base.resolve():
            return target
    except Exception:
        pass
    return None


def _detect_build_command(work_dir: Path) -> str | None:
    pkg = work_dir / "package.json"
    if pkg.exists():
        try:
            data = json.loads(pkg.read_text())
            scripts = data.get("scripts", {})
            if "build" in scripts:
                return "npm install --prefer-offline --no-audit && npm run build"
            return "npm install --prefer-offline --no-audit"
        except Exception:
            return "npm install --prefer-offline --no-audit"

    if (work_dir / "requirements.txt").exists():
        return f"{sys.executable} -m pip install -r requirements.txt -q --target=./vendor"

    return None


async def build_project(
    files: dict[str, str],
    work_dir_base: str | None = None,
    build_command: str | None = None,
) -> ProjectBuildResult:
    """
    Write files to a temp directory, optionally run a build, then zip it.
    The caller is responsible for cleaning up work_dir when done.
    """
    import asyncio

    work_dir = Path(work_dir_base) if work_dir_base else Path(
        __import__("tempfile").mkdtemp(prefix="nexus_project_")
    )
    work_dir.mkdir(parents=True, exist_ok=True)

    written: list[str] = []
    for rel_path, code in files.items():
        target = _sanitize_path(work_dir, rel_path)
        if not target:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(code, encoding="utf-8")
        written.append(rel_path)

    # Determine build command
    cmd = build_command or _detect_build_command(work_dir)
    build_stdout = build_stderr = ""
    build_success = True
    build_ran = False

    if cmd:
        build_ran = True
        try:
            proc = await asyncio.create_subprocess_shell(
                cmd,
                cwd=str(work_dir),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            out_bytes, err_bytes = await asyncio.wait_for(proc.communicate(), timeout=120)
            build_stdout = out_bytes.decode("utf-8", errors="replace")[:20_000]
            build_stderr = err_bytes.decode("utf-8", errors="replace")[:10_000]
            build_success = (proc.returncode == 0)
        except asyncio.TimeoutError:
            build_stderr = "Build timed out after 120 s"
            build_success = False
        except Exception as exc:
            build_stderr = str(exc)
            build_success = False

    # Zip everything (excluding node_modules, __pycache__, .git)
    zip_path = str(work_dir) + ".zip"
    _EXCLUDE = {"node_modules", "__pycache__", ".git", ".next", "vendor", "dist", "build"}

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for item in work_dir.rglob("*"):
            if any(part in _EXCLUDE for part in item.parts):
                continue
            if item.is_file():
                zf.write(item, item.relative_to(work_dir))

    return ProjectBuildResult(
        zip_path=zip_path,
        work_dir=str(work_dir),
        file_count=len(written),
        files=written,
        build_stdout=build_stdout,
        build_stderr=build_stderr,
        build_success=build_success,
        build_ran=build_ran,
    )
