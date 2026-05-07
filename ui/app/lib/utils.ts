import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { AgentTier, RoleType, StageStatus } from "@/app/types/workflow";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const TIER_COLORS: Record<AgentTier, string> = {
  junior: "bg-blue-500/20 text-blue-300 border-blue-500/40",
  mid: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  senior: "bg-purple-500/20 text-purple-300 border-purple-500/40",
};

export const TIER_DOT: Record<AgentTier, string> = {
  junior: "bg-blue-400",
  mid: "bg-amber-400",
  senior: "bg-purple-400",
};

export const STATUS_COLORS: Record<StageStatus, string> = {
  pending: "text-zinc-400",
  running: "text-blue-400 animate-pulse",
  completed: "text-emerald-400",
  failed: "text-red-400",
  waiting_approval: "text-amber-400 animate-pulse",
  skipped: "text-zinc-500",
};

export const STATUS_BG: Record<StageStatus, string> = {
  pending: "border-zinc-700 bg-zinc-900",
  running: "border-blue-500 bg-blue-950/40 shadow-blue-500/20 shadow-lg",
  completed: "border-emerald-500/60 bg-emerald-950/20",
  failed: "border-red-500/60 bg-red-950/20",
  waiting_approval: "border-amber-500/60 bg-amber-950/20",
  skipped: "border-zinc-800 bg-zinc-900/50",
};

export const ROLE_ICONS: Record<RoleType, string> = {
  product_owner: "🎯",
  architect: "🏛️",
  backend_dev: "⚙️",
  frontend_dev: "🎨",
  qa_tester: "🔍",
  security_engineer: "🛡️",
  devops: "🚀",
  tech_writer: "📝",
  code_reviewer: "👁️",
  data_engineer: "🗄️",
};

export const ROLE_LABELS: Record<RoleType, string> = {
  product_owner: "Product Owner",
  architect: "Architect",
  backend_dev: "Backend Dev",
  frontend_dev: "Frontend Dev",
  qa_tester: "QA Tester",
  security_engineer: "Security Eng",
  devops: "DevOps",
  tech_writer: "Tech Writer",
  code_reviewer: "Code Reviewer",
  data_engineer: "Data Eng",
};

export function formatCost(usd: number): string {
  if (usd === 0) return "$0.00";
  if (usd < 0.0001) return `$${usd.toExponential(2)}`;
  if (usd < 0.01) return `$${usd.toFixed(5)}`;
  return `$${usd.toFixed(4)}`;
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}
