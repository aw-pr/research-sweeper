// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/04-finops-monitor.md
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { OpenAIProvider } from "../providers/openai";
import { ClaudeProvider } from "../providers/claude";
import type { SweepConfig } from "../types";

const create = vi.fn(), message = vi.fn(), final = vi.fn(), items = vi.fn();
vi.mock("openai", () => ({ default: class {
  responses = { create };
  batches = { retrieve: async () => ({ output_file_id: "rawFile" }) };
  files = { content: async () => ({ text: async () => items().map((x: unknown) => JSON.stringify(x)).join("\n") }) };
} }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class {
  messages = { create: message, stream: () => ({ finalMessage: final }), batches: { results: items } };
} }));
vi.mock("../codex-sdk", () => ({ runCodexTurn: async () => ({ text: "subscription", tokensIn: 1, tokensOut: 2 }) }));

const config: SweepConfig = { provider: "openai", topic: "privateTopic", depth: "standard",
  fromYear: 2025, toYear: 2026, lanes: ["tech"], outputDir: ".", test: false, overwrite: false,
  openaiAuth: "api_key", claudeAuth: "api_key" };
const claude = { ...config, provider: "claude" } as const;
const text = JSON.stringify({ narrative: "privateOutput https://private.invalid", sources: [] });
const body = { id: "rawResponse", model: "gpt-5.6-terra", output_text: text, output: [],
  usage: { input_tokens: 17, input_tokens_details: { cached_tokens: 5 },
    output_tokens: 8, output_tokens_details: { reasoning_tokens: 3 } } };
const msg = { id: "rawMessage", type: "message", model: "claude-sonnet-5-5", stop_reason: "end_turn",
  content: [{ type: "text", text }], usage: { input_tokens: 4, output_tokens: 6,
    cache_read_input_tokens: 0, cache_creation_input_tokens: 9,
    cache_creation: { ephemeral_5m_input_tokens: 2, ephemeral_1h_input_tokens: 7 },
    server_tool_use: { web_search_requests: 1 } } };
const openUsage = { provider: "openai", fresh_input: 12, cache_read: 5, cache_write: null, output: 8, reasoning: 3 };
const claudeUsage = { provider: "anthropic", fresh_input: 4, cache_read: 0, cache_write: 9,
  write_5m: 2, write_1h: 7, output: 6, reasoning: null, web_search: 1 };
let dir: string, sink: string;
beforeEach(() => {
  dir = fs.mkdtempSync(join(tmpdir(), "finops-"));
  sink = join(dir, "privateSink.jsonl");
  vi.stubEnv("FINOPS_MONITOR_PATH", sink).stubEnv("CODEX_HOME", dir).stubEnv("MODEL_REGISTRY", undefined)
    .stubEnv("OPENAI_API_KEY", "privateKey").stubEnv("ANTHROPIC_API_KEY", "privateKey")
    .stubEnv("CLAUDE_CODE_OAUTH_TOKEN", undefined);
  vi.resetAllMocks();
});
afterEach(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }); });

function rows(n: number) {
  const raw = fs.existsSync(sink) ? fs.readFileSync(sink, "utf8") : "";
  const events = raw.trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
  expect(events).toHaveLength(n);
  expect(raw).not.toMatch(/private|raw(Response|Message|Batch|File|Request)|https?:|financial|frontier|\btech\b/i);
  expect(fs.statSync(sink).mode & 0o077).toBe(0);
  expect(new Set(events.map(e => e.event_id)).size).toBe(n);
  for (const e of events) {
    expect(e).toMatchObject({ schema_version: 1, repo: "research-sweeper", billing_route: "api",
      event_id: expect.stringMatching(/.+/), operation_id: expect.stringMatching(/.+/), model: expect.stringMatching(/.+/) });
    expect(Number.isInteger(e.duration_ms) && e.duration_ms >= 0).toBe(true);
  }
  return events;
}

