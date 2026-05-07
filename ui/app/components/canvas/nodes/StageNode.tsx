"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { cn, ROLE_ICONS, ROLE_LABELS, STATUS_BG, STATUS_COLORS, TIER_COLORS, formatCost } from "@/app/lib/utils";
import type { CanvasStageNode } from "@/app/types/workflow";
import { ShieldCheck, Users, Clock, BookOpen, Variable } from "lucide-react";
import { useWorkflowStore } from "@/app/store/workflow";

const PERSPECTIVE_COLORS: Record<string, string> = {
  security_architect: "bg-red-500/20 text-red-300",
  performance_engineer: "bg-green-500/20 text-green-300",
  compliance_officer: "bg-blue-500/20 text-blue-300",
  devops_engineer: "bg-orange-500/20 text-orange-300",
};

export const StageNode = memo(({ data, selected }: NodeProps) => {
  const node = data as CanvasStageNode;
  const { directives, inputNodeData } = useWorkflowStore();
  const hasDirective = directives.some((d) => d.stage === node.stageName);
  const contextVars = Object.values(inputNodeData)
    .filter((n) => n.key.trim())
    .map((n) => n.key);

  return (
    <div
      className={cn(
        "w-56 rounded-xl border-2 transition-all duration-300 cursor-pointer group",
        STATUS_BG[node.status],
        selected && "ring-2 ring-violet-500 ring-offset-2 ring-offset-zinc-950"
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!bg-zinc-600 !border-zinc-500 !w-3 !h-3 hover:!bg-violet-500 transition-colors"
      />

      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-700/50">
        <div className="flex items-center gap-2">
          <span className="text-lg">{ROLE_ICONS[node.role]}</span>
          <div>
            <div className="text-xs font-semibold text-zinc-100 leading-tight">{node.stageName}</div>
            <div className="text-xs text-zinc-500">{ROLE_LABELS[node.role]}</div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          {node.isEntry && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-600/40 text-violet-300 font-medium">
              ENTRY
            </span>
          )}
          {node.isConsensus && <Users size={12} className="text-amber-400" />}
          {node.requiresApproval && <Clock size={12} className="text-amber-400" />}
          {hasDirective && (
            <div className="flex items-center gap-0.5">
              <BookOpen size={10} className="text-violet-400" />
              <span className="text-[8px] text-violet-400 font-medium">directive</span>
            </div>
          )}
        </div>
      </div>

      {/* Tier + Status */}
      <div className="flex items-center justify-between px-3 py-2">
        <span className={cn("text-[10px] font-medium px-2 py-0.5 rounded-full border", TIER_COLORS[node.tier])}>
          {node.tier.toUpperCase()}
        </span>
        <span className={cn("text-[10px] font-medium", STATUS_COLORS[node.status])}>
          {node.status === "running" ? "● RUNNING" : node.status.toUpperCase()}
        </span>
      </div>

      {/* Perspectives */}
      {node.perspectives.length > 0 && (
        <div className="flex flex-wrap gap-1 px-3 pb-2">
          {node.perspectives.map((p) => (
            <span
              key={p}
              className={cn(
                "text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1",
                PERSPECTIVE_COLORS[p] ?? "bg-zinc-700/50 text-zinc-400"
              )}
            >
              <ShieldCheck size={8} />
              {p.split("_")[0]}
            </span>
          ))}
        </div>
      )}

      {/* Directive indicator */}
      {hasDirective && (
        <div className="mx-3 mb-2 rounded-lg bg-violet-950/40 border border-violet-500/20 px-2 py-1">
          <p className="text-[9px] text-violet-400">
            📌 Directive set — click Directives tab
          </p>
        </div>
      )}

      {/* Output preview */}
      {node.outputPreview && (
        <div className="px-3 pb-2">
          <p className="text-[10px] text-zinc-500 line-clamp-2 italic">{node.outputPreview}</p>
        </div>
      )}

      {/* Context variables available */}
      {contextVars.length > 0 && (
        <div className="px-3 pb-2">
          <div className="flex flex-wrap gap-1">
            {contextVars.map((v) => (
              <span
                key={v}
                className="flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-teal-900/40 border border-teal-700/30 text-teal-400 font-mono"
              >
                <Variable size={7} />
                {v}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Cost */}
      {node.costUsd !== undefined && node.costUsd > 0 && (
        <div className="px-3 pb-2">
          <span className="text-[10px] text-emerald-400 font-mono">{formatCost(node.costUsd)}</span>
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="!bg-zinc-600 !border-zinc-500 !w-3 !h-3 hover:!bg-violet-500 transition-colors"
      />
    </div>
  );
});

StageNode.displayName = "StageNode";
