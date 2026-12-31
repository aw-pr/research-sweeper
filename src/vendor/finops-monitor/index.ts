import { randomUUID } from 'node:crypto'
import { appendFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'

export type ObserveMeta = {
  provider: 'openai' | 'anthropic'
  model: string
  repo: string
  feature: string
  operation: string
  billing_route: 'api' | 'subscription' | 'unknown'
  mode: 'standard' | 'stream' | 'batch'
  attempt: number
  operation_id: string
}

function safeMeta(meta: ObserveMeta): ObserveMeta | undefined {
  try {
    const { provider, model, repo, feature, operation, billing_route, mode, attempt, operation_id } = meta
    if (![model, repo, feature, operation, operation_id].every(
      value => typeof value === 'string' && /^(?!sk-)[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)
    )) return
    if (!['openai', 'anthropic'].includes(provider) ||
        !['api', 'subscription', 'unknown'].includes(billing_route) ||
        !['standard', 'stream', 'batch'].includes(mode) ||
        !Number.isSafeInteger(attempt) || attempt < 1) return
    return { provider, model, repo, feature, operation, billing_route, mode, attempt, operation_id }
  } catch {
    // A throwing metadata accessor must not prevent invocation.
    return
  }
}

function object(value: unknown): Record<string, unknown> | undefined {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
}

function terminal(meta: ObserveMeta, value: unknown) {
  const item = object(value)
  if (meta.mode === 'batch') {
    if (meta.provider === 'openai') return object(object(item?.response)?.body)
    const result = object(item?.result)
    return result?.type === 'succeeded' ? object(result.message) : undefined
  }
  if (meta.mode === 'stream') {
    if (meta.provider === 'openai') {
      return item?.type === 'response.completed' ? object(item.response) : undefined
    }
    if (item?.type !== undefined && item.type !== 'message') return
  }
  return item
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function counters(provider: ObserveMeta['provider'], value: unknown) {
  const usage = object(value)
  const input = count(usage?.input_tokens)
  const output = count(usage?.output_tokens)
  if (provider === 'openai') {
    const cached = count(object(usage?.input_tokens_details)?.cached_tokens)
    const reasoning = count(object(usage?.output_tokens_details)?.reasoning_tokens)
    const read = cached !== null && input !== null && cached > input ? null : cached
    return {
      fresh_input: input !== null && read !== null ? input - read : null,
      cache_read: read, cache_write: null, write_5m: null, write_1h: null,
      output, reasoning: reasoning !== null && output !== null && reasoning > output ? null : reasoning,
      web_search: null,
    }
  }

  const total = count(usage?.cache_creation_input_tokens)
  const windows = object(usage?.cache_creation)
  const short = count(windows?.ephemeral_5m_input_tokens)
  const long = count(windows?.ephemeral_1h_input_tokens)
  const known = (short ?? 0) + (long ?? 0)
  // Keep the reported total when the breakdown cannot be reconciled.
  const conflict = total !== null &&
    (known > total || (short !== null && long !== null && known !== total))
  return {
    fresh_input: input, cache_read: count(usage?.cache_read_input_tokens),
    cache_write: total, write_5m: conflict ? null : short, write_1h: conflict ? null : long,
    output, reasoning: null, web_search: count(object(usage?.server_tool_use)?.web_search_requests),
  }
}

type Outcome = { ok: true, value: unknown } | { ok: false, error: unknown }

async function record(path: string, meta: ObserveMeta, start: number, outcome: Outcome) {
  try {
    const duration_ms = Math.floor(performance.now() - start)
    const response = outcome.ok ? terminal(meta, outcome.value) : undefined
    if (outcome.ok && meta.mode !== 'standard' && !response) return
    const status = outcome.ok ? 'success' :
      object(outcome.error)?.name === 'AbortError' ? 'cancelled' : 'error'
    const event = {
      schema_version: 1, event_id: randomUUID(), timestamp: new Date().toISOString(),
      ...meta, status, duration_ms, ...counters(meta.provider, response?.usage),
    }
    await appendFile(path, JSON.stringify(event) + '\n', { mode: 0o600 })
  } catch {
    // Neither provider accessors nor local I/O may replace the caller's outcome.
  }
}

/**
 * Call `await observe(path, meta, () => runAttempt())` once per attempt.
 * Supply a local JSONL path, non-sensitive labels and an opaque operation_id.
 * For retries keep the ID and increment attempt, starting at 1.
 * For streams return only the OpenAI response.completed envelope or the final
 * accumulated Anthropic Message. For batches return one item per call, with
 * OpenAI response.body or Anthropic succeeded result.message. The caller owns
 * stream consumption, batch iteration and retries. Recording is best effort.
 */
export async function observe<T>(path: string, meta: ObserveMeta, invoke: () => Promise<T>): Promise<T> {
  const labels = safeMeta(meta)
  if (!labels || typeof path !== 'string') return invoke()
  const start = performance.now()
  let value: T
  try {
    value = await invoke()
  } catch (error) {
    await record(path, labels, start, { ok: false, error })
    throw error
  }
  await record(path, labels, start, { ok: true, value })
  return value
}
