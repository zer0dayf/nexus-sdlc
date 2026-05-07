"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  MarkerType,
  Panel,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { StageNode } from "./nodes/StageNode";
import { ConsensusNode } from "./nodes/ConsensusNode";
import { InputNode } from "./nodes/InputNode";
import { WebContextNode } from "./nodes/WebContextNode";
import { useWorkflowStore } from "@/app/store/workflow";
import { useRoleOverridesStore } from "@/app/store/roleOverrides";
import type { CanvasInputNode, CanvasStageNode, WorkflowTemplate, RoleType, AgentTier } from "@/app/types/workflow";
import { ROLE_LABELS, ROLE_ICONS } from "@/app/lib/utils";
import { GitBranch, Trash2 } from "lucide-react";

const NODE_TYPES = {
  stage: StageNode,
  consensus: ConsensusNode,
  input: InputNode,
  web: WebContextNode,
};

const DEFAULT_EDGE_OPTIONS = {
  style: { stroke: "#52525b", strokeWidth: 1.5 },
  markerEnd: { type: MarkerType.ArrowClosed, color: "#52525b", width: 14, height: 14 },
};

function templateToGraph(template: WorkflowTemplate, liveNodes: CanvasStageNode[]) {
  const liveMap = new Map(liveNodes.map((n) => [n.stageName, n]));
  const stageNames = Object.keys(template.stages);

  const positions: Record<string, { x: number; y: number }> = {};
  const visited = new Set<string>();
  const queue: string[] = [template.entry_stage];
  const colMap: Record<string, number> = {};
  const rowMap: Record<string, number> = {};

  while (queue.length > 0) {
    const name = queue.shift()!;
    if (visited.has(name)) continue;
    visited.add(name);
    const colIdx = colMap[name] ?? 0;
    const rowIdx = rowMap[name] ?? 0;
    positions[name] = { x: colIdx * 300, y: rowIdx * 220 };

    const stage = template.stages[name];
    if (!stage) continue;
    const nexts: string[] = [];
    for (const branch of stage.branches ?? []) {
      if (branch.next_stage) nexts.push(branch.next_stage);
    }
    if (stage.default_next_stage) nexts.push(stage.default_next_stage);
    nexts.forEach((next, i) => {
      if (!colMap[next]) colMap[next] = colIdx + 1;
      if (!rowMap[next]) rowMap[next] = rowIdx + i * 1.5;
      queue.push(next);
    });
  }

  let extraRow = Object.keys(positions).length;
  for (const name of stageNames) {
    if (!positions[name]) {
      positions[name] = { x: 0, y: extraRow * 220 };
      extraRow++;
    }
  }

  const nodes: Node[] = stageNames.map((name) => {
    const stage = template.stages[name];
    const live = liveMap.get(name);
    const nodeData: CanvasStageNode = live ?? {
      id: name,
      stageName: name,
      role: stage.role,
      tier: stage.tier ?? "mid",
      perspectives: stage.perspectives as CanvasStageNode["perspectives"],
      status: "pending",
      isEntry: name === template.entry_stage,
      isConsensus: stage.is_consensus_stage ?? false,
      requiresApproval: stage.requires_approval ?? false,
    };
    return {
      id: name,
      type: stage.is_consensus_stage ? "consensus" : "stage",
      position: positions[name] ?? { x: 0, y: 0 },
      data: nodeData,
      draggable: true,
    };
  });

  const edges: Edge[] = [];
  for (const name of stageNames) {
    const stage = template.stages[name];
    const branchTargets = new Set<string>();
    (stage.branches ?? []).forEach((branch, i) => {
      if (branch.next_stage) {
        branchTargets.add(branch.next_stage);
        edges.push({
          id: `${name}->${branch.next_stage}-branch-${i}`,
          source: name,
          target: branch.next_stage,
          label: `if ${branch.field} ${branch.operator} "${branch.value}"`,
          style: { stroke: "#f59e0b", strokeWidth: 1.5 },
          labelStyle: { fontSize: 9, fill: "#a16207" },
          markerEnd: { type: MarkerType.ArrowClosed, color: "#f59e0b", width: 12, height: 12 },
        });
      }
    });
    if (stage.default_next_stage && !branchTargets.has(stage.default_next_stage)) {
      edges.push({
        id: `${name}->${stage.default_next_stage}-default`,
        source: name,
        target: stage.default_next_stage,
        ...DEFAULT_EDGE_OPTIONS,
      });
    }
  }

  return { nodes, edges };
}

