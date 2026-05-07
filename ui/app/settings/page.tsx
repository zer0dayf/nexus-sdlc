"use client";

import { useState } from "react";
import { useSettingsStore, type NexusSettings } from "@/app/store/settings";
import { ScrollArea } from "@/app/components/ui/ScrollArea";
import { Button } from "@/app/components/ui/Button";
import { Badge } from "@/app/components/ui/Badge";
import {
  Settings,
  Eye,
  EyeOff,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  ChevronDown,
  Cpu,
  Bot,
  Zap,
  Globe,
  Server,
} from "lucide-react";
import { cn } from "@/app/lib/utils";

type ProviderKey = keyof NexusSettings["providers"];
type TierKey = keyof NexusSettings["tiers"];

const PROVIDER_META: Record<
  ProviderKey,
  { label: string; icon: React.ReactNode; color: string; placeholder: string; urlPlaceholder: string }
> = {
  openai: {
    label: "OpenAI",
    icon: <Bot size={16} />,
    color: "text-emerald-400",
    placeholder: "sk-...",
    urlPlaceholder: "https://api.openai.com/v1",
  },
  anthropic: {
    label: "Anthropic",
    icon: <Cpu size={16} />,
    color: "text-orange-400",
    placeholder: "sk-ant-...",
    urlPlaceholder: "https://api.anthropic.com",
  },
  google: {
    label: "Google AI",
    icon: <Zap size={16} />,
    color: "text-blue-400",
    placeholder: "AIza...",
    urlPlaceholder: "https://generativelanguage.googleapis.com",
  },
  deepseek: {
    label: "DeepSeek",
    icon: <span className="text-sm">🐋</span>,
    color: "text-cyan-400",
    placeholder: "sk-...",
    urlPlaceholder: "https://api.deepseek.com/v1",
  },
  ollama: {
    label: "Ollama (Local)",
    icon: <Server size={16} />,
    color: "text-violet-400",
    placeholder: "(no key needed)",
    urlPlaceholder: "http://localhost:11434",
  },
  custom: {
    label: "Custom / OpenAI-Compatible",
    icon: <Globe size={16} />,
    color: "text-pink-400",
    placeholder: "your-api-key",
    urlPlaceholder: "https://your-endpoint/v1",
  },
};

const TIER_META: Record<TierKey, { label: string; color: string; dot: string; desc: string }> = {
  junior: {
    label: "Junior",
    color: "text-blue-300",
    dot: "bg-blue-400",
    desc: "Fast, narrow context, instruction-following tasks",
  },
  mid: {
    label: "Mid-Level",
    color: "text-amber-300",
    dot: "bg-amber-400",
    desc: "Balanced reasoning, medium-scale context",
  },
  senior: {
    label: "Senior",
    color: "text-violet-300",
    dot: "bg-violet-400",
    desc: "Strategic thinking, complex architecture, zero-shot success",
  },
};

function KeyInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 pr-10 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 font-mono transition-colors"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
      >
        {visible ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
    </div>
  );
}

