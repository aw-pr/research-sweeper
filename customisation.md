# Research Sweep: Lane Customisation Reference

This file documents how to extend or modify the shared lane and depth configuration.

## Adding a new lane

In `config/lanes.json`, add an entry:

```json
{
  "trade": {
    "label": "Industry Trade Press",
    "outlets": ["The Information", "TechCrunch", "Wired", "MIT Technology Review"],
    "searchFocus": "product launches, startup activity, technical explainers, industry commentary",
    "systemPrompt": "You are a research agent specialising in technology trade press..."
  }
}
```

Then add `"trade"` to the `Lane` type union in [`src/types.ts`](src/types.ts), to the `lanes` array in `loadLaneConfig` in [`src/config.ts`](src/config.ts), and to the `LANE_PREFIX` map in the same file (one unused letter per lane). Three places name the lanes in prose and want the same edit: the interactive prompt default and the "no valid lanes" error in [`research-sweep.ts`](research-sweep.ts), and the "Six specialist lanes" sentence in `SHARED_LANE_SCAFFOLDING` in [`src/prompts.ts`](src/prompts.ts). `--help` picks the new lane up from the config.

## Adjusting depth

Edit `config/depths.json` to change source targets:

```json
{
  "shallow": { "searchRounds": 3, "sourcesPerLane": 5 },
  "standard": { "searchRounds": 5, "sourcesPerLane": 10 },
  "deep": { "searchRounds": 8, "sourcesPerLane": 25 }
}
```

The example shows two fields only; each depth must also define `laneMaxTokens`, `synthesisMaxTokens`, `description` and `synthGuide`, or `assertDepthDefinition` in `src/config.ts` throws at load.

Three per-depth values live in code, not in `config/depths.json`, and a new or renamed depth needs an entry in each: the lane narrative length (`narrativeInstruction`) and the `model_context` budget (`modelContextInstruction`), both in `buildLanePrompt` in `src/prompts.ts`, and the thin-narrative warning floor (`THIN_NARRATIVE_FLOOR_CHARS` in `src/stop-reason.ts`).

`searchRounds` is passed into the lane prompt as the search budget ("run up to N targeted searches"). Claude API lanes are instructed to search and receive `web_search_20250305` plus the schema-submission tool. By default shallow and standard lanes (Haiku 4.5) run under `tool_choice: any`, which forces some tool use but does not independently guarantee a web search; deep lanes (Sonnet 5.5) and any model outside the allowlist in `src/claude-capabilities.ts` reject forced tool choice, so they run `tool_choice: auto` plus an instruction to call the tool. Add `--no-search` to disable the search tools entirely.

## Modifying synthesis style

The synthesis prompt in [`src/prompts.ts`](src/prompts.ts) controls the final document structure. Depth-specific synthesis guidance comes from `config/depths.json`. The `STYLE_RULES` block in the same file is shared by the lane and synthesis prompts and enforces:
- British English and no em dashes
- Short paragraphs, active voice, named publications, people and numbers
- No hedging openers or AI-tell vocabulary
- Bullets only for genuine enumeration; the synthesis is prose-led
- A dry analytical register

This is the maintainer's house style. Edit `STYLE_RULES` for a different output register, or set audience and register for one sweep with a `## Synthesis directive` in the brief.

## Output frontmatter

The YAML frontmatter written to each file:

```yaml
---
provider: claude
topic: 'AI agent orchestration'
date: 2026-04-02
from: 2019
to: 2026
lanes: [financial, frontier, academic, vc]
depth: standard
model_lane: claude-haiku-4-5-20251001
model_synthesis: claude-opus-5-5
tags: [research-sweep, claude, ai-agent-orchestration]
---
```

A sweep run from `--brief-file` also gets `brief_title` and `brief_file`. Lane
files and the in-flight stub carry their own, shorter variants.

This is Obsidian-compatible and will index correctly in Dataview queries.

## API credits vs Max/Pro quota (Claude)

Sync Claude runs can consume Max/Pro subscription quota instead of API credits via `--claude-auth claude-oauth`. Use the secure wrapper so only the OAuth token reaches the child process; without 1Password, set `CLAUDE_CODE_OAUTH_TOKEN` in `.env`.

```bash
./run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth --auth-check claude-oauth
./run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth \
  --topic "MCP protocol adoption" --from 2025 --lanes frontier,academic --depth shallow \
  --folder "mcp-adoption-maxq"
```

The route is sync-only, uses the Agent SDK's `WebSearch` tool instead of the API's, and refuses to auto-select when an API key is also present. The full list of caveats is in [`AGENTS.md`](AGENTS.md) under "Claude Agent SDK OAuth route".

## Running two lanes only (faster)

```bash
npm run sweep -- --sync \
  --topic "MCP protocol adoption" \
  --from 2025 \
  --lanes frontier,academic \
  --depth shallow \
  --folder "mcp-adoption"
```

Useful for quick orientation before a longer deep sweep.
