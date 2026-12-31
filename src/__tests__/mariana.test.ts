import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import path from "path";
import { tmpdir } from "os";
import { buildLaneRequestParams, buildSynthesisRequestParams, ClaudeProvider } from "../providers/claude";
import { runSynthesisOptimised } from "../cli/synthesis";
import { buildSynthesisPrompt } from "../prompts";
import { diagramFigure, diagramFromToken, researchDiagram } from "../research-diagram";
import { computeFileNames, writeOutput } from "../output";
import { auditTimeline, checkMarianaLanes, configureMariana, diagramDot, finishMariana, preserveTimeline, renderSweepDiagram } from "../mariana";
import type { LaneResult, SweepConfig } from "../types";

const config: SweepConfig = { provider: "claude", claudeAuth: "api_key", topic: "Delivery", fromYear: 2023, toYear: 2026,
  depth: "mariana", lanes: ["academic"], test: false, overwrite: false, outputDir: "", briefing: "What should we do?",
  synthesisDirective: "Write for managers" };
const lanes: LaneResult[] = [{ lane: "academic", label: "Academic", narrative: "Measured results",
  sources: [{ title: "Trial", url: "https://example.org/trial", significance: "Randomised trial" }],
  model_context: "Unsourced guess", rawText: "Redundant payload", model: "sonnet", tokensIn: 2, tokensOut: 4 }];
