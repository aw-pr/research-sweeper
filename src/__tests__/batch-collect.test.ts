import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { assembleLaneResult, emptyLaneResult, finalizeLaneResults } from "../batch-collect";
import { STUB_MARKER, TRUNCATION_MARKER } from "../stop-reason";
import type { Lane, LaneDefinition, LaneResult } from "../types";

const definition: LaneDefinition = {
  label: "Frontier",
  outlets: ["Example"],
  searchFocus: "test",
  systemPrompt: "test",
};

/** Valid lane JSON matching parseLaneResponse's expected shape. */
function laneJson(narrative = "narrative text", sources = 1): string {
  return JSON.stringify({
    lane: "frontier",
    label: "Frontier",
    sources: Array.from({ length: sources }, (_, idx) => ({
      title: `Source ${idx}`,
      url: `https://example.com/${idx}`,
      date: "2026",
      outlet: "Example",
      significance: "test",
    })),
    narrative,
    model_context: "background knowledge",
  });
}

// Silence the module's console.log/warn narration during assertions.
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("assembleLaneResult", () => {
  it("builds a full LaneResult from parseable JSON, carrying only the extras provided", () => {
    const result = assembleLaneResult("frontier", definition, {
      rawText: laneJson("clean narrative", 2),
      tokensIn: 100,
      tokensOut: 50,
      model: "gemini-2.5-flash-lite",
      searchesFired: 3,
    });
    expect(result.lane).toBe("frontier");
    expect(result.label).toBe("Frontier");
    expect(result.sources).toHaveLength(2);
    expect(result.narrative).toBe("clean narrative");
    expect(result.model_context).toBe("background knowledge");
    expect(result.model).toBe("gemini-2.5-flash-lite");
    expect(result.searchesFired).toBe(3);
    // Extras not supplied must be absent, not undefined-valued.
    expect("reasoningOut" in result).toBe(false);
    expect("cacheCreateIn" in result).toBe(false);
    expect(result.truncated).toBeUndefined();
  });

  it("prefixes the narrative and sets truncated when the provider flagged truncation", () => {
    const result = assembleLaneResult("frontier", definition, {
      rawText: laneJson("partial findings"),
      tokensIn: 10,
      tokensOut: 5,
      model: "claude-haiku-4-5-20251001",
      truncated: true,
    });
    expect(result.truncated).toBe(true);
    expect(result.narrative.startsWith(TRUNCATION_MARKER)).toBe(true);
    expect(result.narrative).toContain("partial findings");
  });

  it("carries reasoning and cache extras through to the result", () => {
    const result = assembleLaneResult("frontier", definition, {
      rawText: laneJson(),
      tokensIn: 10,
      tokensOut: 5,
      model: "gpt-5.6-terra",
      reasoningOut: 42,
      cacheCreateIn: 7,
      cacheReadIn: 3,
    });
    expect(result.reasoningOut).toBe(42);
    expect(result.cacheCreateIn).toBe(7);
    expect(result.cacheReadIn).toBe(3);
  });

  it("falls back when the raw text is not parseable, still applying truncation and extras", () => {
    const result = assembleLaneResult("frontier", definition, {
      rawText: "this is not json",
      tokensIn: 10,
      tokensOut: 5,
      model: "gpt-5.6-terra",
      reasoningOut: 9,
      truncated: true,
    });
    expect(result.sources).toHaveLength(0);
    expect(result.narrative.startsWith(TRUNCATION_MARKER)).toBe(true);
    expect(result.reasoningOut).toBe(9);
    expect(result.truncated).toBe(true);
  });

  it("merges harvested sources with parsed sources, deduped by URL, model entries first", () => {
    const result = assembleLaneResult("frontier", definition, {
      rawText: laneJson("narrative", 1), // parsed source: https://example.com/0
      tokensIn: 10,
      tokensOut: 5,
      model: "claude-sonnet-5",
      harvestedSources: [
        { title: "Dup", url: "https://example.com/0/", significance: "from search" },
        { title: "Fresh", url: "https://harvested.com/x", significance: "from search" },
      ],
    });
    expect(result.sources.map((s) => s.url)).toEqual(["https://example.com/0", "https://harvested.com/x"]);
    expect(result.sources[0].significance).toBe("test"); // model entry's annotation survives
  });

  it("recovers sources from harvest when the model returned an empty sources array", () => {
    const result = assembleLaneResult("frontier", definition, {
      rawText: laneJson("narrative", 0), // model reported zero sources
      tokensIn: 10,
      tokensOut: 5,
      model: "claude-sonnet-5",
      harvestedSources: [{ title: "Only", url: "https://harvested.com/y", significance: "from search" }],
    });
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].title).toBe("Only");
  });
});

