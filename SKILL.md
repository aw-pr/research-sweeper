---
name: research-sweep
description: "Runs parallel-lane research via the research-sweeper CLI, comparing tools/frameworks/approaches/topics and producing Obsidian-ready markdown notes with synthesis. Use when the user asks to compare technologies, evaluate a stack, run a research sweep, research multiple options, or produce research notes for Obsidian."
---

# Research Sweep

## When to use

Trigger on phrases like: "compare X and Y", "research these options", "tech sweep on…", "evaluate this stack", "produce research notes", "run a sweep on…".

Specifically:
- The user wants parallel research lanes (multiple sources/providers) with a synthesis pass.
- The user wants Obsidian-ready markdown output.
- The user references the `research-sweeper` repo or its CLI.

## Workflow

1. **Confirm scope**: topic, lanes, depth, provider, output folder.
2. **Load brief**: if a markdown brief exists, pass it via `--brief-file <path>` instead of retyping the topic and sub-questions. It feeds both the lanes and synthesis.
3. **Run sweep**: drive the secure CLI wrapper (see Command surface). Default mode is **batch** (submits and prints a `batchId`); add `--sync` for an immediate single-shot result. Always pass `--topic` (or a `--brief-file` whose `## Topic string` supplies it) plus `--from`, `--lanes`, `--depth` and `--folder`: any one missing drops the CLI to an interactive prompt that stalls in a non-interactive shell; redirect `< /dev/null` as a guard.
4. **Poll / collect**: for batch runs, list with `./list-batches.sh` and collect a finished batch with `./run-secure-sweep.sh --resume <id> --provider <p>`.
5. **Verify outputs exist**: check the output folder before reporting success.
6. **Synthesise**: default synthesis model is `claude-opus-5-6`; override via `--synthesis-model`. Rebuild a report from cached lane data without re-fetching via `--re-synthesise <folder>`. A lane or synthesis call that hits `max_tokens` is flagged, not silently accepted: a truncated lane narrative is prefixed `[TRUNCATED at max_tokens — findings incomplete]`, and a truncated synthesis markdown carries a `> [!warning]` callout. Both are generated markers, so treat them as a cue to rerun with fewer lanes or a deeper tier.

## Mariana deep

Use `--depth mariana` (alias `mariana-deep`) for a decision paper when the reader needs an argument and an assessment of possible actions. For a survey of the evidence alone, use `deep`. Mariana requires `--provider claude --claude-auth api-key`. It is metered, supports batch and sync, and excludes subscription routes and `--test`. Six lanes are the default. Each gets eight requested search rounds and up to 25 retained sources.

The defaults are Sonnet 5.6 research (40k output tokens per lane), Opus 5.6 evidence collation (64k) and Fable 5.2 final synthesis (96k). Both writing stages use high effort. These are ceilings including reasoning. The target is 8,000–12,000 words including tables, limited by evidence. Explicit model flags override the defaults. Batch mode waits on three sequential jobs with `--wait`. Without it, resume the original lane batch to run both writing stages.

```bash
./batch-search.sh --provider claude --claude-auth api-key \
  --brief-file "prompts/decision.md" --from 2023 --to 2026 \
  --depth mariana --folder decision-paper --wait
```

Mariana requires sourced, non-stub, untruncated lanes. The final writer gets the audit, original lane narratives and retained source register. The audit timeline is preserved exactly once. If fewer than three milestones can be dated, the audit must give a `NO_TIMELINE` reason. Check any omission before publication. Keep the executive thesis, decision criteria and limits visible. Use short inline source links, expandable evidence and decision tables. A link matching the register does not prove the claim. Check pivotal claims against the originals.

Graphviz `dot` on PATH is optional. A bounded process or decision diagram carries a versioned specification and renders as a square navy SVG. Without Graphviz the specification and text alternative survive for downstream rendering. Invalid or duplicate diagrams fail validation. Mermaid is reserved for the interactive chronology. Before publishing, verify both diagram and chronology, open evidence panels and sample milestone-to-source links on desktop and mobile. Keep the audit and checkpoints private. Only the final paper is a `summary-*.md`. Standard and deep sweeps may also include one such diagram where the evidence describes a bounded process or a run of yes/no decisions. There an invalid or extra diagram is dropped with a warning and the summary is still written.

## Evidence-led framing

Choose lanes, sources and methods to match the brief. Default lanes specify no outlets. Leave familiar studies out of new briefs unless explicitly requested or central to the question. Seek independent datasets and check for corrections or newer comparable editions within the cutoff. Preserve historical baselines. Ask for checkable expertise or direct access, original evidence, methods and limitations. Use unsupported commentary only as a lead. Keep first-hand reports scoped to the case and seek independent evidence before generalising. Source notes reach synthesis even without collation. These are prompt instructions, not automated verification. Seek local and original-language evidence where relevant, including material that could overturn the starting premise. Treat lengths and counts as guidance. Keep real consensus, uncertainty and qualitative findings visible. Model context cannot substitute for missing evidence. Mariana may recommend waiting or conclude that a general framework is unwarranted.

