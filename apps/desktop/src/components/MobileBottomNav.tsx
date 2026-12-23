import React from "react";
import {
  FolderOpen,
  Scissors,
  Settings2,
  Sparkles,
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
  { id: "media", label: "Media", icon: FolderOpen },
  { id: "roughcut", label: "Cut", icon: Scissors },
  { id: "captions", label: "Teks", icon: Type },
  { id: "creative", label: "Efek", icon: Sparkles },
  { id: "audio", label: "Audio", icon: Volume2 },
  { id: "project", label: "Set", icon: Settings2 },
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
      <div className="grid grid-cols-6 gap-0.5">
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
