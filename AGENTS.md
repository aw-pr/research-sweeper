# AGENTS.md

Guidance for coding agents (Claude Code, Codex and others) working in this repository. This is the single source of truth; `CLAUDE.md` only imports it.

## What this repo is

A multi-lane research harness that writes Obsidian-ready outputs. It supports `claude`, `openai`, and `gemini`, plus subscription/OAuth auth routes: Codex auth for OpenAI sync execution, Claude Agent SDK OAuth (Max/Pro OAuth) for Claude sync execution, and Google OAuth access token for Gemini sync execution (GCP-billed).

## Maintainer publishing

Only relevant if you hold both remotes; contributors can skip this section. The repo is developed on a private remote and replayed to a public mirror. Full model and setup: `docs/PUBLISH-WORKFLOW.md`.

- Work on `dev` with atomic commits. `publish` advances only by curated replay (`bash scripts/publish-sync.sh --apply`), which drops the `publishguard.privatefile` paths (`HANDOFF.md`) from each replayed commit.
- Never `git merge --ff-only dev` into `publish`: a fast-forward would carry the private-tier files along. `publish` diverging from `dev` is the model, not drift.
- `git publish` (also `git publish-pr`) pushes `publish` to the public remote as a PR source. The public default branch advances by a `publish → main` pull request merged on the forge after the diff has been read, never by a direct push; the pre-push hook refuses one.
- Never hand-push to the public remote, never use `--no-verify`, and never rewrite commits that are already public.
- Two privacy tiers: `.gitignore` plus the pre-commit guard for what must never be committed (`.env*`, `*.local`, `runs/*.json`), and `publishguard.privatefile` for what is tracked on `dev` but stripped at publish.
- Gate config lives in local `git config` (`publishguard.*`) and the gitignored `.publish-guard.local`. Neither is committed.

## Canonical run paths

### API-key-backed runs

Use the secure helper path:

```bash
./batch-search.sh --brief-file "prompts/<brief>.md" --from 2022 --lanes financial,frontier,academic,vc,blogs,tech --depth deep --folder "ai-agent-orchestration"
./list-batches.sh
./resume-batch.sh 1
npm run auth:check:secure

# if the batch came back with some lanes errored/expired/canceled:
./run-secure-sweep.sh --resubmit-failed <batchId>
./run-secure-sweep.sh --resume <newBatchId>
```

- 1Password is optional. Without it, `run-secure-*.sh` detect that `op-fetch` or `op-refs.local.sh` is absent and exec the child directly; the in-process fill-only `.env`/`.env.local` loader (`src/env.ts`) supplies provider keys. See `.env.example`.
- `run-secure-command.sh` sources `op-refs.sh` and calls an `op-fetch` resolver on `PATH`. `op-fetch` resolves only the named refs, then execs the child with a sanitized env (small allowlist + the resolved keys, nothing else).
- `op-refs.sh` (committed) holds placeholder refs and sources a gitignored `op-refs.local.sh` (copy `op-refs.local.sh.example`) with the real vault/item refs. No private `op://` strings appear in the tracked tree.

### Codex auth route (OpenAI sync)

OpenAI sync runs can use Codex CLI auth (created by `codex login`):

```bash
npx ts-node research-sweep.ts --sync --provider openai --openai-auth codex --brief-file "prompts/<brief>.md" --from 2022 --lanes financial,frontier,academic,vc,blogs,tech --depth standard --folder "..."
```

Pass `--openai-auth codex` explicitly on a raw invocation: if `OPENAI_API_KEY` is also present (for example from `.env`), auto-detection refuses to guess.

Do not remove this route.

When OpenAI sync is launched through `./run-secure-sweep.sh --sync --provider openai ...`, the wrapper and the shared `@openai/codex-sdk` client remove `OPENAI_API_KEY` and `CODEX_API_KEY` before the SDK starts its bundled Codex child. This keeps the route on Codex/ChatGPT auth instead of silently using API-key billing. An explicit `--openai-auth api-key` with `--sync` overrides this: the wrapper then fetches `OPENAI_API_KEY` like the default route.

For spend-optimised finished batches, collect OpenAI API-key lanes and run only synthesis through Codex auth:

```bash
./run-secure-sweep.sh --provider openai --re-synthesise <folder> --from-batch <batchId> --openai-auth codex
```

