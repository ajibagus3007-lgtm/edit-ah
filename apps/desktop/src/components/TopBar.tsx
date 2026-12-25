import { useEffect, useRef, useState } from "react";
import { Download, HardDrive, Palette, PanelRight, Redo2, Undo2 } from "lucide-react";
import { THEME_OPTIONS, useEditorStore } from "../store/useEditorStore";
import { EditAhLogo } from "./EditAhLogo";

export function TopBar() {
  const project = useEditorStore((s) => s.history.present);
  const canUndo = useEditorStore((s) => s.history.past.length > 0);
  const canRedo = useEditorStore((s) => s.history.future.length > 0);
  const saveLabel = useEditorStore((s) => s.saveLabel);
  const theme = useEditorStore((s) => s.theme);
  const workspaceLayout = useEditorStore((s) => s.workspaceLayout);
  const hardware = useEditorStore((s) => s.hardware);
  const disk = useEditorStore((s) => s.disk);

  const setProjectTitle = useEditorStore((s) => s.setProjectTitle);
  const setTheme = useEditorStore((s) => s.setTheme);
  const toggleWorkspaceLayout = useEditorStore((s) => s.toggleWorkspaceLayout);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);

  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [themeMenuOpen]);

  const activeThemeMeta = THEME_OPTIONS.find((t) => t.id === theme) ?? THEME_OPTIONS[0];

  const freeGb = disk ? (disk.driveFreeBytes / (1024 ** 3)).toFixed(1) : null;
  const hwShort = hardware?.bestEncoder === "h264_qsv"
    ? "QSV"
    : hardware?.bestEncoder === "h264_nvenc"
      ? "NVENC"
      : hardware?.bestEncoder === "h264_amf"
        ? "AMF"
        : hardware?.bestEncoder === "h264_mf"
          ? "HW-MF"
          : "CPU";

  return (
    <header
      className="flex h-12 md:h-11 shrink-0 items-center justify-between gap-2 border-b px-2.5 sm:px-3"
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border)",
      }}
    >
      {/* Left: Playful EditAh! Logo + editable project title */}
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="hidden sm:inline-flex">
          <EditAhLogo theme={theme} />
        </span>
        <span className="inline-flex sm:hidden">
          <EditAhLogo compact theme={theme} />
        </span>

        <span
          className="hidden sm:inline-block h-4 w-px shrink-0"
          style={{ backgroundColor: "var(--border)" }}
          aria-hidden="true"
        />

        <input
          type="text"
          aria-label="Nama proyek"
          value={project.title}
          onChange={(e) => setProjectTitle(e.target.value)}
          className="hidden sm:block h-7 w-40 md:w-52 rounded-md border bg-transparent px-2 text-xs font-medium outline-none transition-colors focus:border-[var(--accent)]"
          style={{
            borderColor: "transparent",
            color: "var(--text-primary)",
          }}
        />

        <span
          className="hidden lg:inline-block text-[11px] whitespace-nowrap"
          style={{ color: "var(--text-muted)" }}
        >
          {saveLabel}
        </span>
      </div>

      {/* Right: Hardware/Disk status, Undo/Redo, Theme, Export */}
      <div className="flex shrink-0 items-center gap-1.5">
        {freeGb && (
          <div
            title={`Encoder aktif: ${hardware?.bestEncoderLabel ?? "CPU"}. Sisa disk: ${freeGb} GB (${disk?.policyMode ?? "diet"})`}
            className="hidden md:flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium tabular-nums"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border)",
              color:
                disk?.policyMode === "ultra-diet"
                  ? "var(--danger)"
                  : "var(--text-secondary)",
            }}
          >
            <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {hwShort} | {freeGb} GB
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            borderColor: "var(--border)",
            color: "var(--text-primary)",
          }}
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            borderColor: "var(--border)",
            color: "var(--text-primary)",
          }}
        >
          <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          data-testid="layout-switch-btn"
          onClick={toggleWorkspaceLayout}
          title="Tukar tata letak: Preview Tengah / Preview Kanan 9:16"
          aria-label="Tukar tata letak preview"
          className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            borderColor: workspaceLayout === "right-preview" ? "var(--accent)" : "var(--border)",
            backgroundColor: workspaceLayout === "right-preview" ? "var(--accent-soft)" : "transparent",
            color: workspaceLayout === "right-preview" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <div ref={themeMenuRef} className="relative">
          <button
            type="button"
            data-testid="theme-toggle"
            onClick={() => setThemeMenuOpen((o) => !o)}
            title={`Tema: ${activeThemeMeta.label}`}
            aria-label="Pilih tema tampilan"
            aria-expanded={themeMenuOpen}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2 transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: themeMenuOpen ? "var(--accent)" : "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            <span
              className="h-2.5 w-2.5 rounded-full border border-white/30"
              style={{ backgroundColor: activeThemeMeta.swatch }}
              aria-hidden="true"
            />
          </button>

          {themeMenuOpen && (
            <div
              role="menu"
              data-testid="theme-menu"
              className="absolute right-0 top-10 z-50 w-44 rounded-lg border p-1.5 shadow-lg space-y-0.5"
              style={{
                backgroundColor: "var(--bg-panel)",
                borderColor: "var(--border)",
              }}
            >
              {THEME_OPTIONS.map((opt) => {
                const active = opt.id === theme;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitem"
                    data-testid={`theme-opt-${opt.id}`}
                    onClick={() => {
                      setTheme(opt.id);
                      setThemeMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "transparent",
                      color: active ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full border border-white/30 shrink-0"
                        style={{ backgroundColor: opt.swatch }}
                        aria-hidden="true"
                      />
                      <span>{opt.label}</span>
                    </span>
                    {active && <span className="text-[10px]">Aktif</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="open-export-btn"
          onClick={() => setExportModalOpen(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors hover:opacity-90"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--accent-ink)",
          }}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Ekspor</span>
        </button>
      </div>
    </header>
  );
}
