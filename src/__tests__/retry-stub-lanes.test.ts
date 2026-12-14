import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { capLaneSourcesByDepth, rerunLanes, retryStubLanes, warnThinLanes } from "../cli/synthesis";
import type { LaneResult, ProviderAdapter, SweepConfig } from "../types";

const source = { title: "S", url: "https://example.com/s", date: "2026", outlet: "Example", significance: "test" };

function lane(overrides: Partial<LaneResult>): LaneResult {
  return { lane: "tech", label: "Tech", sources: [source], narrative: "full narrative", rawText: "", tokensIn: 1, tokensOut: 1, model: "m", ...overrides };
}

function providerReturning(result: LaneResult) {
  const runLane = vi.fn().mockResolvedValue(result);
  return { provider: { runLane } as unknown as ProviderAdapter, runLane };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("retryStubLanes", () => {
  const config = {} as SweepConfig;

  it("replaces a stub lane with a healthy retry and leaves other lanes untouched", async () => {
    const healthy = lane({ lane: "blogs", label: "Blogs" });
    const retried = lane({ narrative: "retried narrative" });
    const { provider, runLane } = providerReturning(retried);

    const out = await retryStubLanes(provider, config, [healthy, lane({ stub: true, narrative: "cut" })]);

    expect(runLane).toHaveBeenCalledTimes(1);
    expect(runLane).toHaveBeenCalledWith(config, "tech");
    expect(out).toEqual([healthy, retried]);
  });

  it("keeps the marked stub when the retry is also a stub", async () => {
    const stub = lane({ stub: true, narrative: "cut" });
    const { provider } = providerReturning(lane({ stub: true, narrative: "cut again" }));

    expect(await retryStubLanes(provider, config, [stub])).toEqual([stub]);
  });

  it("keeps the marked stub when the retry throws, without failing the run", async () => {
    const stub = lane({ stub: true, narrative: "cut" });
    const provider = { runLane: vi.fn().mockRejectedValue(new Error("529 overloaded")) } as unknown as ProviderAdapter;

    expect(await retryStubLanes(provider, config, [stub])).toEqual([stub]);
  });
});

describe("rerunLanes", () => {
  const config = {} as SweepConfig;

  it("swaps in only the named lane", async () => {
    const blogs = lane({ lane: "blogs", label: "Blogs" });
    const fresh = lane({ narrative: "fresh narrative", sources: [{ ...source, url: "https://example.com/fresh" }] });
    const { provider, runLane } = providerReturning(fresh);

    expect(await rerunLanes(provider, config, [blogs, lane({ stub: true })], ["tech"])).toEqual([blogs, fresh]);
    expect(runLane).toHaveBeenCalledTimes(1);
  });

  it("drops a rerun lane's overlaps so cached lanes after it keep their sources", async () => {
    const shared = { ...source, url: "https://example.com/shared" };
    const own = { ...source, url: "https://example.com/own" };
    const cached = lane({ lane: "blogs", label: "Blogs", sources: [shared] });
    const { provider } = providerReturning(lane({ lane: "financial", sources: [shared, own] }));

    const out = await rerunLanes(provider, config, [lane({ lane: "financial", stub: true }), cached], ["financial"]);

    expect(out[0].sources).toEqual([own]);
    expect(capLaneSourcesByDepth({ depth: "deep" } as SweepConfig, out)[1].sources).toEqual([shared]);
  });

  it("keeps the cached lane when the rerun is unusable", async () => {
    const cached = lane({ narrative: "cached" });
    const { provider } = providerReturning(lane({ sources: [] }));

    expect(await rerunLanes(provider, config, [cached], ["tech"])).toEqual([cached]);
  });

  it("rejects a lane that is not part of the run", async () => {
    const { provider } = providerReturning(lane({}));

    await expect(rerunLanes(provider, config, [lane({})], ["vc"])).rejects.toThrow(/not in this run/);
  });
});

describe("warnThinLanes", () => {
  const deep = { depth: "deep" } as SweepConfig;

  it("warns for a short complete narrative and names the lane to re-run", () => {
    warnThinLanes(deep, [lane({ narrative: "x".repeat(900) }), lane({ lane: "blogs", label: "Blogs", narrative: "x".repeat(3000) })]);
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(console.warn).mock.calls[0][0]).toContain("--rerun-lanes tech");
  });

  it("stays quiet for stub and truncated lanes, which carry their own warnings, and at shallow depth", () => {
    warnThinLanes(deep, [lane({ narrative: "short", stub: true }), lane({ narrative: "short", truncated: true })]);
    warnThinLanes({ depth: "shallow" } as SweepConfig, [lane({ narrative: "short" })]);
    expect(console.warn).not.toHaveBeenCalled();
  });
});

describe("capLaneSourcesByDepth URL cleaning", () => {
  it("does not reserve a URL dropped beyond the cap, in either lane order", () => {
    const first = Array.from({ length: 5 }, (_, i) => ({ ...source, url: "https://example.com/" + i }));
    const financial = lane({ lane: "financial", sources: [...first, { ...source, url: source.url + "?utm_source=press" }] });
    const academic = lane({ lane: "academic" });
    for (const input of [[financial, academic], [academic, financial]]) {
      const out = capLaneSourcesByDepth({ depth: "shallow" } as SweepConfig, input);
      expect(out.find(l => l.lane === "academic")?.sources).toEqual([source]);
      expect(out.find(l => l.lane === "financial")?.sources).toEqual(first);
    }
  });

  it("fills a lane past duplicate rows and counts sources without URLs towards its cap", () => {
    const more = Array.from({ length: 5 }, (_, i) => ({ ...source, url: "https://example.com/" + i }));
    const offline = { ...source, url: undefined };
    const out = capLaneSourcesByDepth({ depth: "shallow" } as SweepConfig, [
      lane({ lane: "financial" }), lane({ sources: [source, offline, ...more] }),
      lane({ lane: "academic", sources: [more[4]] }),
    ]);
    expect(out[1].sources).toEqual([offline, ...more.slice(0, 4)]);
    expect(out[2].sources).toEqual([more[4]]);
  });

  it("strips session and campaign parameters from stored URLs, including ones glued to the path", () => {
    const urls = [
      "https://a.example/post&gsessionid=abc123",
      "https://b.example/post?utm_source=x&id=7",
      "https://c.example/post?id=7&utm_medium=y#top",
      "https://d.example/post?gclid=z",
    ];
    const [result] = capLaneSourcesByDepth({ depth: "deep" } as SweepConfig, [lane({ sources: urls.map((url) => ({ ...source, url })) })]);
    expect(result.sources.map((s) => s.url)).toEqual([
      "https://a.example/post",
      "https://b.example/post?id=7",
      "https://c.example/post?id=7#top",
      "https://d.example/post",
    ]);
  });
});
