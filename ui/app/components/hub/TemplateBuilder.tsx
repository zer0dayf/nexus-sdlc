"use client";

import { useState, useCallback } from "react";
import { cn, ROLE_ICONS, ROLE_LABELS, TIER_COLORS } from "@/app/lib/utils";
import { Button } from "@/app/components/ui/Button";
import { Badge } from "@/app/components/ui/Badge";
import { Card, CardContent, CardHeader } from "@/app/components/ui/Card";
import { YamlEditor } from "./YamlEditor";
import type { RoleType, AgentTier, StageConfig, WorkflowTemplate } from "@/app/types/workflow";
import {
  Plus,
  Trash2,
  ArrowRight,
  ToggleLeft,
  ToggleRight,
  Code2,
  FormInput,
  ChevronDown,
  ChevronRight,
  Save,
  Upload,
} from "lucide-react";

const ROLES: RoleType[] = [
  "architect", "backend_dev", "frontend_dev", "qa_tester",
  "security_engineer", "devops", "code_reviewer", "tech_writer", "product_owner",
];

const TIERS: AgentTier[] = ["junior", "mid", "senior"];

const PERSPECTIVES = [
  "security_architect", "performance_engineer", "compliance_officer", "devops_engineer",
];

const EMPTY_STAGE = (): Partial<StageConfig> & { name: string } => ({
  name: "",
  description: "",
  role: "backend_dev" as RoleType,
  tier: "mid" as AgentTier,
  perspectives: [],
  requires_approval: false,
  is_consensus_stage: false,
  branches: [],
  default_next_stage: undefined,
  task_template: "{input}",
  output_field: "output",
});

function templateToYaml(t: TemplateFormState): string {
  const stages: Record<string, unknown> = {};
  for (const s of t.stages) {
    stages[s.name] = {
      name: s.name,
      description: s.description,
      role: s.role,
      ...(s.tier ? { tier: s.tier } : {}),
      perspectives: s.perspectives,
      requires_approval: s.requires_approval,
      is_consensus_stage: s.is_consensus_stage,
      branches: s.branches,
      ...(s.default_next_stage ? { default_next_stage: s.default_next_stage } : {}),
      task_template: s.task_template,
      output_field: s.output_field,
    };
  }
  const obj = {
    id: t.id,
    name: t.name,
    description: t.description,
    version: t.version,
    author: t.author,
    tags: t.tags,
    entry_stage: t.entry_stage,
    stages,
  };
  return yamlStringify(obj);
}

// Minimal YAML serializer (no external dep needed for this simple structure)
function yamlStringify(obj: unknown, indent = 0): string {
  const pad = " ".repeat(indent);
  if (obj === null || obj === undefined) return "null";
  if (typeof obj === "boolean") return obj ? "true" : "false";
  if (typeof obj === "number") return String(obj);
  if (typeof obj === "string") {
    if (obj.includes("\n") || obj.includes(":") || obj.includes("#"))
      return `|\n${obj.split("\n").map((l) => pad + "  " + l).join("\n")}`;
    return obj || '""';
  }
  if (Array.isArray(obj)) {
    if (obj.length === 0) return "[]";
    return obj.map((v) => `\n${pad}- ${yamlStringify(v, indent + 2)}`).join("");
  }
  if (typeof obj === "object") {
    const entries = Object.entries(obj as Record<string, unknown>).filter(
      ([, v]) => v !== undefined
    );
    if (entries.length === 0) return "{}";
    return entries
      .map(([k, v]) => {
        const isObj = v !== null && typeof v === "object" && !Array.isArray(v);
        const isArr = Array.isArray(v) && (v as unknown[]).length > 0;
        if (isObj || isArr) {
          return `\n${pad}${k}:${yamlStringify(v, indent + 2)}`;
        }
        return `\n${pad}${k}: ${yamlStringify(v, indent + 2)}`;
      })
      .join("");
  }
  return String(obj);
}

interface TemplateFormState {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  tags: string[];
  entry_stage: string;
  stages: (Partial<StageConfig> & { name: string })[];
}