it("records both SDK attempts inside real Responses retry and preserves synthesis", async () => {
  create.mockRejectedValueOnce({ status: 429, headers: { "retry-after": "0.001" }, message: "privateError" })
    .mockResolvedValueOnce({ ...body, model: "gpt-6-astra" });
  expect(await new OpenAIProvider().runSynthesis(config, [], "sources")).toMatchObject({
    markdown: text, tokensIn: 17, tokensOut: 8, reasoningOut: 3, openaiCachedIn: 5 });
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  const [a,b] = rows(2);
  expect(a).toMatchObject({ status: "error", mode: "standard", attempt: 1, fresh_input: null, output: null });
  expect(b).toMatchObject({ ...openUsage, model: "gpt-6-astra", mode: "standard", status: "success",
    operation_id: a.operation_id, attempt: 2 });
});

it("keeps missing usage unknown and rethrows the same abort", async () => {
  const p = new OpenAIProvider(), error = Object.assign(new Error("privateError"), { name: "AbortError" });
  create.mockResolvedValueOnce({ ...body, usage: undefined }).mockRejectedValueOnce(error);
  expect((await p.runLane(config, "tech")).rawText).toBe(text);
  await expect(p.runSynthesis(config, [], "sources")).rejects.toBe(error);
  const [a,b] = rows(2);
  expect(a).toMatchObject({ status: "success", model: body.model, fresh_input: null, cache_read: null, output: null });
  expect(b).toMatchObject({ status: "cancelled", attempt: 1 });
  expect(a.operation_id).not.toBe(b.operation_id);
});

it("observes Claude continuation and final streamed message once each", async () => {
  message.mockResolvedValueOnce({ ...msg, stop_reason: "pause_turn" }).mockResolvedValueOnce(msg);
  final.mockRejectedValueOnce({ status: 429, headers: { "retry-after": "0.001" } }).mockResolvedValueOnce(msg);
  const p = new ClaudeProvider();
  expect((await p.runLane(claude, "tech")).tokensIn).toBe(4);
  expect(await p.runSynthesis(claude, [], "sources")).toMatchObject({ markdown: text, tokensOut: 6 });
  expect(message).toHaveBeenCalledTimes(2);
  expect(final).toHaveBeenCalledTimes(2);
  const events = rows(4);
  expect(events.map(e => e.mode)).toEqual(["standard", "standard", "stream", "stream"]);
  expect(events[2]).toMatchObject({ status: "error", attempt: 1, output: null });
  expect(events[3]).toMatchObject({ operation_id: events[2].operation_id, attempt: 2 });
  for (const e of [events[0],events[1],events[3]]) expect(e).toMatchObject({ ...claudeUsage, status: "success" });
});

it.each([true, false])("deduplicates terminal lanes and synthesis across collectors (OpenAI=%s)", async open => {
  const provider = () => open ? new OpenAIProvider() : new ClaudeProvider();
  const ok = open ? { response: { status_code: 200, request_id: "rawRequest", body } }
    : { result: { type: "succeeded", message: msg } };
  const bad = open ? { error: { message: "privateError" } } : { result: { type: "errored", error: { message: "privateError" } } };
  items.mockReturnValue([{ custom_id: "tech", ...ok }, { custom_id: "financial", ...bad }]);
  for (const id of ["rawBatch1", "rawBatch1", "rawBatch2"]) {
    const lanes = await provider().collectBatchResults(id, ["tech", "financial"]);
    expect(lanes.map(l => l.tokensIn)).toEqual([open ? 17 : 4, 0]);
  }
  items.mockReturnValue([{ custom_id: "synthesis", ...ok }]);
  for (let i = 0; i < 2; i++) expect((await provider().collectBatchSynthesisResult("rawBatch3")).markdown).toBe(text);
  const events = rows(5);
  expect(events[4].status).toBe("success");
  const saved = fs.readFileSync(sink);
  sink = join(dir, "another.jsonl");
  vi.stubEnv("FINOPS_MONITOR_PATH", sink);
  fs.writeFileSync(sink, saved, { mode: 0o600 });
  await provider().collectBatchSynthesisResult("rawBatch3");
  expect(fs.readFileSync(sink)).toEqual(saved);
  fs.unlinkSync(sink);
  await provider().collectBatchSynthesisResult("rawBatch3");
  expect(rows(1)[0].operation_id).toBe(events[4].operation_id);
  expect(new Set(events.map(e => e.operation_id)).size).toBe(5);
  expect(events.map(e => e.status).sort()).toEqual(["error","error","success","success","success"]);
  for (const e of events) {
    expect(e).toMatchObject({ mode: "batch", attempt: 1, provider: open ? "openai" : "anthropic" });
    expect(e).toMatchObject(e.status === "success" ? (open ? openUsage : claudeUsage) : { output: null, fresh_input: null });
  }
});

