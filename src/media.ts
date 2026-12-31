import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type MediaItem = {
  id: string;
  url: string;
  source_page: string;
  title: string;
  caption: string;
  credit: string;
  licence: string;
  place_after: string;
  poster?: string;
  aspect?: "16:9" | "9:16";
} & ({ kind: "image" | "video" } | { kind: "youtube"; youtube_id: string });

type MediaManifest = { hero?: string; items: MediaItem[] };
type Placement = { id: string; heading: string };
type Heading = { line: number; level: number; text: string };
type Line = { separator: string; text: string };

const ID = /^[a-z0-9][a-z0-9-]{1,60}$/;
const HTTPS = /^https:\/\/[^\s"<>()]+$/;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const GALLERY_BEGIN = "<!-- media:gallery-begin -->";
const GALLERY_END = "<!-- media:gallery-end -->";

function fields(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : {};
}

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function matches(value: unknown, pattern: RegExp): boolean {
  return typeof value === "string" && pattern.test(value);
}

export function validateMediaManifest(manifest: unknown): string[] {
  const manifestFields = fields(manifest);
  const { items, hero } = manifestFields;
  if (!Array.isArray(items)) return ["manifest: items must be an array"];

  const problems: string[] = [];
  const ids = new Set<string>();
  for (const value of items) {
    const item = fields(value);
    const { id, kind } = item;
    const prefix = `item ${nonBlank(id) ? id : "(no id)"}: `;
    const report = (message: string) => problems.push(prefix + message);

    if (!matches(id, ID)) report("id must match a lower-case media identifier of 2 to 61 characters");
    if (nonBlank(id)) {
      if (ids.has(id)) report("duplicate id");
      ids.add(id);
    }
    if (kind !== "image" && kind !== "youtube" && kind !== "video") {
      report("kind must be image, youtube or video");
    }
    for (const field of ["url", "source_page", "poster"]) {
      if (field === "poster" && !(field in item)) continue;
      if (!matches(item[field], HTTPS)) report(`${field} must be an HTTPS URL without spaces, quotes or brackets`);
    }
    for (const field of ["title", "caption", "credit", "licence", "place_after"]) {
      if (!nonBlank(item[field])) report(`${field} must be a non-blank string`);
    }
    if (kind === "youtube" && !matches(item.youtube_id, YOUTUBE_ID)) {
      report("youtube_id must be an 11-character YouTube identifier");
    }
    if (matches(item.title, /\u2014/) || matches(item.caption, /\u2014/)) {
      report("title and caption must contain no em dash");
    }
    if ("aspect" in item && item.aspect !== "16:9" && item.aspect !== "9:16") {
      report("aspect must be 16:9 or 9:16");
    }
  }
  if ("hero" in manifestFields && (typeof hero !== "string" || !ids.has(hero))) {
    problems.push("manifest: hero must name an item id");
  }
  return problems;
}

function splitLines(markdown: string): Line[] {
  // Each line retains the separator before it, including mixed line endings.
  const parts = markdown.split(/(\r\n|\n|\r)/);
  const lines = [{ separator: "", text: parts[0] }];
  for (let index = 1; index < parts.length; index += 2) {
    lines.push({ separator: parts[index], text: parts[index + 1] });
  }
  return lines;
}

export function stripMedia(markdown: string): string {
  const lines = splitLines(markdown);
  const kept: Line[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const id = /^<!-- media:begin ([a-z0-9][a-z0-9-]{1,60}) -->$/.exec(line.text)?.[1];
    const endMarker = line.text === GALLERY_BEGIN ? GALLERY_END : id && `<!-- media:end ${id} -->`;
    if (endMarker) {
      let end = index + 1;
      while (end < lines.length && lines[end].text !== endMarker) end++;
      if (end < lines.length) {
        if (kept[kept.length - 1]?.text === "") kept.pop();
        index = end;
        continue;
      }
    }
    kept.push(line);
  }
  return kept.map((line, index) => index === 0 ? line.text : line.separator + line.text).join("");
}

const opensFence = (line: string) => /^[ \t]*(?:`{3}|~{3})/.test(line);
const headingKey = (text: string) => text.trim().toLowerCase();

function findHeadings(lines: string[]): Heading[] {
  const headings: Heading[] = [];
  let fenced = false;
  for (const [line, text] of lines.entries()) {
    if (opensFence(text)) {
      fenced = !fenced;
    } else if (!fenced) {
      const match = /^ {0,3}(#{1,6})(?=[ \t]|$)(.*)$/.exec(text);
      if (match) {
        headings.push({ line, level: match[1].length, text: match[2].replace(/[ \t]+#+[ \t]*$/, "").trim() });
      }
    }
  }
  return headings;
}

function lastNonBlank(lines: string[], before: number): number {
  let index = before - 1;
  while (index >= 0 && !lines[index].trim()) index--;
  return index;
}

function nextNonBlank(lines: string[], from: number, until: number): number {
  while (from < until && !lines[from].trim()) from++;
  return from;
}

function lineKind(line: string): "list" | "table" | "quote" | undefined {
  if (/^(?:[-+*]|\d+[.)])(?:\s|$)/.test(line)) return "list";
  if (line.startsWith(">")) return "quote";
  if (line.startsWith("|") || line.endsWith("|") || /\s\|\s/.test(line)) return "table";
  return undefined;
}

function sectionPoints(lines: string[], heading: number, until: number): number[] {
  const points: number[] = [];
  let end = heading;
  let start = nextNonBlank(lines, heading + 1, until);
  let kind: ReturnType<typeof lineKind>;

  while (true) {
    if (start === until) {
      points.push(end);
      break;
    }

    const next = lines[start].trimStart();
    const fenced = opensFence(next);
    const nextKind = fenced ? undefined : lineKind(next.trimEnd());
    const startsWithSource = /^(?:Sources?:|\*\*Sources?(?::\*\*|\*\*:)|__Sources?(?::__|__:))/i.test(next);
    if (!(end === heading && fenced) && !startsWithSource && !(kind && kind === nextKind)) {
      points.push(end);
    }

    end = start;
    if (fenced) {
      while (end + 1 < until) {
        end++;
        if (opensFence(lines[end])) break;
      }
      kind = undefined;
    } else {
      while (end + 1 < until && lines[end + 1].trim() && !opensFence(lines[end + 1])) end++;
      kind = lineKind(lines[end].trim()) ?? nextKind;
    }
    start = nextNonBlank(lines, end + 1, until);
  }
  return points;
}

function mediaBlock(item: MediaItem): string[] {
  const collapse = (text: string) => text.trim().replace(/\s+/g, " ");
  const alt = collapse(item.title).replace(/[\[\]]/g, "");
  let caption = `${collapse(item.caption)} Credit: ${collapse(item.credit)} (${collapse(item.licence)}). [Source](${item.source_page})`;
  let embed: string;

  switch (item.kind) {
    case "image":
      embed = `![${alt}](${item.url})`;
      break;
    case "youtube": {
      const title = alt.replace(/"/g, "&quot;");
      const size = item.aspect === "9:16"
        ? 'width="360" style="max-width: 100%; aspect-ratio: 9 / 16; border: 0;"'
        : 'width="100%" style="aspect-ratio: 16 / 9; border: 0;"';
      embed = `<iframe src="https://www.youtube-nocookie.com/embed/${item.youtube_id}" title="${title}" ${size} loading="lazy" allowfullscreen></iframe>`;
      caption += ` · [Watch on YouTube](https://www.youtube.com/watch?v=${item.youtube_id})`;
      break;
    }
    case "video": {
      const poster = item.poster ? ` poster="${item.poster}"` : "";
      embed = `<video controls preload="none" width="100%"${poster} src="${item.url}"></video>`;
      break;
    }
  }

  return [`<!-- media:begin ${item.id} -->`, embed, "", `*${caption}*`, `<!-- media:end ${item.id} -->`];
}