The wrapper exposes the API key for batch collection; the provider switches synthesis to Codex auth and strips `OPENAI_API_KEY` and `CODEX_API_KEY` before the SDK starts its bundled Codex child.

Codex lanes pass the lane JSON schema to the SDK turn's `outputSchema` option, with model, read-only sandbox, search, and reasoning effort set as thread options. Lane output is schema-enforced on this route too; synthesis stays free markdown by design.

### Claude Agent SDK OAuth route (Claude sync, Max/Pro quota)

Claude sync runs can consume Max/Pro subscription quota via the Agent SDK. Use the route-aware wrapper so `op-fetch` resolves only the OAuth token into the child process:

```bash
./run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth --auth-check claude-oauth
./run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth \
  --brief-file "prompts/<brief>.md" --from 2024 --lanes blogs,tech --depth shallow --folder "..."
```

- Sync-only. Batch mode hard-fails if combined with `--claude-auth claude-oauth` (batch API requires API-key auth).
- Run the smoke test first for expensive sweeps (the first command above). Run it through the wrapper, which keeps `ANTHROPIC_API_KEY` out of the child environment; the check itself only proves the live Agent SDK call works with `CLAUDE_CODE_OAUTH_TOKEN`.
- On `--claude-auth claude-oauth`, `run-secure-sweep.sh` calls `op-fetch CLAUDE_CODE_OAUTH_TOKEN=$OP_REF_CLAUDE_CODE_OAUTH_TOKEN -- ...` only: `ANTHROPIC_API_KEY` is never resolved or set in the child env. The exception is `--re-synthesise <folder> --from-batch <batchId> --claude-auth claude-oauth`, where the wrapper also fetches `ANTHROPIC_API_KEY` so it can collect the API-key batch before switching synthesis to the OAuth route. The provider removes `ANTHROPIC_API_KEY` in-process before importing the Agent SDK as a belt-and-suspenders second guard.
- A raw `npx ts-node research-sweep.ts ...` command does not invoke `op-fetch`; it reads `.env`/`.env.local` fill-only and otherwise relies on the exported environment, including a real `CLAUDE_CODE_OAUTH_TOKEN`.
- Auto-detect precedence: when both `ANTHROPIC_API_KEY` and the OAuth token are present and no explicit flag is given, detection refuses to guess and throws (the API-key route bills credits). Pass an explicit `--claude-auth`. `claude-oauth` is auto-selected only when `ANTHROPIC_API_KEY` is absent and the OAuth token is set. The legacy alias `claude-cli` is still accepted.
- Search divergence: the Agent SDK exposes the built-in `WebSearch` tool, not the API's `web_search_20250305`. Source selection may differ vs. the API-key path. `runs/stats.json` records `authMode` per run so cross-route comparisons stay honest.

### Cloud session route (Claude sync on a branch)

`./cloud-sweep.sh --brief-file ... --folder <slug>` is the launcher for a Claude Code cloud session: sync sweep on `--claude-auth claude-oauth` (the session must hold `SWEEP_CLAUDE_OAUTH_TOKEN`, mapped onto `CLAUDE_CODE_OAUTH_TOKEN` because the cloud runtime filters that name, plus `SWEEP_REMOTE_URL` for the https GitHub URL when the clone has no remote), output under `sweeps/<slug>`, force-added and pushed on branch `sweeps/<slug>` because the sandbox is ephemeral and `sweeps/` is gitignored. Locally, `./cloud-sweep.sh --collect <slug>` fetches that branch and copies the folder into `RESEARCH_SWEEPER_OUTPUT_DIR`. The secure wrappers pass `RESEARCH_SWEEPER_OUTPUT_DIR` and `CODEX_HOME` through `op-fetch`, so a runner that injects them as environment variables is honoured on the secure path too.

### Gemini auth routes

Two credential routes are supported via `--gemini-auth api-key|gemini-oauth`. The CLI flag is Gemini-specific and has no effect on other providers.

#### API-key route (default, supports batch)

```bash
# keys from .env/.env.local (raw ts-node, no op-fetch)
npm run sweep:gemini -- --brief-file "prompts/<brief>.md" --from 2023 \
  --lanes financial,frontier,academic,vc,blogs,tech --depth standard --folder "..."
# keys through the secure wrapper
npm run sweep:secure:gemini -- --brief-file "prompts/<brief>.md" --from 2023 \
  --lanes financial,frontier,academic,vc,blogs,tech --depth deep --folder "..."
```

