"use client";

import { useEffect, useState } from "react";
import { cn, formatCost } from "@/app/lib/utils";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import { Badge } from "@/app/components/ui/Badge";
import { Button } from "@/app/components/ui/Button";
import {
  Clock,
  DollarSign,
  Layers,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Trash2,
  Play,
} from "lucide-react";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

interface RunSummary {
  id: string;
  template_id: string;
  status: string;
  total_cost_usd: number;
  total_tokens: number;
  stage_count: number;
  started_at: string | null;
  completed_at: string | null;
  input_preview: string;
}

interface RunDetail {
  id: string;
  template_id: string;
  status: string;
  input_text: string;
  final_output: string | null;
  total_cost_usd: number;
  error: string | null;
  started_at: string | null;
  completed_at: string | null;
  stages: {
    stage_name: string;
    status: string;
    agent_name: string | null;
    tier: string | null;
    output_preview: string | null;
    cost_usd: number;
    latency_ms: number;
    next_stage: string | null;
  }[];
}

interface GlobalStats {
  total_runs: number;
  completed_runs: number;
  total_cost_usd: number;
  cost_by_tier: Record<string, number>;
}

const STATUS_BADGE: Record<string, "success" | "danger" | "warning" | "default"> = {
  completed: "success",
  failed: "danger",
  running: "warning",
};

function duration(start: string | null, end: string | null): string {
  if (!start) return "—";
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : Date.now();
  const ms = e - s;
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

interface HistoryPanelProps {
  onRerun?: (run: RunSummary) => void;
}

export function HistoryPanel({ onRerun }: HistoryPanelProps) {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [stats, setStats] = useState<GlobalStats | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [loading, setLoading] = useState(false);

  async function fetchRuns() {
    setLoading(true);
    try {
      const [runsRes, statsRes] = await Promise.all([
        fetch(`${BASE}/history/?limit=30`),
        fetch(`${BASE}/history/stats`),
      ]);
      if (runsRes.ok) setRuns(await runsRes.json());
      if (statsRes.ok) setStats(await statsRes.json());
    } catch {
      // silently ignore network errors
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchRuns();
  }, []);

  async function fetchDetail(id: string) {
    try {
      const res = await fetch(`${BASE}/history/${id}`);
      if (res.ok) setDetail(await res.json());
    } catch {}
  }

  async function deleteRun(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    await fetch(`${BASE}/history/${id}`, { method: "DELETE" });
    setRuns((prev) => prev.filter((r) => r.id !== id));
    if (expandedId === id) setExpandedId(null);
  }

  function toggleExpand(id: string) {
    if (expandedId === id) {
      setExpandedId(null);
      setDetail(null);
    } else {
      setExpandedId(id);
      fetchDetail(id);
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Stats bar */}
      {stats && (
        <div className="grid grid-cols-3 gap-px bg-zinc-800 border-b border-zinc-800 flex-shrink-0">
          {[
            { label: "Total Runs", value: stats.total_runs },
            { label: "Completed", value: stats.completed_runs },
            { label: "Total Cost", value: formatCost(stats.total_cost_usd) },
          ].map((s) => (
            <div key={s.label} className="bg-zinc-950 px-4 py-3 text-center">
              <p className="text-sm font-bold text-zinc-100">{s.value}</p>
              <p className="text-[10px] text-zinc-600">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-800 flex-shrink-0">
        <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">
          Run History
        </p>
        <button
          onClick={fetchRuns}
          className={cn("text-zinc-600 hover:text-zinc-300 transition-colors", loading && "animate-spin")}
        >
          <RefreshCw size={13} />
        </button>
      </div>

      <ScrollArea className="flex-1">
        {runs.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center py-12 space-y-2">
            <Clock size={24} className="text-zinc-700" />
            <p className="text-xs text-zinc-600">No runs yet</p>
          </div>
        )}

        <div className="divide-y divide-zinc-800/60">
          {runs.map((run) => (
            <div key={run.id}>
              {/* Run row */}
              <div
                className="w-full px-4 py-3 hover:bg-zinc-800/30 transition-colors cursor-pointer"
                onClick={() => toggleExpand(run.id)}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    {expandedId === run.id ? (
                      <ChevronDown size={12} className="text-zinc-500 flex-shrink-0" />
                    ) : (
                      <ChevronRight size={12} className="text-zinc-500 flex-shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-zinc-300 truncate">
                      {run.template_id}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <Badge variant={STATUS_BADGE[run.status] ?? "default"}>
                      {run.status}
                    </Badge>
                    <button
                      onClick={(e) => deleteRun(run.id, e)}
                      className="text-zinc-700 hover:text-red-400 transition-colors p-0.5"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                <p className="text-[10px] text-zinc-600 line-clamp-1 pl-5 mb-1.5">
                  {run.input_preview}
                </p>

                <div className="flex items-center gap-3 pl-5">
                  <span className="flex items-center gap-1 text-[10px] text-zinc-600">
                    <Layers size={9} />
                    {run.stage_count}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] text-emerald-500">
                    <DollarSign size={9} />
                    {formatCost(run.total_cost_usd)}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] text-zinc-600">
                    <Clock size={9} />
                    {duration(run.started_at, run.completed_at)}
                  </span>
                </div>
              </div>

              {/* Expanded detail */}
              {expandedId === run.id && detail && detail.id === run.id && (
                <div className="bg-zinc-950/60 border-t border-zinc-800/50">
                  {/* Action bar */}
                  <div className="flex items-center gap-2 px-4 py-2 border-b border-zinc-800/50">
                    {onRerun && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onRerun(run)}
                        className="text-[10px] py-1"
                      >
                        <Play size={10} />
                        Re-run
                      </Button>
                    )}
                    <span className="text-[10px] text-zinc-600 font-mono ml-auto truncate">
                      {run.id}
                    </span>
                  </div>

                  {/* Stages */}
                  <div className="px-4 py-3 space-y-1.5">
                    {detail.stages.map((s, i) => (
                      <div
                        key={i}
                        className={cn(
                          "flex items-start gap-2 rounded-lg px-2.5 py-2 border text-[10px]",
                          s.status === "completed"
                            ? "border-emerald-500/20 bg-emerald-950/10"
                            : s.status === "failed"
                            ? "border-red-500/20 bg-red-950/10"
                            : "border-zinc-800 bg-zinc-900/40"
                        )}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="font-semibold text-zinc-300">{s.stage_name}</span>
                            {s.tier && (
                              <span className={cn(
                                "px-1.5 py-0.5 rounded-full font-medium",
                                s.tier === "senior" ? "bg-purple-500/15 text-purple-400"
                                : s.tier === "mid" ? "bg-amber-500/15 text-amber-400"
                                : "bg-blue-500/15 text-blue-400"
                              )}>
                                {s.tier}
                              </span>
                            )}
                          </div>
                          {s.output_preview && (
                            <p className="text-zinc-600 line-clamp-2">{s.output_preview}</p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1 flex-shrink-0">
                          <span className="text-emerald-500">{formatCost(s.cost_usd)}</span>
                          <span className="text-zinc-700">{s.latency_ms.toFixed(0)}ms</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Final output or error */}
                  {(detail.final_output || detail.error) && (
                    <div className="px-4 pb-3">
                      <div className={cn(
                        "rounded-lg p-3 border text-[10px] font-mono",
                        detail.error
                          ? "bg-red-950/30 border-red-500/20 text-red-400"
                          : "bg-zinc-900 border-zinc-800 text-zinc-500"
                      )}>
                        <p className="line-clamp-4">
                          {detail.error ?? detail.final_output}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