export function applyMedia(markdown: string, manifest: unknown): {
  markdown: string;
  placed: Placement[];
  unplaced: string[];
} {
  const problems = validateMediaManifest(manifest);
  if (problems.length) throw new Error(problems.join("\n"));

  const { items, hero } = manifest as MediaManifest;
  const original = splitLines(stripMedia(markdown));
  const lines = original.map(line => line.text);
  const headings = findHeadings(lines);
  const firstHeading = (text: string) => headings.find(heading => heading.level === 2 && headingKey(heading.text) === text);
  const overview = firstHeading("overview");
  const top = overview ? lastNonBlank(lines, overview.line) : -1;
  const topItems: MediaItem[] = [];
  const bySection = new Map<number, MediaItem[]>();
  const blocks = new Map<number, string[][]>();
  const placedAt = new Map<string, string>();

  function addAt(line: number, block: string[]) {
    const existing = blocks.get(line);
    if (existing) existing.push(block);
    else blocks.set(line, [block]);
  }

  for (const item of items) {
    const key = headingKey(item.place_after);
    if (item.id === hero || key === "top") {
      if (top >= 0) {
        if (item.id === hero) topItems.unshift(item);
        else topItems.push(item);
      }
      continue;
    }

    const section = headings.findIndex(heading => heading.level >= 2 && heading.level <= 4 && headingKey(heading.text) === key);
    if (section === -1) continue;
    const existing = bySection.get(section);
    if (existing) existing.push(item);
    else bySection.set(section, [item]);
  }

  for (const item of topItems) {
    addAt(top, mediaBlock(item));
    placedAt.set(item.id, "top");
  }
  for (const [section, sectionItems] of bySection) {
    const heading = headings[section];
    const points = sectionPoints(lines, heading.line, headings[section + 1]?.line ?? lines.length);
    for (const [index, item] of sectionItems.entries()) {
      addAt(points[Math.floor(index * points.length / sectionItems.length)], mediaBlock(item));
      placedAt.set(item.id, heading.text);
    }
  }

  const placed: Placement[] = [];
  const unplaced: string[] = [];
  const gallery = [GALLERY_BEGIN, "## In pictures"];
  for (const item of items) {
    const heading = placedAt.get(item.id);
    if (heading !== undefined) {
      placed.push({ id: item.id, heading });
    } else {
      unplaced.push(item.id);
      gallery.push("", ...mediaBlock(item));
    }
  }
  if (unplaced.length) {
    gallery.push(GALLERY_END);
    const openQuestions = firstHeading("open questions");
    addAt(lastNonBlank(lines, openQuestions?.line ?? lines.length), gallery);
  }

  const output: string[] = [];
  const leadingGallery = blocks.get(-1);
  if (leadingGallery) {
    const separator = original[1]?.separator ?? "\n";
    output.push(separator, leadingGallery[0].join(separator), separator);
  }
  for (const [index, line] of original.entries()) {
    output.push(line.separator, line.text);
    const separator = original[index + 1]?.separator || line.separator || "\n";
    for (const block of blocks.get(index) ?? []) {
      output.push(separator, separator, block.join(separator));
    }
  }
  return { markdown: output.join(""), placed, unplaced };
}

export function applyMediaToFolder(folder: string, options: { check?: boolean } = {}): {
  summaryPath: string;
  placed: Placement[];
  unplaced: string[];
  changed: boolean;
} {
  const summaries = readdirSync(folder, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^summary-.*\.md$/.test(entry.name));
  if (summaries.length !== 1) {
    throw new Error(`Expected one summary-*.md in ${folder}, found ${summaries.length}`);
  }

  const manifestPath = join(folder, "media", "media.json");
  let json: string;
  try {
    json = readFileSync(manifestPath, "utf8");
  } catch (error) {
    throw new Error(`Cannot read media manifest ${manifestPath}: ${(error as Error).message}`);
  }
  let manifest: unknown;
  try {
    manifest = JSON.parse(json);
  } catch {
    throw new Error(`Media manifest ${manifestPath} is not valid JSON`);
  }

  const summaryPath = join(folder, summaries[0].name);
  const before = readFileSync(summaryPath, "utf8");
  const { markdown, placed, unplaced } = applyMedia(before, manifest);
  const changed = markdown !== before;
  if (changed && !options.check) writeFileSync(summaryPath, markdown, "utf8");
  return { summaryPath, placed, unplaced, changed };
}