- `GEMINI_API_KEY` is injected by `op-fetch` (op-ref: `OP_REF_GEMINI_API_KEY`) on the secure path (`sweep:secure:gemini`), or read from `.env`/`.env.local` otherwise.
- Supports both sync and batch modes. Batch requires the API key; `gemini-oauth` hard-fails in batch mode.

#### gemini-oauth route (sync-only, GCP-billed)

```bash
./run-secure-sweep.sh --sync --provider gemini --gemini-auth gemini-oauth \
  --brief-file "prompts/<brief>.md" --from 2024 --lanes blogs,tech --depth shallow --folder "..."
```

- Uses a Google OAuth access token (`GOOGLE_ACCESS_TOKEN`) passed as a Bearer header via `@google/genai` `httpOptions`. **This is GCP-billed, not a consumer-subscription equivalent of the Claude Max/Pro or Codex routes.**
- Sync-only. Batch mode hard-fails if `--gemini-auth gemini-oauth` is set.
- On `gemini-oauth`, `run-secure-sweep.sh` injects no Gemini key via `op-fetch`; `GOOGLE_ACCESS_TOKEN` must already be present in the caller environment (e.g. from `gcloud auth print-access-token`). `GEMINI_API_KEY` is stripped in-process by the provider as a belt-and-suspenders guard.
- Auto-detect precedence: when both `GEMINI_API_KEY` and `GOOGLE_ACCESS_TOKEN` are present and no explicit flag is given, detection refuses to guess and throws (the API-key route bills credits). Pass an explicit `--gemini-auth`. `gemini-oauth` is auto-selected only when `GEMINI_API_KEY` is absent and `GOOGLE_ACCESS_TOKEN` is set.

#### Gemini search

Gemini lanes use Google Search grounding via `@google/genai` (`tools: [{ googleSearch: {} }]`). Grounding **cannot be forced**: the model decides whether to invoke it. Claude API lanes force some tool use through their schema-submission tool, but do not independently guarantee a web-search call; OpenAI API-key lanes force `web_search`. Under `--no-search`, grounding is omitted entirely. Source selection may therefore diverge across providers; `runs/stats.json` records `authMode` per run so cross-provider comparisons stay honest.

#### Gemini provider: known limitations

**Free-tier rate limits.** The free tier of Google AI Studio enforces `generate_content` rate limits of approximately 5 RPM for `gemini-2.5-flash` and 10 RPM for `gemini-2.5-flash-lite` (as of May 2026). Multi-lane grounded sweeps run several parallel requests and will hit these limits. A GCP trial billing account does **not** grant paid-tier rate limits: only a billing-enabled project with prepaid credits or a GCP project with active billing attached to a real payment method does. `gemini-2.5-pro` is a paid-tier model and is rejected on free-tier keys.

**Batch API requires paid tier.** The Gemini Batch API (used for async lane and synthesis submission) is gated behind billing. Free-tier keys return `400 FAILED_PRECONDITION` or `429 RESOURCE_EXHAUSTED` on batch create calls. The provider surfaces a clear actionable error when this gate fires. Enable prepaid billing in Google AI Studio, or use a billing-attached GCP project via `--gemini-auth gemini-oauth`.

**Google Search grounding vs JSON mode.** Google Search grounding and native JSON structured output (`responseMimeType: application/json`) are mutually exclusive in the Gemini API. The provider therefore does not request structured output; instead it relies on the tolerant `parseLaneResponse()` parser to extract the JSON payload from the text response. This means some responses may fall back to the plain-text `fallbackLaneResult()` path when the model returns incomplete or non-JSON output.

**Empty-lane output.** Some lanes can return 0 sources and 0 output tokens with `finishReason` other than `STOP`, and a batch item can error or fail to return. This is upstream behaviour (content-safety or grounding filters), not a provider bug. The provider records an explicit empty-lane placeholder and prints a warning, so the lane count stays stable and synthesis proceeds with the lanes that did return content. The `--min-lanes` pre-flight still aborts if too few lanes returned real content.