describe("emptyLaneResult", () => {
  it("produces a zero-token placeholder with the given narrative", () => {
    const result = emptyLaneResult("vc", "Venture Capital", "Batch result: errored", "model-x");
    expect(result).toEqual({
      lane: "vc",
      label: "Venture Capital",
      sources: [],
      narrative: "Batch result: errored",
      rawText: "",
      tokensIn: 0,
      tokensOut: 0,
      model: "model-x",
    });
  });
});

describe("finalizeLaneResults", () => {
  it("returns lanes in request order and fills missing lanes with a placeholder", () => {
    const present: LaneResult = emptyLaneResult("frontier", "Frontier", "ok", "m");
    const map = new Map<Lane, LaneResult>([["frontier", present]]);
    const lanes: Lane[] = ["frontier", "academic"];

    const results = finalizeLaneResults(lanes, map, "fallback-model", (l) => (l === "academic" ? "Academic" : l));

    expect(results).toHaveLength(2);
    expect(results[0]).toBe(present);
    expect(results[1].lane).toBe("academic");
    expect(results[1].label).toBe("Academic");
    expect(results[1].sources).toHaveLength(0);
    expect(results[1].model).toBe("fallback-model");
    expect(results[1].narrative).toContain("no collectable response");
  });
});

describe("assembleLaneResult stub detection", () => {
  const base = { tokensIn: 10, tokensOut: 20, model: "m" };

  it("marks a narrative that ends inside an unclosed cite tag", () => {
    const result = assembleLaneResult("frontier", definition, {
      ...base,
      rawText: laneJson('The report says <cite index="3-3,3-4">AI amplifies existing strengths', 0),
    });
    expect(result.stub).toBe(true);
    expect(result.narrative.startsWith(STUB_MARKER)).toBe(true);
    expect(result.parseMode).toBe("clean");
  });

  it("marks a long, sourced narrative that still ends inside an unclosed cite tag", () => {
    const narrative = `${"word ".repeat(200)}the report says <cite index="4-4">AI amplifies existing strengths`;
    const result = assembleLaneResult("frontier", definition, { ...base, rawText: laneJson(narrative, 3) });
    expect(result.stub).toBe(true);
  });

  it("leaves a narrative whose cite tags are all closed unmarked", () => {
    const narrative = `${"word ".repeat(200)}<cite index="1-1">a quoted finding</cite> and more prose.`;
    expect(assembleLaneResult("frontier", definition, { ...base, rawText: laneJson(narrative, 3) }).stub).toBeUndefined();
  });

  it("marks a short narrative with no model-reported sources even when search results were harvested", () => {
    const result = assembleLaneResult("frontier", definition, {
      ...base,
      rawText: laneJson("One short sentence.", 0),
      harvestedSources: [{ title: "Harvested", url: "https://example.com/h", date: "2026", outlet: "Example", significance: "Retrieved." }],
    });
    expect(result.stub).toBe(true);
    expect(result.sources).toHaveLength(1);
  });

  it("leaves a full narrative and a short but sourced narrative unmarked", () => {
    const full = assembleLaneResult("frontier", definition, { ...base, rawText: laneJson("word ".repeat(200), 0) });
    const sourced = assembleLaneResult("frontier", definition, { ...base, rawText: laneJson("Short but sourced.", 3) });
    expect(full.stub).toBeUndefined();
    expect(sourced.stub).toBeUndefined();
    expect(sourced.narrative).toBe("Short but sourced.");
  });
});
