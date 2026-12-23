# Design System & Direction: Edit Ah!

**Product:** Edit Ah! (Desktop Video Editor, Mobile V2 Ready)  
**Design Inspiration:** CapCut clarity and speed + Adobe Premiere Pro precision layout (explicitly **no** DaVinci Resolve bottom-page bar or node graph clutter).  
**Dials:** `ENERGY 2 (Balanced Craft)` / `RHYTHM 2 (Clean Structural)` / `MOTION 1 (Functional Feedback Only)`

---

## 1. Visual Direction & R-31 Design Rationales

- **Palette (Max 2 neutral families + 1 functional brand accent):** Neutral slate-charcoal / warm paper surfaces keep focus on the user's video frame so color grading and exposure judgments stay accurate; a single energetic orange accent marks active timeline selection, playhead, and primary actions.
- **No AI Slop Defaults:** No blue-purple gradients, no glowing borders, no stacked glassmorphism, no decorative pill eyebrows, no em dashes in copy.
- **Typography:** `Plus Jakarta Sans` (humanist sans with clear Indonesian readability at compact `12px–13px` UI density, falling back to `Segoe UI`) + `JetBrains Mono` strictly for tabular numeric timecodes, dB meters, and frame counts (`font-variant-numeric: tabular-nums`, falling back to `Consolas`).
- **Layout:** Clean 4-zone NLE workbench (TopBar `44px`, Left Tool Drawer `276px`, Center Program Monitor, Right Contextual Inspector `272px` shown in Pro mode or when a clip is selected, Bottom Virtualized 60fps Canvas Timeline `232px`).
- **Radius Hierarchy:** `4px` on timeline clip blocks (sharp editing edges), `6px` on buttons/inputs, `8px` on cards/containers, `10px` on modals.

---

## 2. Color Tokens (Both Themes Ship Fully Tested)

### Dark Theme (`data-theme="dark"` — Default for video editing)
| Token | Hex | Purpose & Contrast Check |
|---|---|---|
| `--bg-app` | `#101215` | Deep neutral app canvas |
| `--bg-panel` | `#171A1F` | Topbar, drawers, inspector panels |
| `--bg-elevated` | `#1F242B` | Active inputs, hover rows, modal cards |
| `--bg-canvas` | `#0B0C0E` | Video monitor surround & timeline well |
| `--border` | `#2A3038` | Crisp 1px panel separators |
| `--text-primary` | `#F3F4F6` | Primary text (`~16.2:1` on `--bg-panel`) |
| `--text-secondary` | `#B0B8C4` | Secondary labels (`~8.2:1` on `--bg-panel`) |
| `--text-muted` | `#848E9C` | Hints & ruler ticks (`~4.9:1` on `--bg-panel`) |
| `--accent` | `#F97316` | Primary button, playhead, active selection |
| `--accent-hover` | `#FB923C` | Hover state for primary accent |
| `--accent-ink` | `#111214` | Text on `--accent` (`~6.9:1` WCAG AA+) |
| `--track-video` | `#2563EB` | Main video clip block (`V1/V2`) |
| `--track-audio` | `#0D9488` | Audio clip block (`A1/A2`) |
| `--danger` | `#EF4444` | Delete / destructive / clip warning |
| `--success` | `#22C55E` | Verified export / healthy disk badge |

### Light Theme (`data-theme="light"` — Crisp Daylight Studio)
| Token | Hex | Purpose & Contrast Check |
|---|---|---|
| `--bg-app` | `#E8ECF1` | Neutral studio desk canvas |
| `--bg-panel` | `#F8F9FB` | Topbar, drawers, inspector panels |
| `--bg-elevated` | `#FFFFFF` | Active inputs, hover cards, modals |
| `--bg-canvas` | `#DFE4EC` | Monitor surround & timeline well |
| `--border` | `#C8D0DC` | Crisp 1px structural dividers |
| `--text-primary` | `#111827` | Primary text (`~16.8:1` on `--bg-panel`) |
| `--text-secondary` | `#374151` | Secondary labels (`~9.8:1` on `--bg-panel`) |
| `--text-muted` | `#525E70` | Hints & ruler ticks (`~6.1:1` on `--bg-panel`) |
| `--accent` | `#C2410C` | Accessible burnt-orange primary accent |
| `--accent-hover` | `#9A3412` | Hover state for primary accent |
| `--accent-ink` | `#FFFFFF` | Text on `--accent` (`~5.1:1` WCAG AA) |
| `--track-video` | `#1D4ED8` | Main video clip block (`V1/V2`) |
| `--track-audio` | `#0F766E` | Audio clip block (`A1/A2`) |
| `--danger` | `#B91C1C` | Delete / destructive / clip warning |
| `--success` | `#15803D` | Verified export / healthy disk badge |

---

## 3. Copy & UX Rules
- Plain Indonesian creator language (matching user preference), zero buzzwords, zero em dashes (`—`).
- Every visible button performs a real action. Features reserved for M2 to M4 are not rendered as dead controls in M1.
- Express Mode hides dense track inspector controls until a clip is selected; Pro Mode keeps Inspector and full track controls visible.
