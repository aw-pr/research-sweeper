import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { hostConcentration, sharedPassages } from "../collation";
import { runSynthesisOptimised } from "../cli/synthesis";
import { computeFileNames, prepareOutputTarget, writeOutput } from "../output";
import { buildSynthesisPrompt } from "../prompts";
import { computeRunCost } from "../stats";
import { SYNTHESIS_TRUNCATION_WARNING } from "../stop-reason";
import type { LaneResult, ProviderAdapter, SweepConfig } from "../types";

const dirs: string[] = [];
function config(): SweepConfig {
  const outputDir = mkdtempSync(path.join(tmpdir(), "sweep-audit-"));
  dirs.push(outputDir);
  return { provider: "claude", topic: "Example", fromYear: 2023, toYear: 2026, lanes: ["tech", "academic"],
    outputDir, test: false, overwrite: false, depth: "standard", collate: true, collationModel: "claude-opus-5-5" };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.useRealTimers();
});
const lanes: LaneResult[] = (["tech", "academic"] as const).map(lane => ({
  lane, label: lane, narrative: "Developers were slower on these tasks despite reporting that they felt faster with assistance.",
  sources: [{ title: lane, significance: "The same trial", url: "https://example.org/" + lane }],
  tokensIn: 1, tokensOut: 2, model: "sample", rawText: "raw",
}));
const response = (markdown: string) => ({ markdown, tokensIn: 100, tokensOut: 200 });
function adapter(runSynthesis: ProviderAdapter["runSynthesis"]): ProviderAdapter {
  return { provider: "claude", getModels: (c: SweepConfig) => ({ lane: "lane", synthesis: c.synthesisModel ?? "normal" }), runSynthesis,
    requireApiKey: vi.fn(), runLane: vi.fn(), submitBatchLanes: vi.fn(), getBatchStatus: vi.fn(), collectBatchResults: vi.fn() };
}

describe("opt-in collation", () => {
  it("flags overlap without discarding disagreement or treating repeated wording as proof", () => {
    expect(sharedPassages(lanes)).toHaveLength(1);
    expect(sharedPassages([lanes[0]])).toEqual([]);
    const prompt = buildSynthesisPrompt({ ...config(), writing: { stage: "collation" } }, lanes, "sources");
    expect(prompt).toContain("tech/academic");
    expect(prompt).toContain('"id":"p1"');
    expect(prompt).toContain('"id":"a1"');
    expect(prompt).not.toContain("rawText");
  });

  it("reports shared hosts by source ID without conflating hosting with replication", () => {
    const sources = [lanes[0], { ...lanes[1], sources: [
      { ...lanes[1].sources[0], url: "https://www.EXAMPLE.org/second" },
      { title: "Missing", significance: "No URL" },
      { title: "Bad", significance: "Bad URL", url: "invalid" },
      { title: "Other", significance: "Different", url: "https://unrelated.org/" },
    ] }];
    expect(hostConcentration(sources)).toEqual({
      unclassified: 2, repeatedHosts: [{ host: "example.org", count: 2, ids: ["p1", "a1"] }],
    });
    const audit = buildSynthesisPrompt({ ...config(), writing: { stage: "collation" } }, sources, "sources");
    expect(audit).toContain('"ids":["p1","a1"]');
    expect(audit).toContain("removing a dominant source");
    expect(audit).toContain("missing perspectives");
    expect(audit).toContain("A repository may contain unrelated studies");
  });

  it("keeps the ordinary single call and gives an opted-in writer both inputs", async () => {
    const c = config();
    const calls: string[] = [];
    const provider = adapter(async (cfg, ls, name) => {
      calls.push(buildSynthesisPrompt(cfg, ls, name));
      return response(cfg.writing?.stage === "collation" ? "Evidence audit" : "Final");
    });
    await runSynthesisOptimised(provider, { ...c, collate: false }, lanes, "sources", true);
    expect(calls).toHaveLength(1);
    const result = await runSynthesisOptimised(provider, c, lanes, "sources", true);
    expect(calls).toHaveLength(3);
    expect(calls[2]).toContain("Evidence audit");
    expect(calls[2]).toContain(lanes[0].narrative);
    expect(calls[2]).toContain("700–900");
    expect(result.collation?.model).toBe(c.collationModel);
    const files = computeFileNames(c.topic);
    writeOutput(c, result.markdown, lanes, files, "normal", result);
    expect(readFileSync(path.join(c.outputDir, "collation-example.md"), "utf8")).toBe("Evidence audit");
    expect(readdirSync(c.outputDir).some(n => n.startsWith(".sweep-"))).toBe(false);
    expect(readFileSync(path.join(c.outputDir, "lanes/lanes-example.json"), "utf8")).not.toContain("Evidence audit");
    expect(() => prepareOutputTarget(c, files)).toThrow("collation-example.md");
  });

  it("resumes a pending second batch without paying for the audit twice", async () => {
    vi.useFakeTimers();
    const c = config();
    const submit = vi.fn().mockResolvedValueOnce("audit").mockResolvedValueOnce("writer");
    const provider = Object.assign(adapter(vi.fn()), {
      submitBatchSynthesis: submit,
      getBatchStatus: vi.fn().mockResolvedValueOnce({ status: "ended" }).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ status: "ended" }),
      collectBatchSynthesisResult: vi.fn(async (id: string) => response(id)),
    });
    const run = () => runSynthesisOptimised(provider, c, lanes, "sources");
    const failed = expect(run()).rejects.toThrow("offline");
    await vi.advanceTimersByTimeAsync(20000);
    await failed;
    const retry = run();
    await vi.advanceTimersByTimeAsync(10000);
    expect((await retry).markdown).toBe("writer");
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("stops after a truncated audit", async () => {
    const run = vi.fn(async () => response("partial" + SYNTHESIS_TRUNCATION_WARNING));
    await expect(runSynthesisOptimised(adapter(run), config(), lanes, "sources", true)).rejects.toThrow("Incomplete collation");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("charges the audit at its own rate and discount exactly once", () => {
    const models = { lane: "claude-sonnet-5-5", synthesis: "claude-fable-5-2" };
    const tokens = { lanesIn: 0, lanesOut: 0, synthesisIn: 0, synthesisOut: 1e6, totalIn: 0, totalOut: 2e6,
      collation: { tokensIn: 0, tokensOut: 1e6, reasoningOut: 5000, model: "claude-opus-5-5", batched: true } };
    expect(computeRunCost("claude", tokens, models, false, false)).toBe(50);
  });
});
