"use client";

import { useEffect, useState } from "react";
import { api } from "@/app/lib/api";
import { useWorkflowStore } from "@/app/store/workflow";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import type { AuditEntry } from "@/app/types/workflow";
import { cn } from "@/app/lib/utils";

const DECISION_COLORS: Record<string, string> = {
  library_selection: "text-blue-400 bg-blue-500/10 border-blue-500/30",
  architecture_choice: "text-purple-400 bg-purple-500/10 border-purple-500/30",
  branching: "text-amber-400 bg-amber-500/10 border-amber-500/30",
  consensus: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
  stage_transition: "text-zinc-400 bg-zinc-500/10 border-zinc-500/30",
  tool_call: "text-orange-400 bg-orange-500/10 border-orange-500/30",
};

export function AuditViewer() {
  const { activeWorkflowId, stageResults } = useWorkflowStore();
  const [entries, setEntries] = useState<AuditEntry[]>([]);

  useEffect(() => {
    if (!activeWorkflowId) return;
    api.getAuditLog(activeWorkflowId).then(setEntries).catch(() => {});
  }, [activeWorkflowId, stageResults.length]);

  if (!activeWorkflowId || entries.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-xs text-zinc-600">Audit entries will appear here after running a workflow</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="p-3 space-y-2">
        {entries.map((entry) => (
          <div key={entry.entry_id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-zinc-200">{entry.stage_name}</span>
                <span className={cn("text-[10px] px-2 py-0.5 rounded-full border font-medium",
                  DECISION_COLORS[entry.decision_type] ?? "text-zinc-400 bg-zinc-800 border-zinc-700"
                )}>
                  {entry.decision_type.replace("_", " ")}
                </span>
              </div>
              <span className="text-[9px] text-zinc-600 flex-shrink-0">
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
            </div>
            <p className="text-[11px] font-medium text-zinc-300">{entry.decision}</p>
            <p className="text-[10px] text-zinc-500 leading-relaxed">{entry.reasoning}</p>
            <p className="text-[9px] text-zinc-600">by {entry.agent_name}</p>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
