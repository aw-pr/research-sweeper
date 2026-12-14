import { execFileSync } from "child_process";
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

function label(text: unknown): string {
  if (typeof text !== "string" || !text.trim() || text.length > 80 || /[<>\x00-\x1f]/.test(text)) {
    throw new Error("Diagram labels must be short plain text");
  }
  const lines: string[] = [];
  for (const word of text.trim().split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length < 21) lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  return JSON.stringify(lines.join("\n"));
}

// Only the layout and quoted labels enter DOT. Never execute model-written
// Graphviz directives, open external assets or interpolate shell commands.
export function diagramDot(json: string): string {
  const { steps, cycle, yes } = JSON.parse(json);
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 6) throw new Error("Expected 2–6 diagram steps");
  const decisions = typeof steps[0] !== "string";
  const dot = [
    'digraph report {',
    'graph [bgcolor="white", ranksep=.4, nodesep=.15, pad=.08]',
    'node [shape=box,style="rounded,filled",fontname="Arial",fontsize=16,fontcolor="#102646",color="#83a6ce",fillcolor="#eff6ff"]',
    'edge [fontname="Arial",fontsize=14,fontcolor="#194e91",color="#326bb3",arrowsize=.65,penwidth=1.5]',
  ];
  steps.forEach((step, i) => {
    dot.push(`n${i} [label=${label(decisions ? step.question : step)}]`);
    if (decisions) {
      dot.push(`{rank=same; n${i}; r${i} [label=${label(step.no)},fillcolor="#fff7e7",color="#b57920"]}`);
      dot.push(`n${i} -> r${i} [label=" No ",color="#b57920"]`);
    }
    if (i) dot.push(`n${i - 1} -> n${i} [weight=50,label="${decisions ? " Yes" : ""}"]`);
  });
  const last = "n" + (steps.length - 1);
  if (decisions) {
    dot.push(`outcome [label=${label(yes)},fillcolor="#e3f7ef",color="#31816c"]`, last + ' -> outcome [label=" Yes"]');
  } else if (cycle === true) dot.push(last + ':e -> n0:e [constraint=false,color="#31816c"]');
  return dot.join("\n") + "\n}";
}

export function renderDiagram(json: string): string {
  try {
    const svg = execFileSync("dot", ["-Tsvg"], {
      input: diagramDot(json), encoding: "utf8", timeout: 5000, maxBuffer: 200000, stdio: ["pipe", "pipe", "pipe"],
    });
    const body = svg.slice(svg.indexOf("<svg ")).replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+</g, "><").trim();
    if (!body.startsWith("<svg ") || !body.endsWith("</svg>")) throw new Error("Missing SVG");
    return '<figure class="delegation-figure">' + body.replace("<svg ", '<svg aria-hidden="true" style="display:block;max-width:100%;height:auto;margin:auto" ') + "</figure>";
  } catch (error) {
    console.warn("Diagram omitted. Retain the prose and review the diagram specification.", (error as Error).message);
    return "";
  }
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
  body = body.replace(/^```diagram\s*\n([\s\S]*?)^```[ \t]*$/gm, (_, json: string) =>
    ++diagrams === 1 ? renderDiagram(json) : "");
  if (/^```(?:diagram|mermaid)\b/im.test(body.replace(timelines, ""))) {
    throw new Error("Unexpected or unfinished diagram in Mariana draft");
  }
  return body;
}
