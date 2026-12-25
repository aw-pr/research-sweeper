# Stage card 06: a media manifest illustrates a summary

## Metadata

- **Authored:** 2026-12-25
- **Orchestrator:** Claude Fable 5.2 <claude-fable-5-2@local>
- **Worker:** GPT-6.2 Sol <gpt-6-2-sol@local>
- **Verifier:** Claude Sonnet 5.6 <claude-sonnet-5-6@local>
- **Base branch:** dev
- **Run branch:** autometta/06-a-media-manifest-illustrates-a-summary
- **Dispatch:** serial
- **Worker effort:** high
- **Verifier effort:** high
- **Worktree dependencies:** local-copy
- **Verifier panel:** false
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Cross-family, the reverse of stage 05. The work is one
  new module with a fully specified contract, so the worker is the coding-tier
  Codex seat; the operator asked on 2026-12-25 for OpenAI to be favoured. The
  Codex sandbox needs no network: the module uses Node built-ins and the run
  tree carries its own `node_modules`. Sonnet 5.6 verifies: the acceptance is
  executable, and what is left is reading a five-file diff and two short guide
  sections against a closed list.
- **Open decisions:** none

## Surfacing concern

On 2026-12-25 the operator asked for the day's research papers to carry
pictures and video from their own sources, displayed properly on the page.
The orchestration chat met that with a scratch script: a curator writes
`media/media.json` beside a finished summary, and the script places each item
in `summary-*.md` between marker comments. By the time this card was written
it had illustrated the El Niño and heat-surprise papers, and the output had
been rendered through the website's own Markdown renderer in a browser: six
images, two YouTube embeds and one video file displayed.

The script lives in a session scratch folder and has no tests. This card
brings the behaviour into the repo as a module and a command with a frozen
contract, so the next illustrated sweep does not depend on a file that a
reboot clears.

The operator was away when this card was written and had asked for Autometta
to be used for part of the day's work. The orchestration chat took the
interview decisions itself and recorded them here: the module's functions,
the block format, the command name, `Amendment authority: park`, and keeping
the command out of `research-sweep.ts`. The card was prepared in the working
chat, not a fresh one. A reference build exists in scratch and passed every
frozen case; it is evidence only and is not on the base.

## Objective

`npm run media:apply -- <output-folder> [--check]` places the items of that
folder's `media/media.json` in its `summary-*.md`, repeatably and reversibly,
without changing a byte of the paper's own text.

## Inputs (read these in your own context)

- src/__tests__/media-placement.test.ts
- package.json
- AGENTS.md
- README.md

Do not read anything else unless you need to; keep your context lean. The
frozen test is the exact statement of every rule below.

## Deliverables

All files listed here must be created or modified. Paths are relative to repo root.

1. `src/media.ts` (new): exports `validateMediaManifest`, `stripMedia`,
   `applyMedia` and `applyMediaToFolder` as specified under Behaviour. It
   imports Node built-ins only.
2. `apply-media.ts` (new, repo root, beside `research-sweep.ts`): the command.
   It parses its arguments, calls `applyMediaToFolder` and prints the report.
3. `package.json`: one added script, `"media:apply": "npx ts-node apply-media.ts"`.
   No other change.
4. `AGENTS.md`: one new section headed `## Illustrated summaries`, placed
   immediately before `## Architecture`.
5. `README.md`: one new short section headed `## Illustrated summaries`,
   placed immediately before `## Architecture`.

## Behaviour

### Functions

| Export | Signature | Result |
|---|---|---|
| `validateMediaManifest` | `(manifest: unknown) => string[]` | One message per problem, in item order; empty when valid |
| `stripMedia` | `(markdown: string) => string` | The text with every media block and the gallery removed |
| `applyMedia` | `(markdown: string, manifest) => { markdown, placed, unplaced }` | Strips, then places. Throws an `Error` whose message holds every validation message when the manifest is invalid |
| `applyMediaToFolder` | `(folder: string, options?: { check?: boolean }) => { summaryPath, placed, unplaced, changed }` | Reads and, unless `check`, writes the summary |

