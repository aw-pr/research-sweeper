// Synthesis orchestration shared by the sync run, batch resume, and
// --re-synthesise flows.

import { createHash } from "crypto";
import { configureMariana, auditTimeline, checkMarianaLanes, finishMariana, renderSweepDiagram } from "../mariana";
import { buildSynthesisPrompt } from "../prompts";
import * as fs from "fs";
import * as path from "path";
import { DEPTH_CONFIG } from "../config";
import { researchRoot } from "../env";
import { loadJob } from "../jobs";
import { normaliseUrlKey, stripTrackingParams } from "../lane-schema";
import { computeFileNames, writeOutput } from "../output";
import { createProvider } from "../providers";
import { appendRunStats, buildRunStats, claudeWebSearchCalls, collectParseModes, warnUnpricedModels } from "../stats";
import { SYNTHESIS_TRUNCATION_WARNING, thinNarrativeFloor } from "../stop-reason";
import { CollationUsage, Lane, LaneResult, Provider, ProviderAdapter, SweepConfig, TokenBreakdown } from "../types";
import { AuthOverrides } from "./auth-flags";

export function capLaneSourcesByDepth(config: SweepConfig, laneResults: LaneResult[]): LaneResult[] {
  const maxSources = DEPTH_CONFIG[config.depth].sourcesPerLane;
  const seenUrls = new Set<string>();
  return laneResults.map((result) => {
    const sources: LaneResult["sources"] = [];
    for (const source of result.sources) {
      // Only a retained source may claim a URL from a later lane.
      if (sources.length >= maxSources) break;
      if (!source.url) {
        sources.push(source);
        continue;
      }
      const url = stripTrackingParams(source.url);
      const key = normaliseUrlKey(url);
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      sources.push({ ...source, url });
    }
    return { ...result, sources };
  });
}

// A lane that parsed and has sources can still under-write its narrative.
// The text is valid, so this only tells the operator which lanes to consider
// for --rerun-lanes.
export function warnThinLanes(config: SweepConfig, laneResults: LaneResult[]): void {
  for (const result of laneResults) {
    if (result.stub || result.truncated) continue;
    const floor = thinNarrativeFloor(result.narrative, config.depth);
    if (floor === null) continue;
    console.warn(
      `  [${result.label}] Warning: thin narrative (${result.narrative.trim().length} characters, ${config.depth} lanes usually exceed ${floor}); consider --re-synthesise <folder> --rerun-lanes ${result.lane}`
    );
  }
}

const SYNTHESIS_BATCH_SUCCESS_STATUSES = new Set(["completed", "ended"]);
// Provider adapters normalise their native states into this small shared set.
// Do not poll arbitrary values: a new terminal state must fail visibly rather
// than keep an expensive run alive forever.
const SYNTHESIS_BATCH_IN_PROGRESS_STATUSES = new Set([
  "validating",
  "pending",
  "queued",
  "in_progress",
  "running",
  "finalizing",
  "cancelling",
  "canceling",
]);

type Pass = Awaited<ReturnType<ProviderAdapter["runSynthesis"]>> & { batched: boolean };
type Report = Pass & { collation?: CollationUsage; audit?: string; checkpoints?: string[] };

export async function runSynthesisOptimised(
  provider: ProviderAdapter, config: SweepConfig, lanes: LaneResult[], sourcesName: string, sync = false
): Promise<Report> {
  configureMariana(config);
  if (config.depth === "mariana") checkMarianaLanes(config, lanes);
  if (!config.collate) {
    const pass = await runPass(provider, config, lanes, sourcesName, sync);
    return { ...pass, markdown: renderSweepDiagram(pass.markdown) };
  }
  fs.mkdirSync(config.outputDir, { recursive: true });
  const checkpoints: string[] = [];
  const auditConfig: SweepConfig = {
    ...config, writing: { stage: "collation" }, synthesisModel: config.collationModel ?? config.synthesisModel,
  };
  const model = provider.getModels(auditConfig, sync ? "sync" : "batch").synthesis;
  warnUnpricedModels(config.provider, { lane: model, synthesis: model });
  console.log("  [Collation] Checking independent evidence with " + model);
  const { markdown: audit, ...usage } = await runPass(provider, auditConfig, lanes, sourcesName, sync, checkpoints);
  if (config.depth === "mariana" && !auditTimeline(audit)) {
    if (!/^NO_TIMELINE\b.+/m.test(audit)) throw new Error("Missing Mariana timeline or omission reason. Review " + checkpoints[0]);
    console.warn("Mariana collation has no timeline. Check the omission reason before publishing.");
  }
  const finalConfig: SweepConfig = { ...config, writing: { stage: "final", audit } };
  const result = await runPass(provider, finalConfig, lanes, sourcesName, sync, checkpoints);
  let markdown = result.markdown;
  if (config.depth === "mariana") {
    try {
      markdown = finishMariana(markdown, audit, lanes);
    } catch (error) {
      throw new Error(`${(error as Error).message}. Review the saved draft in ${checkpoints[1]} before retrying.`);
    }
  } else {
    markdown = renderSweepDiagram(markdown);
  }
  return { ...result, markdown, audit, collation: { model, ...usage }, checkpoints };
}

