import type {
  AgentRole,
  AuditEntry,
  CostSummary,
  PendingApproval,
  Perspective,
  TemplateSummary,
  TierConfig,
  WorkflowRun,
} from "@/app/types/workflow";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.statusText}`);
  return res.json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path} failed: ${res.statusText}`);
  return res.json();
}

export const api = {
  // Workflows
  listTemplates: () => get<TemplateSummary[]>("/workflows/templates"),
  runWorkflow: (body: {
    template_id: string;
    input: string;
    context?: Record<string, string>;
    workflow_id?: string;
    directives?: { stage: string; content: string; sector_context?: string }[];
  }) => post<WorkflowRun>("/workflows/run", body),

  streamWorkflow: (body: {
    template_id: string;
    input: string;
    workflow_id: string;
    directives?: { stage: string; content: string; sector_context?: string }[];
  }): EventSource => {
    // We post then switch to SSE — use a trick: encode as query param for GET SSE
    // In production, use a proper SSE POST approach. Here we use fetch streaming.
    return new EventSource(
      `${BASE}/workflows/stream?_body=${encodeURIComponent(JSON.stringify(body))}`
    );
  },

  getWorkflowCost: (id: string) => get<CostSummary>(`/workflows/${id}/cost`),

  // Agents
  listRoles: () => get<AgentRole[]>("/agents/roles"),
  listTiers: () => get<TierConfig[]>("/agents/tiers"),
  listPerspectives: () => get<Perspective[]>("/agents/perspectives"),

  // Approvals
  listPendingApprovals: (workflowId?: string) =>
    get<PendingApproval[]>(`/approvals/pending${workflowId ? `?workflow_id=${workflowId}` : ""}`),
  resolveApproval: (requestId: string, approved: boolean, comment = "") =>
    post(`/approvals/${requestId}/resolve`, { approved, comment }),

  // Audit
  getAuditLog: (workflowId: string) => get<AuditEntry[]>(`/audit/${workflowId}`),
  blameBug: (
    workflowId: string,
    body: { artifact: string; description: string; severity: string; bug_id?: string }
  ) => post(`/audit/${workflowId}/blame`, body),

  // Hub
  listHubTemplates: () => get<TemplateSummary[]>("/hub/"),
};

// Stream workflow stages via fetch (SSE POST workaround)
export async function streamWorkflow(
  body: {
    template_id: string;
    input: string;
    workflow_id: string;
    context?: Record<string, string>;
    directives?: { stage: string; content: string; sector_context?: string }[];
    provider_config?: Record<string, unknown>;
  },
  onStage: (data: {
    stage?: string;
    status?: string;
    next_stage?: string | null;
    output_preview?: string;
    cost_usd?: number;
    error?: string;
    artifact_url?: string;
  }) => void,
  onDone: () => void,
  onError: (err: Error) => void
): Promise<void> {
  try {
    const res = await fetch(`${BASE}/workflows/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) throw new Error(`Stream failed: ${res.statusText}`);
    if (!res.body) throw new Error("No response body");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const json = line.slice(6).trim();
          if (!json) continue;
          try {
            const data = JSON.parse(json);
            if (data.status === "completed" && !data.stage) {
              onDone();
            } else {
              onStage(data);
            }
          } catch {
            // ignore malformed lines
          }
        }
      }
    }
    onDone();
  } catch (err) {
    onError(err instanceof Error ? err : new Error(String(err)));
  }
}