let _nodeCounter = 1;
function makeNodeId() {
  return `node_${Date.now()}_${_nodeCounter++}`;
}

interface WorkflowCanvasProps {
  template: WorkflowTemplate | null;
  onNodeSelect: (stageName: string | null) => void;
}

function CanvasInner({ template, onNodeSelect }: WorkflowCanvasProps) {
  const { canvasNodes, executionStatus, directives, setCanvasNodes, setDirectivePrefill, removeInputNode } = useWorkflowStore();
  const { getTier } = useRoleOverridesStore();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const { screenToFlowPosition } = useReactFlow();
  const didInit = useRef(false);

  // Load template → graph
  useEffect(() => {
    if (!template) return;
    const { nodes: n, edges: e } = templateToGraph(template, canvasNodes);
    setNodes(n);
    setEdges(e);
    didInit.current = true;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template]);

  // Update live status on existing nodes (don't reset positions)
  useEffect(() => {
    if (!didInit.current || canvasNodes.length === 0) return;
    setNodes((prev) =>
      prev.map((n) => {
        const live = canvasNodes.find((c) => c.stageName === n.id);
        if (!live) return n;
        return { ...n, data: live };
      })
    );
  }, [canvasNodes, setNodes]);

  // Animate edges when running
  useEffect(() => {
    if (executionStatus !== "running") return;
    setEdges((prev) =>
      prev.map((e) => {
        const running = canvasNodes.find(
          (n) => n.status === "running" && (e.source === n.stageName || e.target === n.stageName)
        );
        return { ...e, animated: !!running };
      })
    );
  }, [canvasNodes, executionStatus, setEdges]);

  const onConnect = useCallback(
    (params: Connection) =>
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            ...DEFAULT_EDGE_OPTIONS,
          },
          eds
        )
      ),
    [setEdges]
  );

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      onNodeSelect(node.id);
    },
    [onNodeSelect]
  );

  const onNodeDoubleClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      onNodeSelect(node.id);
    },
    [onNodeSelect]
  );

  // ── DRAG & DROP from AgentLibrary ──────────────────────────────
  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const types = e.dataTransfer.types;
    // copy-effect types: directive, input variable, web context
    if (
      types.includes("application/nexus-directive") ||
      types.includes("application/nexus-input") ||
      types.includes("application/nexus-web")
    ) {
      e.dataTransfer.dropEffect = "copy";
    } else {
      e.dataTransfer.dropEffect = "move";
    }
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();

      // ── Directive drop onto an existing node ────────────────
      const rawDirective = e.dataTransfer.getData("application/nexus-directive");
      if (rawDirective) {
        // Find which node the user dropped on by checking element ancestry
        const target = e.target as HTMLElement;
        const nodeEl = target.closest(".react-flow__node");
        if (nodeEl) {
          const nodeId = nodeEl.getAttribute("data-id");
          if (nodeId) {
            let directiveData: { type: string; label: string; sectorContext: string; defaultContent: string };
            try {
              directiveData = JSON.parse(rawDirective);
            } catch {
              return;
            }
            // Set prefill in store → DirectivePanel will pick it up
            setDirectivePrefill({
              stage: nodeId,
              content: directiveData.defaultContent,
              sectorContext: directiveData.sectorContext,
            });
            onNodeSelect(nodeId);
          }
        }
        return;
      }

      // ── Input node drop ──────────────────────────────────────
      const rawInput = e.dataTransfer.getData("application/nexus-input");
      if (rawInput) {
        const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        const id = makeNodeId();
        const inputData: CanvasInputNode = { id, variableKey: "", value: "" };
        const newNode: Node = { id, type: "input", position, data: inputData, draggable: true };
        setNodes((nds) => [...nds, newNode]);
        return;
      }

      // ── Web context node drop ────────────────────────────────
      const rawWeb = e.dataTransfer.getData("application/nexus-web");
      if (rawWeb) {
        const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        const id = makeNodeId();
        const webData = { id, url: "", variableKey: "web_content", pageTitle: "", status: "idle", errorMsg: "" };
        const newNode: Node = { id, type: "web", position, data: webData, draggable: true };
        setNodes((nds) => [...nds, newNode]);
        return;
      }

      // ── Role drop → create new node ─────────────────────────
      const raw = e.dataTransfer.getData("application/nexus-role");
      if (!raw) return;

      let roleData: { role: RoleType; tier: AgentTier; defaultTier: AgentTier };
      try {
        roleData = JSON.parse(raw);
      } catch {
        return;
      }

      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const id = makeNodeId();
      const effectiveTier = getTier(roleData.role, roleData.defaultTier);

      const nodeData: CanvasStageNode = {
        id,
        stageName: id,
        role: roleData.role,
        tier: effectiveTier,
        perspectives: [],
        status: "pending",
        isEntry: nodes.length === 0,
        isConsensus: false,
        requiresApproval: false,
      };

      const newNode: Node = {
        id,
        type: "stage",
        position,
        data: nodeData,
        draggable: true,
      };

      setNodes((nds) => [...nds, newNode]);

      // Also update canvas store
      const updated = [...canvasNodes, nodeData];
      setCanvasNodes(updated);
    },
    [screenToFlowPosition, nodes, setNodes, canvasNodes, setCanvasNodes, getTier]
  );

  // ── DELETE selected node/edge with Backspace/Delete ──────────
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Backspace" || e.key === "Delete") {
        setNodes((nds) => {
          const toDelete = nds.filter((n) => n.selected);
          toDelete.forEach((n) => {
            if (n.type === "input" || n.type === "web") removeInputNode(n.id);
          });
          return nds.filter((n) => !n.selected);
        });
        setEdges((eds) => eds.filter((ed) => !ed.selected));
      }
    },
    [setNodes, setEdges, removeInputNode]
  );

  const clearCanvas = useCallback(() => {
    nodes.filter((n) => n.type === "input" || n.type === "web").forEach((n) => removeInputNode(n.id));
    setNodes([]);
    setEdges([]);
    setCanvasNodes([]);
    didInit.current = false;
  }, [nodes, setNodes, setEdges, setCanvasNodes, removeInputNode]);

  return (
    <div
      className="flex-1 h-full w-full bg-zinc-950"
      onDragOver={onDragOver}
      onDrop={onDrop}
      onKeyDown={onKeyDown}
      tabIndex={0}
      style={{ outline: "none" }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        nodeTypes={NODE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.15 }}
        defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
        connectionLineStyle={{ stroke: "#7c3aed", strokeWidth: 2 }}
        connectionLineType={"smoothstep" as never}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#27272a" />
        <Controls className="!bg-zinc-900 !border-zinc-700 !rounded-xl [&>button]:!bg-zinc-900 [&>button]:!border-zinc-700 [&>button]:!text-zinc-400" />
        <MiniMap
          nodeColor={(node) => {
            const d = node.data as CanvasStageNode;
            if (d.status === "completed") return "#10b981";
            if (d.status === "running") return "#3b82f6";
            if (d.status === "failed") return "#ef4444";
            return "#3f3f46";
          }}
          className="!bg-zinc-900/80 !border-zinc-700 !rounded-xl"
          maskColor="rgba(0,0,0,0.5)"
        />

        {/* Canvas toolbar */}
        <Panel position="top-right">
          <div className="flex items-center gap-2">
            {directives.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-950/60 border border-violet-500/30 text-xs text-violet-300">
                <GitBranch size={11} />
                {directives.length} directive{directives.length > 1 ? "s" : ""} set
              </div>
            )}
            {nodes.length > 0 && (
              <button
                onClick={clearCanvas}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-400 hover:text-red-400 hover:border-red-500/40 transition-colors"
              >
                <Trash2 size={11} />
                Clear
              </button>
            )}
          </div>
        </Panel>

        {/* Empty state overlay (shown only when no nodes) */}
        {nodes.length === 0 && (
          <Panel position="top-center">
            <div className="mt-20 flex flex-col items-center gap-3 text-center pointer-events-none select-none">
              <p className="text-zinc-600 text-sm font-medium">Drag roles from the panel to build your pipeline</p>
              <p className="text-zinc-700 text-xs">
                Or select a template from the Execution panel below
              </p>
            </div>
          </Panel>
        )}
      </ReactFlow>
    </div>
  );
}

export function WorkflowCanvas(props: WorkflowCanvasProps) {
  return <CanvasInner {...props} />;
}
