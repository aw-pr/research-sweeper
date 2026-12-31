# Writing a research brief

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
shipped in this repo at [`sweeper-prompt-creation/SKILL.md`](../sweeper-prompt-creation/SKILL.md).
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
