# Depths, evidence and collation

How to choose a depth, what the decision-paper mode adds, and how the optional evidence audit works. The [README](../README.md) has the short version.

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
Use `--check` to preview placement without writing. See [AGENTS.md](../AGENTS.md#illustrated-summaries) for the rules.
