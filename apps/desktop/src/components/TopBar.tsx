import { Download, HardDrive, Moon, Redo2, Sun, Undo2 } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { EditAhLogo } from "./EditAhLogo";

export function TopBar() {
  const project = useEditorStore((s) => s.history.present);
  const canUndo = useEditorStore((s) => s.history.past.length > 0);
  const canRedo = useEditorStore((s) => s.history.future.length > 0);
  const saveLabel = useEditorStore((s) => s.saveLabel);
  const theme = useEditorStore((s) => s.theme);
  const workspaceMode = useEditorStore((s) => s.workspaceMode);
  const hardware = useEditorStore((s) => s.hardware);
  const disk = useEditorStore((s) => s.disk);

  const setProjectTitle = useEditorStore((s) => s.setProjectTitle);
  const setWorkspaceMode = useEditorStore((s) => s.setWorkspaceMode);
  const toggleTheme = useEditorStore((s) => s.toggleTheme);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);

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

      {/* Center: Express / Pro workspace switch */}
      <div
        role="group"
        aria-label="Mode tampilan workspace"
        data-testid="workspace-mode-toggle"
        className="flex shrink-0 items-center rounded-md border p-0.5"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border)",
        }}
      >
        {(["express", "pro"] as const).map((mode) => {
          const active = workspaceMode === mode;
          return (
            <button
              key={mode}
              type="button"
              data-testid={`mode-${mode}-btn`}
              onClick={() => setWorkspaceMode(mode)}
              className="rounded px-2.5 py-1 text-xs font-semibold capitalize transition-colors"
              style={{
                backgroundColor: active ? "var(--accent)" : "transparent",
                color: active ? "var(--accent-ink)" : "var(--text-secondary)",
              }}
            >
              {mode === "express" ? "Express" : "Pro"}
            </button>
          );
        })}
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
          data-testid="theme-toggle"
          onClick={toggleTheme}
          title={theme === "dark" ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
          aria-label={theme === "dark" ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            borderColor: "var(--border)",
            color: "var(--text-primary)",
          }}
        >
          {theme === "dark" ? (
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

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
          <span>Export</span>
        </button>
      </div>
    </header>
  );
}
