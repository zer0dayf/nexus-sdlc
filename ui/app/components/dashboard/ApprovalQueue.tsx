"use client";

import { useEffect, useState } from "react";
import { api } from "@/app/lib/api";
import { useWorkflowStore } from "@/app/store/workflow";
import { Button } from "@/app/components/ui/Button";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import type { PendingApproval } from "@/app/types/workflow";
import { CheckCircle, XCircle, Bell } from "lucide-react";

export function ApprovalQueue() {
  const { activeWorkflowId } = useWorkflowStore();
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [comments, setComments] = useState<Record<string, string>>({});

  async function fetchApprovals() {
    try {
      const data = await api.listPendingApprovals(activeWorkflowId ?? undefined);
      setApprovals(data);
    } catch {
      // ignore when API is not running
    }
  }

  useEffect(() => {
    fetchApprovals();
    const interval = setInterval(fetchApprovals, 3000);
    return () => clearInterval(interval);
  }, [activeWorkflowId]);

  async function resolve(requestId: string, approved: boolean) {
    await api.resolveApproval(requestId, approved, comments[requestId] ?? "");
    setApprovals((prev) => prev.filter((a) => a.request_id !== requestId));
  }

  if (approvals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full space-y-2">
        <CheckCircle size={24} className="text-zinc-700" />
        <p className="text-xs text-zinc-600">No pending approvals</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="p-3 space-y-3">
        {approvals.map((approval) => (
          <div
            key={approval.request_id}
            className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 space-y-3"
          >
            <div className="flex items-start gap-2">
              <Bell size={14} className="text-amber-400 mt-0.5 flex-shrink-0 animate-pulse" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-amber-200">{approval.stage_name}</p>
                <p className="text-[10px] text-zinc-400">by {approval.agent_name}</p>
              </div>
            </div>

            <p className="text-[11px] text-zinc-300 leading-relaxed">{approval.summary}</p>

            <input
              type="text"
              placeholder="Optional review comment..."
              value={comments[approval.request_id] ?? ""}
              onChange={(e) =>
                setComments((prev) => ({ ...prev, [approval.request_id]: e.target.value }))
              }
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
            />

            <div className="flex gap-2">
              <Button
                variant="primary"
                size="sm"
                className="flex-1 justify-center !bg-emerald-700 !border-emerald-600 hover:!bg-emerald-600"
                onClick={() => resolve(approval.request_id, true)}
              >
                <CheckCircle size={12} />
                Approve
              </Button>
              <Button
                variant="danger"
                size="sm"
                className="flex-1 justify-center"
                onClick={() => resolve(approval.request_id, false)}
              >
                <XCircle size={12} />
                Reject
              </Button>
            </div>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
