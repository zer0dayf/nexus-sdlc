export type AgentTier = "junior" | "mid" | "senior";

export type RoleType =
  | "product_owner"
  | "architect"
  | "backend_dev"
  | "frontend_dev"
  | "qa_tester"
  | "security_engineer"
  | "devops"
  | "tech_writer"
  | "code_reviewer"
  | "data_engineer";

export type PerspectiveType =
  | "security_architect"
  | "performance_engineer"
  | "accessibility_expert"
  | "compliance_officer"
  | "cost_optimizer"
  | "ux_designer"
  | "devops_engineer"
  | "data_engineer"
  | "domain_expert";

export type StageStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "waiting_approval"
  | "skipped";

export interface TierConfig {
  tier: AgentTier;
  default_models: string[];
  cost_multiplier: number;
  token_budget: number;
  description: string;
  use_cases: string[];
}

export interface AgentRole {
  type: RoleType;
  name: string;
  default_tier: AgentTier;
  responsibilities: string[];
}

export interface Perspective {
  type: PerspectiveType;
  name: string;
  evaluation_criteria: string[];
}

export interface BranchCondition {
  field: string;
  operator: string;
  value?: unknown;
  next_stage: string;
}

export interface StageConfig {
  name: string;
  description: string;
  role: RoleType;
  tier?: AgentTier;
  perspectives: string[];
  requires_approval: boolean;
  branches: BranchCondition[];
  default_next_stage?: string;
  is_consensus_stage: boolean;
  task_template: string;
  output_field: string;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  tags: string[];
  entry_stage: string;
  stages: Record<string, StageConfig>;
}

export interface TemplateSummary {
  id: string;
  name: string;
  description: string;
  tags: string;
}

export interface StageResult {
  stage: string;
  status: StageStatus;
  next_stage: string | null;
  output_preview: string;
  cost_usd: number;
  artifact_url?: string;
}

export interface WorkflowRun {
  workflow_id: string;
  template_id: string;
  status: string;
  total_cost_usd: number;
  stage_count: number;
  final_output: string;
}

export interface CostSummary {
  workflow_id: string;
  total_cost_usd: number;
  total_tokens: number;
  by_tier: Record<string, number>;
  by_agent: Record<string, number>;
}

export interface AuditEntry {
  entry_id: string;
  stage_name: string;
  agent_name: string;
  decision_type: string;
  decision: string;
  reasoning: string;
  timestamp: string;
}

export interface PendingApproval {
  request_id: string;
  workflow_id: string;
  stage_name: string;
  agent_name: string;
  summary: string;
  created_at: string;
}

// UI-only types for canvas
export interface CanvasStageNode extends Record<string, unknown> {
  id: string;
  stageName: string;
  role: RoleType;
  tier: AgentTier;
  perspectives: PerspectiveType[];
  status: StageStatus;
  isEntry: boolean;
  isConsensus: boolean;
  requiresApproval: boolean;
  outputPreview?: string;
  costUsd?: number;
}

export interface DirectiveEntry {
  stage: string;
  content: string;
  sector_context?: string;
}

export interface CanvasInputNode extends Record<string, unknown> {
  id: string;
  variableKey: string;
  value: string;
}