`placed` is `{ id, heading }[]` in manifest order, where `heading` is the
heading's text without its hashes, or `top`. `unplaced` is the ids, in
manifest order, of items that went to the gallery. `summaryPath` is
`path.join(folder, <file name>)`. `changed` says whether the placed text
differs from the file as read.

### Manifest

`{ hero?: string, items: Item[] }`, with any other top-level field ignored.
An item has `id`, `kind` (`image`, `youtube` or `video`), `url`,
`source_page`, `title`, `caption`, `credit`, `licence`, `place_after`, and
optionally `youtube_id`, `poster` and `aspect`. Any other item field is
ignored.

| Rule | Message must name |
|---|---|
| `items` is an array (an empty one is valid) | `items` |
| `id` matches `^[a-z0-9][a-z0-9-]{1,60}$` | `id` |
| `id` is not repeated | the id and `duplicate` |
| `kind` is one of the three | the id and `kind` |
| `url` and `source_page` are strings matching `^https://[^\s"<>()]+$` | the id and the field name |
| `poster`, when present, matches the same pattern | the id and `poster` |
| `title`, `caption`, `credit`, `licence`, `place_after` are non-blank strings | the id and the field name |
| a `youtube` item has `youtube_id` matching `^[A-Za-z0-9_-]{11}$` | the id and `youtube_id` |
| `title` and `caption` hold no em dash (U+2014) | the id and `em dash` |
| `aspect`, when present, is `16:9` or `9:16` | the id and `aspect` |
| `hero`, when present, is the id of an item | `hero` |

Each broken rule yields exactly one message, and a valid manifest yields
none. A message about an item starts `item ID: ` and then names the field or
rule; an item with no usable id is `item (no id): `. The other two start
`manifest: `.

### Placement

Work on the stripped text, split into lines. A fenced block runs from a line
opening with three backticks or tildes to the next such line; no line inside
one is a heading.

1. **Top.** The hero, then every other item whose `place_after` is `top`
   (case ignored) in manifest order, goes after the last non-blank line
   before the first `## Overview` heading. With no such heading, or nothing
   before it, these items are unplaced.
2. **Heading.** Any other item names a heading of level 2 to 4. The match is
   on the heading's text, trimmed, case ignored; the first match wins. No
   match leaves the item unplaced.
3. **Section.** A heading's section runs to the next heading of any level.
   Its insertion points, in order, are: the heading line itself, unless the
   section's first non-blank line opens a fenced block; then the last line of
   every block in the section (a block ends at a blank line or the end of the
   section, and a fenced block is one block). A point is dropped when the
   next non-blank line in the section opens with `Sources:`, `Source:` or the
   same in bold, or when the block and the next block are both list items,
   both table rows or both quoted lines.
4. **Spread.** With `k` items naming one heading and `n` points, item `i`
   (from 0, manifest order) goes after point `floor(i × n / k)`.
5. **Gallery.** Unplaced items go, in manifest order, into one gallery after
   the last non-blank line before `## Open Questions`, or after the last
   non-blank line of the document when there is no such heading.
6. **Emission.** Each block is written as one blank line and then the block,
   after its point. Blocks sharing a point follow in order, and a gallery
   comes after any block at the same point. `stripMedia` removes exactly
   that, so stripping a placed text returns the original byte for byte.

### Block format

Whitespace runs in `title`, `caption`, `credit` and `licence` collapse to one
space. The alternative text is the title without square brackets; in an
attribute its double quotes become `&quot;`.

| Kind | Lines between `<!-- media:begin ID -->` and `<!-- media:end ID -->` |
|---|---|
| `image` | `![ALT](URL)`, blank, `*CAPTION Credit: CREDIT (LICENCE). [Source](SOURCE_PAGE)*` |
| `youtube` | `<iframe src="https://www.youtube-nocookie.com/embed/YOUTUBE_ID" title="ALT" width="100%" style="aspect-ratio: 16 / 9; border: 0;" loading="lazy" allowfullscreen></iframe>`, blank, the caption line ending ` · [Watch on YouTube](https://www.youtube.com/watch?v=YOUTUBE_ID)*` |
| `youtube` with `aspect` `9:16` | the same with `width="360" style="max-width: 100%; aspect-ratio: 9 / 16; border: 0;"` |
| `video` | `<video controls preload="none" width="100%" poster="POSTER" src="URL"></video>` (no `poster` attribute without one), blank, the caption line |

