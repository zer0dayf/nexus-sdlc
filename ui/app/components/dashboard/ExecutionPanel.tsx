"use client";

import { useRef, useState } from "react";
import { useWorkflowStore } from "@/app/store/workflow";
import { useSettingsStore } from "@/app/store/settings";
import { streamWorkflow } from "@/app/lib/api";
import { cn, formatCost, STATUS_COLORS } from "@/app/lib/utils";
import { Button } from "@/app/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/app/components/ui/Card";
import { Badge } from "@/app/components/ui/Badge";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import type { TemplateSummary } from "@/app/types/workflow";
import { Play, Square, ChevronDown, ChevronRight, DollarSign, Layers, Paperclip, X, ExternalLink, Download } from "lucide-react";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

interface ExecutionPanelProps {
  templates: TemplateSummary[];
  onTemplateSelect: (id: string) => void;
}

interface UploadedFile {
  name: string;
  content: string;
}

interface FullOutputModal {
  stage: string;
  content: string;
}

export function ExecutionPanel({ templates, onTemplateSelect }: ExecutionPanelProps) {
  const {
    activeWorkflowId,
    executionStatus,
    stageResults,
    totalCostUsd,
    directives,
    startWorkflow,
    pushStageResult,
    updateNodeStatus,
    completeWorkflow,
    failWorkflow,
    resetWorkflow,
    getInputContext,
  } = useWorkflowStore();

  const { getProviderConfig } = useSettingsStore();

  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [inputText, setInputText] = useState("");
  const [expandedStage, setExpandedStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [fullOutputModal, setFullOutputModal] = useState<FullOutputModal | null>(null);
  const [loadingFullOutput, setLoadingFullOutput] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleRun() {
    if (!selectedTemplate || !inputText.trim()) return;
    setError(null);

    // Build final input — append file contents as context
    let finalInput = inputText;
    if (uploadedFiles.length > 0) {
      const fileContext = uploadedFiles
        .map((f) => `\n\n--- File: ${f.name} ---\n${f.content}`)
        .join("");
      finalInput = finalInput + fileContext;
    }

    const wfId = `wf-${Date.now()}`;
    startWorkflow(wfId, selectedTemplate);
    onTemplateSelect(selectedTemplate);

    await streamWorkflow(
      {
        template_id: selectedTemplate,
        input: finalInput,
        workflow_id: wfId,
        context: getInputContext(),
        directives: directives.map((d) => ({
          stage: d.stage,
          content: d.content,
          sector_context: d.sector_context,
        })),
        provider_config: getProviderConfig(),
      },
      (data) => {
        if (data.stage) {
          const preview = data.error
            ? `❌ Error: ${data.error}`
            : (data.output_preview ?? "");
          pushStageResult({
            stage: data.stage,
            status: (data.status as "completed" | "failed") ?? "completed",
            next_stage: data.next_stage ?? null,
            output_preview: preview,
            cost_usd: data.cost_usd ?? 0,
            artifact_url: data.artifact_url,
          });
          updateNodeStatus(
            data.stage,
            (data.status as "completed" | "failed") ?? "completed",
            preview,
            data.cost_usd
          );

          if (data.error) {
            setError(`Stage "${data.stage}" failed: ${data.error}`);
          }

          if (data.next_stage) {
            updateNodeStatus(data.next_stage, "running");
          }
        }
      },
      () => completeWorkflow(),
      (err) => {
        setError(err.message);
        failWorkflow();
      }
    );
  }

  function handleStop() {
    resetWorkflow();
    setError(null);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const newFiles: UploadedFile[] = [];
    for (const file of Array.from(files)) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch(`${BASE}/upload/`, { method: "POST", body: formData });
        if (res.ok) {
          const data = await res.json();
          newFiles.push({ name: data.filename, content: data.content });
        } else {
          const err = await res.json().catch(() => ({ detail: "Upload failed" }));
          setError(`Upload failed for "${file.name}": ${err.detail ?? "Unknown error"}`);
        }
      } catch {
        setError(`Could not upload "${file.name}".`);
      }
    }
    setUploadedFiles((prev) => [...prev, ...newFiles]);
    // Reset input so same file can be re-selected
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeFile(name: string) {
    setUploadedFiles((prev) => prev.filter((f) => f.name !== name));
  }

  async function handleViewFullOutput(stageName: string) {
    if (!activeWorkflowId) return;
    setLoadingFullOutput(stageName);
    try {
      const res = await fetch(
        `${BASE}/workflows/${activeWorkflowId}/stages/${encodeURIComponent(stageName)}/output`
      );
      if (res.ok) {
        const data = await res.json();
        setFullOutputModal({ stage: stageName, content: data.output ?? data.error ?? "" });
      } else {
        // Fallback: show what we already have in stageResults
        const sr = stageResults.find((r) => r.stage === stageName);
        setFullOutputModal({ stage: stageName, content: sr?.output_preview ?? "(no output)" });
      }
    } catch {
      const sr = stageResults.find((r) => r.stage === stageName);
      setFullOutputModal({ stage: stageName, content: sr?.output_preview ?? "(no output)" });
    } finally {
      setLoadingFullOutput(null);
    }
  }

  const isRunning = executionStatus === "running";

  return (
    <div className="flex flex-col h-full">
      {/* Full output modal — full screen */}
      {fullOutputModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3"
          onClick={() => setFullOutputModal(null)}
        >
          <div
            className="relative bg-zinc-950 border border-zinc-700 rounded-xl shadow-2xl flex flex-col"
            style={{ width: "min(95vw, 1400px)", height: "92vh" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800 flex-shrink-0">
              <span className="text-sm font-semibold text-zinc-200">{fullOutputModal.stage} — Full Output</span>
              <button
                onClick={() => setFullOutputModal(null)}
                className="text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            {/* Scrollable content — takes all remaining height */}
            <div className="flex-1 min-h-0 overflow-y-auto p-5">
              <pre className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap font-mono">
                {fullOutputModal.content}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Template selector + input */}
      <div className="p-4 space-y-3 border-b border-zinc-800">
        <div>
          <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-1.5 block">
            Template
          </label>
          <select
            value={selectedTemplate}
            onChange={(e) => {
              setSelectedTemplate(e.target.value);
              if (e.target.value) onTemplateSelect(e.target.value);
            }}
            disabled={isRunning}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-violet-500 disabled:opacity-50"
          >
            <option value="">Select a template...</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-1.5 block">
            Task Description
          </label>
          <textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={isRunning}
            rows={3}
            placeholder="Describe the task for the agent pipeline..."
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 resize-none disabled:opacity-50"
          />
        </div>

        {/* File upload */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".txt,.md,.py,.ts,.tsx,.js,.jsx,.json,.yaml,.yml,.csv,.xml,.html,.css,.sh,.toml,.ini,.env"
            className="hidden"
            onChange={handleFileChange}
            disabled={isRunning}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isRunning}
            className="flex items-center gap-1.5 text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-40"
          >
            <Paperclip size={11} />
            Attach files
          </button>
          {uploadedFiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {uploadedFiles.map((f) => (
                <span
                  key={f.name}
                  className="flex items-center gap-1 bg-zinc-800 border border-zinc-700 rounded-full px-2 py-0.5 text-[10px] text-zinc-300"
                >
                  {f.name}
                  <button
                    onClick={() => removeFile(f.name)}
                    className="text-zinc-600 hover:text-red-400 transition-colors ml-0.5"
                  >
                    <X size={9} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {directives.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {directives.map((d) => (
              <Badge key={d.stage} variant="warning">
                📌 {d.stage}
              </Badge>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          {isRunning ? (
            <Button variant="danger" size="sm" className="flex-1 justify-center" onClick={handleStop}>
              <Square size={12} />
              Stop
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              className="flex-1 justify-center"
              onClick={handleRun}
              disabled={!selectedTemplate || !inputText.trim()}
            >
              <Play size={12} />
              Run Pipeline
            </Button>
          )}
        </div>

        {error && (
          <div className="rounded-lg bg-red-950/40 border border-red-500/30 px-3 py-2">
            <p className="text-xs text-red-400">{error}</p>
          </div>
        )}
      </div>

      {/* Cost summary */}
      {stageResults.length > 0 && (
        <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-xs">
              <Layers size={12} className="text-zinc-500" />
              <span className="text-zinc-400">{stageResults.length} stages</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <DollarSign size={12} className="text-emerald-500" />
              <span className="text-emerald-400 font-mono">{formatCost(totalCostUsd)}</span>
            </div>
          </div>
          <Badge
            variant={
              executionStatus === "completed" ? "success"
              : executionStatus === "failed" ? "danger"
              : executionStatus === "running" ? "default"
              : "default"
            }
          >
            {executionStatus === "running" ? "⟳ RUNNING" : executionStatus.toUpperCase()}
          </Badge>
        </div>
      )}

      {/* Stage results */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 space-y-2">
          {stageResults.map((result, i) => (
            <div
              key={`${result.stage}-${i}`}
              className={cn(
                "rounded-xl border overflow-hidden transition-all",
                result.status === "completed" ? "border-emerald-500/30 bg-emerald-950/10"
                : result.status === "failed" ? "border-red-500/30 bg-red-950/10"
                : "border-zinc-700 bg-zinc-900/40"
              )}
            >
              <button
                className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-zinc-800/30 transition-colors"
                onClick={() => setExpandedStage(expandedStage === result.stage ? null : result.stage)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {expandedStage === result.stage ? (
                    <ChevronDown size={12} className="text-zinc-500 flex-shrink-0" />
                  ) : (
                    <ChevronRight size={12} className="text-zinc-500 flex-shrink-0" />
                  )}
                  <span className="text-sm font-medium text-zinc-200 truncate">{result.stage}</span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                  {result.artifact_url && (
                    <a
                      href={`http://localhost:8000${result.artifact_url}`}
                      download
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 text-[10px] text-violet-400 hover:text-violet-300 transition-colors bg-violet-500/10 hover:bg-violet-500/20 rounded px-1.5 py-0.5"
                      title="Download project zip"
                    >
                      <Download size={9} />
                      zip
                    </a>
                  )}
                  {result.cost_usd > 0 && (
                    <span className="text-[10px] text-emerald-400 font-mono">{formatCost(result.cost_usd)}</span>
                  )}
                  <span className={cn("text-[10px] font-medium", STATUS_COLORS[result.status])}>
                    {result.status.toUpperCase()}
                  </span>
                </div>
              </button>

              {expandedStage === result.stage && result.output_preview && (
                <div className="px-3 pb-3">
                  <div className="bg-zinc-950 rounded-lg p-3 border border-zinc-800">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <p className="text-[11px] text-zinc-400 leading-relaxed whitespace-pre-wrap font-mono flex-1">
                        {result.output_preview}
                      </p>
                      {activeWorkflowId && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewFullOutput(result.stage);
                          }}
                          disabled={loadingFullOutput === result.stage}
                          className="flex items-center gap-1 text-[10px] text-violet-400 hover:text-violet-300 transition-colors flex-shrink-0 disabled:opacity-50"
                          title="View full output"
                        >
                          <ExternalLink size={10} />
                          {loadingFullOutput === result.stage ? "Loading..." : "View Full"}
                        </button>
                      )}
                    </div>
                  </div>
                  {result.next_stage && (
                    <p className="text-[10px] text-zinc-600 mt-2">→ {result.next_stage}</p>
                  )}
                </div>
              )}
            </div>
          ))}

          {isRunning && stageResults.length === 0 && (
            <div className="text-center py-8 space-y-2">
              <div className="text-2xl animate-pulse">⚙️</div>
              <p className="text-xs text-zinc-500">Pipeline starting...</p>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