interface TemplateBuilderProps {
  initial?: WorkflowTemplate;
  onPublish: (yaml: string) => Promise<void>;
  onCancel: () => void;
}

export function TemplateBuilder({ initial, onPublish, onCancel }: TemplateBuilderProps) {
  const [mode, setMode] = useState<"form" | "yaml">("form");
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [expandedStage, setExpandedStage] = useState<string | null>(null);

  const [form, setForm] = useState<TemplateFormState>(() => {
    if (initial) {
      return {
        id: initial.id,
        name: initial.name,
        description: initial.description,
        version: initial.version,
        author: initial.author,
        tags: initial.tags,
        entry_stage: initial.entry_stage,
        stages: Object.values(initial.stages),
      };
    }
    return {
      id: "",
      name: "",
      description: "",
      version: "1.0.0",
      author: "community",
      tags: [],
      entry_stage: "",
      stages: [{ ...EMPTY_STAGE(), name: "stage_1", output_field: "output_1" }],
    };
  });

  const [yamlValue, setYamlValue] = useState(() => templateToYaml(form));
  const [tagInput, setTagInput] = useState("");

  function syncYaml() {
    setYamlValue(templateToYaml(form));
  }

  function updateForm(patch: Partial<TemplateFormState>) {
    const next = { ...form, ...patch };
    setForm(next);
    setYamlValue(templateToYaml(next));
  }

  function updateStage(idx: number, patch: Partial<typeof form.stages[0]>) {
    const stages = form.stages.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    const next = { ...form, stages };
    setForm(next);
    setYamlValue(templateToYaml(next));
  }

  function addStage() {
    const n = form.stages.length + 1;
    const newStage = { ...EMPTY_STAGE(), name: `stage_${n}`, output_field: `output_${n}` };
    // Auto-wire previous stage's default_next_stage
    const stages = [...form.stages];
    if (stages.length > 0) {
      stages[stages.length - 1] = {
        ...stages[stages.length - 1],
        default_next_stage: newStage.name,
      };
    }
    stages.push(newStage);
    const next = {
      ...form,
      stages,
      entry_stage: form.entry_stage || newStage.name,
    };
    setForm(next);
    setYamlValue(templateToYaml(next));
    setExpandedStage(newStage.name);
  }

  function removeStage(idx: number) {
    const stages = form.stages.filter((_, i) => i !== idx);
    const next = {
      ...form,
      stages,
      entry_stage: stages[0]?.name ?? "",
    };
    setForm(next);
    setYamlValue(templateToYaml(next));
  }

  function addTag() {
    const tag = tagInput.trim().toLowerCase().replace(/\s+/g, "_");
    if (tag && !form.tags.includes(tag)) {
      updateForm({ tags: [...form.tags, tag] });
    }
    setTagInput("");
  }

  async function handlePublish() {
    setPublishing(true);
    setPublishError(null);
    try {
      const payload = mode === "yaml" ? yamlValue : templateToYaml(form);
      await onPublish(payload);
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : "Publish failed");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Mode switcher */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-zinc-800 flex-shrink-0">
        <h2 className="text-sm font-bold text-zinc-100">
          {initial ? "Edit Template" : "Create Template"}
        </h2>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-zinc-700 overflow-hidden">
            <button
              onClick={() => setMode("form")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors",
                mode === "form" ? "bg-violet-600 text-white" : "text-zinc-400 hover:text-zinc-200"
              )}
            >
              <FormInput size={12} /> Form
            </button>
            <button
              onClick={() => { setMode("yaml"); syncYaml(); }}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors",
                mode === "yaml" ? "bg-violet-600 text-white" : "text-zinc-400 hover:text-zinc-200"
              )}
            >
              <Code2 size={12} /> YAML
            </button>
          </div>
          <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handlePublish}
            disabled={publishing}
          >
            <Upload size={12} />
            {publishing ? "Publishing..." : "Publish to Hub"}
          </Button>
        </div>
      </div>

      {publishError && (
        <div className="mx-6 mt-3 rounded-lg bg-red-950/40 border border-red-500/30 px-3 py-2 text-xs text-red-400">
          {publishError}
        </div>
      )}

      <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-700">
        {mode === "yaml" ? (
          <div className="p-6">
            <p className="text-xs text-zinc-500 mb-3">
              Edit the YAML directly. The template will be validated on publish.
            </p>
            <YamlEditor value={yamlValue} onChange={setYamlValue} height="600px" />
          </div>
        ) : (
          <div className="p-6 space-y-6 max-w-3xl">
            {/* Metadata */}
            <Card>
              <CardHeader>
                <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wider">Template Metadata</h3>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
                      ID (slug)
                    </label>
                    <input
                      value={form.id}
                      onChange={(e) => updateForm({ id: e.target.value.toLowerCase().replace(/\s+/g, "_") })}
                      placeholder="my_template"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
                      Name
                    </label>
                    <input
                      value={form.name}
                      onChange={(e) => updateForm({ name: e.target.value })}
                      placeholder="My Awesome Template"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
                    Description
                  </label>
                  <textarea
                    value={form.description}
                    onChange={(e) => updateForm({ description: e.target.value })}
                    rows={2}
                    placeholder="What does this template do? When should someone use it?"
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
                      Author
                    </label>
                    <input
                      value={form.author}
                      onChange={(e) => updateForm({ author: e.target.value })}
                      placeholder="your-username"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
                      Entry Stage
                    </label>
                    <select
                      value={form.entry_stage}
                      onChange={(e) => updateForm({ entry_stage: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-violet-500"
                    >
                      <option value="">Select entry stage...</option>
                      {form.stages.filter((s) => s.name).map((s) => (
                        <option key={s.name} value={s.name}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Tags */}
                <div>
                  <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-2">
                    Tags
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {form.tags.map((tag) => (
                      <span key={tag} className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-300">
                        {tag}
                        <button onClick={() => updateForm({ tags: form.tags.filter((t) => t !== tag) })} className="text-zinc-500 hover:text-red-400">×</button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag())}
                      placeholder="Add tag (Enter to add)"
                      className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                    />
                    <Button variant="outline" size="sm" onClick={addTag}>Add</Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Stages */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                  Pipeline Stages ({form.stages.length})
                </h3>
                <Button variant="outline" size="sm" onClick={addStage}>
                  <Plus size={12} />
                  Add Stage
                </Button>
              </div>

              {form.stages.map((stage, idx) => (
                <StageEditor
                  key={idx}
                  stage={stage}
                  idx={idx}
                  allStages={form.stages}
                  expanded={expandedStage === stage.name}
                  onToggle={() => setExpandedStage(expandedStage === stage.name ? null : stage.name)}
                  onChange={(patch) => updateStage(idx, patch)}
                  onRemove={() => removeStage(idx)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StageEditor({
  stage, idx, allStages, expanded, onToggle, onChange, onRemove
}: {
  stage: ReturnType<typeof EMPTY_STAGE>;
  idx: number;
  allStages: ReturnType<typeof EMPTY_STAGE>[];
  expanded: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<typeof stage>) => void;
  onRemove: () => void;
}) {
  const tier = (stage.tier ?? "mid") as AgentTier;

  return (
    <Card className={cn("border transition-colors", expanded ? "border-zinc-600" : "border-zinc-800")}>
      {/* Stage header */}
      <button
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-zinc-800/30 transition-colors rounded-xl"
        onClick={onToggle}
      >
        <div className="flex items-center gap-3">
          {expanded ? <ChevronDown size={14} className="text-zinc-500" /> : <ChevronRight size={14} className="text-zinc-500" />}
          <span className="text-sm">{ROLE_ICONS[stage.role as RoleType]}</span>
          <div className="text-left">
            <p className="text-sm font-semibold text-zinc-200">{stage.name || <span className="text-zinc-600 italic">unnamed</span>}</p>
            <p className="text-xs text-zinc-500">{ROLE_LABELS[stage.role as RoleType]}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {(stage.perspectives?.length ?? 0) > 0 && (
            <Badge variant="warning">{stage.perspectives!.length} perspective{stage.perspectives!.length > 1 ? "s" : ""}</Badge>
          )}
          <Badge variant={tier === "senior" ? "senior" : tier === "mid" ? "mid" : "junior"}>
            {tier}
          </Badge>
          {stage.requires_approval && <Badge variant="warning">approval</Badge>}
          <button
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
            className="text-zinc-600 hover:text-red-400 transition-colors p-1"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </button>

      {expanded && (
        <CardContent className="pt-0 space-y-4 border-t border-zinc-800">
          <div className="grid grid-cols-2 gap-3 pt-4">
            <div>
              <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">Stage Name</label>
              <input
                value={stage.name}
                onChange={(e) => onChange({ name: e.target.value.replace(/\s+/g, "_") })}
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-violet-500 font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">Output Field</label>
              <input
                value={stage.output_field}
                onChange={(e) => onChange({ output_field: e.target.value.replace(/\s+/g, "_") })}
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-violet-500 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">Role</label>
              <select
                value={stage.role}
                onChange={(e) => onChange({ role: e.target.value as RoleType })}
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_ICONS[r]} {ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">Tier</label>
              <select
                value={stage.tier ?? "mid"}
                onChange={(e) => onChange({ tier: e.target.value as AgentTier })}
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                {TIERS.map((t) => (
                  <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Perspectives */}
          <div>
            <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-2">Perspectives</label>
            <div className="flex flex-wrap gap-2">
              {PERSPECTIVES.map((p) => {
                const active = stage.perspectives?.includes(p);
                return (
                  <button
                    key={p}
                    onClick={() => onChange({
                      perspectives: active
                        ? stage.perspectives!.filter((x) => x !== p)
                        : [...(stage.perspectives ?? []), p],
                    })}
                    className={cn(
                      "text-xs px-2.5 py-1 rounded-full border font-medium transition-colors",
                      active
                        ? "bg-violet-600/30 border-violet-500/60 text-violet-300"
                        : "bg-zinc-900 border-zinc-700 text-zinc-500 hover:border-zinc-600 hover:text-zinc-300"
                    )}
                  >
                    {p.split("_")[0]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default next stage */}
          <div>
            <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">Default Next Stage</label>
            <select
              value={stage.default_next_stage ?? ""}
              onChange={(e) => onChange({ default_next_stage: e.target.value || undefined })}
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-violet-500"
            >
              <option value="">(terminal — end of pipeline)</option>
              {allStages.filter((s) => s.name && s.name !== stage.name).map((s) => (
                <option key={s.name} value={s.name}>{s.name}</option>
              ))}
            </select>
          </div>

          {/* Task template */}
          <div>
            <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
              Task Template
              <span className="normal-case text-zinc-600 ml-1 font-normal">
                — use {"{input}"} or {"{field_name}"} from previous stages
              </span>
            </label>
            <textarea
              value={stage.task_template}
              onChange={(e) => onChange({ task_template: e.target.value })}
              rows={3}
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-300 font-mono placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 resize-none"
            />
          </div>

          {/* Toggles */}
          <div className="flex gap-4">
            <button
              onClick={() => onChange({ requires_approval: !stage.requires_approval })}
              className={cn("flex items-center gap-2 text-xs font-medium transition-colors",
                stage.requires_approval ? "text-amber-300" : "text-zinc-500 hover:text-zinc-300")}
            >
              {stage.requires_approval ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
              Requires Approval
            </button>
            <button
              onClick={() => onChange({ is_consensus_stage: !stage.is_consensus_stage })}
              className={cn("flex items-center gap-2 text-xs font-medium transition-colors",
                stage.is_consensus_stage ? "text-amber-300" : "text-zinc-500 hover:text-zinc-300")}
            >
              {stage.is_consensus_stage ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
              Consensus Stage
            </button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
