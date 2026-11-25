import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { retryStubLanes } from "../cli/batches";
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
