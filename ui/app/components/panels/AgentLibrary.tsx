"use client";

import { cn, ROLE_ICONS, ROLE_LABELS, TIER_COLORS, TIER_DOT } from "@/app/lib/utils";
import type { AgentRole, AgentTier, RoleType } from "@/app/types/workflow";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import { useRoleOverridesStore } from "@/app/store/roleOverrides";
import { BookOpen, ChevronRight, Globe, Variable } from "lucide-react";

const TIERS: { tier: AgentTier; label: string; desc: string }[] = [
  { tier: "junior", label: "Junior", desc: "Fast · Narrow context · 1x cost" },
  { tier: "mid", label: "Mid-Level", desc: "Balanced reasoning · 5x cost" },
  { tier: "senior", label: "Senior", desc: "Strategic · Zero-shot · 25x cost" },
];

const PERSPECTIVES = [
  { type: "security_architect", name: "Security", icon: "🛡️", color: "text-red-400", bg: "bg-red-500/10 border-red-500/20" },
  { type: "performance_engineer", name: "Performance", icon: "⚡", color: "text-green-400", bg: "bg-green-500/10 border-green-500/20" },
  { type: "compliance_officer", name: "Compliance", icon: "📋", color: "text-blue-400", bg: "bg-blue-500/10 border-blue-500/20" },
  { type: "devops_engineer", name: "DevOps", icon: "🔧", color: "text-orange-400", bg: "bg-orange-500/10 border-orange-500/20" },
];

// ── Draggable Directive presets ─────────────────────────────────────────────
export const DIRECTIVE_PRESETS = [
  {
    type: "security",
    icon: "🔐",
    label: "Security Directive",
    sectorContext: "defense",
    defaultContent: "Apply MIL-STD and OWASP Top-10 security standards. Flag any injection, auth bypass, or data exposure risks.",
    color: "text-red-300",
    bg: "bg-red-950/30 border-red-500/25",
    accentColor: "#ef4444",
  },
  {
    type: "compliance",
    icon: "⚖️",
    label: "Compliance Directive",
    sectorContext: "fintech",
    defaultContent: "Ensure all outputs comply with SOC2, PCI-DSS, and GDPR. Flag any regulatory exposure.",
    color: "text-blue-300",
    bg: "bg-blue-950/30 border-blue-500/25",
    accentColor: "#3b82f6",
  },
  {
    type: "performance",
    icon: "⚡",
    label: "Performance Directive",
    sectorContext: "high-scale",
    defaultContent: "Optimize for sub-100ms latency and horizontal scalability. Prefer async non-blocking patterns.",
    color: "text-green-300",
    bg: "bg-green-950/30 border-green-500/25",
    accentColor: "#22c55e",
  },
  {
    type: "domain",
    icon: "🏥",
    label: "Domain Expert",
    sectorContext: "healthtech",
    defaultContent: "Apply HIPAA compliance, medical coding standards (ICD-10), and HL7 FHIR interoperability requirements.",
    color: "text-cyan-300",
    bg: "bg-cyan-950/30 border-cyan-500/25",
    accentColor: "#06b6d4",
  },
  {
    type: "cost",
    icon: "💰",
    label: "Cost Optimizer",
    sectorContext: "startup",
    defaultContent: "Minimize compute cost and API usage. Prefer lightweight solutions, caching, and efficient algorithms.",
    color: "text-amber-300",
    bg: "bg-amber-950/30 border-amber-500/25",
    accentColor: "#f59e0b",
  },
  {
    type: "custom",
    icon: "✏️",
    label: "Custom Directive",
    sectorContext: "",
    defaultContent: "",
    color: "text-violet-300",
    bg: "bg-violet-950/30 border-violet-500/25",
    accentColor: "#7c3aed",
  },
];

const TIER_SELECT_COLORS: Record<AgentTier, string> = {
  junior: "text-blue-300 border-blue-500/40 bg-blue-950/30",
  mid: "text-amber-300 border-amber-500/40 bg-amber-950/30",
  senior: "text-violet-300 border-violet-500/40 bg-violet-950/30",
};

interface AgentLibraryProps {
  roles: AgentRole[];
}

