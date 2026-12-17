import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { observe, type ObserveMeta } from "./vendor/finops-monitor";

type Provider = ObserveMeta["provider"];
type Operation = "lane" | "synthesis";

function sinkPath(): string | undefined {
  const path = process.env.FINOPS_MONITOR_PATH;
  return path && isAbsolute(path) ? path : undefined;
}

// Model overrides are caller-controlled. Accept provider model names, never
// arbitrary slugs (which can also be keys, project names or request IDs).
const modelNames = {
  openai: /^(?:gpt-\d+(?:\.\d+|o)?|o\d+)(?:-(?:terra|luna|astra|mini|nano|pro|codex|turbo|preview))*(?:-\d{4}-\d{2}-\d{2})?$/,
  anthropic: /^claude-(?:haiku|sonnet|opus|fable)-\d+(?:-\d+)?(?:-\d{8}|-latest)?$/,
};

function safeModel(provider: Provider, model: unknown): string {
  return typeof model === "string" && model.length <= 80 && modelNames[provider].test(model) ? model : "unknown";
}

function metadata(
  provider: Provider, operation: Operation, model: unknown, mode: ObserveMeta["mode"],
  operation_id: string, attempt: number,
): ObserveMeta {
  return {
    provider, operation, operation_id, attempt, mode,
    repo: "research-sweeper", feature: "sweep", billing_route: "api",
    model: safeModel(provider, model),
  };
}

function privateFile(stat: fs.Stats): boolean {
  return stat.isFile() && (stat.mode & 0o077) === 0;
}

function recorded(fd: number, meta: ObserveMeta): boolean {
  for (const line of fs.readFileSync(fd, "utf8").split("\n")) {
    if (!line) continue;
    try {
      const row = JSON.parse(line);
      if (row?.schema_version === 1 && row.repo === meta.repo && row.provider === meta.provider &&
          row.mode === "batch" && row.operation_id === meta.operation_id) return true;
    } catch {
      // A torn row doesn't invalidate earlier or later complete events.
    }
  }
  return false;
}

// The pinned observer reopens its path after the SDK resolves. Stage only its
// sanitised row in a private directory so a sink swap cannot redirect writes.
function appendRow(path: string, fd: number, staged: string, resolvedModel: string): void {
  const stat = fs.fstatSync(fd);
  const current = fs.lstatSync(path);
  if (!privateFile(stat) || !privateFile(current) || stat.dev !== current.dev || stat.ino !== current.ino) return;
  const event = JSON.parse(fs.readFileSync(staged, "utf8"));
  event.model = resolvedModel;
  const last = Buffer.alloc(1);
  const needsNewline = stat.size > 0 && fs.readSync(fd, last, 0, 1, stat.size - 1) === 1 && last[0] !== 10;
  fs.writeFileSync(fd, (needsNewline ? "\n" : "") + JSON.stringify(event) + "\n");
}

function bestEffort<T>(monitor: () => T): T | undefined {
  try {
    return monitor();
  } catch {
    return undefined;
  }
}

function openSink(path: string): number | undefined {
  const existing = fs.lstatSync(path, { throwIfNoEntry: false });
  if (existing && !privateFile(existing)) return;
  const { O_RDWR, O_APPEND, O_CREAT, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  return fs.openSync(path, O_RDWR | O_APPEND | O_CREAT | O_NOFOLLOW | O_NONBLOCK, 0o600);
}

async function monitored<T>(path: string, meta: ObserveMeta, invoke: () => Promise<T>): Promise<T> {
  const fd = bestEffort(() => openSink(path));
  if (fd === undefined) return invoke();
  try {
    const dir = bestEffort(() => {
      if (!privateFile(fs.fstatSync(fd))) return;
      if (meta.mode === "batch" && recorded(fd, meta)) return;
      return fs.mkdtempSync(join(tmpdir(), "sweep-monitor-"));
    });
    if (!dir) return invoke();
    const staged = join(dir, "event.jsonl");
    let resolvedModel = meta.model;
    try {
      const value = await observe(staged, meta, invoke);
      // The observer snapshots metadata before invocation. Prefer a returned
      // snapshot over a requested alias when the SDK identifies one.
      if (meta.mode !== "batch") {
        const reported = bestEffort(() => (value as { model?: unknown } | null)?.model);
        if (reported != null) resolvedModel = safeModel(meta.provider, reported);
      }
      return value;
    } finally {
      bestEffort(() => appendRow(path, fd, staged, resolvedModel));
      bestEffort(() => fs.rmSync(dir, { recursive: true, force: true }));
    }
  } finally {
    bestEffort(() => fs.closeSync(fd));
  }
}

// Construct once per retry loop, including a fresh loop for each continuation.
export function monitorOperation(provider: Provider, operation: Operation, model: unknown, mode: "standard" | "stream") {
  let id: string | undefined;
  let attempt = 0;
  return <T>(invoke: () => Promise<T>): Promise<T> => {
    const path = sinkPath();
    if (!path) return invoke();
    id ??= bestEffort(() => randomUUID());
    if (!id) return invoke();
    return monitored(path, metadata(provider, operation, model, mode, id, ++attempt), invoke);
  };
}

type BatchItem = {
  custom_id: string;
  error?: unknown;
  response?: { status_code?: number; body?: unknown };
  result?: { type: string; message?: unknown };
};

type Terminal = { model?: unknown; error?: unknown; status?: string };
const cancellations = new Set(["canceled", "cancelled", "batch_cancelled", "batch_canceled"]);
const failures = new Set(["error", "failed", "expired", "errored"]);

export async function observeBatchItem(
  provider: Provider, operation: Operation, batchId: string, item: BatchItem, submittedModel?: string,
): Promise<void> {
  const path = sinkPath();
  if (!path) return;
  try {
    const id = createHash("sha256").update(JSON.stringify([provider, batchId, item.custom_id])).digest("hex");
    const body = (provider === "openai" ? item.response?.body : item.result?.message) as Terminal | undefined;
    const status = item.response?.status_code;
    const error = (item.error ?? body?.error) as { code?: string; type?: string } | undefined;
    const states = [item.result?.type, body?.status, error?.code, error?.type];
    const cancelled = states.some(state => state && cancellations.has(state));
    const failed = error || (status !== undefined && (status < 200 || status >= 300)) ||
      states.some(state => state && failures.has(state));
    const meta = metadata(provider, operation, body?.model ?? submittedModel, "batch", id, 1);
    await monitored(path, meta, async () => {
      if (cancelled) throw Object.assign(new Error(), { name: "AbortError" });
      if (failed) throw new Error();
      return item;
    });
  } catch {
    // Synthetic rejections describe terminal items only. The collector owns
    // all original fallback and error behaviour.
  }
}
