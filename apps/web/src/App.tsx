import React, { useEffect, useMemo, useState } from "react";
import {
  addGraphicOverlay,
  buildActiveCaptionBeats,
  createDefaultProject,
  EditAhProject,
  editTranscriptWordText,
  generateSrtFromBeats,
  getActiveOverlaysAtTick,
  removeGraphicOverlay,
  secondsToTicks,
  ticksToSeconds,
  trimClipEdge,
  updateGraphicOverlay,
} from "@editah/core";
import { WebGl2Canvas } from "./components/WebGl2Canvas";
import { BrowserCapabilities, detectBrowserCapabilities } from "./lib/capabilities";
import {
  buildEditAhZipBytes,
  detectUnsupportedDesktopFeatures,
  parseEditAhInputBytes,
} from "./lib/editahZipBrowser";
import { loadDraftLocally, saveDraftLocally } from "./lib/opfsStorage";

function createDemoProject(): EditAhProject {
  const proj = createDefaultProject("Demo Web Companion");
  const withOv = addGraphicOverlay(proj, {
    kind: "text",
    label: "Judul Pembuka",
    text: "EditAh! Web Companion",
    shapeType: "rect",
    startTicks: 0,
    durationTicks: secondsToTicks(4),
    x: 0,
    y: -0.5,
    widthPct: 78,
    fontSizePx: 40,
    color: "#FFFDF9",
    bgColor: "#FF6B1A",
    opacity: 0.95,
  }).project;
  return withOv;
}