**Batch collection and the Claude both-keys guard.** Collecting pending Gemini batch jobs via the all-keys helper (`run-secure-command.sh`) loads all `OP_REF_*` variables and may trip the Claude both-keys auth guard (which prevents a process holding both `ANTHROPIC_API_KEY` and `CLAUDE_CODE_OAUTH_TOKEN`). Collect Gemini, Claude, and OpenAI batch results via the route-aware wrapper:

```bash
./run-secure-sweep.sh --resume <batch-id> --provider gemini
./run-secure-sweep.sh --resume <batch-id> --provider claude --claude-auth api-key
./run-secure-sweep.sh --resume <batch-id> --provider openai
```

### Transient-error retries

Sync lane and synthesis calls on all three providers go through the shared `src/retry.ts` wrapper: backoff of 2s/6s/18s, up to 3 retries, before falling back to a degraded lane; 429s honour the response's `retry-after` header. Claude and OpenAI retry 429/500/502/503/529 with the SDK's own retry disabled (`maxRetries: 0`) so the two layers don't multiply attempts. Gemini retries 429 and 503 only, and also wraps batch submission. Claude and OpenAI batch submit/poll calls are not wrapped: they're cheap and the orchestrator re-polls on failure.

## Mariana deep

Use `--depth mariana` (alias `mariana-deep`) for a decision paper when the reader needs an argument and an assessment of possible actions. For a survey of the evidence alone, use `deep`. Mariana requires `--provider claude --claude-auth api-key`. It is metered, supports batch and sync, and excludes subscription routes and `--test`. Six lanes are the default. Each gets eight requested search rounds and up to 25 retained sources.

The defaults are Sonnet 5.6 research (40k output tokens per lane), Opus 5.6 evidence collation (64k) and Fable 5.2 final synthesis (96k). Both writing stages use high effort. These are ceilings including reasoning. The target is 8,000–12,000 words including tables, limited by evidence. Explicit model flags override the defaults. Batch mode waits on three sequential jobs with `--wait`. Without it, resume the original lane batch to run both writing stages.

Mariana requires sourced, non-stub, untruncated lanes. The final writer gets the audit, original lane narratives and retained source register. The audit timeline is preserved exactly once. If fewer than three milestones can be dated, the audit must give a `NO_TIMELINE` reason. Check any omission before publication. Keep the executive thesis, decision criteria and limits visible. Use short inline source links, expandable evidence and decision tables. A link matching the register does not prove the claim. Check pivotal claims against the originals.

Graphviz `dot` on PATH is optional. A bounded process or decision diagram renders as inline SVG. Invalid diagrams or missing Graphviz produce a warning and leave the prose intact. Mermaid is reserved for the interactive chronology. Before publishing, verify both diagram and chronology, open evidence panels and sample milestone-to-source links on desktop and mobile. Keep the audit and checkpoints private. Only the final paper is a `summary-*.md`.

## Evidence-led framing

Choose lanes, sources and methods to match the brief. Default lanes specify no outlets. Leave familiar studies out of new briefs unless explicitly requested or central to the question. Seek independent datasets and check for corrections or newer comparable editions within the cutoff. Preserve historical baselines. Ask for checkable expertise or direct access, original evidence, methods and limitations. Use unsupported commentary only as a lead. Keep first-hand reports scoped to the case and seek independent evidence before generalising. Source notes reach synthesis even without collation. These are prompt instructions, not automated verification. Seek local and original-language evidence where relevant, including material that could overturn the starting premise. Treat lengths and counts as guidance. Keep real consensus, uncertainty and qualitative findings visible. Model context cannot substitute for missing evidence. Mariana may recommend waiting or conclude that a general framework is unwarranted.

Collation checks repeated hosts and passages, shared underlying evidence, missing perspectives, unsupported claims and sensitivity to dominant sources. A shared host can contain independent studies. The writer receives the original evidence before the provisional audit and checks it independently.

## Optional evidence collation

Add `--collate` when many sources quote the same study or figures conflict. This adds one model pass on the same provider and auth route, including on `--re-synthesise`. It uses the synthesis model unless `--collation-model <id>` selects another (and enables collation). Normal depths retain their usual length and use one writing pass by default. For batch runs select the option at submission. A second writing batch adds cost and latency.

