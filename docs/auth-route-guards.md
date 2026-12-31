# Auth Route Guards

How the subscription and OAuth routes are kept from silently billing an API key.

## Problem

Some SDKs and CLIs prefer an API key when one is present. A process that holds both a subscription credential (`CLAUDE_CODE_OAUTH_TOKEN`, Codex ChatGPT auth, `GOOGLE_ACCESS_TOKEN`) and the matching API key (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`) can therefore spend API credits on a run that was meant to draw on a subscription. Anything that hydrates every credential into one environment, such as `op run --env-file` over a mixed env file or a `.env` holding all keys, creates that process.

## Guards

Each guard exists twice: once in the wrapper, which decides what reaches the child environment, and once in the provider, which removes the conflicting key in-process. On the `.env` fallback only the in-process guard applies. Auto-detection (`src/auth/detect.ts`) refuses to pick a route when both credentials for a provider are present and no `--*-auth` flag is given.

### Key hydration

The secure wrappers decide what the child process can see:

- if `op-fetch`/`op-refs.local.sh` is absent, the wrapper execs the child directly and keys come from the fill-only `.env` loader
- otherwise the wrapper sources `op-refs.sh` and calls `op-fetch`, which sources `OP_SERVICE_ACCOUNT_TOKEN` from `$OP_SERVICE_ACCOUNT_ENV`, resolves only the named refs, and execs the child with a sanitised env

### Route guard

- `run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth ...`
  fetches only `CLAUDE_CODE_OAUTH_TOKEN` through `op-fetch`, so `ANTHROPIC_API_KEY`
  never reaches the child.
- `src/providers/claude.ts` also deletes `process.env.ANTHROPIC_API_KEY` before importing/running the Agent SDK.
- `run-secure-sweep.sh --sync --provider openai ...`
  fetches no key through `op-fetch`, so `OPENAI_API_KEY` never reaches the child
  (an explicit `--openai-auth api-key` fetches it instead).
- `src/codex-sdk.ts` deletes `OPENAI_API_KEY` and `CODEX_API_KEY` and supplies an explicit sanitised environment before the SDK starts its bundled Codex child.

### Smoke test

```bash
./run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth --auth-check claude-oauth
```

The wrapper keeps `ANTHROPIC_API_KEY` out of the child environment, so a pass means the live Agent SDK call worked on `CLAUDE_CODE_OAUTH_TOKEN` alone. Run it before an expensive subscription sweep.

### Gemini routes

Two Gemini routes exist, selected via `--gemini-auth api-key|gemini-oauth`.

**API-key route** (default; supports batch and sync):

- `GEMINI_API_KEY` is injected by `op-fetch` using `OP_REF_GEMINI_API_KEY`, or read from `.env`/`.env.local` on the fallback path.
- No stripping required: this is purely API-key-billed and carries no subscription risk.
- SDK: `@google/genai` (unified Google GenAI SDK; the legacy `@google/generative-ai` is deprecated and must not be used).

**gemini-oauth route** (sync-only; GCP-billed):

- Uses a Google OAuth access token (`GOOGLE_ACCESS_TOKEN`) passed as a Bearer header via `@google/genai` `httpOptions`.
- **This is GCP-billed.** It is not a consumer-subscription route equivalent to Claude Max/Pro OAuth or Codex auth. Expect standard Gemini API pricing against your GCP project.
- `run-secure-sweep.sh` injects no Gemini key when this route is active; `GOOGLE_ACCESS_TOKEN` must be present in the caller environment (e.g. from `gcloud auth print-access-token`).
- `src/providers/gemini.ts` deletes `process.env.GEMINI_API_KEY` in-process before initialising the SDK as a belt-and-suspenders guard against accidental API-key billing.
- Batch mode hard-fails if `--gemini-auth gemini-oauth` is set; the Gemini batch path requires the API key.

**Search behaviour:**

Gemini lanes use Google Search grounding (`tools: [{ googleSearch: {} }]`). Unlike the Anthropic/OpenAI paths, grounding cannot be forced: the model decides whether to invoke it. Under `--no-search` the grounding tool is omitted. Source selection may therefore diverge from claude/openai lanes; `runs/stats.json` records `authMode` per run.

Rate limits, billing gates and the grounding-versus-JSON constraint are listed once, in [`AGENTS.md`](../AGENTS.md) under "Gemini provider: known limitations".
