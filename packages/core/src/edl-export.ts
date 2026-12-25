import { EditAhProject, TimelineClip } from "./schema.js";
import { TICKS_PER_SECOND } from "./timebase.js";

function toSmpteTimecode(ticks: number, fps: number): string {
  const safeFps = Math.max(1, Math.round(fps || 30));
  const totalFrames = Math.max(0, Math.round((ticks / TICKS_PER_SECOND) * safeFps));
  const ff = totalFrames % safeFps;
  const totalSec = Math.floor(totalFrames / safeFps);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeReelName(name: string, idx: number): string {
  const cleaned = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 8);
  return cleaned || `CLIP${String(idx + 1).padStart(3, "0")}`;
}

function getMainClips(project: EditAhProject): TimelineClip[] {
  const main = project.tracks.find((t) => t.role === "main");
  if (!main) return [];
  return [...main.clips].sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
}

/**
 * Generates a standard CMX 3600 EDL (non-drop frame) from the V1 Utama timeline
 * for handoff to Adobe Premiere Pro, DaVinci Resolve, or Avid Media Composer.
 */
export function generateCmx3600Edl(project: EditAhProject): string {
  const fps = project.settings.fps || 30;
  const title = (project.title || "EDITAH_TIMELINE").replace(/[\r\n]+/g, " ").trim();
  const lines: string[] = [`TITLE: ${title}`, "FCM: NON-DROP FRAME", ""];

  const mainClips = getMainClips(project);
  mainClips.forEach((clip, idx) => {
    const asset = project.assets[clip.assetId];
    const eventNum = String(idx + 1).padStart(3, "0");
    const reel = sanitizeReelName(asset?.name ?? clip.label, idx).padEnd(8, " ");
    const srcIn = toSmpteTimecode(clip.sourceInTicks, fps);
    const srcOut = toSmpteTimecode(clip.sourceOutTicks, fps);
    const recIn = toSmpteTimecode(clip.timelineStartTicks, fps);
    const recOut = toSmpteTimecode(clip.timelineStartTicks + clip.durationTicks, fps);
    const hasAudio = Boolean(asset?.hasAudio);
    const channel = hasAudio ? "AA/V" : "V   ";

    lines.push(`${eventNum}  ${reel} ${channel}  C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
    lines.push(`* FROM CLIP NAME: ${asset?.name ?? clip.label}`);
    if (clip.transitionIn && clip.transitionIn.type !== "none") {
      lines.push(`* TRANSITION IN: ${clip.transitionIn.type} (${clip.transitionIn.durationSec.toFixed(2)}s)`);
    }
    lines.push("");
  });

  return `${lines.join("\n").trimEnd()}\n`;
}

function ticksToRational(ticks: number): string {
  return `${Math.max(0, Math.round(ticks))}/${TICKS_PER_SECOND}s`;
}

/**
 * Generates a valid FCPXML v1.9 timeline document for DaVinci Resolve and Final Cut Pro.
 */
export function generateFcpxml(project: EditAhProject): string {
  const fps = Math.max(1, Math.round(project.settings.fps || 30));
  const width = project.settings.width || 1080;
  const height = project.settings.height || 1920;
  const mainClips = getMainClips(project);
  const totalTicks = mainClips.reduce(
    (max, c) => Math.max(max, c.timelineStartTicks + c.durationTicks),
    0
  );

  const usedAssetIds = Array.from(new Set(mainClips.map((c) => c.assetId)));
  const assetRefMap = new Map<string, string>();
  const resourceLines: string[] = [
    `    <format id="r1" name="FFVideoFormat${height}p${fps}" frameDuration="1/${fps}s" width="${width}" height="${height}" />`,
  ];

  usedAssetIds.forEach((assetId, idx) => {
    const asset = project.assets[assetId];
    const refId = `r${idx + 2}`;
    assetRefMap.set(assetId, refId);
    const safeName = escapeXml(asset?.name ?? assetId);
    const dur = ticksToRational(asset?.durationTicks ?? TICKS_PER_SECOND);
    const hasVideo = asset?.kind !== "audio" ? "1" : "0";
    const hasAudio = asset?.hasAudio ? "1" : "0";
    resourceLines.push(
      `    <asset id="${refId}" name="${safeName}" start="0s" duration="${dur}" hasVideo="${hasVideo}" hasAudio="${hasAudio}" format="r1">`
    );
    resourceLines.push(`      <media-rep kind="original-media" src="file:///${safeName}" />`);
    resourceLines.push("    </asset>");
  });

  const spineLines: string[] = mainClips.map((clip) => {
    const refId = assetRefMap.get(clip.assetId) ?? "r2";
    const name = escapeXml(clip.label);
    const offset = ticksToRational(clip.timelineStartTicks);
    const start = ticksToRational(clip.sourceInTicks);
    const duration = ticksToRational(clip.durationTicks);
    return `            <asset-clip name="${name}" ref="${refId}" offset="${offset}" start="${start}" duration="${duration}" tcFormat="NDF" />`;
  });

  const projTitle = escapeXml(project.title || "EditAh Timeline");
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE fcpxml>`,
    `<fcpxml version="1.9">`,
    `  <resources>`,
    ...resourceLines,
    `  </resources>`,
    `  <library>`,
    `    <event name="EditAh Export">`,
    `      <project name="${projTitle}">`,
    `        <sequence format="r1" duration="${ticksToRational(totalTicks)}" tcStart="0s" tcFormat="NDF">`,
    `          <spine>`,
    ...spineLines,
    `          </spine>`,
    `        </sequence>`,
    `      </project>`,
    `    </event>`,
    `  </library>`,
    `</fcpxml>`,
    ``,
  ].join("\n");
}
