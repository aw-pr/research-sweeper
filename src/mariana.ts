import { diagramFigure, diagramSvg, researchDiagram } from "./research-diagram";
import { MARIANA_MODELS } from "./config";
import { sourceRegister } from "./collation";
import { LaneResult, SweepConfig } from "./types";

export function configureMariana(config: SweepConfig): void {
  if (config.depth !== "mariana") return;
  if (config.provider !== "claude" || config.claudeAuth !== "api_key" || config.test) {
    throw new Error("Mariana requires --provider claude --claude-auth api-key and cannot use --test");
  }
  if (config.laneModelId) throw new Error("Claude does not support --lane-model-id. Use --lane-model sonnet or haiku.");
  config.collate = true;
  config.collationModel ??= MARIANA_MODELS.collation;
  config.synthesisModel ??= MARIANA_MODELS.synthesis;
}

export function checkMarianaLanes(config: SweepConfig, lanes: LaneResult[]): void {
  const missing = config.lanes.filter(name => !lanes.some(l => l.lane === name && !l.truncated && !l.stub
    && l.narrative.trim() && l.sources.some(s => s.url && /^https?:\/\//i.test(s.url))));
  if (missing.length) throw new Error("Mariana needs complete, sourced lanes before collation: " + missing.join(", "));
}

const timelines = /^[ \t]*```mermaid[ \t]*\r?\n[ \t]*timeline[ \t]*\r?\n[\s\S]*?^[ \t]*```[ \t]*$/gm;

export function auditTimeline(audit: string): string | undefined {
  const blocks = audit.match(timelines) ?? [];
  if (!blocks.length && !/```mermaid/i.test(audit)) return undefined;
  const periods = blocks[0]?.split("\n").slice(2, -1).filter(line => line.trim() && !/^\s*title\s/.test(line)) ?? [];
  if (blocks.length !== 1 || !periods.length || periods.some(line => !/^\s*(?:(?:H[12]|Q[1-4])\s+)?\d{4}\s*:\s*\S/.test(line))) {
    throw new Error("Invalid collation timeline. Check the saved audit before publication.");
  }
  return blocks[0];
}

export function preserveTimeline(markdown: string, audit: string): string {
  const timeline = auditTimeline(audit);
  if (!timeline) return markdown;
  if (!/^## Overview\s*$/im.test(markdown)) {
    const title = /^# .+$/m.exec(markdown);
    const at = title ? title.index + title[0].length : 0;
    markdown = markdown.slice(0, at) + "\n\n## Overview\n\n" + markdown.slice(at).trimStart();
  }
  const body = markdown.replace(timelines, "").replace(/^## Timeline\s*(?=^## |$)/gm, "");
  const overview = /^## Overview\s*$/im.exec(body);
  const start = overview ? overview.index + overview[0].length : 0;
  const next = body.slice(start).search(/^## /m);
  const at = next < 0 ? body.length : start + next;
  return [body.slice(0, at).trimEnd(), "## Timeline", timeline, body.slice(at).trimStart()].filter(Boolean).join("\n\n");
}

export function diagramDot(json: string): string {
  return researchDiagram(json).dot;
}

export function renderDiagram(json: string): string {
  const diagram = researchDiagram(json);
  try {
    return diagramFigure(diagram, diagramSvg(diagram.dot));
  } catch (error) {
    console.warn("Diagram preview unavailable. Retained the specification and text.", (error as Error).message);
    return diagramFigure(diagram, "");
  }
}

const diagramBlocks = /^```diagram\s*\n([\s\S]*?)^```[ \t]*$/gm;

// Ordinary sweeps publish without a review gate, so a bad block is dropped and the prose stands.
export function renderSweepDiagram(markdown: string): string {
  let rendered = 0;
  return markdown.replace(diagramBlocks, (_, json: string) => {
    try {
      if (rendered) throw new Error("Expected a single diagram");
      const figure = renderDiagram(json);
      rendered++;
      return figure;
    } catch (error) {
      console.warn("Dropped a diagram from the summary. The prose is unchanged.", (error as Error).message);
      return "\0";
    }
  }).replace(/\n*\0\n*/g, "\n\n");
}

export function finishMariana(draft: string, audit: string, lanes: LaneResult[]): string {
  const sources = new Map(sourceRegister(lanes).map(s => [s.id, s.url]));
  const urls = new Set(sources.values());
  let references = 0;
  let body = draft.replace(/\]\(source:([a-z]\d+)\)/gi, (_, id: string) => {
    const url = sources.get(id.toLowerCase());
    if (!url || !/^https?:\/\//i.test(url)) throw new Error("Unknown or unlinked source: " + id);
    return "](" + url + ")";
  });
  for (const match of body.matchAll(/\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g)) {
    if (match[1].startsWith("#")) continue;
    if (!/^https?:\/\//i.test(match[1]) || !urls.has(match[1])) {
      throw new Error("Citation outside the retained register: " + match[1]);
    }
    references++;
  }
  if (!references || /\]\(source:/i.test(body)) throw new Error("Mariana requires resolved inline citations");
  if (/<\/?[a-z][^>]*>/i.test(body)) throw new Error("Unexpected HTML in Mariana draft");
  body = body.replace(/^:::evidence[ \t]+(.+)\r?\n([\s\S]*?)^:::[ \t]*$/gm,
    (_, title: string, evidence: string) => '<details class="report-evidence">\n<summary>' +
      title.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</summary>\n\n" + evidence.trim() + "\n\n</details>");
  if (/^:::/m.test(body)) throw new Error("Unclosed or nested evidence section");
  if (!body.includes("<details")) console.warn("Mariana draft has no expandable evidence section");
  body = preserveTimeline(body, audit);
  // Match the approved responsive comparison layout for the opening table.
  body = body.replace(/^(?:\|[^\n]+\|[ \t]*\r?\n){2,}\|[^\n]+\|[ \t]*$/m, (table, offset) => {
    if (body.slice(0, offset).includes("<details") || table.split("\n")[0].split("|").length !== 5) return table;
    return '<div class="report-comparison">\n\n' + table + "\n\n</div>";
  });
  let diagrams = 0;
  body = body.replace(diagramBlocks, (_, json: string) => {
    if (++diagrams > 1) throw new Error("Expected a single Mariana diagram");
    return "\n" + renderDiagram(json) + "\n";
  });
  if (/^```(?:diagram|mermaid)\b/im.test(body.replace(timelines, ""))) {
    throw new Error("Unexpected or unfinished diagram in Mariana draft");
  }
  return body;
}