const timeline = "```mermaid\ntimeline\n    title Milestones\n    H1 2024 : One\n    H2 2024 : Two\n    H1 2025 : Three\n```";
const audit = "Origin: a1\n\n" + timeline;
const paper = "# Decision\n\n## Overview\n\nRead [the trial](source:a1).\n\n## Plan\n\nTest a change.\n\n:::evidence Study limits\n\n| Study | Limit |\n|---|---|\n| Trial | Small |\n:::";
describe("Mariana deep", () => {
  it("uses the pilot models, ceilings, separate writer instructions and both inputs", () => {
    const provider = new ClaudeProvider();
    const c = { ...config };
    configureMariana(c);
    expect(provider.getModels(c, "batch")).toEqual({ lane: "claude-sonnet-5-6", synthesis: "claude-fable-5-2" });
    expect(c.collationModel).toBe("claude-opus-5-6");
    expect(buildLaneRequestParams(c, "academic")).toMatchObject({ max_tokens: 40000 });
    const first: SweepConfig = { ...c, writing: { stage: "collation" }, synthesisModel: c.collationModel };
    const final: SweepConfig = { ...c, writing: { stage: "final", audit } };
    expect(buildSynthesisRequestParams(first, lanes, "sources", c.collationModel!)).toMatchObject({ max_tokens: 64000, output_config: { effort: "high" } });
    expect(buildSynthesisRequestParams(final, lanes, "sources", c.synthesisModel!)).toMatchObject({ max_tokens: 96000, output_config: { effort: "high" } });
    expect(buildSynthesisPrompt(first, lanes, "sources")).toContain("```mermaid");
    const prompt = buildSynthesisPrompt(final, lanes, "sources");
    for (const text of [audit, "Measured results", "Randomised trial", "Write for managers", "What should we do?", "8,000", "worksheet", "counterexample"]) expect(prompt).toContain(text);
    expect(prompt).not.toMatch(/Unsourced guess|Redundant payload|1800–2400/);
  });

  it("respects explicit model pins and rejects unexpected billing routes", () => {
    const c = { ...config, synthesisModel: "writer", collationModel: "auditor" };
    configureMariana(c);
    expect([c.synthesisModel, c.collationModel]).toEqual(["writer", "auditor"]);
    for (const patch of [{ provider: "openai" }, { claudeAuth: undefined }, { claudeAuth: "claude_oauth" }, { test: true }]) {
      expect(() => configureMariana({ ...config, ...patch } as SweepConfig)).toThrow(/api-key/);
    }
    for (const patch of [{ sources: [] }, { stub: true }, { truncated: true }]) {
      expect(() => checkMarianaLanes(config, [{ ...lanes[0], ...patch }])).toThrow(/academic/);
    }
  });

  it.each(["| Date | Finding |\n|---|---|\n| 2025 | Test |", "```mermaid\nflowchart TD\n A --> B\n```", timeline + "\n\n" + timeline])(
    "preserves exactly one original timeline despite a table, flowchart or duplicate", extra => {
      const result = preserveTimeline(paper + "\n\n" + extra, audit);
      expect(result.split(timeline)).toHaveLength(2);
      expect(result.indexOf(timeline)).toBeLessThan(result.indexOf("## Plan"));
      expect(preserveTimeline(result, audit)).toBe(result);
    });
  it("rejects unresolved evidence and malformed timelines", () => {
    expect(() => finishMariana(paper.replace("a1", "a9"), audit, lanes)).toThrow("a9");
    expect(() => finishMariana(paper.replace("source:a1", "https://wrong.example"), audit, lanes)).toThrow("register");
    expect(() => auditTimeline("```mermaid\ntimeline\nno periods\n```")).toThrow("timeline");
    expect(() => finishMariana(paper.replace(":::evidence", "wrong"), audit, lanes)).toThrow("evidence");
  });

  it("handles a missing Graphviz installation without leaving a broken figure", () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("PATH", "");
    try {
      const result = finishMariana(paper + '\n\n```diagram\n{"steps":["Prepare","Review"]}\n```', audit, lanes);
      expect(result).not.toContain("```diagram");
      expect(result).toContain("Prepare → Review");
      expect(result).toContain('data-research-diagram="v1.');
      expect(result).not.toContain("<svg");
      expect(result).toContain("Test a change.");
      expect(warning).toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      warning.mockRestore();
    }
  });
  it("blocks a missing timeline before the second paid stage unless the audit explains the omission", async () => {
    const outputDir = mkdtempSync(path.join(tmpdir(), "mariana-"));
    try {
      const provider = new ClaudeProvider();
      const calls = vi.spyOn(provider, "runSynthesis").mockResolvedValue({ markdown: "no dates", tokensIn: 4, tokensOut: 2 });
      await expect(runSynthesisOptimised(provider, { ...config, outputDir }, lanes, "sources", true)).rejects.toThrow("Missing Mariana timeline");
      expect(calls).toHaveBeenCalledTimes(1);
    } finally { rmSync(outputDir, { recursive: true, force: true }); }
  });
  it("keeps the opening decision table readable on a narrow screen", () => {
    const table = "| Choice | Test | Owner |\n|---|---|---|\n| Hold | Risk | Lead |";
    expect(finishMariana(table + "\n\n" + paper, audit, lanes)).toContain('class="report-comparison"');
  });
  it("allows a justified timeline omission on an undated topic", async () => {
    const outputDir = mkdtempSync(path.join(tmpdir(), "mariana-"));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const provider = new ClaudeProvider();
      vi.spyOn(provider, "runSynthesis").mockImplementation(async cfg => ({
        markdown: cfg.writing?.stage === "collation" ? "NO_TIMELINE Only two datable events" : paper,
        tokensIn: 5, tokensOut: 10,
      }));
      const result = await runSynthesisOptimised(provider, { ...config, outputDir }, lanes, "sources", true);
      expect(result.markdown).not.toContain("## Timeline");
      expect(warning).toHaveBeenCalledWith(expect.stringContaining("omission reason"));
    } finally {
      warning.mockRestore();
      rmSync(outputDir, { recursive: true, force: true });
    }
  });
  it("limits diagram input to bounded text in two defined layouts", () => {
    expect(diagramDot('{"steps":["Design","Test"],"cycle":true}')).toContain("n1:e -> n0:e");
    expect(diagramDot(JSON.stringify({ steps: [{question:"Test?", no:"Check"}, {question:"Release?", no:"Wait"}],yes:"Go"}))).toContain("n1 -> outcome");
    expect(() => diagramDot('{"steps":["<img>","ok"]}')).toThrow();
    expect(() => diagramDot('{"steps":[]}')).toThrow();
  });
  it("round trips the versioned decision diagram and rejects incompatible inputs", () => {
    const spec = { steps: [{ question: "Ready?", no: "Wait" }, { question: "Safe?", no: "Stop" }], yes: "Go" };
    const diagram = researchDiagram(JSON.stringify(spec));
    expect(diagramFromToken(diagram.token)).toEqual(diagram);
    expect(diagram.dot).toContain('fillcolor="#253453"');
    expect(diagram.dot).not.toContain("rounded");
    expect(diagram.alt).toContain("Safe? No: Stop. Yes: Go");
    expect(() => diagramFromToken(diagram.token.replace("v1.", "v2."))).toThrow(/version/);
    expect(() => diagramDot(JSON.stringify({ ...spec, cycle: true }))).toThrow();
    expect(() => diagramDot('{"steps":["A","B"],"cycle":"false"}')).toThrow();
    const block = '\n\n```diagram\n{"steps":["Design","Test"]}\n```';
    expect(() => finishMariana(paper + block + block, audit, lanes)).toThrow(/single/);
  });
  it("writes one importable summary, a separate audit, clean cache, linked citations and collapsible detail", async () => {
    const outputDir = mkdtempSync(path.join(tmpdir(), "mariana-"));
    try {
      const c = { ...config, outputDir };
      const provider = new ClaudeProvider();
      const calls = vi.spyOn(provider, "runSynthesis").mockImplementation(async cfg => ({
        markdown: cfg.writing?.stage === "collation" ? audit : paper + '\n\n```diagram\n{"steps":["Design","Test"],"cycle":true}\n```', tokensIn: 5, tokensOut: 10,
      }));
      const files = computeFileNames(c.topic);
      const result = await runSynthesisOptimised(provider, c, lanes, files.sourcesName, true);
      expect(calls.mock.calls.map(([cfg]) => cfg.synthesisModel)).toEqual(["claude-opus-5-6", "claude-fable-5-2"]);
      const out = writeOutput(c, result.markdown, lanes, files, c.synthesisModel, result);
      const text = readFileSync(out.summaryPath, "utf8");
      for (const value of [timeline, "[the trial](https://example.org/trial)", '<details class="report-evidence">', "model_collation: claude-opus-5-6", "model_synthesis: claude-fable-5-2"]) expect(text).toContain(value);
      const token = /data-research-diagram="([^"]+)"/.exec(text)?.[1];
      expect(diagramFromToken(token ?? "").alt).toEqual("Design → Test → Design");
      expect(text).not.toContain("Origin: a1");
      expect(readFileSync(path.join(outputDir, "collation-delivery.md"), "utf8")).toEqual(audit);
    } finally { rmSync(outputDir, { recursive: true, force: true }); }
  });
});

