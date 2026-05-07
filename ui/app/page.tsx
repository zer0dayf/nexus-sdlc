"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { ReactFlowProvider } from "@xyflow/react";

import { WorkflowCanvas } from "@/app/components/canvas/WorkflowCanvas";
import { AgentLibrary } from "@/app/components/panels/AgentLibrary";
import { DirectivePanel } from "@/app/components/panels/DirectivePanel";
import { ExecutionPanel } from "@/app/components/dashboard/ExecutionPanel";
import { AuditViewer } from "@/app/components/dashboard/AuditViewer";
import { ApprovalQueue } from "@/app/components/dashboard/ApprovalQueue";
import { Badge } from "@/app/components/ui/Badge";
import { api } from "@/app/lib/api";
import { useWorkflowStore } from "@/app/store/workflow";
import type { AgentRole, StageConfig, TemplateSummary, WorkflowTemplate } from "@/app/types/workflow";
import {
  DollarSign,
  GitBranch,
  ShieldAlert,
  Activity,
  History,
  GripHorizontal,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { HistoryPanel } from "@/app/components/dashboard/HistoryPanel";
import { cn } from "@/app/lib/utils";

type RightTab = "directives" | "audit" | "approvals" | "history";

// ── Floatable Panel ─────────────────────────────────────────────────────────
function FloatingExecutionPanel({
  templates,
  onTemplateSelect,
}: {
  templates: TemplateSummary[];
  onTemplateSelect: (id: string) => void;
}) {
  const [pos, setPos] = useState({ x: 16, y: -1 }); // -1 = use bottom anchor
  const [minimized, setMinimized] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const panelRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const onHeaderMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("button,select,textarea,input")) return;
      e.preventDefault();
      const rect = panelRef.current!.getBoundingClientRect();
      dragOffset.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      setDragging(true);
    },
    []
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const container = containerRef.current?.parentElement;
      if (!container) return;
      const cr = container.getBoundingClientRect();
      const pw = panelRef.current?.offsetWidth ?? 400;
      const ph = panelRef.current?.offsetHeight ?? 320;
      const x = Math.max(8, Math.min(e.clientX - cr.left - dragOffset.current.x, cr.width - pw - 8));
      const y = Math.max(8, Math.min(e.clientY - cr.top - dragOffset.current.y, cr.height - ph - 8));
      setPos({ x, y: y });
    };
    const onUp = () => setDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragging]);

  // Calculate actual style
  const style: React.CSSProperties =
    pos.y === -1
      ? // initial anchor: bottom-left
        { position: "absolute", bottom: 16, left: pos.x, zIndex: 40, width: 380 }
      : { position: "absolute", top: pos.y, left: pos.x, zIndex: 40, width: 380 };

  return (
    <div ref={containerRef} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <div
        ref={panelRef}
        style={{ ...style, pointerEvents: "all" }}
        className={cn(
          "rounded-2xl border border-zinc-700 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/60 overflow-hidden transition-[height] duration-150",
          dragging && "shadow-violet-500/20 border-violet-500/40"
        )}
      >
        {/* Drag handle header */}
        <div
          onMouseDown={onHeaderMouseDown}
          className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-800 bg-zinc-900/60 cursor-grab active:cursor-grabbing select-none"
        >
          <div className="flex items-center gap-2 text-xs text-zinc-400 font-semibold">
            <GripHorizontal size={13} className="text-zinc-600" />
            <span>Execution Panel</span>
          </div>
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setMinimized((v) => !v)}
            className="text-zinc-500 hover:text-zinc-300 transition-colors p-0.5"
          >
            {minimized ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {/* Content */}
        {!minimized && (
          <div className="h-[62vh] flex flex-col overflow-hidden">
            <ExecutionPanel templates={templates} onTemplateSelect={onTemplateSelect} />
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Dashboard ───────────────────────────────────────────────────────────
export default function NexusDashboard() {
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [roles, setRoles] = useState<AgentRole[]>([]);
  const [activeTemplate, setActiveTemplate] = useState<WorkflowTemplate | null>(null);
  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<RightTab>("directives");
  const [approvalCount, setApprovalCount] = useState(0);

  const { executionStatus, totalCostUsd, stageResults } = useWorkflowStore();

  useEffect(() => {
    api.listTemplates().then(setTemplates).catch(() => {});
    api.listRoles().then(setRoles).catch(() => {});
  }, []);

  useEffect(() => {
    const poll = async () => {
      try {
        const data = await api.listPendingApprovals();
        setApprovalCount(data.length);
      } catch {}
    };
    poll();
    const interval = setInterval(poll, 5000);
    return () => clearInterval(interval);
  }, []);

  const { setCanvasNodes, updateNodeStatus } = useWorkflowStore();

  async function handleTemplateSelect(templateId: string) {
    try {
      const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";
      const res = await fetch(`${BASE}/workflows/templates/${templateId}`);
      if (res.ok) {
        const data = await res.json() as WorkflowTemplate;
        setActiveTemplate(data);
        const nodes = Object.entries(data.stages).map(([name, stage]) => ({
          id: name,
          stageName: name,
          role: (stage as StageConfig).role,
          tier: (stage as StageConfig).tier ?? "mid",
          perspectives: (stage as StageConfig).perspectives as never[],
          status: "pending" as const,
          isEntry: name === data.entry_stage,
          isConsensus: (stage as StageConfig).is_consensus_stage ?? false,
          requiresApproval: (stage as StageConfig).requires_approval ?? false,
        }));
        setCanvasNodes(nodes);
      }
    } catch {}
  }

  const selectedStageConfig = selectedStage && activeTemplate
    ? activeTemplate.stages[selectedStage] ?? null
    : null;

  const statusColor =
    executionStatus === "completed" ? "success"
    : executionStatus === "failed" ? "danger"
    : "default";

  return (
    <div className="flex-1 flex flex-col bg-zinc-950 overflow-hidden">
      {/* Status bar */}
      {(executionStatus !== "idle" || totalCostUsd > 0) && (
        <div className="flex items-center justify-end gap-4 px-6 py-1.5 border-b border-zinc-800/50 bg-zinc-950/50 flex-shrink-0">
          {executionStatus !== "idle" && (
            <Badge variant={statusColor as "success" | "danger" | "default"}>
              {executionStatus === "running" ? "⟳ " : ""}
              {executionStatus.toUpperCase()}
            </Badge>
          )}
          {totalCostUsd > 0 && (
            <div className="flex items-center gap-1.5 text-xs">
              <DollarSign size={12} className="text-emerald-500" />
              <span className="text-emerald-400 font-mono font-semibold">
                ${totalCostUsd.toFixed(4)}
              </span>
            </div>
          )}
          {stageResults.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <Activity size={12} />
              <span>{stageResults.length} stages</span>
            </div>
          )}
        </div>
      )}

      {/* Main layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Agent Library */}
        <AgentLibrary roles={roles} />

        {/* Center: Canvas (relative container for floating panel) */}
        <div className="relative flex-1 overflow-hidden h-full">
          <ReactFlowProvider>
            <WorkflowCanvas
              template={activeTemplate}
              onNodeSelect={(id) => {
                setSelectedStage(id);
                if (id) setRightTab("directives");
              }}
            />
          </ReactFlowProvider>

          {/* Floating Execution Panel */}
          <FloatingExecutionPanel
            templates={templates}
            onTemplateSelect={handleTemplateSelect}
          />
        </div>

        {/* Right: Tabs panel */}
        <div className="w-80 border-l border-zinc-800 flex flex-col bg-zinc-950 flex-shrink-0">
          {/* Tab bar */}
          <div className="flex border-b border-zinc-800 flex-shrink-0">
            {(
              [
                { id: "directives" as RightTab, icon: <GitBranch size={13} />, label: "Directives", badge: 0 },
                { id: "audit" as RightTab, icon: <Activity size={13} />, label: "Audit", badge: 0 },
                {
                  id: "approvals" as RightTab,
                  icon: <ShieldAlert size={13} />,
                  label: "Approvals",
                  badge: approvalCount,
                },
                { id: "history" as RightTab, icon: <History size={13} />, label: "History", badge: 0 },
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setRightTab(tab.id)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors border-b-2 ${
                  rightTab === tab.id
                    ? "border-violet-500 text-violet-300"
                    : "border-transparent text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.badge ? (
                  <span className="bg-amber-500 text-amber-950 text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-hidden">
            {rightTab === "directives" && (
              <DirectivePanel
                stageName={selectedStage}
                stageConfig={selectedStageConfig}
                onClose={() => setSelectedStage(null)}
              />
            )}
            {rightTab === "audit" && <AuditViewer />}
            {rightTab === "approvals" && <ApprovalQueue />}
            {rightTab === "history" && (
              <HistoryPanel
                onRerun={(run) => {
                  handleTemplateSelect(run.template_id);
                  setRightTab("directives");
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