The audit groups dependent sources, identifies possible repeated wording and preserves counterevidence. A shared passage is a lead, never proof of dependence. The final writer checks the audit against the original lanes. Review `collation-<slug>.md` alongside the final summary. The lane cache retains the option. Each pending pass saves a hidden checkpoint in the output directory so resuming an interrupted poll with unchanged inputs reuses its batch ID. Incomplete passes stop before publication. Keep checkpoints private and inspect them before removing one to pay for a fresh attempt.

## Output behavior

- Normal runs create `_research-sweeper-stub.md` in the target folder before the sweep starts.
- The CLI refuses to overwrite existing `summary-*`, `sources-*`, and lane files unless `--overwrite` is set.
- Re-synthesis is allowed to rewrite existing generated outputs.
- `model_context` is deliberately depth-bounded: empty for shallow, optional at about 80 words for standard, and about 120 words for deep.
- Sources are URL-normalised and deduplicated globally across lanes as each lane fills its depth cap. Only retained sources reserve URLs. Stored URLs have session and campaign parameters (`gsessionid`, `gclid`, `fbclid`, `utm_*`) stripped at that point, including ones glued to the path without a `?`.
- Thin-lane warning: lane narrative length is set per depth in the lane prompt (shallow 1–2 paragraphs, standard 2–4, deep 4–6). A complete lane whose narrative falls under the depth's floor (700 characters at standard, 1,800 at deep) prints a warning naming the lane for `--rerun-lanes`. It is advisory: the narrative is valid, carries no marker and is not retried.
- Generated Markdown sanitises absolute brief paths; lane JSON sanitises both brief and output paths. Re-synthesis always writes to the folder requested, never a cached output path.
- Deep and standard summaries include a `## Timeline` near the top: a Mermaid `timeline` of concept-level milestones (not a paper list). Granularity scales to the span: quarters (≤3yr), half-years (>3yr), whole years (≥10yr), with flat `H1 2023`-style period labels and no `section`. Shallow summaries omit it, as do sweeps with fewer than three datable events. Defined per depth in `config/depths.json` (`synthGuide`); it renders as standard Mermaid in Obsidian.
- Standard and deep summaries may carry one diagram, on every provider and route. The writer is offered the two Mariana forms (a process, optionally a cycle, or a yes/no decision tree) for evidence that describes a bounded process or a run of decisions, and most summaries will have none. `renderSweepDiagram()` (`src/mariana.ts`) turns the fenced `diagram` block into the same versioned figure Mariana writes. Unlike Mariana, an invalid or second block is dropped with a warning and the prose stands. Shallow summaries are not offered one.
- Truncation handling (all three providers): a lane truncated at its output-token cap (Claude `stop_reason: max_tokens`, OpenAI Responses `incomplete_details.reason: max_output_tokens`, Gemini candidate `finishReason: MAX_TOKENS`) gets its narrative prefixed with `[TRUNCATED at max_tokens — findings incomplete]`. If any upstream lane is marked truncated, the final summary deterministically receives a separate warning naming the affected lanes. This is distinct from a truncated synthesis markdown, which gets a `> [!warning] Synthesis truncated at max_tokens — increase depth tier or reduce lane volume.` callout appended. These markers are generated by `src/stop-reason.ts` (the per-provider predicates route through the shared `markNarrativeTruncated` / `appendSynthesisTruncationWarning` helpers), not model prose: treat their presence as a signal to re-run with a lower lane volume or higher depth tier, not as part of the findings. The lane-level `refusal` fallback narrative remains Claude-specific; a Claude synthesis refusal hard-fails before output or stats are written.
- Stub-lane handling: a lane can end normally with valid JSON yet carry almost nothing (the model leaks a citation tag into the narrative and stops, with no sources of its own). `isLaneStub()` in `src/stop-reason.ts` recognises that shape (an unclosed `<cite` tag, or under 400 characters with zero model-reported sources) on batch collection for all providers and on the Claude API-key sync path. The narrative gets a `[INCOMPLETE — lane returned a stub; re-run this lane]` prefix, the lane result carries `stub: true`, a warning prints at collection, and the summary's upstream-lane warning names the lane. `parseMode` still reads `clean`, so check the marker, not the parse mode. On `--resume` (and so `--wait`), `retryStubLanes()` (`src/cli/synthesis.ts`, called from `src/cli/batches.ts`) re-runs each stub lane once synchronously on the API-key route before synthesis and keeps the marked stub if the retry is no better. The lane prompt also tells lanes to paraphrase search results, because both observed stubs cut off at a verbatim quotation.

