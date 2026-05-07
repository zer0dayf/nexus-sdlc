"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { CanvasInputNode } from "@/app/types/workflow";
import { Variable } from "lucide-react";
import { useWorkflowStore } from "@/app/store/workflow";

export const InputNode = memo(({ data, id, selected }: NodeProps) => {
  const node = data as CanvasInputNode;
  const { setInputValue } = useWorkflowStore();

  return (
    <div
      className={`w-52 rounded-xl border-2 transition-all duration-200 ${
        selected
          ? "border-teal-400 ring-2 ring-teal-500/40 ring-offset-2 ring-offset-zinc-950"
          : "border-teal-600/40"
      } bg-teal-950/25`}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-teal-700/30">
        <Variable size={11} className="text-teal-400 flex-shrink-0" />
        <span className="text-[10px] font-bold text-teal-300 uppercase tracking-wider">
          Context Input
        </span>
      </div>

      {/* Fields */}
      <div className="px-3 py-2.5 space-y-2">
        <div>
          <label className="text-[9px] text-teal-600 uppercase font-semibold tracking-widest mb-1 block">
            Variable Name
          </label>
          <input
            value={node.variableKey}
            onChange={(e) => setInputValue(id, e.target.value, node.value)}
            placeholder="e.g. api_url"
            className="w-full bg-zinc-950/60 border border-teal-700/40 rounded px-2 py-1 text-xs text-teal-200 placeholder:text-teal-700 focus:outline-none focus:border-teal-400 font-mono"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
        <div>
          <label className="text-[9px] text-teal-600 uppercase font-semibold tracking-widest mb-1 block">
            Value
          </label>
          <textarea
            value={node.value}
            onChange={(e) => setInputValue(id, node.variableKey, e.target.value)}
            placeholder="Value..."
            rows={2}
            className="w-full bg-zinc-950/60 border border-teal-700/40 rounded px-2 py-1 text-xs text-teal-200 placeholder:text-teal-700 focus:outline-none focus:border-teal-400 resize-none"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!bg-teal-600 !border-teal-500 !w-3 !h-3 hover:!bg-teal-400 transition-colors"
      />
    </div>
  );
});

InputNode.displayName = "InputNode";
