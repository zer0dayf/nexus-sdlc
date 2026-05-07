"use client";

import Link from "next/link";
import { cn } from "@/app/lib/utils";
import type { WorkflowTemplate } from "@/app/types/workflow";
import { ArrowRight, GitBranch, Users, Lock } from "lucide-react";
import { Badge } from "@/app/components/ui/Badge";

const TAG_COLORS: Record<string, string> = {
  security: "danger",
  backend: "default",
  production: "success",
  mvp: "warning",
  indie: "warning",
  fast: "success",
  refactor: "default",
  legacy: "default",
};

const AUTHOR_ICONS: Record<string, string> = {
  nexus: "🔮",
  community: "👥",
};

interface TemplateCardProps {
  template: WorkflowTemplate;
  source: "built-in" | "hub";
  onUse?: (id: string) => void;
}

export function TemplateCard({ template, source, onUse }: TemplateCardProps) {
  const stageCount = Object.keys(template.stages).length;
  const hasConsensus = Object.values(template.stages).some((s) => s.is_consensus_stage);
  const hasApproval = Object.values(template.stages).some((s) => s.requires_approval);

  return (
    <div className="group rounded-2xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 hover:border-zinc-700 transition-all duration-200 overflow-hidden flex flex-col">
      {/* Header */}
      <div className="p-5 flex-1">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h3 className="font-bold text-zinc-100 text-sm leading-tight mb-1 group-hover:text-violet-300 transition-colors">
              {template.name}
            </h3>
            <div className="flex items-center gap-1.5 text-zinc-600 text-[10px]">
              <span>{AUTHOR_ICONS[template.author] ?? "👤"}</span>
              <span>{template.author}</span>
              <span>·</span>
              <span>v{template.version}</span>
            </div>
          </div>
          <span className={cn(
            "text-[10px] px-2 py-0.5 rounded-full border font-medium flex-shrink-0",
            source === "built-in"
              ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
              : "bg-zinc-800 text-zinc-400 border-zinc-700"
          )}>
            {source === "built-in" ? "built-in" : "hub"}
          </span>
        </div>

        <p className="text-xs text-zinc-500 leading-relaxed line-clamp-2 mb-4">
          {template.description}
        </p>

        {/* Stats row */}
        <div className="flex items-center gap-4 mb-4">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <GitBranch size={11} />
            <span>{stageCount} stages</span>
          </div>
          {hasConsensus && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-500">
              <Users size={11} />
              <span>Consensus</span>
            </div>
          )}
          {hasApproval && (
            <div className="flex items-center gap-1.5 text-[11px] text-blue-400">
              <Lock size={11} />
              <span>Approval gate</span>
            </div>
          )}
        </div>

        {/* Tags */}
        <div className="flex flex-wrap gap-1.5">
          {template.tags.map((tag) => (
            <Badge
              key={tag}
              variant={(TAG_COLORS[tag] as "danger" | "success" | "warning" | "default") ?? "default"}
            >
              {tag}
            </Badge>
          ))}
        </div>
      </div>

      {/* Stage pipeline preview */}
      <div className="px-5 pb-3">
        <div className="flex items-center gap-1 overflow-hidden">
          {Object.keys(template.stages)
            .slice(0, 5)
            .map((name, i, arr) => (
              <div key={name} className="flex items-center gap-1 min-w-0">
                <span className="text-[9px] text-zinc-600 bg-zinc-800 px-1.5 py-0.5 rounded truncate max-w-[80px]">
                  {name}
                </span>
                {i < arr.length - 1 && (
                  <span className="text-zinc-700 text-[9px]">→</span>
                )}
              </div>
            ))}
          {stageCount > 5 && (
            <span className="text-[9px] text-zinc-600">+{stageCount - 5}</span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 px-5 pb-5 pt-3 border-t border-zinc-800">
        <Link
          href={`/hub/${template.id}`}
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors border border-zinc-800 hover:border-zinc-700"
        >
          View Details
        </Link>
        <button
          onClick={() => onUse?.(template.id)}
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white transition-colors"
        >
          Use Template
          <ArrowRight size={11} />
        </button>
      </div>
    </div>
  );
}