Files written to `$RESEARCH_SWEEPER_OUTPUT_DIR/<folder>/` (defaults to `output/<folder>/` in the repo):

- `summary-<slug>.md`
- `sources-<slug>.md`
- `lanes/lane-<name>-<slug>.md`
- `lanes/lanes-<slug>.json`
- `_research-sweeper-stub.md`

## Illustrated summaries

Run `npm run media:apply -- <output-folder> [--check]` after a sweep. The command reads `media/media.json` in the folder and rewrites its single `summary-*.md`. All other files in the folder are left alone.

Curators supply the manifest separately from the sweep and are responsible for each item's accuracy and licence. The command checks only the manifest's shape.

The hero and `top` items go between the title and `## Overview`. Other items go under their matching headings and are spread through each section. Placement keeps paragraphs with their `Sources:` lines and keeps lists, tables and diagrams whole. Unmatched items go under `## In pictures`.

Item blocks sit between `<!-- media:begin ID -->` and `<!-- media:end ID -->`. The gallery has its own begin and end markers. A second run replaces the marked blocks, and stripping them restores the original summary byte for byte.

Use `--check` to preview placements without writing. An invalid manifest exits with status 1 and leaves the summary alone.

Media stays at its remote address. Run the command again after `--re-synthesise`, which rewrites the summary without the blocks.

## Architecture

Core files:

- `research-sweep.ts`: CLI entrypoint (arg parsing + dispatch)
- `src/cli/`: CLI subsystems: auth-route flags, batch flows (resume/resubmit/list/wait) and synthesis orchestration
- `src/lane-schema.ts`: lane response schema, wired per provider/route
- `src/parsing.ts`: tolerant parser safety net (Claude OAuth + Gemini routes)
- `src/batch-collect.ts`: shared batch-result assembly (parse, truncation marking, `Collected` log, JSON fallback, never-shrink lane list) used by all three providers' `collectBatchResults`
- `src/retry.ts`: shared transient-error backoff, wrapping sync lane/synthesis calls on all three providers
- `src/stop-reason.ts`: provider-agnostic truncation/refusal markers
- `src/providers/claude.ts`
- `src/providers/openai.ts`
- `src/providers/gemini.ts`
- `src/output.ts`
- `src/stats.ts`

Flows:

1. CLI resolves config and auth mode.
2. `prepareOutputTarget()` creates the stub and blocks accidental overwrite.
3. Lanes run in parallel or submit as batch jobs. Claude API lanes are instructed to use `web_search_20250305` and receive a forced `submit_lane_findings` schema tool (`tool_choice: any`); this forces some tool use, not independently a web-search invocation. Models that reject forced `tool_choice` (Sonnet 5.6, Opus 5.6, Fable 5.1, and any id missing from the allowlist in `src/claude-capabilities.ts`) get `tool_choice: auto` plus a prompt instruction naming the tool. OpenAI API-key lanes force `web_search` via `tool_choice: {type: "web_search"}`; Gemini uses Google Search grounding (model-decided, not forced). Lane output is schema-enforced wherever the route can carry a schema: OpenAI api-key via Responses `text.format` json_schema (strict), OpenAI codex via the SDK turn's `outputSchema`, Claude api-key via the forced tool's `input_schema` with `strict: true` (one shared `LANE_RESPONSE_SCHEMA` in `src/lane-schema.ts` backs all three); the tolerant parser (`src/parsing.ts`, repairs via the `jsonrepair` library) remains the safety net for the Claude OAuth and Gemini routes. Claude search-result blocks are harvested and merged with model sources in shared `assembleLaneResult`, so provenance is not model-transcribed. Sources are then normalised and deduplicated globally by URL while filling depth caps. Only retained sources reserve URLs. Each lane returns `sources`, `narrative`, and depth-bounded `model_context` (separate from retrieved sources), and records `parseMode` (`clean`/`repaired`/`salvaged`/`fallback`).
4. Synthesis (Opus / `gpt-6-astra` / `gemini-2.5-pro`) combines sourced findings and `model_context`. In batch/resume mode, synthesis is itself submitted as a batch job for the 50% cost discount on all three providers (Gemini and OpenAI batch both require API-key auth). OpenAI batches synthesis through the same `/v1/responses` endpoint as its lanes, which means a batched OpenAI sweep waits on two sequential batch windows rather than one batch plus a fast sync call; terminal batch failures report the batch id and status rather than polling forever.
5. `appendRunStats()` records run metadata and cost-estimate caveats in `runs/stats.json`.

