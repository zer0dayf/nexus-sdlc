"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ReactFlowProvider } from "@xyflow/react";
import { TemplateCard } from "@/app/components/hub/TemplateCard";
import { TemplateBuilder } from "@/app/components/hub/TemplateBuilder";
import { Button } from "@/app/components/ui/Button";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import type { WorkflowTemplate } from "@/app/types/workflow";
import { Plus, Search, Filter, Store, X } from "lucide-react";
import { cn } from "@/app/lib/utils";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

const BUILT_IN_IDS = ["security_first_dev", "indie_hacker", "refactor_expert"];

type FilterTag = "all" | "security" | "mvp" | "refactor" | "fast" | "consensus" | "approval";

async function fetchFullTemplate(id: string): Promise<WorkflowTemplate | null> {
  try {
    const res = await fetch(`${BASE}/hub/${id}`);
    if (res.ok) return res.json();
  } catch {}
  return null;
}

async function fetchBuiltinTemplates(): Promise<WorkflowTemplate[]> {
  const results = await Promise.allSettled(
    BUILT_IN_IDS.map((id) => fetchFullTemplate(id))
  );
  return results
    .filter((r) => r.status === "fulfilled" && r.value)
    .map((r) => (r as PromiseFulfilledResult<WorkflowTemplate>).value);
}

async function fetchHubTemplates(): Promise<WorkflowTemplate[]> {
  try {
    const res = await fetch(`${BASE}/hub/`);
    if (!res.ok) return [];
    const summaries: { id: string }[] = await res.json();
    const hubOnly = summaries.filter((s) => !BUILT_IN_IDS.includes(s.id));
    const results = await Promise.allSettled(hubOnly.map((s) => fetchFullTemplate(s.id)));
    return results
      .filter((r) => r.status === "fulfilled" && r.value)
      .map((r) => (r as PromiseFulfilledResult<WorkflowTemplate>).value);
  } catch {
    return [];
  }
}

