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
    expect(buildSynthesisPrompt(config("deep"), [], "sources-test")).toContain("appropriate to the subject and audience");
    expect(buildLaneSystemPrefix(config("deep"))).toBe(SHARED_LANE_SCAFFOLDING);
  });
});

describe("narrative length by depth", () => {
  const cfg = (depth: "shallow" | "standard" | "deep") =>
    ({ provider: "claude", topic: "t", fromYear: 2024, toYear: 2026, lanes: ["academic"], depth, outputDir: "o", test: false, overwrite: false }) as import("../types").SweepConfig;

  it("gives deep lanes a target without requiring padding", () => {
    const prompt = buildLanePrompt("academic", cfg("deep"));
    expect(prompt).toContain("4–6 short paragraphs");
    expect(prompt).toContain("Be shorter when the evidence warrants it");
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

describe("evidence-led framing", () => {
  it("sets evidence standards without seeding outlets in any lane", () => {
    for (const name of Object.keys(LANE_CONFIG) as SweepConfig["lanes"]) {
      const prompt = [SHARED_LANE_SCAFFOLDING, LANE_CONFIG[name].systemPrompt, buildLanePrompt(name, config("deep"))].join("\n");
      expect(prompt).toContain("original-language");
      expect(prompt).not.toMatch(/POSSIBLE LEADS|DORA|Substack|arXiv|Bloomberg|DeepMind|Gartner/i);
      expect(prompt).toContain("checkable basis");
      expect(prompt).toContain("newer edition, correction or superseding study");
      expect(prompt).toContain("independent datasets and research programmes");
      expect(prompt).toContain("plausible confounders");
      expect(prompt).toContain("qualitative work");
      expect(prompt).toContain("overturn");
      expect(prompt).not.toMatch(/OUTLETS TO PRIORITISE|Substack is the primary|Primary outlet:|TARGET SOURCES|also include formal evaluation/i);
    }
  });

  it("checks commentary on its merits and preserves explicit review targets", () => {
    const blogs = LANE_CONFIG.blogs.systemPrompt;
    expect(blogs).toContain("verifiable artefacts");
    expect(blogs).toContain("unsupported opinion as a search lead only");
    expect(blogs).toContain("uncorroborated experience as one account");
    const brief = { ...config("deep"), topic: "Evaluate the DORA report" };
    expect(buildLanePrompt("blogs", brief)).toContain(brief.topic);
  });

  it("passes limitations to the writer without requiring collation", () => {
    const significance = "One maintainer observed fewer failures without a comparison group.";
    const prompt = buildSynthesisPrompt(config("standard"), [{
      lane: "blogs", label: "Blogs", narrative: "Case study", rawText: "",
      tokensIn: 0, tokensOut: 0, model: "test", sources: [{ title: "Field notes", significance }],
    }], "sources");
    expect(prompt).toContain(significance);
    expect(prompt).toContain("A search hit or title alone cannot support a finding");
  });

  it.each(["shallow", "standard", "deep", "mariana"] as const)("does not prescribe a conclusion for %s", depth => {
    const prompt = buildSynthesisPrompt({ ...config(depth), writing: { stage: "final", audit: "Audit marker" } }, [], "sources");
    expect(prompt).toContain("latest comparable original available by the cutoff");
    expect(prompt).toContain("Report consensus when warranted");
    expect(prompt).toContain("Require independent support before generalising");
    expect(prompt).toContain("qualitative and quantitative");
    expect(prompt).not.toMatch(/punchline|little playful|overhyped|underreported|weak signal|senior technology|\d–\d+ (?:items|thematic|substantive)|where sources alone are thin/i);
    const evidence = depth === "mariana" ? "Retained source register" : "## Available sources";
    expect(prompt).toContain(evidence);
    expect(prompt.indexOf("Audit marker")).toBeGreaterThan(prompt.indexOf(evidence));
    if (depth === "mariana") {
      expect(prompt).toContain("keeping current practice");
      expect(prompt).toContain("limits of generalisation");
      expect(prompt).not.toContain("at least two contrasting");
    } else {
      expect(prompt).toContain("Never use it to fill evidence gaps");
    }
  });
});
