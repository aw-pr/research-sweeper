# Research Sweeper

**One brief in, a sourced research paper out.** Six research agents search the web in parallel, each from a different angle. A writer then turns what they found into one paper, with every source listed and dated. It runs on Claude, OpenAI or Gemini, through an API key or a subscription you already pay for.

![Node](https://img.shields.io/badge/node-20%2B-blue) ![License](https://img.shields.io/badge/license-MIT-green) [![CI](https://github.com/aw-pr/research-sweeper/actions/workflows/ci.yml/badge.svg)](https://github.com/aw-pr/research-sweeper/actions/workflows/ci.yml)

[Why use it](#why-use-it) · [Quick start](#quick-start) · [What you get](#what-you-get) · [How it works](#how-it-works) · [How it compares](#how-it-compares) · [Documentation](#documentation)

![A research sweep titled Blaming the weather: how extreme-event attribution works. Below the title, a timeline from 2003 to 2026 plots the sources as dots in six rows, one for each research lane, with key milestones marked by year along the top. The 2004 milestone is selected, lines join it to four sources dated 2004, 2016 and 2026, and those four sources are listed underneath.](docs/images/example-sweep.png)

*A real sweep, run on a ChatGPT subscription on 25 December 2026: 63 sources across six lanes in under seven minutes. Here the 2004 milestone is selected and the sources behind it are listed below the chart. [Read the paper](https://anthonywest.co.uk/research/extreme-event-attribution), or see [the files the tool wrote and the brief that produced them](examples/extreme-event-attribution/). The page and its interactive timeline are drawn by the author's website from the sweep's milestones and dated sources; the tool itself writes Markdown.*

## Why use it

A chat assistant gives you one model's answer from whichever pages it happened to open. Research Sweeper gives you a paper you can check.

- **Six angles on one question.** Separate agents cover the financial press, primary agencies and labs, academic papers, analysts, independent writers and practitioners. No single kind of source sets the story.
- **Every source on the record.** Each paragraph cites entries in a register of sources. The register is deduplicated across the six agents and dated.
- **An audit of the evidence.** Add `--collate` and a second model groups the sources that rest on the same study, keeps the dissent, and lists the figures that failed checking.
- **Any vendor, same brief.** Run a brief on Claude, OpenAI or Gemini and compare the papers.
- **Low cost.** Batch runs cost about half the usual token price. In the maintainer's recorded runs, a one-lane shallow sweep cost about $0.06 and a six-lane deep batch $1 to $2 plus web-search fees. Claude and ChatGPT subscriptions work too.
- **Plain Markdown.** The paper, the sources and each agent's report are files you keep. They open in Obsidian, with a timeline of dated milestones near the top, and can feed a site like the one above.

The audit and the sourcing rules are instructions to the models, not automated proof. A source in the register shows where a claim came from. Check the claims your decision rests on against the originals.

## Quick start

You need Node.js 20.19 or newer, git and one provider API key. Anthropic alone is enough.

```bash
git clone https://github.com/aw-pr/research-sweeper.git
cd research-sweeper
cp .env.example .env        # set ANTHROPIC_API_KEY
npm install
npm run auth:check          # live check per route; unconfigured routes print MISS

npm run sweep -- --sync \
  --topic "State of agentic coding tools" \
  --from 2025 \
  --lanes blogs,tech \
  --depth shallow \
  --folder "first-sweep"
```

That writes `output/first-sweep/summary-*.md` in a minute or two.

For a full paper, write a brief and drop `--sync`. The sweep then goes through the provider's Batch API at about half the token cost:

```bash
npm run sweep -- \
  --brief-file "prompts/token-cost-of-ownership.md" \
  --from 2023 \
  --lanes financial,frontier,academic,vc,blogs \
  --depth standard \
  --folder "token-cost-of-ownership" \
  --wait
```

A brief is a short Markdown file: a topic, some sub-questions and optional directions for the researchers and the writer. The [brief guide](docs/BRIEFS.md) shows three ways to write one, including a skill that interviews you and writes it. The [example brief](examples/extreme-event-attribution/brief.md) produced the paper above.

## What you get

Each sweep writes one folder:

| File | What it holds |
|---|---|
| `summary-<slug>.md` | The paper: overview, timeline, findings, evidence, tensions and open questions |
| `sources-<slug>.md` | Every retained source, with an ID, a date and a note on why it matters, grouped by lane |
| `lanes/lane-<name>-<slug>.md` | Each research agent's own report |
| `collation-<slug>.md` | The evidence audit, when you ask for one |

Choose how far to go with `--depth`:

| Depth | Sources per lane | Use it for |
|---|---|---|
| `shallow` | 5 | A quick look |
| `standard` | 10 | A working paper |
| `deep` | 25 | A survey of the evidence |
| `mariana` | 25 | A decision paper of 8,000 to 12,000 words, with an audit and a separate writing stage (Claude API key only) |

To add pictures and video afterwards, run `npm run media:apply -- <output-folder> [--check]`, which places the items listed in the folder's `media/media.json`. Details are in [Depths, evidence and collation](docs/DEPTHS.md) and [Output files](docs/OUTPUT.md).

## How it works

![How research-sweeper works: an orchestrator turns one research brief into up to six parallel lanes, financial, frontier, academic, vc, blogs and tech, each an independent Claude, OpenAI or Gemini agent call. An optional collation pass audits the sources. A synthesis agent writes Obsidian Markdown: a summary, a sources file and the lanes.](docs/images/architecture.svg)

Each lane is an independent agent call with web search and a fixed output schema. The lanes run on a cheaper model and the single writing call on a stronger one. A lane that is cut short or comes back nearly empty is marked and named in the paper, so a thin result is not passed off as a full one. Every run records its models, route, token use and estimated cost.

## How it compares

| Surface | Best fit |
|---|---|
| [Claude.ai Research](https://support.claude.com/en/articles/11088861-use-research-on-claude) | Interactive, one-off research in Claude |
| [Claude Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview) and [web tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) | Building blocks for your own long-running research agent |
| [ChatGPT Deep Research](https://developers.openai.com/api/docs/guides/deep-research) | Autonomous research across web, files and code |
| Research Sweeper | Repeatable briefs, named lanes, a source register, one format across three vendors, batch pricing and cost records |

The built-in products are the better choice for a one-off question. Use Research Sweeper when you want to rerun the same brief, compare vendors, keep the evidence trail, or control what a run costs. It is a command-line tool with no web interface.

## Documentation

| You want to | Start here |
|---|---|
| Write a good brief | [Writing a research brief](docs/BRIEFS.md), [example brief](examples/extreme-event-attribution/brief.md) |
| Choose a depth or add the audit | [Depths, evidence and collation](docs/DEPTHS.md) |
| Run on a subscription, in batch or in the cloud | [Running sweeps](docs/RUNNING.md) |
| Recover a failed or thin lane | [Running sweeps](docs/RUNNING.md#recovering-failed-or-thin-lanes) |
| Read the files a sweep writes | [Output files](docs/OUTPUT.md) |
| Add a lane or change the prompts | [Customisation](customisation.md) |
| Review how keys are handled | [Security](docs/SECURITY.md) |
| See what changed | [Changelog](CHANGELOG.md) |

`npx ts-node research-sweep.ts --help` lists every flag. Two agent skills ship with the repo: [`SKILL.md`](SKILL.md) runs and collects sweeps, and [`sweeper-prompt-creation`](sweeper-prompt-creation/SKILL.md) drafts briefs.

## Development

```bash
npm run typecheck
npm run test
./scripts/smoke-test.sh     # typecheck, tests and a compile check
```

The CLI runs through ts-node and has no shell dependency. The optional `.sh` wrappers need macOS, Linux or WSL. `node_modules` takes about 700 MB because the Codex and Claude Agent SDKs ship platform binaries.

Some tracked files are maintainer tooling and are not needed to run sweeps. `scripts/git-hooks/`, `scripts/publish-sync.sh` and `docs/PUBLISH-WORKFLOW.md` manage a private-to-public mirror. `stage-cards/`, `templates/` and `state/` belong to [Autometta](https://github.com/aw-pr/autometta-public), the harness used to build this tool.

## Security

No credentials are committed. Keys come from a local, gitignored `.env`, or from 1Password at run time if you configure it. See [Security](docs/SECURITY.md).

## Licence

MIT. See [LICENSE](LICENSE).
