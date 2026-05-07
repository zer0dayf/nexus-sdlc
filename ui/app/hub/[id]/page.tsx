"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ReactFlowProvider } from "@xyflow/react";
import Link from "next/link";
import { TemplatePreviewCanvas } from "@/app/components/hub/TemplatePreviewCanvas";
import { Badge } from "@/app/components/ui/Badge";
import { Button } from "@/app/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/app/components/ui/Card";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import type { WorkflowTemplate } from "@/app/types/workflow";
import { cn, ROLE_ICONS, ROLE_LABELS, TIER_COLORS } from "@/app/lib/utils";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Lock,
  Play,
  ShieldCheck,
  Users,
} from "lucide-react";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export default function TemplateDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [template, setTemplate] = useState<WorkflowTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedStage, setExpandedStage] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${BASE}/hub/${id}`)
      .then((r) => r.json())
      .then((data) => {
        setTemplate(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-zinc-500 text-sm animate-pulse">Loading template...</p>
      </div>
    );
  }

  if (!template) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center space-y-4">
        <p className="text-zinc-400 text-sm">Template not found.</p>
        <Link href="/hub" className="text-violet-400 text-sm hover:text-violet-300">
          ← Back to Hub
        </Link>
      </div>
    );
  }

  const stageCount = Object.keys(template.stages).length;
  const hasConsensus = Object.values(template.stages).some((s) => s.is_consensus_stage);
  const hasApproval = Object.values(template.stages).some((s) => s.requires_approval);
  const uniqueRoles = [...new Set(Object.values(template.stages).map((s) => s.role))];
  const uniqueTiers = [...new Set(Object.values(template.stages).map((s) => s.tier ?? "mid"))];

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-8 py-5 border-b border-zinc-800 flex-shrink-0">
        <div className="flex items-center gap-3 mb-4">
          <Link
            href="/hub"
            className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            <ArrowLeft size={13} />
            Hub
          </Link>
          <span className="text-zinc-700">/</span>
          <span className="text-xs text-zinc-400 font-mono">{template.id}</span>
        </div>

        <div className="flex items-start justify-between gap-6">
          <div>
            <h1 className="text-2xl font-bold text-zinc-100 mb-2">{template.name}</h1>
            <p className="text-sm text-zinc-500 max-w-2xl leading-relaxed">{template.description}</p>

            <div className="flex items-center gap-3 mt-3 flex-wrap">
              <span className="text-xs text-zinc-600">by <span className="text-zinc-400">{template.author}</span></span>
              <span className="text-xs text-zinc-600">v{template.version}</span>
              {template.tags.map((tag) => (
                <Badge key={tag} variant="default">{tag}</Badge>
              ))}
            </div>
          </div>

          <Button
            variant="primary"
            onClick={() => router.push(`/?template=${template.id}`)}
          >
            Use Template
            <ArrowRight size={14} />
          </Button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Main content */}
        <ScrollArea className="flex-1 px-8 py-6">
          <div className="space-y-8 max-w-4xl">
            {/* Stats */}
            <div className="grid grid-cols-4 gap-4">
              {[
                { label: "Stages", value: stageCount, icon: <GitBranch size={16} /> },
                { label: "Roles", value: uniqueRoles.length, icon: "👥" },
                { label: "Consensus", value: hasConsensus ? "Yes" : "No", icon: <Users size={16} /> },
                { label: "Approval Gate", value: hasApproval ? "Yes" : "No", icon: <Lock size={16} /> },
              ].map((stat) => (
                <Card key={stat.label}>
                  <CardContent className="p-4 flex items-center gap-3">
                    <span className="text-zinc-500">{stat.icon}</span>
                    <div>
                      <p className="text-lg font-bold text-zinc-100">{stat.value}</p>
                      <p className="text-xs text-zinc-600">{stat.label}</p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Pipeline canvas preview */}
            <div>
              <h2 className="text-sm font-bold text-zinc-300 uppercase tracking-wider mb-3">Pipeline Visualization</h2>
              <ReactFlowProvider>
                <TemplatePreviewCanvas template={template} />
              </ReactFlowProvider>
            </div>

            {/* Stage breakdown */}
            <div>
              <h2 className="text-sm font-bold text-zinc-300 uppercase tracking-wider mb-3">
                Stage Details ({stageCount})
              </h2>
              <div className="space-y-2">
                {Object.entries(template.stages).map(([name, stage], idx) => {
                  const isExpanded = expandedStage === name;
                  const tier = (stage.tier ?? "mid") as "junior" | "mid" | "senior";
                  const isEntry = name === template.entry_stage;

                  return (
                    <div
                      key={name}
                      className={cn(
                        "rounded-xl border overflow-hidden transition-colors",
                        isExpanded ? "border-zinc-600 bg-zinc-900" : "border-zinc-800 bg-zinc-900/40"
                      )}
                    >
                      <button
                        className="w-full flex items-center justify-between px-4 py-3 hover:bg-zinc-800/30 transition-colors"
                        onClick={() => setExpandedStage(isExpanded ? null : name)}
                      >
                        <div className="flex items-center gap-3">
                          {isExpanded ? <ChevronDown size={14} className="text-zinc-500" /> : <ChevronRight size={14} className="text-zinc-500" />}
                          <div className="flex items-center gap-2">
                            <span className="text-zinc-600 text-xs font-mono w-5 text-right">{idx + 1}</span>
                            <span className="text-base">{ROLE_ICONS[stage.role]}</span>
                          </div>
                          <div className="text-left">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-zinc-200">{name}</span>
                              {isEntry && <Badge variant="senior">entry</Badge>}
                              {stage.is_consensus_stage && <Badge variant="warning">consensus</Badge>}
                              {stage.requires_approval && <Badge variant="default">approval</Badge>}
                            </div>
                            <p className="text-xs text-zinc-500">{ROLE_LABELS[stage.role]}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {stage.perspectives.map((p) => (
                            <span key={p} className="flex items-center gap-1 text-[10px] text-red-400 bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/20">
                              <ShieldCheck size={9} />
                              {p.split("_")[0]}
                            </span>
                          ))}
                          <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", TIER_COLORS[tier])}>
                            {tier}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-4 space-y-4 border-t border-zinc-800">
                          {stage.description && (
                            <p className="text-sm text-zinc-400 pt-3">{stage.description}</p>
                          )}

                          {/* Branches */}
                          {stage.branches.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">Branch Conditions</p>
                              {stage.branches.map((b, bi) => (
                                <div key={bi} className="rounded-lg bg-amber-950/20 border border-amber-500/20 px-3 py-2">
                                  <p className="text-xs font-mono text-amber-400">
                                    IF {b.field} {b.operator} &quot;{String(b.value)}&quot; → {b.next_stage}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          {stage.default_next_stage && (
                            <div className="flex items-center gap-2 text-xs text-zinc-500">
                              <span>Default →</span>
                              <span className="text-zinc-300 font-mono">{stage.default_next_stage}</span>
                            </div>
                          )}

                          {/* Task template */}
                          <div className="space-y-1">
                            <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">Task Template</p>
                            <pre className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-zinc-400 overflow-auto font-mono leading-relaxed whitespace-pre-wrap">
                              {stage.task_template}
                            </pre>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-zinc-600">
                            <span>Output field:</span>
                            <code className="text-zinc-400 font-mono">{stage.output_field}</code>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </ScrollArea>

        {/* Right sidebar: Quick start */}
        <div className="w-72 border-l border-zinc-800 flex-shrink-0">
          <ScrollArea className="h-full">
            <div className="p-5 space-y-5">
              <div>
                <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wider mb-3">Quick Start</h3>
                <Button
                  variant="primary"
                  className="w-full justify-center"
                  onClick={() => router.push(`/?template=${template.id}`)}
                >
                  <Play size={13} />
                  Open in Canvas
                </Button>
              </div>

              {/* Tiers used */}
              <div>
                <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-2">Tiers Used</p>
                <div className="flex flex-wrap gap-1.5">
                  {uniqueTiers.map((tier) => (
                    <Badge key={tier} variant={tier as "junior" | "mid" | "senior"}>{tier}</Badge>
                  ))}
                </div>
              </div>

              {/* Roles used */}
              <div>
                <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-2">Roles</p>
                <div className="space-y-1.5">
                  {uniqueRoles.map((role) => (
                    <div key={role} className="flex items-center gap-2 text-xs text-zinc-400">
                      <span>{ROLE_ICONS[role]}</span>
                      <span>{ROLE_LABELS[role]}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* CLI usage */}
              <div>
                <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-2">CLI Usage</p>
                <pre className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-[10px] text-zinc-400 font-mono overflow-auto leading-relaxed">
{`nexus run ${template.id} \\
  --input "Your task here"`}
                </pre>
              </div>
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
