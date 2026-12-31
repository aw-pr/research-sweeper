# Running sweeps

Modes, credentials, recovery and provider notes. The [README](../README.md) covers the first sweep.

## Batch, wait and sync

With no mode flag the sweep is submitted through the provider's Batch API (about
half the token cost) and the CLI prints the `--resume <batchId>` command that
collects it later. Add `--wait` to poll and collect in one go, or `--sync` to run
the lanes immediately. The Claude OAuth, Codex and Gemini OAuth routes are
sync-only.

> **Tip:** the run signature is long. Describe what you want in plain English to
> any capable LLM and ask it to emit the full `--flag` invocation (topic, lanes,
> depth, folder). Quicker and less error-prone than hand-writing the command.

## Keys and output location

`.env` is loaded fill-only and never overrides a real environment variable, so the
secure wrappers (`./batch-search.sh`, etc.) also work without 1Password: they
detect that `op-fetch` is unavailable and fall back to the `.env` keys.

Generated output defaults to `output/<folder>/` inside the checkout, which is
gitignored, so a fresh clone runs without writing anywhere else. Set
`RESEARCH_SWEEPER_OUTPUT_DIR` (env or `.env`) to write into a notes vault or any
other directory.

## Choosing models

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

## With 1Password (optional)

This route needs an `op-fetch` resolver on `PATH`. It is not shipped with this
repo: bring your own that resolves the named `op://` refs and execs the child
with a sanitised env (the contract is in [`docs/SECURITY.md`](SECURITY.md)).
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

## Recovering failed or thin lanes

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

### OpenAI deep-research model names

> **Checked 2026-07-28:** OpenAI's deep-research guide still names `o3-deep-research` and `o4-mini-deep-research`, while the [official deprecations page](https://developers.openai.com/api/docs/deprecations) says those slugs shut down on 2026-07-23 and recommends GPT-5.6 Sol. Check current model availability before implementing against the guide.