The gallery is `<!-- media:gallery-begin -->`, `## In pictures`, then each
block preceded by a blank line, then `<!-- media:gallery-end -->`.

### Folder and command

`applyMediaToFolder` expects exactly one `summary-*.md` in the folder and a
`media/media.json`. It throws, with a message naming what is wrong, when
there is no summary or more than one, no manifest, a manifest that is not
JSON, or an invalid manifest; in each case nothing is written. It writes the
summary only when the text changed and `check` is not set, and creates no
other file.

| Command | Standard output | Exit |
|---|---|---|
| `<folder> --check` | `NAME: P placed, G in gallery (check only, nothing written)`, then one line per item | 0 |
| `<folder>`, text changed | `NAME: P placed, G in gallery`, then the item lines | 0 |
| `<folder>`, nothing to change | `NAME: P placed, G in gallery (already up to date)`, then the item lines | 0 |
| a folder that is not ready, or an invalid manifest | nothing; the error message on standard error | 1 |
| no folder argument | nothing; `usage: npm run media:apply -- <output-folder> [--check]` on standard error | 2 |

`NAME` is the summary's file name. Item lines are two spaces, the id,
` -> ` and the heading for placed items, then two spaces, the id and
` -> In pictures` for unplaced ones.

### Guides

Both sections name the command as `npm run media:apply -- <output-folder> [--check]`
and the manifest as `media/media.json`. The `AGENTS.md` section states these
six facts and nothing that contradicts a frozen case:

1. The command reads the folder's manifest and rewrites its one summary;
   nothing else in the folder changes.
2. The sweep never creates the manifest. Whoever curates it answers for each
   item's accuracy and licence; the command checks the manifest's shape only.
3. Where items go: the hero and `top` items between the title and
   `## Overview`, the rest under their headings and spread through the
   section, with a paragraph kept with its `Sources:` line and no list, table
   or diagram split; unmatched items under `## In pictures`.
4. Blocks sit between the begin and end markers, a second run replaces them,
   and removing them returns the summary unchanged.
5. `--check` writes nothing, and an invalid manifest exits 1 and leaves the
   summary alone.
6. Media stays at its remote address, and `--re-synthesise` rewrites the
   summary without the blocks, so the command is run again afterwards.

The `README.md` section is at most six lines: the command, what it does, the
`--check` flag, and a pointer to `AGENTS.md` for the rules.

## Constraints

- Do not edit the frozen block in `src/__tests__/media-placement.test.ts` or
  in `src/__tests__/subscription-sdk-floor.test.ts`.
- Add no dependency. `package-lock.json` does not change.
- Do not change `research-sweep.ts`, anything under `src/` other than the new
  module, `SKILL.md` or `sweeper-prompt-creation/SKILL.md`. No sweep, lane,
  synthesis or re-synthesis behaviour changes.
- The module and the command make no network request and download nothing.
- Run each Check in the foreground, one at a time, and wait for it to exit.
  The command case starts `ts-node` five times and can take a minute.
- Leave the changes uncommitted in the run worktree. The harness commits.
- British English, no em dashes, no absolute home paths, in code, comments
  and guide text.

## Checks

- red: npm test -- media-placement
- green: npm run typecheck
- green: npm test -- --exclude src/__tests__/media-placement.test.ts --exclude src/__tests__/cloud-sweep.test.ts

## Acceptance criteria

The verifier will check each of these. Failure of any one is a failure of the stage.

The Claude CLI verifier runs every Check in the run worktree, one at a time
in the foreground, and reads the candidate with `git diff HEAD` and
`git status --short --untracked-files=all`.

1. Check 1 exits 0 with all 38 cases passed and none skipped. On the base at
   d62c062 it exits 1 with 38 failed.
