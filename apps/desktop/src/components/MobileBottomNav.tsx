import React from "react";
import {
  Film,
  Layers,
  SlidersHorizontal,
  Type,
  Volume2,
} from "lucide-react";
import { LeftTab } from "../store/useEditorStore";

interface MobileBottomNavProps {
  activeTab: LeftTab;
  sheetOpen: boolean;
  onSelectTab: (tab: LeftTab) => void;
}

const ITEMS: Array<{
  id: LeftTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "footage", label: "Footage", icon: Film },
  { id: "text", label: "Teks", icon: Type },
  { id: "visual", label: "Visual", icon: Layers },
  { id: "audio", label: "Suara", icon: Volume2 },
  { id: "render", label: "Render", icon: SlidersHorizontal },
];

/**
 * CapCut-mobile-inspired fixed bottom thumb bar (visible only below md breakpoint).
 * Enforces >= 44px tap targets and safe-area inset padding.
 */
export function MobileBottomNav({
  activeTab,
  sheetOpen,
  onSelectTab,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigasi mobile bawah"
      data-testid="mobile-bottom-nav"
      className="md:hidden shrink-0 border-t px-1 pt-1"
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border)",
        paddingBottom: "max(4px, env(safe-area-inset-bottom))",
      }}
    >
      <div className="grid grid-cols-5 gap-0.5">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = sheetOpen && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              onClick={() => onSelectTab(item.id)}
              className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-md transition-colors active:opacity-80"
              style={{
                backgroundColor: active ? "var(--accent-soft)" : "transparent",
                color: active ? "var(--accent)" : "var(--text-secondary)",
              }}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="text-[10px] font-semibold leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
