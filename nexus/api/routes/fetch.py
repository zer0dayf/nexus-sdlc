from __future__ import annotations

import re
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup, Tag
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter()

_BLOCKED = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}
_SKIP_TAGS = {"script", "style", "noscript", "svg", "head", "meta", "link"}


class FetchRequest(BaseModel):
    url: str
    timeout: float = 15.0


class FormField(BaseModel):
    name: str
    type: str
    placeholder: str
    required: bool
    label: str


class PageForm(BaseModel):
    action: str
    method: str
    fields: list[FormField]


class FetchResult(BaseModel):
    url: str
    final_url: str
    status_code: int
    title: str
    text_content: str
    forms: list[PageForm]
    links: list[str]
    meta_description: str


def _clean_text(soup: BeautifulSoup) -> str:
    for tag in soup.find_all(_SKIP_TAGS):
        tag.decompose()
    lines = []
    for el in soup.descendants:
        if not hasattr(el, "name"):
            text = str(el).strip()
            if text:
                lines.append(text)
        elif el.name in {"h1", "h2", "h3", "h4"}:
            text = el.get_text(" ", strip=True)
            if text:
                lines.append(f"\n## {text}")
        elif el.name in {"p", "li", "td", "th"}:
            text = el.get_text(" ", strip=True)
            if text:
                lines.append(text)
    seen: set[str] = set()
    unique: list[str] = []
    for line in lines:
        if line not in seen:
            seen.add(line)
            unique.append(line)
    text = "\n".join(unique)
    # Collapse excessive whitespace
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text[:12000]  # cap at 12k chars for LLM context


def _extract_forms(soup: BeautifulSoup, base_url: str) -> list[PageForm]:
    forms: list[PageForm] = []
    for form_tag in soup.find_all("form"):
        if not isinstance(form_tag, Tag):
            continue
        action_raw = form_tag.get("action", "") or ""
        action = urljoin(base_url, str(action_raw)) if action_raw else base_url
        method = str(form_tag.get("method", "get")).upper()
        fields: list[FormField] = []
        for inp in form_tag.find_all(["input", "select", "textarea"]):
            if not isinstance(inp, Tag):
                continue
            name = str(inp.get("name", "") or "")
            if not name or name.lower() in {"csrf", "_token", "csrfmiddlewaretoken"}:
                continue
            inp_type = str(inp.get("type", "text") or "text")
            placeholder = str(inp.get("placeholder", "") or "")
            required = inp.has_attr("required")
            # Try to find a matching <label>
            label_text = ""
            inp_id = inp.get("id")
            if inp_id:
                label_el = soup.find("label", {"for": inp_id})
                if label_el:
                    label_text = label_el.get_text(strip=True)
            fields.append(FormField(
                name=name, type=inp_type,
                placeholder=placeholder, required=required, label=label_text,
            ))
        if fields:
            forms.append(PageForm(action=action, method=method, fields=fields))
    return forms[:10]


def _extract_links(soup: BeautifulSoup, base_url: str) -> list[str]:
    links: list[str] = []
    for a in soup.find_all("a", href=True):
        if not isinstance(a, Tag):
            continue
        href = str(a["href"])
        full = urljoin(base_url, href)
        parsed = urlparse(full)
        if parsed.scheme in {"http", "https"} and full not in links:
            links.append(full)
    return links[:50]


class BrowserFetchRequest(BaseModel):
    url: str
    timeout: float = 20.0
    wait_for: str = "networkidle"  # "load" | "domcontentloaded" | "networkidle"
    scroll: bool = True            # scroll to trigger lazy-loaded content


@router.post("/browser")
async def fetch_url_browser(body: BrowserFetchRequest) -> FetchResult:
    """Render the page with a real Chromium browser (handles SPAs / JS-rendered content)."""
    parsed = urlparse(body.url)
    if not parsed.scheme or parsed.scheme not in {"http", "https"}:
        raise HTTPException(status_code=422, detail="Only http/https URLs are supported.")
    if parsed.hostname in _BLOCKED:
        raise HTTPException(status_code=403, detail="Fetching internal addresses is not allowed.")

    try:
        from playwright.async_api import async_playwright, TimeoutError as PWTimeout
    except ImportError:
        raise HTTPException(status_code=503, detail="Playwright is not installed on this server.")

    try:
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(headless=True)
            ctx = await browser.new_context(
                user_agent=(
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/120.0.0.0 Safari/537.36"
                ),
                viewport={"width": 1280, "height": 900},
            )
            page = await ctx.new_page()

            wait_map = {
                "load": "load",
                "domcontentloaded": "domcontentloaded",
                "networkidle": "networkidle",
            }
            wait_until = wait_map.get(body.wait_for, "networkidle")

            try:
                await page.goto(body.url, wait_until=wait_until, timeout=body.timeout * 1000)
            except PWTimeout:
                # Partial load is still useful
                pass

            if body.scroll:
                await page.evaluate(
                    "window.scrollTo(0, document.body.scrollHeight)"
                )
                await page.wait_for_timeout(800)

            html = await page.content()
            final_url = page.url
            status_code = 200  # Playwright doesn't expose status easily after redirects
            await browser.close()

    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Browser fetch error: {e}")

    soup = BeautifulSoup(html, "html.parser")
    title_tag = soup.find("title")
    title = title_tag.get_text(strip=True) if title_tag else ""
    desc_tag = soup.find("meta", attrs={"name": "description"})
    meta_desc = ""
    if isinstance(desc_tag, Tag):
        meta_desc = str(desc_tag.get("content", "") or "")

    return FetchResult(
        url=body.url,
        final_url=final_url,
        status_code=status_code,
        title=title,
        text_content=_clean_text(soup),
        forms=_extract_forms(soup, final_url),
        links=_extract_links(soup, final_url),
        meta_description=meta_desc,
    )


@router.post("/")
async def fetch_url(body: FetchRequest) -> FetchResult:
    parsed = urlparse(body.url)
    if not parsed.scheme or parsed.scheme not in {"http", "https"}:
        raise HTTPException(status_code=422, detail="Only http/https URLs are supported.")
    if parsed.hostname in _BLOCKED:
        raise HTTPException(status_code=403, detail="Fetching internal addresses is not allowed.")

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (compatible; Nexus-Agent/1.0; +https://github.com/nexus-sdlc)"
        ),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
    }

    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=body.timeout) as client:
            response = await client.get(body.url, headers=headers)
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail=f"Request timed out after {body.timeout}s.")
    except httpx.RequestError as e:
        raise HTTPException(status_code=502, detail=f"Fetch error: {e}")

    content_type = response.headers.get("content-type", "")
    if "html" not in content_type and "xml" not in content_type:
        # Return raw text for JSON/plain responses
        return FetchResult(
            url=body.url,
            final_url=str(response.url),
            status_code=response.status_code,
            title="",
            text_content=response.text[:12000],
            forms=[],
            links=[],
            meta_description="",
        )

    soup = BeautifulSoup(response.text, "html.parser")
    title_tag = soup.find("title")
    title = title_tag.get_text(strip=True) if title_tag else ""
    desc_tag = soup.find("meta", attrs={"name": "description"})
    meta_desc = ""
    if isinstance(desc_tag, Tag):
        meta_desc = str(desc_tag.get("content", "") or "")

    return FetchResult(
        url=body.url,
        final_url=str(response.url),
        status_code=response.status_code,
        title=title,
        text_content=_clean_text(soup),
        forms=_extract_forms(soup, str(response.url)),
        links=_extract_links(soup, str(response.url)),
        meta_description=meta_desc,
    )
