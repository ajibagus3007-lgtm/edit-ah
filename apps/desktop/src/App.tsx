import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { CanvasTimeline } from "./components/CanvasTimeline";
import { ExportModal } from "./components/ExportModal";
import { InspectorPanel } from "./components/InspectorPanel";
import { LeftToolPanel } from "./components/LeftToolPanel";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { ProgramMonitor } from "./components/ProgramMonitor";
import { SplashLoader } from "./components/SplashLoader";
import { TopBar } from "./components/TopBar";
import { LeftTab, useEditorStore } from "./store/useEditorStore";
import { eventHasFiles, importDroppedFiles } from "./lib/mediaDrop";

const TAB_TITLES: Record<LeftTab, string> = {
  footage: "Footage & Auto Cut",
  text: "Teks & Caption",
  visual: "Visual, Efek & B-Roll",
  audio: "Suara & Mixer",
  render: "Render & Pengaturan",
};

export function App() {
  const bootState = useEditorStore((s) => s.bootState);
  const bootError = useEditorStore((s) => s.bootError);
  const toast = useEditorStore((s) => s.toast);
  const leftTab = useEditorStore((s) => s.leftTab);
  const workspaceLayout = useEditorStore((s) => s.workspaceLayout);
  const setLeftTab = useEditorStore((s) => s.setLeftTab);

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [windowFileDrag, setWindowFileDrag] = useState(false);

  const bootstrap = useEditorStore((s) => s.bootstrap);
  const setToast = useEditorStore((s) => s.setToast);
  const importAsset = useEditorStore((s) => s.importAsset);

  const handleMobileTab = (tab: LeftTab) => {
    if (mobileSheetOpen && leftTab === tab) {
      setMobileSheetOpen(false);
    } else {
      setLeftTab(tab);
      setMobileSheetOpen(true);
    }
  };

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Auto-dismiss transient feedback toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast, setToast]);

  // Standard NLE Keyboard Shortcuts (Premiere + CapCut feel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isInput) return;

      const s = useEditorStore.getState();

      if (e.code === "Space") {
        e.preventDefault();
        s.togglePlayPause();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        s.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void s.saveProjectNow();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        s.copySelectedClip();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        e.preventDefault();
        s.pasteCopiedClip();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        s.duplicateSelectedClip();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        s.toggleLinkSelected();
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "v") s.setActiveTool("select");
      else if (key === "s") {
        s.splitSelectedOrAtPlayhead();
      } else if (key === "f") {
        void s.freezeFrameAtPlayhead();
      } else if (key === "c") {
        s.cycleClipFitMode();
      } else if (key === "b") {
        s.setActiveTool("blade");
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          s.splitSelectedOrAtPlayhead();
        }
      } else if (key === "q") s.rippleTrim("left");
      else if (key === "w") {
        if (e.shiftKey) s.matchEndToPlayhead();
        else s.rippleTrim("right");
      } else if (key === "k") {
        s.setPlaying(false);
        s.setPlaybackRate(1);
      } else if (key === "l") {
        const next = s.isPlaying && s.playbackRate >= 1 ? Math.min(4, s.playbackRate * 2) : 1;
        s.setPlaybackRate(next);
        s.setPlaying(true);
      } else if (key === "j") {
        const next = s.isPlaying && s.playbackRate < 0 ? Math.max(-4, s.playbackRate * 2) : -1;
        s.setPlaybackRate(next);
        s.setPlaying(true);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        s.removeClip(undefined, e.shiftKey ? true : undefined);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (bootState === "loading") {
    return <SplashLoader />;
  }

  if (bootState === "error") {
    return (
      <div
        className="flex h-screen w-full flex-col items-center justify-center gap-3 p-6 text-center"
        style={{ backgroundColor: "var(--bg-app)", color: "var(--text-primary)" }}
      >
        <h1 className="text-base font-bold">Engine Lokal Belum Aktif</h1>
        <p className="max-w-sm text-xs" style={{ color: "var(--text-secondary)" }}>
          {bootError}
        </p>
        <button
          type="button"
          onClick={() => void bootstrap()}
          className="h-9 rounded-md px-4 text-xs font-bold"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--accent-ink)",
          }}
        >
          Coba Hubungkan Ulang
        </button>
      </div>
    );
  }

  return (
    <div
      className="relative flex h-[100dvh] w-full flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-app)", color: "var(--text-primary)" }}
      onDragEnter={(e) => {
        if (!eventHasFiles(e)) return;
        e.preventDefault();
        setWindowFileDrag(true);
      }}
      onDragOver={(e) => {
        if (!eventHasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget !== null) return;
        setWindowFileDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setWindowFileDrag(false);
        if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        void importDroppedFiles({
          files: e.dataTransfer.files,
          onImported: (asset, peaks) => importAsset(asset, peaks, true),
          onToast: setToast,
        });
      }}
    >
      {windowFileDrag && (
        <div
          className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded-xl border-2 border-dashed text-sm font-bold"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "rgba(17, 19, 24, 0.78)",
            color: "#FFFDF9",
          }}
        >
          Lepas file video, audio, atau gambar untuk impor ke EditAh!
        </div>
      )}
      <TopBar />

      {/* Desktop: swappable 3-column workbench (Preview Center vs Preview Right 9:16) */}
      <main className="hidden md:flex flex-1 flex-row min-h-0 overflow-hidden">
        <LeftToolPanel />
        {workspaceLayout === "right-preview" ? (
          <>
            <InspectorPanel layoutMode="right-preview" />
            <ProgramMonitor layoutMode="right-preview" />
          </>
        ) : (
          <>
            <ProgramMonitor layoutMode="center-preview" />
            <InspectorPanel layoutMode="center-preview" />
          </>
        )}
      </main>

      {/* Mobile (< md): true touch-first reflow (Monitor always visible above compact timeline) */}
      <main className="flex md:hidden flex-1 flex-col min-h-0 overflow-hidden">
        <ProgramMonitor />
      </main>

      <CanvasTimeline />

      {/* Mobile slide-up tool sheet (never covers bottom nav) */}
      {mobileSheetOpen && (
        <div
          className="md:hidden fixed inset-x-0 z-40 flex max-h-[48dvh] flex-col rounded-t-xl border-t shadow-xl"
          style={{
            bottom: "calc(54px + max(4px, env(safe-area-inset-bottom)))",
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border)",
          }}
        >
          <div
            className="flex h-11 shrink-0 items-center justify-between border-b px-3"
            style={{ borderColor: "var(--border)" }}
          >
            <span className="text-xs font-bold">{TAB_TITLES[leftTab]}</span>
            <button
              type="button"
              onClick={() => setMobileSheetOpen(false)}
              aria-label="Tutup panel"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <LeftToolPanel mobileSheet />
          </div>
        </div>
      )}

      <MobileBottomNav
        activeTab={leftTab}
        sheetOpen={mobileSheetOpen}
        onSelectTab={handleMobileTab}
      />

      <ExportModal />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 rounded-md border px-3 py-2 text-xs font-semibold shadow-sm"
          style={{
            backgroundColor:
              toast.kind === "error"
                ? "var(--danger-soft)"
                : toast.kind === "success"
                  ? "var(--success-soft)"
                  : "var(--bg-elevated)",
            borderColor:
              toast.kind === "error"
                ? "var(--danger)"
                : toast.kind === "success"
                  ? "var(--success)"
                  : "var(--border)",
            color:
              toast.kind === "error"
                ? "var(--danger)"
                : toast.kind === "success"
                  ? "var(--success)"
                  : "var(--text-primary)",
          }}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
