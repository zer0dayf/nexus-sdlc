"use client";

import { create } from "zustand";
import type {
  CanvasStageNode,
  DirectiveEntry,
  StageResult,
  StageStatus,
  WorkflowRun,
} from "@/app/types/workflow";

interface WorkflowStore {
  // Active workflow execution
  activeWorkflowId: string | null;
  activeTemplateId: string | null;
  stageResults: StageResult[];
  executionStatus: "idle" | "running" | "completed" | "failed";
  finalOutput: string;
  totalCostUsd: number;

  // Canvas nodes (derived from template + live status)
  canvasNodes: CanvasStageNode[];

  // Input context nodes (variable key → value)
  inputNodeData: Record<string, { key: string; value: string }>;

  // Directives
  directives: DirectiveEntry[];

  // Directive prefill (set when a directive card is dropped on a node)
  directivePrefill: { stage: string; content: string; sectorContext: string } | null;

  // Selected node for right panel
  selectedStageId: string | null;

  // Actions
  startWorkflow: (workflowId: string, templateId: string) => void;
  pushStageResult: (result: StageResult) => void;
  completeWorkflow: (run?: WorkflowRun) => void;
  failWorkflow: () => void;
  resetWorkflow: () => void;

  setCanvasNodes: (nodes: CanvasStageNode[]) => void;
  updateNodeStatus: (stageName: string, status: StageStatus, preview?: string, cost?: number) => void;

  addDirective: (d: DirectiveEntry) => void;
  removeDirective: (stage: string) => void;

  setDirectivePrefill: (prefill: { stage: string; content: string; sectorContext: string } | null) => void;

  setSelectedStage: (id: string | null) => void;

  // Input node actions
  setInputValue: (nodeId: string, key: string, value: string) => void;
  removeInputNode: (nodeId: string) => void;
  getInputContext: () => Record<string, string>;
}

export const useWorkflowStore = create<WorkflowStore>((set, get) => ({
  activeWorkflowId: null,
  activeTemplateId: null,
  stageResults: [],
  executionStatus: "idle",
  finalOutput: "",
  totalCostUsd: 0,
  canvasNodes: [],
  inputNodeData: {},
  directives: [],
  directivePrefill: null,
  selectedStageId: null,

  startWorkflow: (workflowId, templateId) =>
    set({
      activeWorkflowId: workflowId,
      activeTemplateId: templateId,
      stageResults: [],
      executionStatus: "running",
      finalOutput: "",
      totalCostUsd: 0,
    }),

  pushStageResult: (result) =>
    set((s) => ({
      stageResults: [...s.stageResults, result],
      totalCostUsd: s.totalCostUsd + (result.cost_usd ?? 0),
    })),

  completeWorkflow: (run) =>
    set((s) => ({
      executionStatus: "completed",
      finalOutput: run?.final_output ?? s.finalOutput,
      totalCostUsd: run?.total_cost_usd ?? s.totalCostUsd,
    })),

  failWorkflow: () => set({ executionStatus: "failed" }),

  resetWorkflow: () =>
    set({
      activeWorkflowId: null,
      activeTemplateId: null,
      stageResults: [],
      executionStatus: "idle",
      finalOutput: "",
      totalCostUsd: 0,
    }),

  setCanvasNodes: (nodes) => set({ canvasNodes: nodes }),

  updateNodeStatus: (stageName, status, preview, cost) =>
    set((s) => ({
      canvasNodes: s.canvasNodes.map((n) =>
        n.stageName === stageName
          ? { ...n, status, outputPreview: preview ?? n.outputPreview, costUsd: cost ?? n.costUsd }
          : n
      ),
    })),

  addDirective: (d) =>
    set((s) => ({
      directives: [
        ...s.directives.filter((x) => x.stage !== d.stage),
        d,
      ],
    })),

  removeDirective: (stage) =>
    set((s) => ({
      directives: s.directives.filter((x) => x.stage !== stage),
    })),

  setDirectivePrefill: (prefill) => set({ directivePrefill: prefill }),

  setSelectedStage: (id) => set({ selectedStageId: id }),

  setInputValue: (nodeId, key, value) =>
    set((s) => ({
      inputNodeData: { ...s.inputNodeData, [nodeId]: { key, value } },
    })),

  removeInputNode: (nodeId) =>
    set((s) => {
      const next = { ...s.inputNodeData };
      delete next[nodeId];
      return { inputNodeData: next };
    }),

  getInputContext: () => {
    const { inputNodeData } = get();
    return Object.fromEntries(
      Object.values(inputNodeData)
        .filter((n) => n.key.trim())
        .map((n) => [n.key.trim(), n.value])
    );
  },
}));
