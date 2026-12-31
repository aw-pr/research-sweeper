# Research Brief: Blaming the weather: how extreme-event attribution works

## Topic string (paste into --topic)

```
Extreme weather event attribution from January 2003 to December 2026: how scientists estimate the influence of human-caused warming on individual heatwaves, floods, droughts, storms and wildfires, how the rapid-attribution method works and how reliable it is, where it is weakest, how its findings are used in courts, insurance, loss-and-damage finance and the media, and what the cumulative record of studies shows about a changing climate.
```

## Lane directive

Work as a specialist researcher in earth and environmental science, gathering evidence for a report aimed at an informed general reader.

Read the lane roles for this subject as follows. Financial covers insurers, reinsurers, central banks, public budgets, economic-loss datasets and regulation. Frontier covers the agencies, research centres and observing programmes that produce the primary data, models and forecasts, and independent evaluation of their output. Academic covers peer-reviewed and preprint science. VC covers analyst, risk-modelling and forecasting views, checked against what later happened. Blogs covers working scientists and specialists writing in their own voice. Tech covers operational practitioners (forecasters, engineers, emergency planners, land and conservation managers) and their operating records and post-event reviews.

Take the long view. Find the longest reliable record for each measurement and say how far back it goes, then establish the position as of December 2026 from dated sources. Spend at least two searches on the most recent twelve months. For each figure record the value, unit, period, baseline and who measured it. Separate what was observed from what was modelled or forecast. Where a much-quoted number traces to one study or dataset, say so and look for independent confirmation or challenge. Record disagreements between research groups and what each side rests on.

The report will be illustrated from its own sources. Where two sources are equally strong, prefer the primary agency or open-access page that carries the original imagery, maps, charts or footage of the event or measurement. Do not paste image or video links into the narrative.

## Synthesis directive

Write for an informed general reader who wants the long view and is not a specialist. Open with the present position as of December 2026 in plain terms, then set it against the longest reliable record, then say what is expected over the coming decades and how confident the evidence is. Give numbers with units, dates and baselines. Mark clearly what is measured, what is modelled and what is disputed, and give the strongest counter-argument to the leading view. Explain a mechanism in a sentence or two where the reader needs it. Include consequences for the UK and Europe where the evidence supports them. Do not embed images, video or media links: illustration is added in a separate pass.

## Sub-questions for synthesis to address

**Methods**
- How do the probability-based and storyline approaches differ, and how do choices about event definition, region and baseline change the answer?
- How does a rapid study produce a result within days or weeks, and what is traded for the speed?

**Reliability**
- Do rapid findings hold up when later peer reviewed? Record known revisions, studies that found no signal and events made less likely by warming.
- Where is attribution weakest: convective storms, tornadoes, drought, tropical-cyclone frequency, compound events and regions with sparse data? Why do models struggle with record-shattering extremes?
- Which events get studied and which do not, and what bias does that selection introduce into the cumulative record?

**Use**
- What is the evidence that attribution has influenced real decisions in litigation, insurance and catastrophe modelling, loss-and-damage funding and national weather services?
- How do independent critics assess the statistical framing and the way results are communicated?

**The long view**
- From the first study of the 2003 European heatwave to operational services, how much have the odds of the same class of event shifted over two decades?
- What could overturn present confidence, such as circulation changes that models miss?

## Suggested command

Claude subscription (Sonnet lanes, Opus collation, Fable synthesis):

```
./run-secure-sweep.sh --sync --provider claude --claude-auth claude-oauth \
  --brief-file "prompts/extreme-event-attribution.md" --lanes financial,frontier,academic,vc,blogs,tech \
  --from 2003 --to 2026 --depth deep --lane-model sonnet \
  --collation-model claude-opus-5-6 --synthesis-model claude-fable-5-2 \
  --folder "extreme-event-attribution-claude"
```

OpenAI subscription (Terra lanes, Sol collation, Astra 6.3 synthesis):

```
./run-secure-sweep.sh --sync --provider openai --openai-auth codex \
  --brief-file "prompts/extreme-event-attribution.md" --lanes financial,frontier,academic,vc,blogs,tech \
  --from 2003 --to 2026 --depth deep \
  --collation-model gpt-6.2-sol --synthesis-model gpt-6.3-astra \
  --folder "extreme-event-attribution-openai"
```

## Notes

- Output lands in `$RESEARCH_SWEEPER_OUTPUT_DIR/extreme-event-attribution-claude/` and `extreme-event-attribution-openai/`.
- The two runs search with different tools, so differences between them are not a clean model comparison.