function ProviderCard({ providerKey }: { providerKey: ProviderKey }) {
  const { settings, updateProvider } = useSettingsStore();
  const provider = settings.providers[providerKey];
  const meta = PROVIDER_META[providerKey];
  const isCustom = providerKey === "custom";

  const isConfigured =
    provider.enabled &&
    (providerKey === "ollama" || provider.api_key.length > 0) &&
    (!isCustom || provider.base_url.length > 0);

  return (
    <div
      className={cn(
        "rounded-xl border p-4 space-y-3 transition-all",
        provider.enabled
          ? "border-zinc-600 bg-zinc-900/60"
          : "border-zinc-800 bg-zinc-950/40 opacity-70"
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className={cn("flex-shrink-0", meta.color)}>{meta.icon}</span>
          {isCustom ? (
            <input
              value={(provider as typeof provider & { name: string }).name ?? "Custom"}
              onChange={(e) => updateProvider(providerKey, { name: e.target.value })}
              className="bg-transparent text-sm font-semibold text-zinc-200 focus:outline-none border-b border-transparent focus:border-zinc-600 placeholder:text-zinc-600"
              placeholder="Provider name"
            />
          ) : (
            <span className="text-sm font-semibold text-zinc-200">{meta.label}</span>
          )}
          {isConfigured && (
            <CheckCircle size={12} className="text-emerald-400" />
          )}
          {provider.enabled && !isConfigured && (
            <AlertCircle size={12} className="text-amber-400" />
          )}
        </div>

        {/* Toggle */}
        <button
          onClick={() => updateProvider(providerKey, { enabled: !provider.enabled })}
          className={cn(
            "relative w-10 h-5 rounded-full transition-colors flex-shrink-0",
            provider.enabled ? "bg-violet-600" : "bg-zinc-700"
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform",
              provider.enabled ? "translate-x-5" : "translate-x-0"
            )}
          />
        </button>
      </div>

      {/* Fields */}
      <div className="space-y-2.5">
        {/* API Key (optional for ollama) */}
        {providerKey !== "ollama" && (
          <div>
            <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
              API Key
            </label>
            <KeyInput
              value={provider.api_key}
              onChange={(v) => updateProvider(providerKey, { api_key: v })}
              placeholder={meta.placeholder}
            />
          </div>
        )}

        {/* Base URL / Endpoint */}
        <div>
          <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
            {isCustom ? "Endpoint URL" : "Base URL"}
            {!isCustom && (
              <span className="normal-case font-normal text-zinc-700 ml-1">(opsiyonel)</span>
            )}
          </label>
          <input
            type="url"
            value={provider.base_url}
            onChange={(e) => updateProvider(providerKey, { base_url: e.target.value })}
            placeholder={meta.urlPlaceholder}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 font-mono transition-colors"
          />
        </div>
      </div>

      {/* Status chip */}
      {provider.enabled && (
        <div className="flex items-center gap-1.5">
          {isConfigured ? (
            <Badge variant="success">✓ Configured</Badge>
          ) : (
            <Badge variant="warning">⚠ Incomplete</Badge>
          )}
        </div>
      )}
    </div>
  );
}

function TierCard({ tierKey }: { tierKey: TierKey }) {
  const { settings, updateTier } = useSettingsStore();
  const tier = settings.tiers[tierKey];
  const meta = TIER_META[tierKey];
  const [keyVisible, setKeyVisible] = useState(false);

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <span className={cn("w-2 h-2 rounded-full flex-shrink-0", meta.dot)} />
        <div>
          <p className={cn("text-sm font-semibold", meta.color)}>{meta.label}</p>
          <p className="text-[10px] text-zinc-600">{meta.desc}</p>
        </div>
      </div>

      {/* Model name */}
      <div>
        <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
          Model
        </label>
        <input
          type="text"
          value={tier.model}
          onChange={(e) => updateTier(tierKey, { model: e.target.value })}
          placeholder="gpt-4o · claude-opus-4 · deepseek/deepseek-chat · ollama/llama3"
          className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 font-mono transition-colors"
        />
      </div>

      {/* Per-tier API Key override */}
      <div>
        <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
          API Key <span className="normal-case font-normal text-zinc-700">(bu tier için override — boş bırakılabilir)</span>
        </label>
        <div className="relative">
          <input
            type={keyVisible ? "text" : "password"}
            value={tier.api_key}
            onChange={(e) => updateTier(tierKey, { api_key: e.target.value })}
            placeholder="sk-... (opsiyonel)"
            spellCheck={false}
            className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 pr-10 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 font-mono transition-colors"
          />
          <button
            type="button"
            onClick={() => setKeyVisible((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            {keyVisible ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        </div>
      </div>

      {/* Per-tier Endpoint override */}
      <div>
        <label className="text-[10px] uppercase text-zinc-600 font-semibold tracking-widest block mb-1">
          Endpoint <span className="normal-case font-normal text-zinc-700">(bu tier için override — boş bırakılabilir)</span>
        </label>
        <input
          type="url"
          value={tier.base_url}
          onChange={(e) => updateTier(tierKey, { base_url: e.target.value })}
          placeholder="https://your-endpoint/v1"
          className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 font-mono transition-colors"
        />
      </div>

      {/* Active config preview */}
      {tier.model && (
        <div className="rounded-lg bg-zinc-950/60 border border-zinc-800 px-3 py-2">
          <p className="text-[10px] text-zinc-600 font-mono">
            model: <span className={cn("font-semibold", meta.color)}>{tier.model}</span>
            {tier.base_url && (
              <> · <span className="text-zinc-500 truncate">{tier.base_url}</span></>
            )}
            {tier.api_key && <> · key: <span className="text-zinc-500">••••••••</span></>}
          </p>
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const { reset } = useSettingsStore();
  const [confirmReset, setConfirmReset] = useState(false);

  function handleReset() {
    if (confirmReset) {
      reset();
      setConfirmReset(false);
    } else {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 3000);
    }
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-zinc-950">
      {/* Page header */}
      <div className="px-8 py-6 border-b border-zinc-800 flex-shrink-0">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Settings size={20} className="text-violet-400" />
              <h1 className="text-xl font-bold text-zinc-100">Settings</h1>
            </div>
            <p className="text-sm text-zinc-500">
              Model provider API keys ve tier konfigürasyonları. Veriler tarayıcıda saklanır, sunucuya gönderilmez.
            </p>
          </div>
          <button
            onClick={handleReset}
            className={cn(
              "flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-all",
              confirmReset
                ? "border-red-500/60 text-red-400 bg-red-950/30 hover:bg-red-950/60"
                : "border-zinc-700 text-zinc-500 hover:text-zinc-300 hover:border-zinc-600"
            )}
          >
            <RotateCcw size={12} />
            {confirmReset ? "Emin misin? (tekrar tıkla)" : "Reset to Defaults"}
          </button>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="px-8 py-6 space-y-8 max-w-4xl">

          {/* === TIER MODEL CONFIGS === */}
          <section>
            <div className="mb-4">
              <h2 className="text-sm font-bold text-zinc-200 flex items-center gap-2">
                <ChevronDown size={14} className="text-violet-400" />
                Tier Model Konfigürasyonu
              </h2>
              <p className="text-xs text-zinc-600 mt-1">
                Her tier için model adı, API key ve endpoint belirt. OpenAI-compatible providerlar desteklenir.
                Tier-level key/endpoint boşsa aşağıdaki provider satırları kullanılır.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(["junior", "mid", "senior"] as TierKey[]).map((t) => (
                <TierCard key={t} tierKey={t} />
              ))}
            </div>
          </section>

          <div className="border-t border-zinc-800/60" />

          {/* === PROVIDER CONFIGS === */}
          <section>
            <div className="mb-4">
              <h2 className="text-sm font-bold text-zinc-200 flex items-center gap-2">
                <Globe size={14} className="text-violet-400" />
                Provider API Keys
              </h2>
              <p className="text-xs text-zinc-600 mt-1">
                Global provider credentials — tier konfigürasyonunda key belirtilmemişse burası devreye girer.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(["openai", "anthropic", "google", "deepseek", "ollama", "custom"] as ProviderKey[]).map((pk) => (
                <ProviderCard key={pk} providerKey={pk} />
              ))}
            </div>
          </section>

          {/* Info box */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 px-5 py-4 flex gap-3">
            <span className="text-zinc-500 flex-shrink-0 mt-0.5">ℹ️</span>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-zinc-400">Nasıl çalışır?</p>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Pipeline çalıştırıldığında her stage kendi tier&apos;ına göre model seçer.
                Tier-level endpoint &amp; key varsa önce onu kullanır, yoksa provider-level credentials&apos;ı kullanır.
              </p>
              <p className="text-xs text-zinc-600 leading-relaxed mt-1">
                <strong className="text-zinc-400">DeepSeek için:</strong> Model = <code className="text-cyan-400 font-mono">deepseek/deepseek-chat</code>,
                Endpoint = <code className="text-cyan-400 font-mono">https://api.deepseek.com/v1</code>
              </p>
              <p className="text-xs text-zinc-600 leading-relaxed">
                LiteLLM formatı desteklenir: <code className="text-violet-400 font-mono">openai/gpt-4o</code>,
                {" "}<code className="text-violet-400 font-mono">anthropic/claude-opus-4</code>,
                {" "}<code className="text-violet-400 font-mono">ollama/llama3</code>,
                {" "}<code className="text-cyan-400 font-mono">deepseek/deepseek-chat</code> vb.
              </p>
            </div>
          </div>

        </div>
      </ScrollArea>
    </div>
  );
}