export default function App() {
  const [caps, setCaps] = useState<BrowserCapabilities | null>(null);
  const [project, setProject] = useState<EditAhProject>(() => createDemoProject());
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [notice, setNotice] = useState<string>("Siap. Buka file .editah atau edit proyek demo.");

  useEffect(() => {
    void detectBrowserCapabilities().then(setCaps);
    void loadDraftLocally().then((draft) => {
      if (draft.jsonText) {
        try {
          const parsed = JSON.parse(draft.jsonText) as EditAhProject;
          if (parsed?.schemaVersion === "1.0" && Array.isArray(parsed.tracks)) {
            setProject(parsed);
            setNotice(`Draft dipulihkan dari ${draft.backend.toUpperCase()}.`);
          }
        } catch {
          // ignore malformed local draft
        }
      }
    });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  const unsupported = useMemo(() => detectUnsupportedDesktopFeatures(project), [project]);
  const beats = useMemo(() => buildActiveCaptionBeats(project), [project]);
  const playheadTicks = secondsToTicks(playheadSec);
  const activeOverlays = useMemo(
    () => getActiveOverlaysAtTick(project, playheadTicks),
    [project, playheadTicks]
  );

  const firstCaptionPreview = useMemo(() => {
    const active = beats.find((b) => playheadTicks >= b.startTicks && playheadTicks < b.endTicks);
    return active ? active.words.map((w) => w.text).join(" ") : beats[0]?.words.map((w) => w.text).join(" ") ?? "";
  }, [beats, playheadTicks]);

  const handleImportProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await parseEditAhInputBytes(buf);
      setProject(res.project);
      setNotice(`Berhasil membuka "${res.project.title}" (${res.manifest ? "paket .editah" : "JSON"}).`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Gagal membaca file proyek.");
    }
  };

  const handleAttachVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    setLocalVideoUrl(URL.createObjectURL(file));
    setNotice(`Preview lokal aktif untuk "${file.name}". Tidak ada file yang diunggah.`);
  };

  const handleDownloadEditAh = () => {
    const bytes = buildEditAhZipBytes(project);
    const ab = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(ab).set(bytes);
    const blob = new Blob([ab], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "editah-project";
    a.href = url;
    a.download = `${safeName}.editah`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Paket .editah diperbarui dan diunduh (unknown fields tetap utuh).");
  };

  const handleDownloadSrt = () => {
    const content = generateSrtFromBeats(beats);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "captions.srt";
    a.click();
    URL.revokeObjectURL(url);
    setNotice("File captions.srt diunduh.");
  };

  const handleSaveDraft = async () => {
    const res = await saveDraftLocally(JSON.stringify(project));
    setNotice(res.message);
  };

  const firstTranscriptAssetId = Object.keys(project.transcripts)[0];
  const firstTranscript = firstTranscriptAssetId ? project.transcripts[firstTranscriptAssetId] : null;
  const mainClips = project.tracks.find((t) => t.role === "main")?.clips ?? [];

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-panel)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <img
            src={theme === "light" ? "/icons/lockup-light.svg" : "/icons/lockup-dark.svg"}
            alt="EditAh!"
            className="h-7 w-auto shrink-0 select-none"
            draggable={false}
          />
          <span className="text-sm font-bold">Web Companion</span>
          <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
            macOS / iOS / Browser
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold"
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
          <button
            type="button"
            onClick={() => void handleSaveDraft()}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold"
          >
            Simpan Draft
          </button>
          <button
            type="button"
            onClick={handleDownloadEditAh}
            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent-ink)]"
          >
            Unduh .editah
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4">
        {/* Honest scope notice (ADR-012) */}
        <section className="rounded-xl border border-[var(--warning)] bg-[var(--warning-soft)] p-3 text-xs leading-relaxed">
          <strong>Mode Companion (bukan parity penuh Desktop):</strong> Gunakan halaman ini untuk
          review proyek <code>.editah</code>, edit caption/judul, dan trim dasar. Efek desktop lanjut,
          color grading Pro, dan export 4K <strong>tetap disimpan aman sebagai placeholder</strong>.
        </section>

        {/* Runtime capability badges */}
        {caps && (
          <section className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-1 font-semibold">
              {caps.osLabel} / {caps.browserLabel} ({caps.mode})
            </span>
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-1">
              WebGL2: <strong>{caps.webgl2 ? "OK" : "Fallback 2D"}</strong>
            </span>
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-1">
              WebCodecs: <strong>{caps.webCodecs ? "Ada" : "Tidak"}</strong>
            </span>
            <span className="rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-1">
              OPFS: <strong>{caps.opfs ? "Ada" : "IndexedDB"}</strong>
            </span>
            {caps.storageQuotaMb !== null && (
              <span className="rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-1">
                Kuota Browser: {caps.storageUsedMb ?? 0} / {caps.storageQuotaMb} MB
              </span>
            )}
          </section>
        )}

        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          {notice}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Left: Preview & File I/O */}
          <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                aria-label="Judul proyek"
                value={project.title}
                onChange={(e) => setProject({ ...project, title: e.target.value, updatedAt: new Date().toISOString() })}
                className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-bold"
              />
              <span className="font-mono text-xs text-[var(--text-secondary)]">{project.settings.aspectRatio}</span>
            </div>

            <WebGl2Canvas
              aspectRatio={project.settings.aspectRatio}
              localVideoUrl={localVideoUrl}
              captionText={project.captions.enabled ? firstCaptionPreview : ""}
              overlays={activeOverlays}
              playheadSec={playheadSec}
              onTimeUpdateSec={setPlayheadSec}
            />

            <div className="grid grid-cols-2 gap-2">
              <label className="flex cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold">
                <span>Buka .editah / .json</span>
                <input type="file" accept=".editah,.json" onChange={(e) => void handleImportProject(e)} className="hidden" />
              </label>
              <label className="flex cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold">
                <span>Lampirkan Proxy Lokal</span>
                <input type="file" accept="video/*" onChange={handleAttachVideo} className="hidden" />
              </label>
            </div>
          </div>

          {/* Right: Editing Subset (Title Overlays, Captions, Basic Trim, Placeholders) */}
          <div className="space-y-4">
            {/* Title Overlays */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wide">Judul &amp; Overlay</h2>
                <button
                  type="button"
                  onClick={() =>
                    setProject(
                      addGraphicOverlay(project, {
                        kind: "text",
                        label: "Judul Web",
                        text: "Judul Baru",
                        shapeType: "rect",
                        startTicks: 0,
                        durationTicks: secondsToTicks(3),
                        x: 0,
                        y: -0.45,
                        widthPct: 76,
                        fontSizePx: 40,
                        color: "#FFFDF9",
                        bgColor: "#111318",
                        opacity: 0.92,
                      }).project
                    )
                  }
                  className="rounded border border-[var(--border)] px-2 py-1 text-[11px] font-semibold"
                >
                  + Tambah
                </button>
              </div>
              {(project.overlays ?? []).map((ov) => (
                <div key={ov.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={ov.text}
                    onChange={(e) => setProject(updateGraphicOverlay(project, ov.id, { text: e.target.value }))}
                    className="flex-1 rounded border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setProject(removeGraphicOverlay(project, ov.id))}
                    className="rounded border border-[var(--danger)] px-2 py-1 text-[11px] text-[var(--danger)]"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>

            {/* Caption Editor */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wide">Caption</h2>
                <button
                  type="button"
                  disabled={beats.length === 0}
                  onClick={handleDownloadSrt}
                  className="rounded border border-[var(--border)] px-2 py-1 text-[11px] font-semibold disabled:opacity-50"
                >
                  Unduh .SRT
                </button>
              </div>
              {firstTranscript && firstTranscript.words.length > 0 ? (
                <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto">
                  {firstTranscript.words.map((w) => (
                    <input
                      key={w.id}
                      type="text"
                      value={w.text}
                      onChange={(e) =>
                        setProject(editTranscriptWordText(project, firstTranscript.assetId, w.id, e.target.value))
                      }
                      className="w-20 rounded border border-[var(--border)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px]"
                    />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-secondary)]">
                  Belum ada transkrip di proyek ini. Buka file .editah dari Desktop untuk mengedit caption.
                </p>
              )}
            </div>

            {/* Basic Trim */}
            {mainClips.length > 0 && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-4 space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wide">Trim Dasar (V1 Utama)</h2>
                {mainClips.slice(0, 4).map((clip) => (
                  <div key={clip.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold">{clip.label}</span>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {ticksToSeconds(clip.durationTicks).toFixed(1)}d
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setProject(
                          trimClipEdge(project, clip.id, "end", clip.timelineStartTicks + clip.durationTicks - secondsToTicks(0.5))
                        )
                      }
                      className="rounded border border-[var(--border)] px-2 py-0.5 text-[11px]"
                    >
                      -0.5d
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Preserved Desktop Placeholders */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-panel)] p-4 space-y-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wide">Placeholder Efek Desktop</h2>
              {unsupported.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Tidak ada efek desktop khusus pada proyek ini. Semua field tak dikenal tetap aman saat disimpan ulang.
                </p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {unsupported.map((u) => (
                    <li key={u.id} className="rounded border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
                      <strong>{u.label}:</strong>{" "}
                      <span className="text-[var(--text-secondary)]">{u.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </main>
      <span
        aria-hidden="true"
        className="fixed bottom-1.5 right-2.5 z-20 pointer-events-none select-none font-medium tracking-wide whitespace-nowrap"
        style={{
          fontSize: "8pt",
          lineHeight: 1.1,
          opacity: 0.1,
          color: "var(--text-primary)",
        }}
      >
        EditAh! By Ajie Bagus Maulana
      </span>
    </div>
  );
}