Collation checks repeated hosts and passages, shared underlying evidence, missing perspectives, unsupported claims and sensitivity to dominant sources. A shared host can contain independent studies. The writer receives the original evidence before the provisional audit and checks it independently.

## Optional evidence collation

Add `--collate` when many sources quote the same study or figures conflict. This adds one model pass on the same provider and auth route, including on `--re-synthesise`. It uses the synthesis model unless `--collation-model <id>` selects another (and enables collation). Normal depths retain their usual length and use one writing pass by default. For batch runs select the option at submission. A second writing batch adds cost and latency.

The audit groups dependent sources, identifies possible repeated wording and preserves counterevidence. A shared passage is a lead, never proof of dependence. The final writer checks the audit against the original lanes. Review `collation-<slug>.md` alongside the final summary. The lane cache retains the option. Each pending pass saves a hidden checkpoint in the output directory so resuming an interrupted poll with unchanged inputs reuses its batch ID. Incomplete passes stop before publication. Keep checkpoints private and inspect them before removing one to pay for a fresh attempt.

## Command surface

Run from the `research-sweeper` repo root. The secure wrappers are the supported surface: they resolve keys through `op-fetch` when 1Password is configured and fall back to `.env`/`.env.local` when it is not (see Auth & billing safety).

**Provider routes:**

| Provider | Command |
|---|---|
| Claude (default) / OpenAI | `npm run sweep:secure -- [--provider openai] ...` |
| Gemini | `npm run sweep:secure:gemini -- ...` |

**Common flags:**

