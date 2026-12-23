# Edit Ah! M0 & M1 Implementation Plan

**Goal:** Deliver the working Milestone M0 (Hardware Engine Spike & Benchmark) and Milestone M1 (Core NLE, Intel QSV Hardware Export, 60fps Virtualized Canvas Timeline, Dark/Light Mode, Express/Pro Workspaces, and Crash-Safe Local Storage) for **Edit Ah!** on the reference Windows 10 i5-7300U machine (`7.57 GB` free disk).

**Architecture:**
- `packages/core` (`@editah/core`): Pure TypeScript canonical `.editah` schema (`240,000 ticks/sec` integer timebase), multi-track clip/link/J-L-cut operations, magnetic/free mode, Premiere `Q`/`W`/`B`/`Ctrl+L` edit ops, and undo/redo history stack.
- `packages/engine` (`@editah/engine`): Local Node HTTP sidecar wrapping already-installed FFmpeg 9.1 (`h264_qsv` / `h264_mf` / `libx264`), `ffprobe` VFR probe, streaming PCM waveform extraction, `DiskQuotaGuard` LRU cache protection, sample video generator, and verified MP4 export.
- `apps/desktop` (`@editah/desktop`): React 19 + Vite + Tailwind v4 + Zustand + Virtualized 60fps HTML5 `<canvas>` timeline, full Dark/Light themes, Express/Pro layout, launched cleanly via `EditAh.cmd` (Edge chromeless `--app` desktop window).

## Tasks
1. Design system (`docs/DESIGN.md`), architecture adaptation note, and monorepo scaffold + npm install.
2. `packages/core`: `timebase.ts`, `schema.ts`, `timeline-ops.ts`, `history.ts`, and comprehensive Vitest unit tests.
3. `packages/engine`: `disk-guard.ts`, `hw-probe.ts`, `media-probe.ts`, `waveform.ts`, `proxy-manager.ts`, `sample-generator.ts`, `exporter.ts`, `server.ts`, and real FFmpeg QSV integration tests.
4. `apps/desktop`: theme tokens (`dark` + `light`), Zustand store, API client, TopBar, LeftToolPanel (Media/Audio/Proyek), ProgramMonitor, InspectorPanel, CanvasTimeline, ExportModal, App shell with keyboard shortcuts.
5. `EditAh.cmd` desktop launcher, full `test` + `typecheck` + `build`, live browser click-through verification (Dark/Light, Express/Pro, Sample Clip, Split/Unlink/Undo/Reload, Real QSV MP4 Export, Mobile viewport `390x844`).
