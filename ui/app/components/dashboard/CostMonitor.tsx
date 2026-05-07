"use client";

import { useWorkflowStore } from "@/app/store/workflow";
import { cn, formatCost, TIER_DOT } from "@/app/lib/utils";
import type { AgentTier } from "@/app/types/workflow";
import { DollarSign, Zap, TrendingUp } from "lucide-react";

const TIER_ORDER: AgentTier[] = ["junior", "mid", "senior"];

export function CostMonitor() {
  const { stageResults, totalCostUsd, executionStatus } = useWorkflowStore();

  const costByStage = stageResults.reduce<Record<string, number>>((acc, r) => {
    acc[r.stage] = (acc[r.stage] ?? 0) + r.cost_usd;
    return acc;
  }, {});

  const maxCost = Math.max(...Object.values(costByStage), 0.000001);

  return (
    <div className="space-y-3">
      {/* Total */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <DollarSign size={14} className="text-emerald-500" />
          <span className="text-xs font-semibold text-zinc-300">Total Cost</span>
        </div>
        <span className="text-sm font-bold text-emerald-400 font-mono">{formatCost(totalCostUsd)}</span>
      </div>

      {/* Per-stage bars */}
      {stageResults.length > 0 && (
        <div className="space-y-1.5">
          {Object.entries(costByStage).map(([stage, cost]) => (
            <div key={stage} className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-zinc-500 truncate max-w-[140px]">{stage}</span>
                <span className="text-[10px] text-zinc-400 font-mono">{formatCost(cost)}</span>
              </div>
              <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(2, (cost / maxCost) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {stageResults.length === 0 && (
        <p className="text-xs text-zinc-600 text-center py-2">Run a workflow to see cost breakdown</p>
      )}
    </div>
  );
}
