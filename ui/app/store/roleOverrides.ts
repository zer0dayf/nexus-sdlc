import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AgentTier, RoleType } from "@/app/types/workflow";

interface RoleOverridesStore {
  overrides: Partial<Record<RoleType, AgentTier>>;
  setTier: (role: RoleType, tier: AgentTier) => void;
  getTier: (role: RoleType, defaultTier: AgentTier) => AgentTier;
  reset: () => void;
}

export const useRoleOverridesStore = create<RoleOverridesStore>()(
  persist(
    (set, get) => ({
      overrides: {},

      setTier: (role, tier) =>
        set((s) => ({
          overrides: { ...s.overrides, [role]: tier },
        })),

      getTier: (role, defaultTier) => {
        const { overrides } = get();
        return overrides[role] ?? defaultTier;
      },

      reset: () => set({ overrides: {} }),
    }),
    { name: "nexus-role-overrides" }
  )
);