## Lanes and models

Lanes:

- `financial`: enterprise adoption, regulation, market structure
- `frontier`: lab releases, model/research announcements, METR evaluations
- `academic`: papers, benchmarks, empirical results
- `vc`: investment theses, analyst reports, market sizing
- `blogs`: independent analysis across platforms, newsletters and personal blogs; also validates claims from a referenced post
- `tech`: practitioner & methodology sources for engineering practice and IT leadership

Model defaults:

- Claude shallow/standard lanes: `claude-haiku-4-5-20251001`
- Claude deep lanes: `claude-sonnet-5-6` (truncation risk at 25 sources; forced tool_choice is rejected, so lanes run `auto` plus a submit instruction)
- Claude synthesis: `claude-opus-5-6` by default (resolution: `--synthesis-model` > `SYNTHESIS_MODEL` > `MODEL_REGISTRY` `claude.opus` > built-in; batched for 50% discount)
- OpenAI lanes: `gpt-5.6-terra` with `reasoning.effort=low` (`gpt-5.6-luna` serves health checks and `--test` runs)
- OpenAI synthesis: `gpt-6-astra` with `reasoning.effort=high`
- Gemini shallow/standard lanes: `gemini-2.5-flash-lite` ($0.10/$0.40 per 1M tokens)
- Gemini deep lanes: `gemini-2.5-flash` ($0.30/$2.50 per 1M tokens)
- Gemini synthesis: `gemini-2.5-pro` ($1.25/$10.00 per 1M tokens)

Override Claude lane model per run: `--lane-model haiku` or `--lane-model sonnet`
`--lane-model` does NOT apply to Gemini; Gemini uses depth-based model selection like OpenAI.
Override synthesis per run: `--synthesis-model <model>`

## Commands worth knowing

```bash
npm run typecheck
npx ts-node research-sweep.ts --stats
npx ts-node research-sweep.ts --auth-check
npx ts-node research-sweep.ts --re-synthesise <folder>
```

## Notes

