"use client";

import { useState, useEffect } from "react";
import { cn, ROLE_ICONS, ROLE_LABELS, STATUS_BG, STATUS_COLORS, TIER_COLORS, formatCost } from "@/app/lib/utils";
import { Card, CardContent, CardHeader } from "@/app/components/ui/Card";
import { Button } from "@/app/components/ui/Button";
import { Badge } from "@/app/components/ui/Badge";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import { useWorkflowStore } from "@/app/store/workflow";
import type { StageConfig } from "@/app/types/workflow";
import { X, Plus, ShieldCheck, FileText } from "lucide-react";

interface DirectivePanelProps {
  stageName: string | null;
  stageConfig: StageConfig | null;
  onClose: () => void;
}

export function DirectivePanel({ stageName, stageConfig, onClose }: DirectivePanelProps) {
  const { directives, addDirective, removeDirective, canvasNodes, directivePrefill, setDirectivePrefill } = useWorkflowStore();
  const [newContent, setNewContent] = useState("");
  const [sectorContext, setSectorContext] = useState("");

  // Auto-fill when a directive card was dropped onto this node
  useEffect(() => {
    if (directivePrefill && directivePrefill.stage === stageName) {
      setNewContent(directivePrefill.content);
      setSectorContext(directivePrefill.sectorContext);
      setDirectivePrefill(null); // consume once
    }
  }, [directivePrefill, stageName, setDirectivePrefill]);

  const liveNode = canvasNodes.find((n) => n.stageName === stageName);
  const existingDirective = directives.find((d) => d.stage === stageName);

  function handleSaveDirective() {
    if (!stageName || !newContent.trim()) return;
    addDirective({ stage: stageName, content: newContent.trim(), sector_context: sectorContext.trim() || undefined });
    setNewContent("");
    setSectorContext("");
  }

  if (!stageName || !stageConfig) {
    return (
      <div className="w-72 border-l border-zinc-800 bg-zinc-950 flex items-center justify-center">
        <div className="text-center space-y-2 px-6">
          <div className="text-4xl">👆</div>
          <p className="text-xs text-zinc-500">Click a node on the canvas to configure it</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-72 border-l border-zinc-800 bg-zinc-950 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="text-lg">{ROLE_ICONS[stageConfig.role]}</span>
          <div>
            <h3 className="text-sm font-bold text-zinc-100">{stageName}</h3>
            <p className="text-xs text-zinc-500">{ROLE_LABELS[stageConfig.role]}</p>
          </div>
        </div>
        <button onClick={onClose} className="text-zinc-600 hover:text-zinc-300 transition-colors">
          <X size={16} />
        </button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-4">
          {/* Live Status */}
          {liveNode && (
            <Card className={cn("border", STATUS_BG[liveNode.status])}>
              <CardContent className="p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className={cn("text-xs font-semibold", STATUS_COLORS[liveNode.status])}>
                    {liveNode.status === "running" ? "● RUNNING" : liveNode.status.toUpperCase()}
                  </span>
                  {liveNode.costUsd !== undefined && liveNode.costUsd > 0 && (
                    <span className="text-xs text-emerald-400 font-mono">{formatCost(liveNode.costUsd)}</span>
                  )}
                </div>
                {liveNode.outputPreview && (
                  <p className="text-[11px] text-zinc-400 line-clamp-4">{liveNode.outputPreview}</p>
                )}
              </CardContent>
            </Card>
          )}

          {/* Stage Info */}
          <div className="space-y-2">
            <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">Configuration</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <p className="text-[9px] text-zinc-600 uppercase">Tier</p>
                <p className={cn("text-xs font-medium mt-0.5", TIER_COLORS[stageConfig.tier ?? "mid"].split(" ")[1])}>
                  {(stageConfig.tier ?? "mid").toUpperCase()}
                </p>
              </div>
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <p className="text-[9px] text-zinc-600 uppercase">Output</p>
                <p className="text-xs text-zinc-400 font-mono mt-0.5 truncate">{stageConfig.output_field}</p>
              </div>
            </div>
          </div>

          {/* Perspectives */}
          {stageConfig.perspectives.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">Active Perspectives</p>
              <div className="flex flex-wrap gap-1.5">
                {stageConfig.perspectives.map((p) => (
                  <Badge key={p} variant="warning" className="gap-1">
                    <ShieldCheck size={9} />
                    {p.split("_")[0]}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Branches */}
          {stageConfig.branches.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">Branch Conditions</p>
              {stageConfig.branches.map((branch, i) => (
                <div key={i} className="rounded-lg bg-amber-950/30 border border-amber-500/20 p-2.5">
                  <p className="text-[10px] text-amber-400 font-mono">
                    IF {branch.field} {branch.operator} &quot;{String(branch.value)}&quot;
                  </p>
                  <p className="text-[10px] text-amber-300 mt-0.5">→ {branch.next_stage}</p>
                </div>
              ))}
            </div>
          )}

          {stageConfig.default_next_stage && (
            <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2.5">
              <p className="text-[10px] text-zinc-500">DEFAULT → <span className="text-zinc-300">{stageConfig.default_next_stage}</span></p>
            </div>
          )}

          {/* Existing Directive */}
          {existingDirective && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">Active Directive</p>
                <button
                  onClick={() => removeDirective(stageName)}
                  className="text-zinc-600 hover:text-red-400 transition-colors"
                >
                  <X size={12} />
                </button>
              </div>
              <div className="rounded-lg bg-violet-950/40 border border-violet-500/30 p-3">
                {existingDirective.sector_context && (
                  <p className="text-[9px] text-violet-400 mb-1 font-semibold">
                    [{existingDirective.sector_context.toUpperCase()}]
                  </p>
                )}
                <p className="text-[11px] text-violet-200 leading-relaxed">{existingDirective.content}</p>
              </div>
            </div>
          )}

          {/* Add Directive */}
          <div className="space-y-2">
            <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest flex items-center gap-1">
              <FileText size={10} />
              Add Directive
            </p>
            <p className="text-[10px] text-zinc-600 leading-relaxed">
              Leave a strategic note for the agent arriving at this stage.
            </p>
            <input
              type="text"
              placeholder="Sector context (e.g. defense, fintech)"
              value={sectorContext}
              onChange={(e) => setSectorContext(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
            />
            <textarea
              placeholder="e.g. Apply MIL-STD security standards for all tests."
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              rows={3}
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 resize-none"
            />
            <Button
              variant="primary"
              size="sm"
              className="w-full justify-center"
              onClick={handleSaveDirective}
              disabled={!newContent.trim()}
            >
              <Plus size={12} />
              Save Directive
            </Button>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