export function AgentLibrary({ roles }: AgentLibraryProps) {
  const { setTier, getTier } = useRoleOverridesStore();

  function handleRoleDragStart(e: React.DragEvent, role: AgentRole) {
    const activeTier = getTier(role.type as RoleType, role.default_tier as AgentTier);
    e.dataTransfer.setData(
      "application/nexus-role",
      JSON.stringify({
        role: role.type,
        tier: activeTier,
        defaultTier: role.default_tier,
        name: role.name,
      })
    );
    e.dataTransfer.effectAllowed = "move";
  }

  function handleDirectiveDragStart(e: React.DragEvent, preset: typeof DIRECTIVE_PRESETS[number]) {
    e.dataTransfer.setData(
      "application/nexus-directive",
      JSON.stringify({
        type: preset.type,
        label: preset.label,
        sectorContext: preset.sectorContext,
        defaultContent: preset.defaultContent,
      })
    );
    e.dataTransfer.effectAllowed = "copy";
  }

  return (
    <div className="w-56 flex flex-col border-r border-zinc-800 bg-zinc-950 flex-shrink-0">
      <div className="px-4 py-3 border-b border-zinc-800 flex-shrink-0">
        <h2 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Agent Library</h2>
        <p className="text-[9px] text-zinc-600 mt-0.5">Drag roles & directives onto the canvas</p>
      </div>

      <ScrollArea className="flex-1">
        {/* Inputs */}
        <div className="px-3 pt-3 pb-2">
          <div className="flex items-center gap-1.5 mb-2">
            <Variable size={10} className="text-teal-600" />
            <p className="text-[10px] uppercase text-teal-600 font-semibold tracking-widest">Inputs</p>
          </div>
          <div
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg mb-1.5 border border-teal-700/30 bg-teal-950/20 hover:bg-teal-950/40 hover:border-teal-500/40 transition-all cursor-grab active:cursor-grabbing group"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("application/nexus-input", "1");
              e.dataTransfer.effectAllowed = "copy";
            }}
          >
            <Variable size={14} className="text-teal-400 flex-shrink-0 group-hover:scale-110 transition-transform" />
            <div>
              <div className="text-xs font-medium text-teal-300">Context Variable</div>
              <div className="text-[9px] text-teal-700">Inject key=value into stages</div>
            </div>
          </div>
          <div
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg mb-1.5 border border-blue-700/30 bg-blue-950/20 hover:bg-blue-950/40 hover:border-blue-500/40 transition-all cursor-grab active:cursor-grabbing group"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("application/nexus-web", "1");
              e.dataTransfer.effectAllowed = "copy";
            }}
          >
            <Globe size={14} className="text-blue-400 flex-shrink-0 group-hover:scale-110 transition-transform" />
            <div>
              <div className="text-xs font-medium text-blue-300">Web Page</div>
              <div className="text-[9px] text-blue-800">Fetch URL → inject as context</div>
            </div>
          </div>
        </div>

        {/* Tiers */}
        <div className="px-3 pb-2">
          <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-2">Tiers</p>
          {TIERS.map(({ tier, label, desc }) => (
            <div
              key={tier}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-lg mb-1.5 border",
                TIER_COLORS[tier]
              )}
            >
              <div className={cn("w-2 h-2 rounded-full flex-shrink-0", TIER_DOT[tier])} />
              <div>
                <div className="text-xs font-semibold">{label}</div>
                <div className="text-[9px] opacity-70">{desc}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Roles */}
        <div className="px-3 pb-2">
          <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-2">Roles</p>
          {roles.map((role) => {
            const activeTier = getTier(role.type as RoleType, role.default_tier as AgentTier);
            return (
              <div
                key={role.type}
                className="flex flex-col gap-1.5 px-3 py-2.5 rounded-lg mb-1.5 border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-800/60 hover:border-violet-500/30 transition-all cursor-grab active:cursor-grabbing group"
                draggable
                onDragStart={(e) => handleRoleDragStart(e, role)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base flex-shrink-0 group-hover:scale-110 transition-transform">
                    {ROLE_ICONS[role.type as RoleType]}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-200 truncate">{role.name}</div>
                  </div>
                </div>
                <select
                  value={activeTier}
                  onChange={(e) => {
                    e.stopPropagation();
                    setTier(role.type as RoleType, e.target.value as AgentTier);
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    "w-full rounded-md border px-2 py-1 text-[10px] font-semibold cursor-pointer focus:outline-none transition-colors",
                    TIER_SELECT_COLORS[activeTier]
                  )}
                  style={{
                    backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")",
                    backgroundRepeat: "no-repeat",
                    backgroundPosition: "right 6px center",
                    appearance: "none",
                    paddingRight: "20px",
                  }}
                >
                  <option value="junior">Junior</option>
                  <option value="mid">Mid-Level</option>
                  <option value="senior">Senior</option>
                </select>
              </div>
            );
          })}
        </div>

        {/* Perspectives */}
        <div className="px-3 pb-2">
          <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest mb-2">Perspectives</p>
          {PERSPECTIVES.map((p) => (
            <div
              key={p.type}
              className={cn(
                "flex items-center gap-2 px-3 py-2 rounded-lg mb-1 border cursor-grab active:cursor-grabbing transition-all hover:opacity-80",
                p.bg
              )}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData("application/nexus-perspective", p.type);
                e.dataTransfer.effectAllowed = "copy";
              }}
            >
              <span className="text-sm">{p.icon}</span>
              <span className={cn("text-xs font-medium", p.color)}>{p.name}</span>
            </div>
          ))}
        </div>

        {/* Directive Presets — the key new section */}
        <div className="px-3 pb-6">
          <div className="flex items-center gap-1.5 mb-2">
            <BookOpen size={10} className="text-zinc-600" />
            <p className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest">
              Directives
            </p>
          </div>
          <p className="text-[10px] text-zinc-600 mb-2.5 leading-relaxed">
            Drop onto a node to inject a strategic instruction.
          </p>
          {DIRECTIVE_PRESETS.map((preset) => (
            <div
              key={preset.type}
              className={cn(
                "flex items-center justify-between px-3 py-2.5 rounded-lg mb-1.5 border cursor-grab active:cursor-grabbing transition-all group hover:scale-[1.01]",
                preset.bg
              )}
              draggable
              onDragStart={(e) => handleDirectiveDragStart(e, preset)}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm flex-shrink-0">{preset.icon}</span>
                <div className="min-w-0">
                  <div className={cn("text-xs font-semibold truncate", preset.color)}>
                    {preset.label}
                  </div>
                  {preset.sectorContext && (
                    <div className="text-[9px] text-zinc-600 truncate">{preset.sectorContext}</div>
                  )}
                </div>
              </div>
              <ChevronRight size={10} className="text-zinc-700 flex-shrink-0 group-hover:text-zinc-500 transition-colors" />
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