- Keep `AGENTS.md`, `README.md`, the guides under `docs/` (`RUNNING.md`, `DEPTHS.md`, `OUTPUT.md`, `BRIEFS.md`) and the two skill files aligned when you change auth, lanes, models, or output behavior. The README is the pitch and first run; operating detail belongs in the guides.
- `--brief-file` reads exactly four sections of the brief markdown and ignores the rest: `## Topic string` and `## Sub-questions` (both reach the lanes and synthesis), `## Lane directive` (lane agents only), and `## Synthesis directive` (synthesis only). The two directive sections are free-form role/audience/output-contract text, so a brief can send the lanes in as domain specialists and still have the report land at a different altitude. Unread `##` sections are reported at submit time by `warnOnIgnoredSections()` rather than silently dropped.
- The lane directive is appended to `SHARED_LANE_SCAFFOLDING` by `buildLaneSystemPrefix()` (`src/prompts.ts`), after the schema and output-discipline rules so it cannot displace them. All three providers call it for both sync and batch lanes, so it sits inside the cached system prefix: one cache write per sweep, one read per lane. Do not move directive text into the per-lane user message, that multiplies the write by the lane count. `--re-synthesise` picks the synthesis directive back up from the cached `lanes-*.json` config.
- `batch-search.sh`, `list-batches.sh`, and `resume-batch.sh` should stay on the `op-fetch` path (they all call `run-secure-sweep.sh`) for API-key execution.
- There is no MCP server. The secure CLI wrappers and the two skills are the supported surfaces; an earlier in-process server could not authenticate through `op-fetch` and was removed. Do not add one back.
- Do not reintroduce OpenAI API-key reads from `~/.codex/auth.json`.
- `--no-search` removes provider search/grounding tools: Claude still requires `submit_lane_findings` (forced where the model accepts a forced `tool_choice`, instructed otherwise), OpenAI omits search and its `tool_choice`, and Gemini omits grounding. Use for fast/cheap model-knowledge-only runs.
- `--re-synthesise` appends its own `runs/stats.json` entry marked `reSynthesis: true`. Its lane tokens count only lanes re-run on that pass; cached lanes were paid for by the original run.
- `runs/stats.json` records per-lane `parseModes` (`clean`/`repaired`/`salvaged`/`fallback`) alongside `authMode`, so how often the tolerant parser's repair heuristics fire per provider/route stays observable.
- Claude API-key estimates add web-search fees ($10 per 1,000 searches, no Batch discount) from each lane's `searchesFired`, recorded as `tokens.claudeWebSearchCalls`; the OAuth route carries none. Search rounds in the lane prompt are advisory, so the fee is how an overrun shows up.
- OpenAI estimates use list rates with one Batch discount, observed web-search fees and cache read/write telemetry; reasoning is already in output tokens and is not billed twice. Missing provider usage is recorded as a caveat.
- `--lane-model haiku|sonnet` overrides the depth-based Claude default lane model for that run. Has no effect on Gemini or OpenAI.
- `--claude-auth api-key|claude-oauth` picks Claude's credential route. Sync-only; batch mode rejects `claude-oauth`. The legacy alias `claude-cli` is still accepted.
- `--gemini-auth api-key|gemini-oauth` picks Gemini's credential route. `gemini-oauth` is sync-only and GCP-billed (not a consumer-subscription quota). Batch mode rejects `gemini-oauth`.
- `--openai-auth api-key|codex` picks OpenAI's credential route. `codex` is sync-only; batch mode rejects it. All three detectors are symmetric: when both routes' credentials are present and no explicit flag is given, detection throws ("Refusing to guess") rather than silently billing API credits.
- Auth detection lives in `src/auth/detect.ts` (single source of truth for all providers). Batch guards call `requireApiKeyModeOrThrow()` from the same module. `buildRunStats()` lives in `src/stats.ts` (single copy).
- `--re-synthesise <folder>` honours `--claude-auth` / `--gemini-auth` / `--openai-auth` and `--synthesis-model` overrides. With `--from-batch <batchId>`, batch collection is forced through that provider's API-key route, then synthesis uses the explicit override; this supports API-key lanes plus Codex or Claude OAuth synthesis (e.g. `--claude-auth claude-oauth --synthesis-model claude-fable-5` collects the API-key batch, then synthesises on the OAuth route with Fable).
- `--from-batch` is only consulted when the folder has no cached `lanes/lanes-*.json`. If a lane cache exists, re-synthesis uses it and never collects the batch.
- `--re-synthesise <folder> --rerun-lanes <lane[,lane]>` re-runs the named lanes synchronously, swaps them into the cached lane set, then dedups, caps and synthesises as usual. Use it for a lane that came back as a stub or thin. A rerun that is itself a stub or has no sources leaves the cached lane in place. With `--from-batch`, stub lanes found at collection get the same one-shot retry as `--resume`.
- `--resubmit-failed <batchId>` recovers a completed batch that came back with some lanes errored/expired/canceled: Batches API best practice is to resend exactly those `custom_id`s (unbilled, so it's free), not re-run the whole sweep. Claude-only (`ProviderAdapter.getBatchLaneFailures` / `submitBatchLanesSubset` are optional; OpenAI/Gemini don't implement them yet and the CLI errors clearly if invoked on them). Requires the original job manifest (`jobs/<id>.json`). It fails clearly if that's missing, and prints "nothing to resubmit" and exits cleanly if every lane succeeded. The new batch's job manifest records `resubmittedFrom: <oldBatchId>` and writes to a dedicated `<folder>-resubmit-<id>` output directory so `--resume` on it can never clobber the original run's files. There is no automatic merge of the resubmitted lane(s) back into the original output: `--resume` on a resubmission job prints guidance for combining the two folders by hand (copy the resubmitted `lanes/` files over the failed-lane placeholders, then `--re-synthesise <original-folder>`).

## Skills are canonical here

`SKILL.md` (research-sweep) and `sweeper-prompt-creation/SKILL.md` are the canonical source files and are git-tracked in this repo. Installed copies elsewhere (a skills hub, `~/.claude/skills/`) are symlinks pointing back at these files. Edit the skill files in place. Do not reverse the symlink direction or copy the content out. `src/__tests__/wait-all-batches.test.ts` pins a few strings in both files, so run the tests after editing them.
