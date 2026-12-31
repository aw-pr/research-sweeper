---
name: sweeper-prompt-creation
description: "Draft a well-formed research brief for research-sweeper from a plain-English description, then optionally launch the sweep."
---

# Sweeper Prompt Creation Skill

Turn a plain-English research description into a well-formed `prompts/*.md` brief, then offer to launch the sweep.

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

For Mariana, identify the decision, credible alternatives including inaction, and constraints. Ask which evidence could reverse the conclusion. Request examples where helpful. Label proposals and illustrative values. Where action is supported, specify an owner, baseline, review date and stop condition. Leave markup and diagrams to the renderer.

## Evidence-led framing

Choose lanes, sources and methods to match the brief. Default lanes specify no outlets. Leave familiar studies out of new briefs unless explicitly requested or central to the question. Seek independent datasets and check for corrections or newer comparable editions within the cutoff. Preserve historical baselines. Ask for checkable expertise or direct access, original evidence, methods and limitations. Use unsupported commentary only as a lead. Keep first-hand reports scoped to the case and seek independent evidence before generalising. Source notes reach synthesis even without collation. These are prompt instructions, not automated verification. Seek local and original-language evidence where relevant, including material that could overturn the starting premise. Treat lengths and counts as guidance. Keep real consensus, uncertainty and qualitative findings visible. Model context cannot substitute for missing evidence. Mariana may recommend waiting or conclude that a general framework is unwarranted.

Collation checks repeated hosts and passages, shared underlying evidence, missing perspectives, unsupported claims and sensitivity to dominant sources. A shared host can contain independent studies. The writer receives the original evidence before the provisional audit and checks it independently.

## Optional evidence collation

Add `--collate` when many sources quote the same study or figures conflict. This adds one model pass on the same provider and auth route, including on `--re-synthesise`. It uses the synthesis model unless `--collation-model <id>` selects another (and enables collation). Normal depths retain their usual length and use one writing pass by default. For batch runs select the option at submission. A second writing batch adds cost and latency.

The audit groups dependent sources, identifies possible repeated wording and preserves counterevidence. A shared passage is a lead, never proof of dependence. The final writer checks the audit against the original lanes. Review `collation-<slug>.md` alongside the final summary. The lane cache retains the option. Each pending pass saves a hidden checkpoint in the output directory so resuming an interrupted poll with unchanged inputs reuses its batch ID. Incomplete passes stop before publication. Keep checkpoints private and inspect them before removing one to pay for a fresh attempt.

## Why this matters

A well-formed brief shapes the evidence the lanes collect. Lane agents use the topic string as a search anchor and the sub-questions to focus evidence collection. Vague prompts produce shallow coverage; specific prompts with a date anchor and grouped sub-questions produce tight, usable output.

## Workflow

### Step 1: Gather intent