`--topic "<string>"` (required unless `--brief-file` supplies it) · `--brief-file <path>` · `--depth shallow|standard|deep|mariana` (5 / 10 / 25 / 25 sources) · `--lanes financial,frontier,academic,vc,blogs,tech` (all six is only the interactive prompt's default) · `--from <year>` / `--to <year>` · `--folder <name>` · `--synthesis-model <model>` · `--overwrite` · `--sync` (single-shot; omit for batch).

Example: deep Claude batch:

```bash
npm run sweep:secure -- --topic "…" --brief-file prompts/x.md \
  --depth deep --lanes financial,academic,blogs --from 2014 \
  --folder my-topic < /dev/null
```

**Manage runs:**

| Need | Command |
|---|---|
| List / poll batches | `./list-batches.sh` |
| Collect a finished batch | `./run-secure-sweep.sh --resume <id> --provider <claude\|openai\|gemini>` |
| List completed sweeps + token cost | `npx ts-node research-sweep.ts --stats` |
| Re-synthesise from cached lanes (no re-fetch) | `./run-secure-sweep.sh --provider claude --claude-auth api-key --re-synthesise <folder>` |
| Re-run a stub or thin lane, then re-synthesise | `./run-secure-sweep.sh --provider claude --claude-auth api-key --re-synthesise <folder> --rerun-lanes <lane[,lane]>` |
| The same for an OpenAI or Gemini folder | swap in `--provider openai --openai-auth api-key` or `--provider gemini --gemini-auth api-key`; the explicit auth flag stops detection refusing to guess when a subscription credential is also present |
| Collect API batch and re-synthesise on subscription auth | `./run-secure-sweep.sh --provider openai --re-synthesise <folder> --from-batch <id> --openai-auth codex` |
| Auth check | `npm run auth:check` (or `npm run auth:check:secure`) |

**Auth-route overrides** (subscription / OAuth / GCP-billed variants):

| Route | Command |
|---|---|
| Claude Max/Pro OAuth sync | `./run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth ...` |
| OpenAI Codex sync | `./run-secure-sweep.sh --sync --provider openai --openai-auth codex ...` |
| Gemini OAuth sync (GCP-billed) | `./run-secure-sweep.sh --sync --provider gemini --gemini-auth gemini-oauth ...` |
| Gemini API-key batch | `npm run sweep:secure:gemini -- ...` (needs paid-tier billing) |

Output lands under `RESEARCH_SWEEPER_OUTPUT_DIR`, one folder per topic slug; deep and standard summaries include a Mermaid timeline section. **The intended destination is usually an Obsidian vault folder, not the repo.** The CLI's built-in default is repo-local `output/` so a fresh clone runs without writing outside the checkout, so the vault path is set in the gitignored `.env` or `.env.local` at the repo root:

```
RESEARCH_SWEEPER_OUTPUT_DIR=/absolute/path/to/obsidian/research
```

Before launching a sweep, confirm that line exists and holds an absolute path: `grep -E '^RESEARCH_SWEEPER_OUTPUT_DIR=' .env.local .env`. Both files are read, and `.env.local` wins over `.env` when both set it, so the `.env.local` value is the one that applies. If neither has it, add it first; a run that lands in `output/` has to be copied into the vault by hand afterwards. The `Output:` line the CLI prints at submit time is confirmation after the fact, not a check to act on: by then the stub is already written to that folder.

## Auth & billing safety

### Headless auth

Every secret-backed sweep goes through a secure wrapper: `npm run sweep:secure -- ...` (Claude/OpenAI) or `npm run sweep:secure:gemini -- ...`. With 1Password configured, the wrappers resolve each named `op://` ref through `op-fetch`, which authenticates as a service account and so runs **unattended: no `op signin`, no biometric prompt**. An empty `op whoami` (the interactive *user-account* session) does NOT block them; the service account is a separate credential. If a secure route fails with `OP_SERVICE_ACCOUNT_TOKEN not set`, the service-account setup is the thing to restore, not a desktop unlock. Without `op-fetch` on `PATH` the wrappers say so on stderr and run the command directly, with keys read from `.env`/`.env.local`.

### Billing-route guards

`run-secure-sweep.sh` fetches only `CLAUDE_CODE_OAUTH_TOKEN` through `op-fetch`, whose sanitised child env leaves `ANTHROPIC_API_KEY` out, and the provider also removes it in-process before importing the Agent SDK. This is what prevents accidental API-key billing during Claude OAuth sync: the protection lives in two places by design. On the `.env` fallback (no `op-fetch`), only the in-process removal applies.

**Do not** run Claude OAuth sync as raw `npx ts-node research-sweep.ts ...` unless `CLAUDE_CODE_OAUTH_TOKEN` is available through fill-only `.env`/`.env.local` loading or the exported environment. Raw invocations bypass `op-fetch` and `op://` hydration.

For OpenAI: `--sync --provider openai` strips `OPENAI_API_KEY` before the Codex child starts (lane output is schema-enforced on the Codex route too). An explicit `--openai-auth api-key` overrides the codex default and fetches the API key instead.

For split spend: `--re-synthesise <folder> --from-batch <batchId>` collects the finished batch through the provider's API-key route, then applies an explicit synthesis override such as `--openai-auth codex` or `--claude-auth claude-oauth`. The wrapper fetches both credentials only for that split collection/synthesis flow, and the provider strips the API key before entering the subscription/OAuth synthesis route.

For Gemini: on `--gemini-auth gemini-oauth`, `run-secure-sweep.sh` injects no Gemini key via `op-fetch`; `GOOGLE_ACCESS_TOKEN` must be present in the caller environment. The provider strips `GEMINI_API_KEY` in-process as a belt-and-suspenders guard. Note: the `gemini-oauth` route is **GCP-billed**: it is not a free or subscription-quota path. Batch mode hard-fails with `gemini-oauth`; use the API-key route for batch.

**Reading a Gemini `429`:** two distinct causes, do not conflate them. `RESOURCE_EXHAUSTED` with *"Your prepayment credits are depleted"* means a **paid prepay project with a zero balance**: auth and billing are correctly wired, just top up credits in AI Studio; it is not a free-tier or auth fault. A `429` quoting an RPM/RPD quota is the **free-tier rate limit** below. If lanes retry 3× then all fail `RESOURCE_EXHAUSTED`, check the message before assuming the key is wrong.

**Gemini known limitations:** Free-tier keys hit `generate_content` rate limits (~5 RPM flash / ~10 RPM flash-lite), so multi-lane sweeps require a paid-tier key. A GCP trial billing account does not unlock paid-tier limits. The Batch API and `gemini-2.5-pro` both require billing; free-tier returns `400 FAILED_PRECONDITION`. Google Search grounding and native JSON mode are mutually exclusive, so the provider uses a tolerant parser. Some lanes may return empty output due to upstream safety/grounding blocks; this is benign. Collect batches via `./run-secure-sweep.sh --resume <id> --provider gemini` to avoid the Claude both-keys guard.

**Claude 429s and other transients are handled too:** sync lane and synthesis calls on the API-key route retry 429/500/502/503/529 with backoff before degrading a lane, honouring the response's `retry-after` header on 429. This is not Gemini-only behaviour.

## Reading the result

The synthesis model writes the report inside the CLI; this skill does not edit it. Sourcing, recency and style rules (British English, no em dashes, no AI-tell vocabulary) are part of the prompts in `src/prompts.ts` and the per-depth `synthGuide` in `config/depths.json`, so change them there, not by rewriting a finished summary.

When reporting a run back, check for the generated markers before describing the findings: `[TRUNCATED at max_tokens — findings incomplete]`, `[INCOMPLETE — lane returned a stub; re-run this lane]`, the summary's upstream-lane warning, and any thin-lane warning printed at collection. Name the affected lanes and offer `--rerun-lanes` instead of presenting a partial report as complete.

## Source of truth

- [AGENTS.md](AGENTS.md)
- [CLAUDE.md](CLAUDE.md)
- [README.md](README.md)