export default function HubPage() {
  const router = useRouter();
  const [builtins, setBuiltins] = useState<WorkflowTemplate[]>([]);
  const [hubTemplates, setHubTemplates] = useState<WorkflowTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterTag>("all");
  const [showBuilder, setShowBuilder] = useState(false);
  const [publishSuccess, setPublishSuccess] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchBuiltinTemplates(), fetchHubTemplates()]).then(([bi, hub]) => {
      setBuiltins(bi);
      setHubTemplates(hub);
      setLoading(false);
    });
  }, []);

  async function handlePublish(yamlStr: string) {
    const res = await fetch(`${BASE}/hub/publish/yaml`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ yaml_content: yamlStr }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail ?? "Publish failed");
    }
    const data = await res.json();
    setPublishSuccess(data.template_id);
    setShowBuilder(false);
    fetchHubTemplates().then(setHubTemplates);
  }

  function filterTemplates(templates: WorkflowTemplate[]) {
    return templates.filter((t) => {
      const matchSearch =
        !search ||
        t.name.toLowerCase().includes(search.toLowerCase()) ||
        t.description.toLowerCase().includes(search.toLowerCase()) ||
        t.tags.some((tag) => tag.toLowerCase().includes(search.toLowerCase()));

      const matchFilter =
        activeFilter === "all" ||
        (activeFilter === "consensus" && Object.values(t.stages).some((s) => s.is_consensus_stage)) ||
        (activeFilter === "approval" && Object.values(t.stages).some((s) => s.requires_approval)) ||
        t.tags.includes(activeFilter);

      return matchSearch && matchFilter;
    });
  }

  const filteredBuiltins = filterTemplates(builtins);
  const filteredHub = filterTemplates(hubTemplates);
  const totalCount = builtins.length + hubTemplates.length;

  const FILTERS: { id: FilterTag; label: string }[] = [
    { id: "all", label: "All" },
    { id: "security", label: "Security" },
    { id: "mvp", label: "MVP" },
    { id: "fast", label: "Fast" },
    { id: "refactor", label: "Refactor" },
    { id: "consensus", label: "Consensus" },
    { id: "approval", label: "Approval Gate" },
  ];

  if (showBuilder) {
    return (
      <div className="flex-1 overflow-hidden flex flex-col">
        <TemplateBuilder
          onPublish={handlePublish}
          onCancel={() => setShowBuilder(false)}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Hub header */}
      <div className="px-8 py-6 border-b border-zinc-800 flex-shrink-0">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Store size={20} className="text-violet-400" />
              <h1 className="text-xl font-bold text-zinc-100">Nexus Hub</h1>
            </div>
            <p className="text-sm text-zinc-500">
              Community workflow templates. Browse, use, and publish your own pipelines.
            </p>
          </div>
          <Button variant="primary" onClick={() => setShowBuilder(true)}>
            <Plus size={14} />
            Create Template
          </Button>
        </div>

        {publishSuccess && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-950/40 border border-emerald-500/30 px-4 py-2.5">
            <span className="text-emerald-400 text-sm font-medium">
              ✓ Template &quot;{publishSuccess}&quot; published to hub!
            </span>
            <button onClick={() => setPublishSuccess(null)} className="ml-auto text-zinc-500 hover:text-zinc-300">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Search + Filters */}
        <div className="mt-5 flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates..."
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg pl-9 pr-4 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Filter size={13} className="text-zinc-600" />
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setActiveFilter(f.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                  activeFilter === f.id
                    ? "bg-violet-600/30 text-violet-300 border border-violet-500/40"
                    : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 border border-transparent"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ScrollArea className="flex-1 px-8 py-6">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="text-zinc-600 text-sm animate-pulse">Loading templates...</div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Built-in templates */}
            {filteredBuiltins.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-4">
                  <h2 className="text-sm font-bold text-zinc-300">Built-in Templates</h2>
                  <span className="text-xs text-zinc-600 bg-zinc-800 px-2 py-0.5 rounded-full">
                    {filteredBuiltins.length}
                  </span>
                </div>
                <ReactFlowProvider>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredBuiltins.map((t) => (
                      <TemplateCard
                        key={t.id}
                        template={t}
                        source="built-in"
                        onUse={(id) => router.push(`/?template=${id}`)}
                      />
                    ))}
                  </div>
                </ReactFlowProvider>
              </section>
            )}

            {/* Community hub */}
            {filteredHub.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-4">
                  <h2 className="text-sm font-bold text-zinc-300">Community Templates</h2>
                  <span className="text-xs text-zinc-600 bg-zinc-800 px-2 py-0.5 rounded-full">
                    {filteredHub.length}
                  </span>
                </div>
                <ReactFlowProvider>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredHub.map((t) => (
                      <TemplateCard
                        key={t.id}
                        template={t}
                        source="hub"
                        onUse={(id) => router.push(`/?template=${id}`)}
                      />
                    ))}
                  </div>
                </ReactFlowProvider>
              </section>
            )}

            {filteredBuiltins.length === 0 && filteredHub.length === 0 && (
              <div className="flex flex-col items-center justify-center py-20 space-y-4">
                <div className="text-5xl">🔍</div>
                <p className="text-zinc-500 text-sm">No templates match your search.</p>
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="text-violet-400 text-xs hover:text-violet-300"
                  >
                    Clear search
                  </button>
                )}
              </div>
            )}

            {/* Empty hub CTA */}
            {hubTemplates.length === 0 && !loading && (
              <div className="rounded-2xl border border-dashed border-zinc-700 p-8 text-center space-y-3">
                <div className="text-4xl">📦</div>
                <h3 className="text-sm font-semibold text-zinc-400">No community templates yet</h3>
                <p className="text-xs text-zinc-600 max-w-xs mx-auto">
                  Be the first to publish! Create a template and share it with the community.
                </p>
                <Button variant="primary" size="sm" onClick={() => setShowBuilder(true)}>
                  <Plus size={12} />
                  Publish First Template
                </Button>
              </div>
            )}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