describe("diagrams in ordinary sweeps", () => {
  const block = (json: string) => "```diagram\n" + json + "\n```";
  const draft = (...blocks: string[]) => ["## Key Findings", "Design, then test.", ...blocks, "## Open Questions", "None."].join("\n\n");

  it("asks standard and deep writers for an optional diagram and leaves shallow alone", () => {
    const base = { ...config, collate: false, writing: undefined };
    for (const depth of ["standard", "deep"] as const) {
      expect(buildSynthesisPrompt({ ...base, depth }, lanes, "sources-x")).toContain('language "diagram"');
    }
    expect(buildSynthesisPrompt({ ...base, depth: "shallow" }, lanes, "sources-x")).not.toContain('language "diagram"');
  });

  it("renders one versioned figure in place and keeps the surrounding prose", () => {
    const result = renderSweepDiagram(draft(block('{"steps":["Design","Test"],"cycle":true}')));
    expect(result).not.toContain("```diagram");
    expect(diagramFromToken(/data-research-diagram="([^"]+)"/.exec(result)?.[1] ?? "").alt).toEqual("Design → Test → Design");
    expect(result.indexOf("Design, then test.")).toBeLessThan(result.indexOf("<figure"));
    expect(result.indexOf("<figure")).toBeLessThan(result.indexOf("## Open Questions"));
  });

  it("drops an invalid or second diagram with a warning instead of failing the sweep", () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(renderSweepDiagram(draft(block('{"steps":["<img>","ok"]}')))).toEqual(draft());
      const two = renderSweepDiagram(draft(block('{"steps":["Design","Test"]}'), block('{"steps":["Build","Ship"]}')));
      expect(two.match(/<figure/g)).toHaveLength(1);
      expect(two).not.toContain("```diagram");
      // Without Graphviz the kept diagram also warns that its preview is unavailable.
      expect(warning.mock.calls.filter(([message]) => String(message).startsWith("Dropped a diagram"))).toEqual([
        [expect.any(String), "Diagram labels must be short plain text"],
        [expect.any(String), "Expected a single diagram"],
      ]);
    } finally { warning.mockRestore(); }
  });

  it("leaves a summary without a diagram byte for byte", () => {
    const plain = draft("```mermaid\ntimeline\n    2024 : First\n```") + "\n\n\nSpaced.\n";
    expect(renderSweepDiagram(plain)).toEqual(plain);
  });
});

describe("diagram display size", () => {
  const svg = (width: number, height: number) => `<svg width="${width}pt" height="${height}pt" viewBox="0 0 ${width} ${height}"><g/></svg>`;
  const diagram = researchDiagram('{"steps":["Design","Test"]}');

  it("sizes the preview and the linked image from the graph's own width at one scale", () => {
    expect(diagramFigure(diagram, svg(401, 526))).toContain("max-width:22.75rem;");
    expect(diagramFigure(diagram, svg(239, 463))).toContain("max-width:13.5625rem;");
    expect(diagramFigure(diagram, svg(401, 526), "/research-diagrams/x.svg")).toContain('alt="Design → Test" width="364" height="477"></a>');
    expect(diagramFigure(diagram, svg(239, 463), "/research-diagrams/x.svg")).toContain('width="217" height="420"');
  });

  it("keeps the figure when the size cannot be read", () => {
    expect(diagramFigure(diagram, "<svg><g/></svg>", "/research-diagrams/x.svg")).toContain('<img src="/research-diagrams/x.svg" alt="Design → Test"></a>');
    expect(diagramFigure(diagram, "")).toContain(">Design → Test<figcaption>");
  });
});
