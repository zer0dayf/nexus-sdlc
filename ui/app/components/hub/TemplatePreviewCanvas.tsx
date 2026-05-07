"use client";

import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  type Node,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { WorkflowTemplate } from "@/app/types/workflow";
import { cn, ROLE_ICONS, ROLE_LABELS, TIER_COLORS } from "@/app/lib/utils";
import { Users } from "lucide-react";

function buildPreviewGraph(template: WorkflowTemplate) {
  const stageNames = Object.keys(template.stages);
  const positions: Record<string, { x: number; y: number }> = {};
  const colMap: Record<string, number> = {};
  const rowMap: Record<string, number> = {};
  const visited = new Set<string>();
  const queue = [template.entry_stage];

  while (queue.length) {
    const name = queue.shift()!;
    if (visited.has(name)) continue;
    visited.add(name);
    const col = colMap[name] ?? 0;
    const row = rowMap[name] ?? 0;
    positions[name] = { x: col * 220, y: row * 120 };

    const stage = template.stages[name];
    if (!stage) continue;
    const nexts = [
      ...stage.branches.map((b) => b.next_stage),
      stage.default_next_stage,
    ].filter(Boolean) as string[];
    nexts.forEach((n, i) => {
      if (!colMap[n]) colMap[n] = col + 1;
      if (!rowMap[n]) rowMap[n] = row + i;
      queue.push(n);
    });
  }

  let extra = Object.keys(positions).length;
  for (const name of stageNames) {
    if (!positions[name]) {
      positions[name] = { x: 0, y: extra * 120 };
      extra++;
    }
  }

  const nodes: Node[] = stageNames.map((name) => {
    const stage = template.stages[name];
    const tier = stage.tier ?? "mid";
    return {
      id: name,
      position: positions[name],
      data: { label: name, stage, tier, isEntry: name === template.entry_stage },
      type: "previewNode",
    };
  });

  const edges: Edge[] = [];
  for (const name of stageNames) {
    const stage = template.stages[name];
    for (const b of stage.branches) {
      if (b.next_stage) {
        edges.push({
          id: `${name}->${b.next_stage}-b`,
          source: name,
          target: b.next_stage,
          style: { stroke: "#f59e0b", strokeWidth: 1.5 },
          label: `if ${b.field} ${b.operator} "${b.value}"`,
          labelStyle: { fontSize: 8, fill: "#92400e" },
        });
      }
    }
    if (stage.default_next_stage) {
      edges.push({
        id: `${name}->${stage.default_next_stage}-d`,
        source: name,
        target: stage.default_next_stage,
        style: { stroke: "#52525b", strokeWidth: 1.5 },
      });
    }
  }

  return { nodes, edges };
}

function PreviewNode({ data }: { data: { label: string; stage: WorkflowTemplate["stages"][string]; tier: string; isEntry: boolean } }) {
  const tier = data.tier as "junior" | "mid" | "senior";
  return (
    <div className={cn(
      "px-3 py-2 rounded-xl border-2 bg-zinc-900 min-w-[130px]",
      data.isEntry ? "border-violet-500/60" : "border-zinc-700",
      data.stage.is_consensus_stage && "border-amber-500/60"
    )}>
      <div className="flex items-center gap-1.5">
        <span className="text-sm">{ROLE_ICONS[data.stage.role]}</span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold text-zinc-200 truncate">{data.label}</p>
          <p className={cn("text-[9px] font-medium", TIER_COLORS[tier].split(" ")[1])}>
            {tier}
          </p>
        </div>
        {data.stage.is_consensus_stage && <Users size={10} className="text-amber-400 ml-auto" />}
      </div>
    </div>
  );
}

const NODE_TYPES = { previewNode: PreviewNode };

export function TemplatePreviewCanvas({ template }: { template: WorkflowTemplate }) {
  const { nodes, edges } = useMemo(() => buildPreviewGraph(template), [template]);

  return (
    <div className="h-64 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        panOnDrag={false}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#27272a" />
      </ReactFlow>
    </div>
  );
}
