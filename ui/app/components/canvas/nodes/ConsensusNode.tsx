"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { cn, STATUS_BG, STATUS_COLORS, formatCost } from "@/app/lib/utils";
import type { CanvasStageNode } from "@/app/types/workflow";
import { Users, MessageSquare } from "lucide-react";

export const ConsensusNode = memo(({ data, selected }: NodeProps) => {
  const node = data as CanvasStageNode;

  return (
    <div
      className={cn(
        "w-60 rounded-xl border-2 transition-all duration-300",
        STATUS_BG[node.status],
        "border-amber-500/60",
        selected && "ring-2 ring-amber-500 ring-offset-2 ring-offset-zinc-950"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-amber-600 !border-amber-500 !w-3 !h-3" />

      <div className="flex items-center gap-2 px-3 py-2 border-b border-amber-500/20 bg-amber-500/10 rounded-t-xl">
        <Users size={16} className="text-amber-400" />
        <div>
          <div className="text-xs font-bold text-amber-200">CONSENSUS BOARD</div>
          <div className="text-[10px] text-amber-400/70">{node.stageName}</div>
        </div>
        <span className={cn("ml-auto text-[10px] font-medium", STATUS_COLORS[node.status])}>
          {node.status === "running" ? "● DISCUSSING" : node.status.toUpperCase()}
        </span>
      </div>

      <div className="p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs text-zinc-400">
          <MessageSquare size={11} />
          <span>Multi-agent deliberation</span>
        </div>

        {node.outputPreview && (
          <div className="rounded-lg bg-amber-950/40 border border-amber-500/20 p-2">
            <p className="text-[10px] text-amber-300/80 line-clamp-3">{node.outputPreview}</p>
          </div>
        )}

        {node.costUsd !== undefined && node.costUsd > 0 && (
          <div className="text-right">
            <span className="text-[10px] text-emerald-400 font-mono">{formatCost(node.costUsd)}</span>
          </div>
        )}
      </div>

      <Handle type="source" position={Position.Right} className="!bg-amber-600 !border-amber-500 !w-3 !h-3" />
    </div>
  );
});

ConsensusNode.displayName = "ConsensusNode";