Ask the user one focused question if anything is ambiguous:
- What is the core research question?
- What time window? (default: `--from` = one year before today, `--to` = current year from today's date)
- Which lanes? (default: financial, frontier, academic, vc; add blogs for independent/thesis commentary, add tech for engineering methodology & IT leadership)
- What depth? (default: standard)
- What folder name? (kebab-case slug for Obsidian output)

**Date handling:** Always use today's actual date (available via `currentDate` in system context) to derive both dates. Extract the year for `--to` (e.g. today is 19 April 2026 → `--to 2026`). Default `--from` to one year prior (e.g. `--from 2025`), but adjust based on the research topic: longer historical topics should go further back. Always include `--from` in every command (the CLI prompts for it otherwise, which stalls a non-interactive shell) and `--to` so the window is explicit. Write the date range in the topic string as calendar month + year (e.g. "April 2025–April 2026"). Never use bare "present".

Only ask what you genuinely need. If the description is sufficient, proceed directly to drafting.

### Step 2: Draft the brief

Write the brief using this exact structure:

````
# Research Brief: [Title]

## Topic string (paste into --topic)

```
[Single sentence including date range, 2–4 dimensions, no URLs]
```

Tip: Include the date range in the topic string itself: lane agents use it as a search anchor.

## Lane directive

[Optional. Role the selected lane agents adopt, how deep to dig, what to label or record, what to treat sceptically. Omit the heading entirely if the sweep needs no directive.]

## Synthesis directive

[Optional. Role, audience and register for the report. Replaces the default "research analyst" persona.]

## Sub-questions for synthesis to address

**[Theme]**
- [Specific, answerable question]
- [What evidence could change the answer?]

[Repeat for other relevant themes as needed.]

## Suggested command

Manual steps (run in your own terminal if needed):
1. `./batch-search.sh \`
2. `--brief-file "prompts/[filename].md" \`
3. `--lanes [lanes] \`
4. `--from [YYYY] \`
5. `--to [YYYY] \`
6. `--depth [shallow|standard|deep|mariana] \`
7. `--folder "[folder-slug]"`

Add `--wait` to auto-resume when the batch finishes. Default provider is `claude`; for a different provider append e.g. `--provider openai --openai-auth api-key` (batch needs the API key, not the subscription; see Provider & auth below). For a fast, model-knowledge-only run with no web search, add `--no-search`.


### Depth guide
| Depth    | Rounds | Sources/lane | Synthesis length        | Best for                          |
|----------|--------|--------------|-------------------------|-----------------------------------|
| shallow  | 3      | 5            | 300–400 words           | Quick orientation, narrow topics  |
| standard | 5      | 10           | 700–900 words           | Most research briefs              |
| deep     | 8      | 25           | 1800–2400 words         | Broad or competitive topics       |
| mariana  | 8      | 25           | 8,000–12,000 words      | Decision paper, Claude API only   |

## Notes

- Output lands in `$RESEARCH_SWEEPER_OUTPUT_DIR/[folder-slug]/` (defaults to `output/[folder-slug]/` in the repo)
- Re-run synthesis: `./run-secure-sweep.sh --provider claude --claude-auth api-key --re-synthesise [folder-slug]` (for an OpenAI folder: `--provider openai --openai-auth api-key`)
- Check batches: `./list-batches.sh`; resume a finished batch with `./resume-batch.sh`
````

### Brief quality rules

**Topic string:**
- One sentence, must include an explicit date range with both start and end as calendar month + year (e.g. "June 2025–April 2026"). Never use bare "present"; models anchor on literal dates
- Name 2–4 specific dimensions (not just the topic area)
- Include names only when they define scope or disambiguate the question. For open discovery, leave the field open. Describe the evidence needed instead of listing preferred publications, platforms or authors. Preserve any source the user explicitly wants examined.
- When the user requests a particular result be checked, assign it to the relevant lane. Have it trace the primary evidence and limitations. Let the other lanes search independently for replications, contrary evidence or omissions.
- No URLs
- No em dashes. The topic string is stored verbatim in output frontmatter and rendered as the published subtitle; use colons, commas, or parentheses instead. Also avoid opening the topic with the brief title verbatim, so the subtitle does not just repeat the title

**Directives (only these four sections reach a model):**
- `## Topic string` and `## Sub-questions` reach both the lanes and the synthesis. `## Lane directive` reaches only the selected lane agents; `## Synthesis directive` reaches only the synthesis pass. Anything under any other `##` heading is warned about at submit time and reaches nothing, so never put a role or output contract under an invented heading
- Both directive sections are optional and free-form. Use them when the lanes should work at a different altitude from the report: lanes as domain specialists retrieving detail, synthesis as strategist or writer answering the question from that detail
- Put per-claim output contracts (labelling rules, one-claim-per-bullet, recency gates, appropriate qualitative or quantitative evidence) in the lane directive. Put audience, register, and house style in the synthesis directive
- Keep directives short and declarative. They steer the model; they should not attempt to re-specify the JSON schema or citation rules the tool already enforces

**Sub-questions:**
- Organise the sub-questions into as many bold themes as the brief needs.
- Ask distinct, answerable questions. Skip filler.
- Questions direct evidence collection: avoid restating the topic
- Ask how strong the evidence is, whether different accounts are independent and what could overturn the leading explanation.
- Compare credible alternatives on the same criteria where appropriate.
- For trends, test whether the data show change, continuity or insufficient evidence.

**Lanes:**
- `financial`: enterprise adoption, regulation, market structure
- `frontier`: model releases, API changes, lab announcements
- `academic`: papers, benchmarks, empirical findings
- `vc`: investment narratives, analyst views
- `blogs`: independent analysis across platforms, newsletters and personal blogs; use for thesis-style commentary or to validate a referenced post
- `tech`: authoritative practitioner and methodology sources, use for engineering practice, architecture, IT leadership topics

**Depth:**
- `shallow`: narrow topic, quick orientation, low cost
- `standard`: most topics, balanced coverage (default)
- `deep`: broad competitive landscape or historical analysis
- `mariana`: decision paper, proposals and worked examples via the Claude API

**Provider & auth (load-bearing):**
- `--provider claude|openai|gemini` selects which provider runs the lanes + synthesis. Default is `claude`.
- **Batch mode requires API-key auth.** The subscription / OAuth routes are sync-only and hard-fail in batch: `--openai-auth codex`, `--claude-auth claude-oauth`, `--gemini-auth gemini-oauth`. So "run it as a batch on provider X" always means provider X's API key (metered billing), never the subscription.
- When both a provider's API key and its OAuth/subscription credential are present and no auth flag is given, the tool refuses to guess and throws, so pass the auth flag explicitly.
- **Comparing providers is not a clean model comparison.** Lane search differs by route: Claude API lanes are given `web_search_20250305` and told to use it (tool use is forced only on models that accept a forced `tool_choice`, and a search call is never guaranteed), OpenAI API-key lanes force `web_search`, the Claude Agent-SDK route uses a different `WebSearch` tool, and Gemini grounding cannot be forced. Source selection therefore diverges. The run records `authMode` in `runs/stats.json` so comparisons stay honest. Flag this confound to the user before they read provider A vs B as quality.

### Step 3: Show the draft

Present the full draft to the user before writing anything. Ask for changes.

### Step 4: Write the file

Once approved, write the brief to `prompts/[folder-slug].md` in the research-sweeper repo (the `--brief-file` path the lanes and synthesis read from).

Confirm the file path to the user.

### Step 5: Offer to launch

Ask: "Ready to launch? I can start it as a batch run in a tmux session here, or hand it to a Claude Code cloud session."

**Local batch (default, API key, 50% batch discount):**
Manual steps (run in your own terminal if needed):
1. `tmux new-session -d -s sweep-[slug] \`
2. `'./batch-search.sh --brief-file "prompts/[filename].md" \`
3. `--from [from] --to [to] --lanes [lanes] --depth [depth] --folder "[folder]"'`


Without `--wait` the session ends as soon as the batch is submitted, so confirm with `./list-batches.sh`, not `tmux ls`, and remind the user to monitor it the same way. Add `--wait` to the command only when the user wants the job to auto-resume, with the default synthesis, on the API key. For a two-step plan where synthesis runs on a subscription route, launch without it; if a `--wait` session is already running, stop it with `tmux kill-session -t sweep-[slug]` once "Batch submitted" appears.

**Cloud session (Claude subscription, sync, no batch discount):**

A Claude Code cloud session has no 1Password and no vault, so the sweep runs on the Claude OAuth route and carries its result out on a git branch. Requirements: the cloud environment holds `SWEEP_CLAUDE_OAUTH_TOKEN` (the value from `claude setup-token`; the runtime filters `CLAUDE_CODE_*` names, so the script maps this one across) and `SWEEP_REMOTE_URL=https://github.com/<owner>/<repo>.git` (a clone made by `claude --cloud` can have no remote; the session's GitHub proxy supplies credentials) and can push to `origin`. `prompts/` is gitignored, so first put the brief on the sweep branch from here:

```
./cloud-sweep.sh --stage prompts/[filename].md --folder "[folder]"
```

Then open the cloud session on branch `sweeps/[folder]` and give it this task, filled in:

```
npm ci && ./cloud-sweep.sh --brief-file "prompts/[filename].md" --from [from] --to [to] --lanes [lanes] --depth [depth] --synthesis-model claude-fable-5-1 --folder "[folder]"
```

`cloud-sweep.sh` runs the sync sweep on the Claude OAuth route and commits `sweeps/[folder]` on the same branch, then pushes it. Fable 5.1 synthesis needs Agent SDK 0.3.283 or newer, which the lockfile pins. When the session reports the push, pull the result into the vault locally:

```
./cloud-sweep.sh --collect [folder]
```

That fetches the branch and copies the folder into `RESEARCH_SWEEPER_OUTPUT_DIR`. Codex and Gemini routes are not wired for the cloud path: Codex needs an `auth.json` written under `CODEX_HOME` and Gemini needs an API key, neither of which the script provisions.

## Reference

- Tool behaviour, auth routes, lane models, and cost defaults: research-sweeper `AGENTS.md`.
- Existing briefs to mirror for format: `prompts/*.md` in the repo.
