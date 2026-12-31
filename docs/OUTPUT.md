# Output files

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
