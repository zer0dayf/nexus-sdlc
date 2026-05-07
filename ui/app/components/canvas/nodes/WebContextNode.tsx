"use client";

import { memo, useState } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Globe, Loader2, CheckCircle, AlertCircle, RefreshCw } from "lucide-react";
import { useWorkflowStore } from "@/app/store/workflow";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export interface CanvasWebNode extends Record<string, unknown> {
  id: string;
  url: string;
  variableKey: string;
  pageTitle: string;
  status: "idle" | "fetching" | "done" | "error";
  errorMsg: string;
}

type FetchStatus = "idle" | "fetching" | "done" | "error";

export const WebContextNode = memo(({ data, id, selected }: NodeProps) => {
  const node = data as CanvasWebNode;
  const { setInputValue } = useWorkflowStore();

  const [url, setUrl] = useState(node.url || "");
  const [varKey, setVarKey] = useState(node.variableKey || "web_content");
  const [status, setStatus] = useState<FetchStatus>(node.status || "idle");
  const [pageTitle, setPageTitle] = useState(node.pageTitle || "");
  const [errorMsg, setErrorMsg] = useState(node.errorMsg || "");
  const [browserMode, setBrowserMode] = useState(false);

  async function handleFetch() {
    if (!url.trim()) return;
    setStatus("fetching");
    setErrorMsg("");
    const endpoint = browserMode ? `${BASE}/fetch/browser` : `${BASE}/fetch/`;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Fetch failed" }));
        throw new Error(err.detail ?? "Unknown error");
      }
      const result = await res.json();

      // Build rich context string for the LLM
      let content = `=== Web Page: ${result.title || url} ===\nURL: ${result.final_url}\nStatus: ${result.status_code}\n`;
      if (result.meta_description) content += `Description: ${result.meta_description}\n`;
      content += `\n${result.text_content}`;
      if (result.forms.length > 0) {
        content += "\n\n=== Forms Found ===\n";
        for (const form of result.forms) {
          content += `\nForm [${form.method} → ${form.action}]\n`;
          for (const f of form.fields) {
            content += `  - ${f.name} (${f.type})${f.required ? " [required]" : ""}${f.label ? ` label="${f.label}"` : ""}${f.placeholder ? ` placeholder="${f.placeholder}"` : ""}\n`;
          }
        }
      }

      const key = varKey.trim() || "web_content";
      setInputValue(id, key, content);
      setPageTitle(result.title || url);
      setStatus("done");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Unknown error");
      setStatus("error");
    }
  }

  const statusIcon = {
    idle: null,
    fetching: <Loader2 size={11} className="text-blue-400 animate-spin" />,
    done: <CheckCircle size={11} className="text-emerald-400" />,
    error: <AlertCircle size={11} className="text-red-400" />,
  }[status];

  return (
    <div
      className={`w-60 rounded-xl border-2 transition-all duration-200 ${
        selected
          ? "border-blue-400 ring-2 ring-blue-500/40 ring-offset-2 ring-offset-zinc-950"
          : "border-blue-600/40"
      } bg-blue-950/20`}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-blue-700/30">
        <Globe size={11} className="text-blue-400 flex-shrink-0" />
        <span className="text-[10px] font-bold text-blue-300 uppercase tracking-wider flex-1">
          Web Context
        </span>
        {statusIcon}
      </div>

      <div className="px-3 py-2.5 space-y-2">
        {/* URL */}
        <div>
          <label className="text-[9px] text-blue-600 uppercase font-semibold tracking-widest mb-1 block">
            URL
          </label>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") handleFetch(); }}
            onClick={(e) => e.stopPropagation()}
            placeholder="https://example.com/register"
            className="w-full bg-zinc-950/60 border border-blue-700/40 rounded px-2 py-1 text-xs text-blue-200 placeholder:text-blue-800 focus:outline-none focus:border-blue-400 font-mono"
          />
        </div>

        {/* Variable key */}
        <div>
          <label className="text-[9px] text-blue-600 uppercase font-semibold tracking-widest mb-1 block">
            Context Variable
          </label>
          <input
            value={varKey}
            onChange={(e) => setVarKey(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            placeholder="web_content"
            className="w-full bg-zinc-950/60 border border-blue-700/40 rounded px-2 py-1 text-xs text-blue-200 placeholder:text-blue-800 focus:outline-none focus:border-blue-400 font-mono"
          />
        </div>

        {/* Browser mode toggle */}
        <div className="flex items-center justify-between">
          <span className="text-[9px] text-blue-600 uppercase font-semibold tracking-widest">
            Browser Mode
          </span>
          <button
            onClick={(e) => { e.stopPropagation(); setBrowserMode((v) => !v); }}
            className={`relative w-8 h-4 rounded-full transition-colors ${
              browserMode ? "bg-blue-500" : "bg-zinc-700"
            }`}
          >
            <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
              browserMode ? "translate-x-4" : "translate-x-0.5"
            }`} />
          </button>
        </div>
        {browserMode && (
          <p className="text-[9px] text-blue-700 leading-tight">
            Runs real Chromium — slower but renders JS/SPAs
          </p>
        )}

        {/* Fetch button */}
        <button
          onClick={(e) => { e.stopPropagation(); handleFetch(); }}
          disabled={status === "fetching" || !url.trim()}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-blue-600/20 border border-blue-500/30 text-xs text-blue-300 hover:bg-blue-600/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {status === "fetching" ? (
            <><Loader2 size={10} className="animate-spin" /> {browserMode ? "Rendering…" : "Fetching…"}</>
          ) : status === "done" ? (
            <><RefreshCw size={10} /> Re-fetch</>
          ) : (
            <><Globe size={10} /> {browserMode ? "Render Page" : "Fetch Page"}</>
          )}
        </button>

        {/* Status feedback */}
        {status === "done" && pageTitle && (
          <p className="text-[9px] text-emerald-400 truncate">✓ {pageTitle}</p>
        )}
        {status === "error" && (
          <p className="text-[9px] text-red-400 leading-tight">✗ {errorMsg}</p>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!bg-blue-600 !border-blue-500 !w-3 !h-3 hover:!bg-blue-400 transition-colors"
      />
    </div>
  );
});

WebContextNode.displayName = "WebContextNode";