2. Checks 2 and 3 exit 0 with no skipped cases. On the base both exit 0.
   Check 3 leaves out `src/__tests__/cloud-sweep.test.ts`, whose dry-run case
   needs an `origin` remote that a replay copy lacks; it tests the bash
   launcher and nothing this card touches.
3. `git diff --name-only HEAD` and the status listing name exactly
   `AGENTS.md`, `README.md`, `apply-media.ts`, `package.json` and
   `src/media.ts`. In `package.json` the only change is the added
   `media:apply` script and the comma it needs on the line above.
   `src/media.ts` and `apply-media.ts` import nothing outside Node built-ins
   and each other.
4. `AGENTS.md` has a `## Illustrated summaries` section immediately before
   `## Architecture` that states the six facts listed under Guides, and
   `README.md` has a section of the same name, at most six lines, immediately
   before its `## Architecture`. Neither section states anything a frozen
   case contradicts.

These four criteria and the 38 frozen cases are the whole of the review. Put
any other finding, with its reproduction, in `additional_findings`. Missing
evidence for a criterion prevents PASS.

## Contract test

- **Test file:** src/__tests__/media-placement.test.ts
- **Assertions digest:** sha256:f4ff1a8e3bc4fef6653f1bef8c05eb2b60ae8229c6f84f04e167c0865136943f
- **Oracle proof:** On d62c062bc411e06f06fd736d3d63fdb7aa5357e5 plus this
  test, `npm test -- media-placement` on the author host exited 1 with 38
  failed, 0 passed and 0 skipped. First failure: `src/media.ts` does not
  exist (`Cannot find module '/src/media'`), which stops the 37 cases that
  load it; the remaining case fails on `package.json` having no `media:apply`
  script. The missing module is the deliverable, not an environment gap.
  `npm run typecheck` stays at exit 0 with the test present. Positive
  control: a reference build of the five deliverables in a disposable copy of
  the base passed 38 of 38, and the whole suite there passed 426 cases in 43
  files with the typecheck clean. Negative controls: eighteen single-line
  mutations of that build each turned at least one case red and none passed
  unnoticed: the `Sources:` guard removed (2 red), the list and table guard
  removed (2), the diagram rule removed (1), the end-of-section point removed
  (3), a strip that leaves a blank line (3), every item stacked under the
  heading (3), em dashes allowed (2), brackets allowed in links (1), a check
  that still writes (2), manifest order at the top (1), case-sensitive
  headings (1), a fenced `#` line read as a heading (1), repeated ids allowed
  (1), the gallery after `## Open Questions` (1), a poster always written
  (1), the command exiting 0 on a bad manifest (1), 16:9 for every embed (2)
  and validation skipped on apply (3).

Preparation receipt (ordinary card): base red, positive control, the
eighteen negative controls and the regression rehearsal (the full suite on
the reference build) were run by the orchestrator on 2026-12-25. Strict lint
and `autometta card-test` results are kept with the card-test receipts under
`state/`. The cold read and claims closure were not run, as the tier permits;
no existing test reads `AGENTS.md`, `README.md` or the `scripts` block of
`package.json`.

## Out of scope

Finding, downloading or licensing media, and any check that a remote file
exists. A `--media` flag on `research-sweep.ts` or automatic placement after
synthesis or `--re-synthesise`. Resolving a bare folder name against
`RESEARCH_SWEEPER_OUTPUT_DIR`. The two skill files. How the website renders
the blocks.

## Budget

- **Worker wall-clock:** 45 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.5M tokens. Comparable landed card: 04-finops-monitor, a new module with its tests, measured at 2,207,513 tokens in one attempt (worker 1,763,040, verifier 444,473).

## Dispatch envelope

Return status, the five changed paths, the exit status and passed, failed and
skipped counts of each Check, the output of
`npx ts-node apply-media.ts` run with no argument, and any gap. Park any
amendment.

## Family-specific notes

Codex worker: the sandbox has no network and needs none. Use the run tree's
`node_modules` as provisioned and install nothing. Claude verifier: run the
Checks in the foreground one at a time; do not wait on a background job.