// Key each pending call by the exact input and route. A failed poll or an
// interrupted final stage must not submit a second paid collation on resume.
async function runPass(
  provider: ProviderAdapter, config: SweepConfig, lanes: LaneResult[], sourcesName: string,
  sync: boolean, checkpoints?: string[]
): Promise<Pass> {
  const batch = !sync && !usesSyncOnlyAuth(config) && !!provider.submitBatchSynthesis && !!provider.collectBatchSynthesisResult;
  const invoke = async (id?: string, submitted?: (id: string) => void): Promise<Pass> => {
    if (!batch) return { ...(await provider.runSynthesis(config, lanes, sourcesName)), batched: false };
    const batchId = id ?? await provider.submitBatchSynthesis!(config, lanes, sourcesName);
    if (!id) submitted?.(batchId);
    console.log("  [" + (config.writing?.stage ?? "Synthesis") + "] Batch " + batchId);
    return collectSynthesis(provider, batchId);
  };
  if (!checkpoints) return invoke();

  const fingerprint = createHash("sha256").update(JSON.stringify([
    provider.provider, provider.getModels(config, batch ? "batch" : "sync").synthesis, batch,
    config.claudeAuth, config.openaiAuth, config.geminiAuth, config.depth,
    buildSynthesisPrompt(config, lanes, sourcesName),
  ])).digest("hex");
  const file = path.join(config.outputDir, ".sweep-" + config.writing!.stage + "-" + fingerprint + ".json");
  checkpoints.push(file);
  const save = (state: { batchId?: string; result?: Pass }) => {
    fs.writeFileSync(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  };
  const saved: { batchId?: string; result?: Pass } = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const result = saved.result ?? await invoke(saved.batchId, batchId => {
    saved.batchId = batchId;
    save(saved);
  });
  save({ batchId: saved.batchId, result });
  if (!result.markdown.trim() || result.markdown.includes(SYNTHESIS_TRUNCATION_WARNING.trim())) {
    throw new Error("Incomplete " + config.writing!.stage + " saved in " + file + ". Review before retrying.");
  }
  return result;
}

async function collectSynthesis(provider: ProviderAdapter, synthBatchId: string): Promise<Pass> {
  const pollMs = 10_000;

  while (true) {
    await new Promise((resolve) => setTimeout(resolve, pollMs));
    const status = await provider.getBatchStatus(synthBatchId);
    if (SYNTHESIS_BATCH_SUCCESS_STATUSES.has(status.status)) break;
    if (!SYNTHESIS_BATCH_IN_PROGRESS_STATUSES.has(status.status)) {
      throw new Error(`Synthesis batch ${synthBatchId} ended with status "${status.status}".`);
    }
    console.log(`  [Synthesis] Waiting... (${status.status})`);
  }

  console.log("  [Synthesis] Collecting result...");
  const result = await provider.collectBatchSynthesisResult!(synthBatchId);
  console.log(`  [Synthesis] Complete (${result.tokensIn.toLocaleString()} in / ${result.tokensOut.toLocaleString()} out)`);
  return { ...result, batched: true };
}

export function usesSyncOnlyAuth(config: SweepConfig): boolean {
  return config.openaiAuth === "codex_cli" || config.claudeAuth === "claude_oauth" || config.geminiAuth === "gemini_oauth";
}

export function withBatchApiKeyAuth(config: SweepConfig, provider: Provider): SweepConfig {
  if (provider === "openai") return { ...config, openaiAuth: "api_key" };
  if (provider === "claude") return { ...config, claudeAuth: "api_key" };
  if (provider === "gemini") return { ...config, geminiAuth: "api_key" };
  return config;
}

// A stub lane (see isLaneStub) is a model slip, not a provider failure, so the
// batch reports it as succeeded and --resubmit-failed cannot see it. One
// synchronous retry at collection time is cheaper than a synthesis built on a
// missing lane; a second stub is kept, marked, for the summary warning.
export async function retryStubLanes(provider: ProviderAdapter, config: SweepConfig, laneResults: LaneResult[]): Promise<LaneResult[]> {
  return Promise.all(
    laneResults.map(async (result) => {
      if (!result.stub) return result;
      console.log(`  [${result.label}] Retrying stub lane synchronously...`);
      const retry = await provider.runLane(config, result.lane).catch((error: unknown) => {
        console.warn(`  [${result.label}] Warning: stub retry failed: ${error}`);
        return null;
      });
      if (!retry || retry.stub || retry.sources.length === 0) {
        console.warn(`  [${result.label}] Warning: retry did not produce a usable lane — keeping the marked stub`);
        return result;
      }
      return retry;
    })
  );
}

// Re-runs the named lanes synchronously and swaps them into a cached lane set,
// so one bad lane does not need a scratch folder and a hand merge. A rerun that
// comes back as a stub or without sources leaves the cached lane in place.
export async function rerunLanes(provider: ProviderAdapter, config: SweepConfig, laneResults: LaneResult[], names: Lane[]): Promise<LaneResult[]> {
  const unknown = names.filter((name) => !laneResults.some((result) => result.lane === name));
  if (unknown.length > 0) throw new Error(`--rerun-lanes: ${unknown.join(", ")} not in this run (lanes: ${laneResults.map((result) => result.lane).join(", ")})`);
  // Cached lanes are already capped, so a fresh lane's uncapped list must not
  // claim their URLs in the global dedup: they would lose sources with nothing
  // left to backfill from. The fresh lane gives way instead.
  const cachedUrls = new Set(
    laneResults
      .filter((result) => !names.includes(result.lane))
      .flatMap((result) => result.sources.flatMap((source) => (source.url ? [normaliseUrlKey(source.url)] : [])))
  );
  return Promise.all(
    laneResults.map(async (result) => {
      if (!names.includes(result.lane)) return result;
      const fresh = await provider.runLane(config, result.lane);
      if (fresh.stub || fresh.sources.length === 0) {
        console.warn(`  [${result.label}] Warning: rerun did not produce a usable lane — keeping the cached one`);
        return result;
      }
      return { ...fresh, sources: fresh.sources.filter((source) => !source.url || !cachedUrls.has(normaliseUrlKey(source.url))) };
    })
  );
}


export interface ModelOverrides {
  depth?: SweepConfig["depth"];
  collate?: boolean;
  collationModel?: string;
  synthesisModel?: string;
  rerunLanes?: Lane[];
}

export async function reSynthesise(folder: string, batchId?: string, authOverrides: AuthOverrides = {}, modelOverrides: ModelOverrides = {}): Promise<void> {
  const outputDir = path.join(researchRoot(), folder);
  const lanesDir = path.join(outputDir, "lanes");
  let config: SweepConfig;
  let lanes: LaneResult[];
  let source: string;

  const jsonFiles = fs.existsSync(lanesDir) ? fs.readdirSync(lanesDir).filter((file) => file.startsWith("lanes-") && file.endsWith(".json")) : [];
  if (jsonFiles.length > 0) {
    ({ config, lanes } = JSON.parse(fs.readFileSync(path.join(lanesDir, jsonFiles[0]), "utf-8")));
    config.provider = config.provider || "claude";
    // The cached config is output metadata, not authority for where a new
    // synthesis should be written. It may have been sanitised for publishing.
    config.outputDir = outputDir;
    source = "local cache";
  } else if (batchId) {
    const job = loadJob(batchId);
    const collectionConfig = withBatchApiKeyAuth({ ...job.config, outputDir }, job.provider);
    const provider = createProvider(job.provider);
    config = { ...job.config, outputDir };
    provider.requireApiKey(collectionConfig);
    const collected = await provider.collectBatchResults(batchId, collectionConfig.lanes, provider.getModels(collectionConfig, "batch").lane);
    lanes = capLaneSourcesByDepth(collectionConfig, await retryStubLanes(provider, collectionConfig, collected));
    source = `${job.provider} API (cached locally for future use)`;
  } else {
    throw new Error(`No lane cache found for "${folder}". Provide --from-batch <batchId> for pre-cache runs.`);
  }

  if (authOverrides.claudeAuth) config.claudeAuth = authOverrides.claudeAuth;
  if (authOverrides.geminiAuth) config.geminiAuth = authOverrides.geminiAuth;
  if (authOverrides.openaiAuth) config.openaiAuth = authOverrides.openaiAuth;
  if (modelOverrides.depth && modelOverrides.depth !== config.depth) {
    if (modelOverrides.depth !== "mariana") throw new Error("Cached sweeps can only change depth to mariana");
    config.depth = "mariana";
    config.synthesisModel = undefined;
  }
  if (modelOverrides.collate) config.collate = true;
  if (modelOverrides.collationModel) config.collationModel = modelOverrides.collationModel;
  delete config.writing;
  if (modelOverrides.synthesisModel) config.synthesisModel = modelOverrides.synthesisModel;
  configureMariana(config);
  const provider = createProvider(config.provider);
  const rerun = modelOverrides.rerunLanes ?? [];
  if (rerun.length > 0) {
    console.log(`Re-running lane(s): ${rerun.join(", ")}`);
    lanes = await rerunLanes(provider, config, lanes, rerun);
  }
  lanes = capLaneSourcesByDepth(config, lanes);
  warnThinLanes(config, lanes);
  const files = computeFileNames(config.topic);
  const synthesisModel = provider.getModels(config, "sync").synthesis;
  console.log(`
Re-synthesise
-------------
Provider: ${config.provider}
Topic:    ${config.topic}
Folder:   ${folder}
Lanes:    ${lanes.length} (${lanes.map((lane) => lane.label).join(", ")})
Depth:    ${config.depth}
Source:   ${source}
`);
  const synthesis = await runSynthesisOptimised(provider, config, lanes, files.sourcesName);
  const output = writeOutput(config, synthesis.markdown, lanes, files, synthesisModel, { audit: synthesis.audit, checkpoints: synthesis.checkpoints, allowOverwrite: true });
  // Cached lanes cost nothing on this pass; only lanes re-run here are counted.
  const rerunResults = lanes.filter((lane) => rerun.includes(lane.lane));
  const lanesIn = rerunResults.reduce((sum, lane) => sum + lane.tokensIn, 0);
  const lanesOut = rerunResults.reduce((sum, lane) => sum + lane.tokensOut, 0);
  const rerunSearchCalls = claudeWebSearchCalls(config, provider.getAuthMode?.() ?? null, rerunResults);
  const tokens: TokenBreakdown = {
    lanesIn,
    lanesOut,
    ...(synthesis.collation ? { collation: synthesis.collation } : {}),
    synthesisIn: synthesis.tokensIn,
    synthesisOut: synthesis.tokensOut,
    totalIn: lanesIn + synthesis.tokensIn + (synthesis.collation?.tokensIn ?? 0),
    totalOut: lanesOut + synthesis.tokensOut + (synthesis.collation?.tokensOut ?? 0),
    cacheCreateIn: rerunResults.reduce((sum, lane) => sum + (lane.cacheCreateIn || 0), 0),
    cacheReadIn: rerunResults.reduce((sum, lane) => sum + (lane.cacheReadIn || 0), 0),
    reasoningOut: rerunResults.reduce((sum, lane) => sum + (lane.reasoningOut || 0), 0) + (synthesis.reasoningOut || 0) + (synthesis.collation?.reasoningOut ?? 0),
    ...(rerunSearchCalls !== undefined ? { claudeWebSearchCalls: rerunSearchCalls } : {}),
  };
  appendRunStats({
    ...buildRunStats(config, "sync", null, null, tokens, [output.summaryPath, output.sourcesPath, ...output.lanesPaths], provider.getAuthMode?.() ?? undefined, collectParseModes(lanes), synthesis.batched),
    reSynthesis: true,
  });
  console.log(`Done (${synthesis.tokensIn.toLocaleString()} in / ${synthesis.tokensOut.toLocaleString()} out)`);
  console.log(`Summary: ${output.summaryPath}`);
}
