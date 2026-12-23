import { useState } from "react";
import { AudioChannelMode, KeyframeEasing, ticksToSeconds } from "@editah/core";
import { Link2, Link2Off, Plus, Scissors, Trash2, X } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { ProAudioRack } from "./ProAudioRack";

export function InspectorPanel() {
  const project = useEditorStore((s) => s.history.present);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const workspaceMode = useEditorStore((s) => s.workspaceMode);
  const rightPanelTab = useEditorStore((s) => s.rightPanelTab);
  const audioRackOpen = useEditorStore((s) => s.audioRackOpen);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);

  const setRightPanelTab = useEditorStore((s) => s.setRightPanelTab);
  const closeAudioRack = useEditorStore((s) => s.closeAudioRack);
  const updateClip = useEditorStore((s) => s.updateClip);
  const removeClip = useEditorStore((s) => s.removeClip);
  const toggleLinkSelected = useEditorStore((s) => s.toggleLinkSelected);
  const splitSelectedOrAtPlayhead = useEditorStore((s) => s.splitSelectedOrAtPlayhead);
  const upsertAudioKeyframe = useEditorStore((s) => s.upsertAudioKeyframe);
  const removeAudioKeyframe = useEditorStore((s) => s.removeAudioKeyframe);
  const upsertTransformKeyframe = useEditorStore((s) => s.upsertTransformKeyframe);
  const removeTransformKeyframe = useEditorStore((s) => s.removeTransformKeyframe);
  const setPlayheadTicks = useEditorStore((s) => s.setPlayheadTicks);

  const [tab, setTab] = useState<"video" | "audio">("video");
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>("ease-out");

  let selectedClip = null;
  for (const track of project.tracks) {
    const found = track.clips.find((c) => c.id === selectedClipId);
    if (found) {
      selectedClip = found;
      break;
    }
  }

  // Keep Express mode clean: hide right panel until a clip is selected or Audio Rack is opened
  if (workspaceMode === "express" && !selectedClip && !audioRackOpen) {
    return null;
  }

  const effectiveClipTab = selectedClip?.kind === "audio" ? "audio" : tab;

  const handleAddKeyframeAtPlayhead = () => {
    if (!selectedClip) return;
    const relOffset = Math.max(
      0,
      Math.min(selectedClip.durationTicks, playheadTicks - selectedClip.timelineStartTicks)
    );
    upsertAudioKeyframe(selectedClip.id, relOffset, selectedClip.audio.gainDb);
  };

  return (
    <aside
      aria-label="Inspector dan Pro Audio Rack"
      className={`flex h-full w-full ${rightPanelTab === "audio-rack" ? "md:w-[318px]" : "md:w-[272px]"} shrink-0 flex-col border-t md:border-t-0 md:border-l min-h-0`}
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border)",
      }}
    >
      <div
        className="flex h-10 shrink-0 items-center justify-between gap-1 border-b px-2"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="right-tab-clip"
            onClick={() => setRightPanelTab("clip")}
            className="rounded px-2.5 py-1 text-xs font-bold transition-colors"
            style={{
              backgroundColor: rightPanelTab === "clip" ? "var(--accent-soft)" : "transparent",
              color: rightPanelTab === "clip" ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            Klip
          </button>
          <button
            type="button"
            data-testid="right-tab-audio-rack"
            onClick={() => setRightPanelTab("audio-rack")}
            className="rounded px-2.5 py-1 text-xs font-bold transition-colors"
            style={{
              backgroundColor:
                rightPanelTab === "audio-rack" ? "var(--accent-soft)" : "transparent",
              color: rightPanelTab === "audio-rack" ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            Audio Rack
          </button>
        </div>

        {workspaceMode === "express" && rightPanelTab === "audio-rack" && (
          <button
            type="button"
            onClick={closeAudioRack}
            aria-label="Tutup Audio Rack"
            className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {rightPanelTab === "audio-rack" ? (
          <ProAudioRack />
        ) : !selectedClip ? (
          <div
            className="rounded-lg border border-dashed p-4 text-center space-y-1"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg-app)",
            }}
          >
            <p className="text-xs font-semibold">Pilih klip di timeline</p>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Klik klip video atau audio untuk mengatur speed, scale, gain,
              fade, volume keyframe, atau J-Cut / L-Cut.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-xs font-bold">{selectedClip.label}</p>
                <p
                  className="font-mono text-[11px] tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  Mulai {ticksToSeconds(selectedClip.timelineStartTicks).toFixed(2)}d | Durasi{" "}
                  {ticksToSeconds(selectedClip.durationTicks).toFixed(2)}d
                </p>
              </div>
              {selectedClip.kind !== "audio" && (
                <div className="flex shrink-0 items-center gap-1">
                  {(["video", "audio"] as const).map((t) => {
                    const active = effectiveClipTab === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTab(t)}
                        className="rounded px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: active ? "var(--accent-soft)" : "transparent",
                          color: active ? "var(--accent)" : "var(--text-secondary)",
                        }}
                      >
                        {t === "video" ? "Video" : "Audio"}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedClip.kind !== "audio" && effectiveClipTab === "video" && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Kecepatan</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedClip.speed.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Kecepatan klip"
                    min={0.25}
                    max={4.0}
                    step={0.05}
                    value={selectedClip.speed}
                    onChange={(e) =>
                      updateClip(selectedClip.id, { speed: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Scale</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {Math.round(selectedClip.transform.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Skala klip"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={selectedClip.transform.scale}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        transform: { scale: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Opacity</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {Math.round(selectedClip.transform.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Opacity klip"
                    min={0}
                    max={1}
                    step={0.05}
                    value={selectedClip.transform.opacity}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        transform: { opacity: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Rotasi</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {Math.round(selectedClip.transform.rotation)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Rotasi klip"
                    min={-180}
                    max={180}
                    step={1}
                    value={selectedClip.transform.rotation}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        transform: { rotation: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span style={{ color: "var(--text-secondary)" }}>Posisi X</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(selectedClip.transform.x * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Posisi X klip"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={selectedClip.transform.x}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          transform: { x: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span style={{ color: "var(--text-secondary)" }}>Posisi Y</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(selectedClip.transform.y * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Posisi Y klip"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={selectedClip.transform.y}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          transform: { y: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateClip(selectedClip.id, {
                      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
                    })
                  }
                  className="flex h-7 w-full items-center justify-center rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
                >
                  Reset Transform
                </button>

                {/* Transform Keyframes (MOT-003) */}
                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">Keyframe Transform</span>
                    <select
                      aria-label="Kurva easing keyframe"
                      value={kfEasing}
                      onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                      className="h-6 rounded border px-1 text-[10px]"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <option value="ease-out">Ease-Out</option>
                      <option value="linear">Linear</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    data-testid="add-transform-kf-btn"
                    onClick={() => {
                      const relOffset = Math.max(
                        0,
                        Math.min(
                          selectedClip.durationTicks,
                          playheadTicks - selectedClip.timelineStartTicks
                        )
                      );
                      upsertTransformKeyframe(
                        selectedClip.id,
                        relOffset,
                        {
                          x: selectedClip.transform.x,
                          y: selectedClip.transform.y,
                          scale: selectedClip.transform.scale,
                          rotation: selectedClip.transform.rotation,
                          opacity: selectedClip.transform.opacity,
                        },
                        kfEasing
                      );
                    }}
                    className="flex h-7 w-full items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>+ Keyframe di Playhead</span>
                  </button>
                  {(selectedClip.transform.keyframes ?? []).length > 0 && (
                    <ul className="space-y-1 max-h-28 overflow-y-auto">
                      {(selectedClip.transform.keyframes ?? []).map((kf) => (
                        <li
                          key={kf.id}
                          className="flex items-center justify-between rounded border px-2 py-1 text-[10px] font-mono"
                          style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setPlayheadTicks(selectedClip.timelineStartTicks + kf.offsetTicks)
                            }
                            className="hover:underline"
                          >
                            {ticksToSeconds(kf.offsetTicks).toFixed(2)}d | X:{Math.round(kf.x * 100)}% Y:{Math.round(kf.y * 100)}% ({kf.easing})
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus keyframe"
                            onClick={() => removeTransformKeyframe(selectedClip.id, kf.id)}
                            className="hover:opacity-75"
                            style={{ color: "var(--danger)" }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {(selectedClip.kind === "audio" || effectiveClipTab === "audio") && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Clip Gain</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedClip.audio.gainDb > 0
                        ? `+${selectedClip.audio.gainDb}`
                        : selectedClip.audio.gainDb}{" "}
                      dB
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Gain audio klip"
                    min={-30}
                    max={12}
                    step={1}
                    value={selectedClip.audio.gainDb}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        audio: { gainDb: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="clip-fade-in"
                      className="block text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Fade In (ms)
                    </label>
                    <input
                      id="clip-fade-in"
                      type="number"
                      min={0}
                      max={3000}
                      step={50}
                      value={selectedClip.audio.fadeInMs}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          audio: { fadeInMs: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                      className="h-8 w-full rounded-md border px-2 font-mono text-xs tabular-nums"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="clip-fade-out"
                      className="block text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Fade Out (ms)
                    </label>
                    <input
                      id="clip-fade-out"
                      type="number"
                      min={0}
                      max={3000}
                      step={50}
                      value={selectedClip.audio.fadeOutMs}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          audio: { fadeOutMs: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                      className="h-8 w-full rounded-md border px-2 font-mono text-xs tabular-nums"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="clip-channel-mode"
                    className="block text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Channel Mode
                  </label>
                  <select
                    id="clip-channel-mode"
                    value={selectedClip.audio.channelMode}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        audio: { channelMode: e.target.value as AudioChannelMode },
                      })
                    }
                    className="h-8 w-full rounded-md border px-2 text-xs"
                    style={{
                      backgroundColor: "var(--bg-app)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="stereo">Stereo Asli</option>
                    <option value="mono-sum">Mono Sum</option>
                    <option value="fill-left">Fill Left (Mic Kiri)</option>
                    <option value="fill-right">Fill Right (Mic Kanan)</option>
                  </select>
                </div>

                {/* Volume Keyframes (Rubber Band) */}
                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">Volume Keyframes</span>
                    <button
                      type="button"
                      data-testid="add-audio-kf-btn"
                      onClick={handleAddKeyframeAtPlayhead}
                      className="inline-flex h-6 items-center gap-1 rounded px-2 text-[10px] font-bold"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      <span>Di Playhead</span>
                    </button>
                  </div>

                  {(selectedClip.audio.keyframes?.length ?? 0) === 0 ? (
                    <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                      Atur titik volume naik/turun per waktu. Bisa juga Ctrl+Klik langsung pada klip audio di timeline.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {(selectedClip.audio.keyframes ?? []).map((kf) => (
                        <li key={kf.id} className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums">
                          <span className="w-10 shrink-0" style={{ color: "var(--text-muted)" }}>
                            {ticksToSeconds(kf.offsetTicks).toFixed(1)}s
                          </span>
                          <input
                            type="range"
                            aria-label={`Volume keyframe ${ticksToSeconds(kf.offsetTicks).toFixed(1)}s`}
                            min={-36}
                            max={12}
                            step={0.5}
                            value={kf.gainDb}
                            onChange={(e) =>
                              upsertAudioKeyframe(
                                selectedClip.id,
                                kf.offsetTicks,
                                Number(e.target.value),
                                kf.id
                              )
                            }
                            className="flex-1 accent-[var(--accent)]"
                          />
                          <span className="w-10 text-right">{kf.gainDb > 0 ? `+${kf.gainDb}` : kf.gainDb}</span>
                          <button
                            type="button"
                            aria-label="Hapus keyframe"
                            onClick={() => removeAudioKeyframe(selectedClip.id, kf.id)}
                            className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--danger-soft)]"
                            style={{ color: "var(--danger)" }}
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <div
              className="grid grid-cols-1 gap-1.5 border-t pt-3"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                data-testid="inspector-unlink-btn"
                onClick={() => toggleLinkSelected(selectedClip.id)}
                className="flex h-8 items-center justify-center gap-1.5 rounded-md border text-xs font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                {selectedClip.linkGroupId ? (
                  <>
                    <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lepas Audio (J/L-Cut)</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hubungkan A/V</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => splitSelectedOrAtPlayhead(selectedClip.id)}
                className="flex h-8 items-center justify-center gap-1.5 rounded-md border text-xs font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Split di Playhead (B)</span>
              </button>

              <button
                type="button"
                onClick={() => removeClip(selectedClip.id)}
                className="flex h-8 items-center justify-center gap-1.5 rounded-md border text-xs font-semibold transition-colors hover:opacity-90"
                style={{
                  backgroundColor: "var(--danger-soft)",
                  borderColor: "var(--danger)",
                  color: "var(--danger)",
                }}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hapus Klip</span>
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
