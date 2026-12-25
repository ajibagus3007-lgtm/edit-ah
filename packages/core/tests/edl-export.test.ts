import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyTransitionToAllScenes,
  createDefaultProject,
  generateCmx3600Edl,
  generateFcpxml,
  secondsToTicks,
  splitClipAtTick,
} from "../src/index.js";

describe("@editah/core Fase 6 — NLE timeline handoff (.EDL & .FCPXML)", () => {
  it("exports valid CMX 3600 EDL with SMPTE timecodes and transition notes", () => {
    let project = addAssetToTimeline(createDefaultProject("Reels & Shorts <Demo>"), {
      id: "vid-1",
      name: "talk_take_1.mp4",
      kind: "video",
      durationTicks: secondsToTicks(6),
      width: 1080,
      height: 1920,
      fps: 30,
      isVfr: false,
      hasAudio: true,
      sampleRate: 48000,
      sizeBytes: 2_000_000,
      hasProxy: false,
      proxyStatus: "none",
      createdAt: "2026-12-25T00:00:00.000Z",
    }).project;

    const c0 = project.tracks.find((t) => t.role === "main")!.clips[0].id;
    project = splitClipAtTick(project, c0, secondsToTicks(2.5)).project;
    project = applyTransitionToAllScenes(project, { type: "smoothleft", durationSec: 0.35 }).project;

    const edl = generateCmx3600Edl(project);
    expect(edl).toContain("TITLE: Reels & Shorts <Demo>");
    expect(edl).toContain("FCM: NON-DROP FRAME");
    expect(edl).toContain("001  TALKTAKE AA/V  C        00:00:00:00 00:00:02:15 00:00:00:00 00:00:02:15");
    expect(edl).toContain("002  TALKTAKE AA/V  C        00:00:02:15 00:00:06:00 00:00:02:15 00:00:06:00");
    expect(edl).toContain("* FROM CLIP NAME: talk_take_1.mp4");
    expect(edl).toContain("* TRANSITION IN: smoothleft (0.35s)");
  });

  it("exports valid XML-escaped FCPXML v1.9 with exact rational tick durations", () => {
    let project = addAssetToTimeline(createDefaultProject('Proyek "A&B"'), {
      id: "vid-xml",
      name: "clip&1.mp4",
      kind: "video",
      durationTicks: secondsToTicks(4),
      width: 1080,
      height: 1920,
      fps: 30,
      isVfr: false,
      hasAudio: true,
      sampleRate: 48000,
      sizeBytes: 1_000_000,
      hasProxy: false,
      proxyStatus: "none",
      createdAt: "2026-12-25T00:00:00.000Z",
    }).project;

    const xml = generateFcpxml(project);
    expect(xml).toContain('<fcpxml version="1.9">');
    expect(xml).toContain('name="Proyek &quot;A&amp;B&quot;"');
    expect(xml).toContain('name="clip&amp;1.mp4"');
    expect(xml).toContain('duration="960000/240000s"');
    expect(xml).toContain('<asset-clip name="clip&amp;1.mp4" ref="r2" offset="0/240000s" start="0/240000s" duration="960000/240000s"');
  });
});
