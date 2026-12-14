import { LANE_CONFIG } from "../config";
import { describe, expect, it } from "vitest";
import { buildLanePrompt, buildLaneSystemPrefix, buildSynthesisPrompt, SHARED_LANE_SCAFFOLDING } from "../prompts";
import type { Depth, SweepConfig } from "../types";

function config(depth: Depth): SweepConfig {
  return {
    provider: "openai",
    topic: "Prompt budget test",
    fromYear: 2025,
    toYear: 2026,
    lanes: ["academic"],
    depth,
    outputDir: "research/prompt-budget-test",
    test: false,
    overwrite: false,
  };
}

describe("model_context prompt budget", () => {
  it("uses an empty model_context at shallow depth", () => {
    expect(buildLanePrompt("academic", config("shallow"))).toContain('Return an empty string ("") for "model_context".');
  });

  it("allows a single bounded paragraph at standard depth", () => {
    expect(buildLanePrompt("academic", config("standard"))).toContain("At most one short paragraph (about 80 words)");
  });

  it("allows a larger but bounded paragraph at deep depth", () => {
    expect(buildLanePrompt("academic", config("deep"))).toContain("At most one short paragraph (about 120 words)");
  });

  it("has no contradictory multi-paragraph model_context instruction", () => {
    expect(SHARED_LANE_SCAFFOLDING).not.toMatch(/3\s*[–-]\s*5 short paragraphs/);
    expect(SHARED_LANE_SCAFFOLDING).toContain("Follow the depth-specific budget");
  });
});

describe("brief directive placement", () => {
  const withDirectives = (): SweepConfig => ({
    ...config("deep"),
    laneDirective: "Act as an infrastructure architect. Retrieve numbers, not adjectives.",
    synthesisDirective: "Write as a technology strategist for senior decision-makers.",
  });

  it("carries the lane directive in the cached system prefix, not the per-lane message", () => {
    const cfg = withDirectives();
    expect(buildLaneSystemPrefix(cfg)).toContain("infrastructure architect");
    expect(buildLanePrompt("academic", cfg)).not.toContain("infrastructure architect");
  });

  it("keeps the lane directive out of the synthesis prompt and vice versa", () => {
    const cfg = withDirectives();
    const synthesis = buildSynthesisPrompt(cfg, [], "sources-test");
    expect(synthesis).toContain("technology strategist");
    expect(synthesis).not.toContain("infrastructure architect");
    expect(buildLaneSystemPrefix(cfg)).not.toContain("technology strategist");
  });

  it("keeps the output schema rules after the directive so they cannot be displaced", () => {
    const prefix = buildLaneSystemPrefix(withDirectives());
    expect(prefix.indexOf("## Output schema")).toBeLessThan(prefix.indexOf("infrastructure architect"));
    expect(prefix).toContain("keep the schema");
  });

  it("falls back to the default analyst persona with no directive", () => {
    expect(buildSynthesisPrompt(config("deep"), [], "sources-test")).toContain("senior technology research analyst");
    expect(buildLaneSystemPrefix(config("deep"))).toBe(SHARED_LANE_SCAFFOLDING);
  });
});

describe("narrative length by depth", () => {
  const cfg = (depth: "shallow" | "standard" | "deep") =>
    ({ provider: "claude", topic: "t", fromYear: 2024, toYear: 2026, lanes: ["academic"], depth, outputDir: "o", test: false, overwrite: false }) as import("../types").SweepConfig;

  it("asks deep lanes for several paragraphs and rules out a single one", () => {
    const prompt = buildLanePrompt("academic", cfg("deep"));
    expect(prompt).toContain("4–6 short paragraphs");
    expect(prompt).toContain("A single paragraph is incomplete");
  });

  it("keeps shallow lanes short", () => {
    expect(buildLanePrompt("academic", cfg("shallow"))).toContain("1–2 short paragraphs");
  });

  it("leaves no fixed paragraph count in the cached scaffolding", () => {
    expect(SHARED_LANE_SCAFFOLDING).not.toMatch(/2–4 (short )?paragraphs/);
  });
});

describe("evidence-led time framing", () => {
  it("keeps the requested historical period without prescribing a recent turning point", () => {
    const fixedFrame = /(?:past|last) (?:18|eighteen) months|(?:defining|key) shift/i;
    for (const depth of ["shallow", "standard", "deep", "mariana"] as const) {
      const historical = { ...config(depth), fromYear: 1990, toYear: 2005 };
      const writer = depth === "mariana"
        ? { ...historical, writing: { stage: "final" as const, audit: "No trend established." } }
        : historical;
      const lane = buildLanePrompt("academic", historical);
      expect(lane).toContain("1990–2005");
      for (const prompt of [buildLaneSystemPrefix(historical), LANE_CONFIG.academic.systemPrompt, lane,
        buildSynthesisPrompt(writer, [], "sources"),
        buildSynthesisPrompt({ ...historical, writing: { stage: "collation" } }, [], "sources")]) {
        expect(prompt).not.toMatch(fixedFrame);
      }
    }
  });

  it("preserves an explicit comparison window in the brief", () => {
    const brief = { ...config("deep"), briefing: "Compare the last 18 months with the preceding period." };
    expect(buildLanePrompt("academic", brief)).toContain(brief.briefing);
    expect(buildSynthesisPrompt(brief, [], "sources")).toContain(brief.briefing);
  });
});