it("leaves unset and relative sinks alone and survives a directory sink", async () => {
  const p = new OpenAIProvider(), error = new Error("privateError");
  create.mockResolvedValue(body);
  for (const path of [undefined, relative(process.cwd(), sink), dir]) {
    vi.stubEnv("FINOPS_MONITOR_PATH", path);
    expect((await p.runSynthesis(config, [], "sources")).markdown).toBe(text);
    create.mockRejectedValueOnce(error);
    await expect(p.runSynthesis(config, [], "sources")).rejects.toBe(error);
    expect(fs.readdirSync(dir)).toEqual([]);
  }
  expect(create).toHaveBeenCalledTimes(6);
  fs.writeFileSync(sink, "untouched");
  fs.chmodSync(sink, 0o644);
  vi.stubEnv("FINOPS_MONITOR_PATH", sink);
  expect((await p.runSynthesis(config, [], "sources")).markdown).toBe(text);
  expect(fs.readFileSync(sink, "utf8")).toBe("untouched");
});

it("skips both subscription routes with opt-in present", async () => {
  fs.writeFileSync(join(dir, "auth.json"), JSON.stringify({ auth_mode: "chatgpt", tokens: { access_token: "fake" } }));
  vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN", "fake");
  const p = new ClaudeProvider();
  Object.assign(p, { queryFn: async function* () {
    yield { type: "assistant", message: { content: msg.content } };
  } });
  expect((await new OpenAIProvider().runSynthesis({ ...config, openaiAuth: "codex_cli" }, [], "sources")).markdown).toBe("subscription");
  expect((await p.runSynthesis({ ...claude, claudeAuth: "claude_oauth" }, [], "sources")).markdown).toBe(text);
  expect(fs.existsSync(sink)).toBe(false);
});

it.each(["run-secure-command.sh", "run-secure-sweep.sh"])("%s passes opt-in through sanitisation", script => {
  for (const file of [script, "op-refs.sh"]) fs.copyFileSync(file, join(dir, file));
  fs.writeFileSync(join(dir, "op-refs.local.sh"), "");
  fs.writeFileSync(join(dir, "op-fetch"), [
    "#!/bin/bash", "pass=()", 'while [[ "$1" != -- ]]; do',
    'if [[ "$1" == --pass ]]; then shift; pass+=("$1=${!1}"); fi', 'shift; done; shift',
    'exec env -i PATH="$PATH" SANITISED=yes "${pass[@]}" "$@"'
  ].join("\n"), { mode: 0o700 });
  fs.writeFileSync(join(dir, "npx"), '#!/bin/bash\necho "$SANITISED:$FINOPS_MONITOR_PATH"', { mode: 0o700 });
  const args = script.includes("command") ? ["npx"] : ["--provider","openai","--sync","--openai-auth","api-key"];
  expect(execFileSync("/bin/bash", [script, ...args], { cwd: dir, encoding: "utf8",
    env: { PATH: dir + ":/bin:/usr/bin", FINOPS_MONITOR_PATH: sink } }).trim()).toBe("yes:" + sink);
});

it("pins the private vendor bytes", () => {
  const path = "src/vendor/finops-monitor/index.ts";
  expect(fs.existsSync(path)).toBe(true);
  expect(createHash("sha256").update(fs.readFileSync(path)).digest("hex"))
    .toBe("d5a8be25674e07f799327253c9c09663f6d2e684291e85f2413fd5e92a47e888");
});
// AUTOMETTA-CONTRACT-END
