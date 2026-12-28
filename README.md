# Research synthesis

**Multi-lane agentic research harness that runs parallel Claude, OpenAI, and Gemini agents and synthesises Obsidian-ready markdown.**

![Node](https://img.shields.io/badge/node-20%2B-blue) ![License](https://img.shields.io/badge/license-MIT-green) [![CI](https://github.com/aw-pr/research-sweeper/actions/workflows/ci.yml/badge.svg)](https://github.com/aw-pr/research-sweeper/actions/workflows/ci.yml) ![Status](https://img.shields.io/badge/status-usable-brightgreen)

## What it does

- Runs up to 6 parallel research lanes (`financial`, `frontier`, `academic`, `vc`, `blogs`, `tech`) as independent Claude, OpenAI, or Gemini agent calls. Claude API lanes are instructed to use web search and receive `web_search_20250305` plus a schema-submission tool under `tool_choice: any`; that forces some tool use, but does not independently guarantee a web-search invocation. Models that reject forced `tool_choice` (Sonnet 5.6, the deep-lane default, plus Opus 5.6, Fable 5.1, and any id not on the allowlist in `src/claude-capabilities.ts`) get `tool_choice: auto` plus a prompt instruction to call the tool instead. OpenAI API-key lanes force `web_search` via `tool_choice`; Gemini lanes use Google Search grounding (model-decided, not forced). Lane output is schema-enforced wherever the route can carry a schema (OpenAI api-key strict JSON schema, Codex SDK turn `outputSchema`, Claude api-key submission tool with `strict: true`); a tolerant parser covers the Claude OAuth and Gemini routes. Sources are URL-normalised and deduplicated globally across lanes while filling depth caps. Only retained sources reserve URLs. `model_context` is empty for shallow sweeps and optional up to about 80/120 words for standard/deep. Each run records per-lane `parseModes` in `runs/stats.json`.
- Synthesises lane outputs into a single Obsidian-ready summary plus a deduplicated sources file. Sweeps go through the Anthropic, OpenAI, and Gemini Batch APIs by default for cost reduction; `--sync` runs them immediately instead.

## Mariana deep

Use `--depth mariana` (alias `mariana-deep`) for a decision paper when the reader needs an argument and an assessment of possible actions. For a survey of the evidence alone, use `deep`. Mariana requires `--provider claude --claude-auth api-key`. It is metered, supports batch and sync, and excludes subscription routes and `--test`. Six lanes are the default. Each gets eight requested search rounds and up to 25 retained sources.

The defaults are Sonnet 5.6 research (40k output tokens per lane), Opus 5.6 evidence collation (64k) and Fable 5.2 final synthesis (96k). Both writing stages use high effort. These are ceilings including reasoning. The target is 8,000–12,000 words including tables, limited by evidence. Explicit model flags override the defaults. Batch mode waits on three sequential jobs with `--wait`. Without it, resume the original lane batch to run both writing stages.

```bash
./batch-search.sh --provider claude --claude-auth api-key \
  --brief-file "prompts/decision.md" --from 2023 --to 2026 \
  --depth mariana --folder decision-paper --wait
```

Mariana requires sourced, non-stub, untruncated lanes. The final writer gets the audit, original lane narratives and retained source register. The audit timeline is preserved exactly once. If fewer than three milestones can be dated, the audit must give a `NO_TIMELINE` reason. Check any omission before publication. Keep the executive thesis, decision criteria and limits visible. Use short inline source links, expandable evidence and decision tables. A link matching the register does not prove the claim. Check pivotal claims against the originals.

Graphviz `dot` on PATH is optional. A bounded process or decision diagram carries a versioned specification in the summary and renders as a square navy inline SVG. Missing Graphviz leaves the specification and a text alternative intact with a warning. Invalid or duplicate diagrams fail validation. Standard and deep sweeps may also include one such diagram where the evidence describes a bounded process or a run of yes/no decisions. There an invalid or extra diagram is dropped with a warning and the summary is still written. The shared renderer lives in `src/research-diagram.ts`. Run `npm test -- src/__tests__/mariana.test.ts` after changing the format and refresh any vendored copies in downstream consumers. Mermaid is reserved for the interactive chronology. Before publishing, verify both diagram and chronology, open evidence panels and sample milestone-to-source links on desktop and mobile. Keep the audit and checkpoints private. Only the final paper is a `summary-*.md`.

### Comparing writing methods

Compare on the same cached evidence. Start with a completed ordinary Claude API sweep, copy just its `lanes` directory into a new sibling folder under the configured output root and run the following on that copy. Re-synthesis rewrites the selected folder. Using the same depth and writer isolates the effect of adding an audit. To test the long-form method separately, use a second copy and replace `--collate` with `--depth mariana`. Neither option searches again unless lanes are explicitly rerun.

```bash
./run-secure-sweep.sh --provider claude --claude-auth api-key \
  --re-synthesise decision-audit-copy --collate
```

Check whether a widely quoted study is counted once, genuine replications and dissent survive, and the recommendation follows from the evidence. Compare elapsed time and estimated cost. The extra call can itself anchor a writer, so do not judge quality by length or citation count.

## Evidence-led framing

Choose lanes, sources and methods to match the brief. Default lanes specify no outlets. Leave familiar studies out of new briefs unless explicitly requested or central to the question. Seek independent datasets and check for corrections or newer comparable editions within the cutoff. Preserve historical baselines. Ask for checkable expertise or direct access, original evidence, methods and limitations. Use unsupported commentary only as a lead. Keep first-hand reports scoped to the case and seek independent evidence before generalising. Source notes reach synthesis even without collation. These are prompt instructions, not automated verification. Seek local and original-language evidence where relevant, including material that could overturn the starting premise. Treat lengths and counts as guidance. Keep real consensus, uncertainty and qualitative findings visible. Model context cannot substitute for missing evidence. Mariana may recommend waiting or conclude that a general framework is unwarranted.

Collation checks repeated hosts and passages, shared underlying evidence, missing perspectives, unsupported claims and sensitivity to dominant sources. A shared host can contain independent studies. The writer receives the original evidence before the provisional audit and checks it independently.

## Optional evidence collation

Add `--collate` when many sources quote the same study or figures conflict. This adds one model pass on the same provider and auth route, including on `--re-synthesise`. It uses the synthesis model unless `--collation-model <id>` selects another (and enables collation). Normal depths retain their usual length and use one writing pass by default. For batch runs select the option at submission. A second writing batch adds cost and latency.

The audit groups dependent sources, identifies possible repeated wording and preserves counterevidence. A shared passage is a lead, never proof of dependence. The final writer checks the audit against the original lanes. Review `collation-<slug>.md` alongside the final summary. The lane cache retains the option. Each pending pass saves a hidden checkpoint in the output directory so resuming an interrupted poll with unchanged inputs reuses its batch ID. Incomplete passes stop before publication. Keep checkpoints private and inspect them before removing one to pay for a fresh attempt.

## Illustrated summaries

Run `npm run media:apply -- <output-folder> [--check]` to place illustrations and videos from `media/media.json` in the folder's summary.
Use `--check` to preview placement without writing. See [AGENTS.md](AGENTS.md#illustrated-summaries) for the rules.

## Architecture

```mermaid
flowchart LR
    Brief[Research Brief] --> Orch[Orchestrator]
    Orch --> L1[Lane: financial]
    Orch --> L2[Lane: frontier]
    Orch --> L3[Lane: academic]
    Orch --> L4[Lane: vc]
    Orch --> L5[Lane: blogs]
    Orch --> L6[Lane: tech]
    L1 & L2 & L3 & L4 & L5 & L6 --> Synth[Synthesis Agent]
    Synth --> Out[Obsidian Markdown<br/>summary - sources - lanes]
```

## Built-in deep research vs this harness

| Surface | Best fit |
|---|---|
| [Claude.ai Research](https://support.claude.com/en/articles/11088861-use-research-on-claude) | Interactive, one-off research product in Claude. |
| [Claude Managed Agents (beta)](https://platform.claude.com/docs/en/managed-agents/overview) and [Messages API web tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) | Programmatic building blocks for long-running Claude work with web search, fetch and code execution. |
| [ChatGPT Deep Research / Responses API tooling](https://developers.openai.com/api/docs/guides/deep-research) | Autonomous planning and research across web, files, MCP and code. |

Built-ins can replace ad-hoc one-off research and reduce custom orchestration. They do not replace this repository where named lanes, vendor-neutral Claude/OpenAI/Gemini comparison and routing, Obsidian artefacts, a source ledger, batch/recovery, and cost and parse telemetry are requirements. Its core Node CLI and artifact format are OS-portable; the optional secure `.sh` helpers require a POSIX shell. This is a controlled multi-lane harness, not a wrapper around either vendor's native Deep Research or Research product.

> **Checked 2026-07-28:** OpenAI's deep-research guide still names `o3-deep-research` and `o4-mini-deep-research`, while the [official deprecations page](https://developers.openai.com/api/docs/deprecations) says those slugs shut down on 2026-07-23 and recommends GPT-5.6 Sol. Check current model availability before implementing against the guide.

## Prerequisites

- Node.js 20.19 or newer (CI runs on Node 24) and git.
- One provider API key. Anthropic alone is enough for a first sweep.
- macOS, Linux or WSL for the `.sh` wrappers. The Node CLI itself has no shell dependency.
- About 700 MB of disk for `node_modules`: the Codex and Claude Agent SDKs ship platform binaries, used only by the subscription routes.

Run `npx ts-node research-sweep.ts --help` for every flag.

## Quick start (no 1Password)

```bash
git clone https://github.com/aw-pr/research-sweeper.git
cd research-sweeper
cp .env.example .env
# edit .env: set ANTHROPIC_API_KEY (and OPENAI_API_KEY for the OpenAI provider,
#            GEMINI_API_KEY for the Gemini provider;
#            GOOGLE_ACCESS_TOKEN is only needed for the gemini-oauth route, GCP-billed)

npm install
npm run auth:check          # live check per route; unconfigured routes print MISS

# First sweep: one cheap, immediate run (two lanes, 5 sources each).
npm run sweep -- --sync \
  --topic "State of agentic coding tools" \
  --from 2025 \
  --lanes blogs,tech \
  --depth shallow \
  --folder "first-sweep"
```

That writes `output/first-sweep/summary-*.md` in a minute or two. For scale, in the
maintainer's recorded runs a one-lane shallow sweep on the Claude API cost about
$0.06, and a six-lane deep batch sweep costs roughly $1 to $2 plus web-search
fees. `npx ts-node research-sweep.ts --stats` lists what your own runs cost.

A full sweep from a brief:

```bash
npm run sweep -- \
  --brief-file "prompts/token-cost-of-ownership.md" \
  --from 2023 \
  --lanes financial,frontier,academic,vc,blogs \
  --depth standard \
  --folder "token-cost-of-ownership"
```

With no mode flag the sweep is submitted through the provider's Batch API (about
half the token cost) and the CLI prints the `--resume <batchId>` command that
collects it later. Add `--wait` to poll and collect in one go, or `--sync` to run
the lanes immediately. The Claude OAuth, Codex and Gemini OAuth routes are
sync-only.

`.env` is loaded fill-only and never overrides a real environment variable, so the
secure wrappers (`./batch-search.sh`, etc.) also work without 1Password: they
detect that `op-fetch` is unavailable and fall back to the `.env` keys.

Generated output defaults to `output/<folder>/` inside the checkout, which is
gitignored, so a fresh clone runs without writing anywhere else. Set
`RESEARCH_SWEEPER_OUTPUT_DIR` (env or `.env`) to write into a notes vault or any
other directory.

The single synthesis call defaults to `claude-opus-5-6` (a reasoning-dominated
call where the extra capability earns its cost once per sweep); the six lanes
stay on haiku/sonnet. Override the synthesis model without a code change via
`SYNTHESIS_MODEL` (env or `.env`), e.g. `SYNTHESIS_MODEL=claude-fable-5`, or the
`--synthesis-model` flag. Fable 5 is access-gated: it returns `not_found_error`
unless your Console admin has accepted 30-day data retention (misuse detection
only, not training).

To take model bumps without a code change, point `MODEL_REGISTRY` at a shared
`models.json` (tiers `claude.opus` for synthesis, `claude.sonnet` /
`claude.haiku` for lanes, plus a `pricing` map). Each Claude model resolves
`--synthesis-model` / `SYNTHESIS_MODEL` / `LANE_MODEL_SONNET` /
`LANE_MODEL_HAIKU` first, then the registry, then the built-in default. A model
with no known price is recorded as unknown cost with a warning, never as $0.

> **Tip:** the run signature is long. Describe what you want in plain English to
> any capable LLM and ask it to emit the full `--flag` invocation (topic, lanes,
> depth, folder). Quicker and less error-prone than hand-writing the command.

### Writing a research brief

Briefs are plain markdown files in `prompts/`. `--brief-file prompts/<name>.md`
reads four sections and ignores everything else:

| Section | Reaches |
|---|---|
| `## Topic string` | lanes and synthesis |
| `## Sub-questions` | lanes and synthesis |
| `## Lane directive` (optional) | the six lane agents only |
| `## Synthesis directive` (optional) | the synthesis pass only |

The two directive sections are free-form: role, audience, register, output
contract, whatever the brief needs. They let the lanes work at one altitude
(retrieve the engineering detail) while the report lands at another (answer the
strategic question from that detail). The lane directive rides in the cached
system prefix, so it costs one cache write per sweep however many lanes run.

Anything under any other `##` heading is reported at submit time and reaches no
model, so a role block in the wrong place fails loudly rather than silently.

There are three ways to write a brief, easiest first:

**1. The `sweeper-prompt-creation` skill (recommended).** If you drive this repo
from Claude Code or another agent that reads skills, invoke the `sweeper-prompt-creation` skill
shipped in this repo at [`sweeper-prompt-creation/SKILL.md`](sweeper-prompt-creation/SKILL.md).
Describe your research goal in plain English; it
interviews you for the gaps (time window, lanes, depth), writes a well-formed
`prompts/<slug>.md`, and offers to launch the sweep. This path needs the least effort:
a good brief shapes the evidence the lanes collect.

**2. Any capable LLM.** No skill? Paste `prompts/sweep-template.md` into any
model, describe the goal, and save the returned brief into `prompts/`.

**3. By hand.**

```bash
cp prompts/sweep-template.md prompts/my-topic.md
# edit: fill in the topic string and 2–4 themes of sub-questions
```

The template documents the expected structure (topic string with a date range,
themed sub-question blocks, and the optional directive sections). Three real
briefs ship alongside it in `prompts/` as worked examples. The directory is
gitignored, so your own briefs stay out of version control unless you add them
with `git add -f`.

## Quick start (with 1Password, optional)

This route needs an `op-fetch` resolver on `PATH`. It is not shipped with this
repo: bring your own that resolves the named `op://` refs and execs the child
with a sanitised env (the contract is in [`docs/SECURITY.md`](docs/SECURITY.md)).
Without it the wrappers fall back to `.env`.

```bash
cp op-refs.local.sh.example op-refs.local.sh   # set your real op:// vault refs
npm run auth:check:secure                       # resolves refs via op-fetch

./batch-search.sh \
  --brief-file "prompts/token-cost-of-ownership.md" \
  --from 2023 \
  --lanes financial,frontier,academic,vc,blogs \
  --depth standard \
  --folder "token-cost-of-ownership"
```

Use `./list-batches.sh` to inspect pending jobs and `./resume-batch.sh <n>` to collect results.

If a completed batch comes back with some lanes errored/expired/canceled, resubmit just those
lanes (Claude only: the Batches API best practice is to resend exactly the failed `custom_id`s,
which is free since those requests were never billed):

```bash
./run-secure-sweep.sh --resubmit-failed <batchId>
# prints the failed lanes, submits a follow-up batch, and saves a new job manifest
./run-secure-sweep.sh --resume <newBatchId>
```

The resubmission writes to its own `<folder>-resubmit-<id>` output folder rather than merging
into the original run automatically: combine the two by hand (see the guidance printed by
`--resume` on a resubmitted job) or fold the resubmitted lane files into the original folder's
`lanes/` directory and re-run `--re-synthesise <original-folder>`.

To redo one lane of a finished run in place (a stub or thin lane), skip the scratch folder:

```bash
./run-secure-sweep.sh --provider claude --claude-auth api-key --re-synthesise <folder> --rerun-lanes tech
```

## Running in a Claude Code cloud session

A cloud session has no 1Password and no vault. `./cloud-sweep.sh --brief-file prompts/x.md --folder <slug> ...` runs a sync sweep on the Claude subscription route (the session needs `SWEEP_CLAUDE_OAUTH_TOKEN`, which the script maps onto `CLAUDE_CODE_OAUTH_TOKEN` because the cloud runtime filters that name, plus `SWEEP_REMOTE_URL` for the https GitHub URL when the clone has no remote), then commits the result on branch `sweeps/<slug>` and pushes it, since the sandbox disappears with the session. `prompts/` is gitignored, so a brief that is not one of the tracked examples has to travel on that branch: run `./cloud-sweep.sh --stage prompts/x.md --folder <slug>` locally first, which commits the brief on `sweeps/<slug>` and pushes it, then start the cloud session on that branch. Locally, `./cloud-sweep.sh --collect <slug>` fetches that branch and copies the folder into `RESEARCH_SWEEPER_OUTPUT_DIR`. Cloud runs are sync only, so they forgo the batch discount.

## Auth routes

| Route | When to use | Credential source |
|---|---|---|
| API key (batch) | Long sweeps, async, cost-tracked | `.env`, or 1Password via `op-fetch` |
| Claude OAuth | Sync sweeps on Max/Pro quota | `CLAUDE_CODE_OAUTH_TOKEN` (`.env` or 1Password) |
| Codex auth | OpenAI sync runs, no API billing | Codex CLI auth file (`codex login`) |
| Gemini API key | Gemini sweeps, sync or batch | `GEMINI_API_KEY` (`.env`, or 1Password via `op-fetch`) |
| Gemini OAuth | Gemini sync runs, GCP-billed | `GOOGLE_ACCESS_TOKEN` (caller env; not a consumer-subscription route) |

1Password is optional. When configured, all `op://` references live in your
gitignored `op-refs.local.sh`; the resolver fetches only the named refs and
execs the child with a sanitised env. Without it, keys come from `.env`
(fill-only). Batch mode requires API-key auth for all providers.

For spend-optimised re-synthesis, collect a finished API-key batch and run only
the synthesis step through a sync-only auth route:

```bash
./run-secure-sweep.sh --provider openai --re-synthesise <folder> --from-batch <batchId> --openai-auth codex
./run-secure-sweep.sh --provider claude --re-synthesise <folder> --from-batch <batchId> --claude-auth claude-oauth
./run-secure-sweep.sh --provider gemini --re-synthesise <folder> --from-batch <batchId> --gemini-auth gemini-oauth
```

The wrapper supplies the API key needed to collect the batch results, then the
provider switches the synthesis call to the explicit Codex, Claude OAuth, or Gemini OAuth route. Gemini OAuth remains GCP-billed.

### Cost estimates

Claude API-key estimates include web-search fees ($10 per 1,000 searches, not
discounted in batch). OpenAI estimates use list rates with one Batch discount, observed web-search fees,
and reported cache read/write telemetry. Reasoning is already included in output
tokens and is not billed twice; missing provider usage is called out in the run record.
Estimates are recorded per run in `runs/stats.json`.

### Gemini provider: known limitations

- **Free-tier rate limits.** Google AI Studio free tier enforces ~5 RPM (`gemini-2.5-flash`) / ~10 RPM (`gemini-2.5-flash-lite`). Multi-lane parallel sweeps will hit this. A GCP trial billing account does not grant paid-tier rate limits. `gemini-2.5-pro` requires paid tier.
- **Batch API requires billing.** Free-tier keys return `400 FAILED_PRECONDITION` or `429 RESOURCE_EXHAUSTED` on batch create. Enable prepaid billing in Google AI Studio or use a billing-attached GCP project.
- **Grounding vs JSON mode.** Google Search grounding and native JSON structured output are mutually exclusive. The provider uses the tolerant `parseLaneResponse()` parser instead of `responseMimeType` mode; some responses fall back to plain-text extraction.
- **Empty / dropped lanes.** Upstream content-safety or grounding blocks can produce 0-source, 0-token lanes with `finishReason` other than `STOP`, and a batch item can error or fail to return. Both cases are now surfaced, not swallowed: the provider emits an explicit empty-lane placeholder and logs `Warning: no batch result for this lane …` rather than silently shrinking the lane set. Synthesis proceeds with the lanes that did return content and the lane count stays stable. If you see this warning, check the per-lane logs for a block reason or rerun that lane; a missing lane is expected behaviour, not a crash. The `--min-lanes` pre-flight still aborts if too few lanes returned real content.
- **Batch collection.** Collect Gemini/Claude/OpenAI batches via `./run-secure-sweep.sh --resume <id> --provider <p>` rather than the all-keys helper to avoid tripping the Claude both-keys auth guard.

### Claude provider: transient-error retries

Sync lane and synthesis calls retry 429/500/502/503/529 with backoff (2s/6s/18s, up to 3 retries) before degrading a lane; 429s honour the response's `retry-after` header. The SDK's own internal retry is disabled so the two layers don't multiply attempts.

## Output files

Each sweep writes to `<output-folder>/`:

| File | Purpose |
|---|---|
| `_research-sweeper-stub.md` | Placeholder written before lanes start, so the folder exists while a batch is pending. It is left in place afterwards |
| `summary-<slug>.md` | Synthesised cross-lane narrative with section headings; deep and standard sweeps also include a Mermaid `timeline` of dated milestones (granularity scaled to span; omitted on shallow sweeps or when fewer than three events are datable) |
| `collation-<slug>.md` | Evidence audit for Mariana and opt-in collated sweeps |
| `sources-<slug>.md` | Deduplicated, dated source list across all lanes |
| `lanes/lane-<name>-<slug>.md` | Per-lane markdown with narrative and citations |
| `lanes/lanes-<slug>.json` | Structured lane payload for re-synthesis |

Existing `summary-*`, `sources-*`, and lane files are not overwritten unless `--overwrite` is passed. Re-synthesis is allowed to rewrite generated outputs.

Generated Markdown sanitises absolute brief paths; lane JSON sanitises both brief and
output paths. Re-synthesis always writes to the requested folder, never a cached output
path.

A lane that hits its provider's output-token cap (Claude `max_tokens`, OpenAI `incomplete_details`, Gemini `MAX_TOKENS`) has its narrative prefixed with `[TRUNCATED at max_tokens — findings incomplete]`. If any upstream lane is marked truncated, the final summary deterministically receives a separate warning naming the affected lanes. This is distinct from a synthesis that itself truncates, which carries a `> [!warning] Synthesis truncated at max_tokens — increase depth tier or reduce lane volume.` callout. These are generated markers, not model prose: treat them as a signal to rerun with a lower lane volume or higher depth tier. A Claude synthesis refusal is a hard failure, so an empty response cannot overwrite a report or be recorded as a successful run.

Batch synthesis failures stop with the batch id and terminal status rather than polling indefinitely.

## Security

No credentials are committed to the repository: `.gitignore` excludes `.env*` (except `.env.example`), `op-refs.local.sh`, and `.claude/settings.local.json`. When 1Password is configured, keys are resolved at runtime via the `op-fetch` wrapper and never touch disk; otherwise they are read from a local, gitignored `.env`. See [`docs/SECURITY.md`](docs/SECURITY.md) for the full architecture, threat model, and rotation steps.

## Development

```bash
npm run typecheck    # type-check without emit
npm run test         # vitest unit tests
npm run build        # compile check only; the CLI runs through ts-node, not dist/
./scripts/smoke-test.sh  # typecheck + test + build
```

`customisation.md` covers adding a lane, tuning depth tiers and changing the prompts.

Some tracked files are maintainer tooling and are not needed to build, test or run
sweeps: `scripts/git-hooks/`, `scripts/install-guards.sh`, `scripts/publish-sync.sh`
and `docs/PUBLISH-WORKFLOW.md` manage a private-to-public mirror, and `stage-cards/`,
`templates/` and `state/` belong to [Autometta](https://github.com/aw-pr/autometta-public),
the agent orchestration harness used to develop the tool. The stage cards are
real ones from this repo, so they double as a worked example of it.

## Version history

| Version | Date | Summary |
|---|---|---|
| v1.4.0 | 2026-11-25 | Lane recovery and a cloud route. `--rerun-lanes` re-runs named lanes in place on re-synthesis; stub lanes are detected at collection, marked, and retried once before synthesis; a complete but thin lane prints a warning. `cloud-sweep.sh` runs a sync sweep in a Claude Code cloud session and carries the result out on a branch. Model defaults moved to `claude-sonnet-5-5` deep lanes, `claude-opus-5-5` synthesis and `gpt-6-astra` OpenAI synthesis, with Claude ids resolvable through an optional registry and forced `tool_choice` used only where the model accepts it. The Codex route runs on the Codex SDK. Cost estimates price Claude web-search fees and record an unpriced model as unknown instead of $0. Output defaults to a repo-local folder, tracking parameters are stripped from stored URLs, and lane narrative length is set per depth. Also: `--help`, an auth check that passes when one route works, and a Node 20.19 floor. Removed: the unused LLM-judge `npm run eval` step. |
| v1.3.0 | 2026-08-04 | Brief directives: `## Lane directive` and `## Synthesis directive` are read from `--brief-file` and routed to the lane agents and the synthesis pass respectively, so a brief can set role, audience, and output contract instead of only a topic and sub-questions. The lane directive rides in the cached lane system prefix (one cache write per sweep) and sits after the schema rules so it cannot displace them. Works across all three providers in both sync and batch. Also: Node 24 CI runtimes, GPT-5.6 terra/luna price-cut cost estimates, lane turn headroom beyond `searchRounds`, and an absolute-symlink-target commit guard. |
| v1.2.0 | 2026-07-28 | Non-breaking cost, quality, privacy and reliability improvements: accurate OpenAI batch/cache telemetry, bounded and deduplicated synthesis context, safe generated path references, batch failure diagnostics, refusal handling, and a documented comparison with Claude and OpenAI native research. |
| v1.1.0 | 2026-07-19 | Strict lane JSON schema across the API-key routes (shared `LANE_RESPONSE_SCHEMA`), `jsonrepair`-based tolerant parser with per-lane `parseMode` stats, OpenAI migration to GPT-5.6 models, forced `web_search` on OpenAI lanes, `--resubmit-failed` batch recovery, and the publish-PR workflow. |
| v1.0.0 | 2026-05-18 | Initial multi-lane research harness: `claude`/`openai`/`gemini` providers, sync and batch modes, API-key and OAuth/subscription auth routes, and Obsidian-ready synthesised output. |
