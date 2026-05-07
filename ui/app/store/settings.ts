"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ProviderConfig {
  api_key: string;
  base_url: string;
  enabled: boolean;
}

export interface ModelConfig {
  model: string;
  api_key: string;
  base_url: string;
}

export interface NexusSettings {
  providers: {
    openai: ProviderConfig;
    anthropic: ProviderConfig;
    google: ProviderConfig;
    deepseek: ProviderConfig;
    ollama: ProviderConfig;
    custom: ProviderConfig & { name: string };
  };
  // Per-tier model + key + endpoint (OpenClawd style)
  tiers: {
    junior: ModelConfig;
    mid: ModelConfig;
    senior: ModelConfig;
  };
}

interface SettingsStore {
  settings: NexusSettings;
  updateProvider: (provider: keyof NexusSettings["providers"], patch: Partial<ProviderConfig & { name?: string }>) => void;
  updateTier: (tier: keyof NexusSettings["tiers"], patch: Partial<ModelConfig>) => void;
  reset: () => void;
  getProviderConfig: () => Record<string, unknown>;
}

const DEFAULT_SETTINGS: NexusSettings = {
  providers: {
    openai:    { api_key: "", base_url: "https://api.openai.com/v1",          enabled: false },
    anthropic: { api_key: "", base_url: "https://api.anthropic.com",          enabled: false },
    google:    { api_key: "", base_url: "https://generativelanguage.googleapis.com", enabled: false },
    deepseek:  { api_key: "", base_url: "https://api.deepseek.com/v1",        enabled: false },
    ollama:    { api_key: "", base_url: "http://localhost:11434",              enabled: false },
    custom:    { api_key: "", base_url: "", enabled: false, name: "Custom" },
  },
  tiers: {
    junior: { model: "deepseek/deepseek-chat", api_key: "", base_url: "" },
    mid:    { model: "deepseek/deepseek-chat", api_key: "", base_url: "" },
    senior: { model: "deepseek/deepseek-chat", api_key: "", base_url: "" },
  },
};

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set, get) => ({
      settings: DEFAULT_SETTINGS,

      updateProvider: (provider, patch) =>
        set((s) => ({
          settings: {
            ...s.settings,
            providers: {
              ...s.settings.providers,
              [provider]: { ...s.settings.providers[provider], ...patch },
            },
          },
        })),

      updateTier: (tier, patch) =>
        set((s) => ({
          settings: {
            ...s.settings,
            tiers: {
              ...s.settings.tiers,
              [tier]: { ...s.settings.tiers[tier], ...patch },
            },
          },
        })),

      reset: () => set({ settings: DEFAULT_SETTINGS }),

      getProviderConfig: () => {
        const { settings } = get();

        // Helper to pick the right api_key: tier-specific first, else provider-level
        function resolveKey(tierConfig: ModelConfig): string | undefined {
          if (tierConfig.api_key) return tierConfig.api_key;
          const m = tierConfig.model.toLowerCase();
          if (m.startsWith("gpt") || m.startsWith("o1") || m.startsWith("o3") || m.startsWith("openai/")) {
            return settings.providers.openai.api_key || undefined;
          }
          if (m.startsWith("claude") || m.startsWith("anthropic/")) {
            return settings.providers.anthropic.api_key || undefined;
          }
          if (m.startsWith("gemini") || m.includes("gemini") || m.startsWith("google/")) {
            return settings.providers.google.api_key || undefined;
          }
          if (m.startsWith("deepseek")) {
            return settings.providers.deepseek.api_key || undefined;
          }
          if (m.startsWith("ollama")) {
            return settings.providers.ollama.api_key || undefined;
          }
          // Fallback: custom provider
          return settings.providers.custom.api_key || undefined;
        }

        function resolveBaseUrl(tierConfig: ModelConfig, provider: ProviderConfig): string | undefined {
          if (tierConfig.base_url) return tierConfig.base_url;
          if (provider.base_url) return provider.base_url;
          return undefined;
        }

        // Build the payload backend expects: { tiers: { junior: {model,api_key,base_url}, ... } }
        return {
          tiers: {
            junior: {
              model: settings.tiers.junior.model,
              api_key: resolveKey(settings.tiers.junior),
              base_url: settings.tiers.junior.base_url || undefined,
            },
            mid: {
              model: settings.tiers.mid.model,
              api_key: resolveKey(settings.tiers.mid),
              base_url: settings.tiers.mid.base_url || undefined,
            },
            senior: {
              model: settings.tiers.senior.model,
              api_key: resolveKey(settings.tiers.senior),
              base_url: settings.tiers.senior.base_url || undefined,
            },
          },
        };
      },
    }),
    {
      name: "nexus-settings",
      // Deep-merge persisted state with defaults so new providers are always present
      merge: (persisted: unknown, current: SettingsStore): SettingsStore => {
        const p = persisted as Partial<SettingsStore>;
        return {
          ...current,
          settings: {
            ...DEFAULT_SETTINGS,
            ...(p.settings ?? {}),
            providers: {
              ...DEFAULT_SETTINGS.providers,
              ...(p.settings?.providers ?? {}),
            },
            tiers: {
              ...DEFAULT_SETTINGS.tiers,
              ...(p.settings?.tiers ?? {}),
            },
          },
        };
      },
    }
  )
);
