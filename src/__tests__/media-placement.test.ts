// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/06-a-media-manifest-illustrates-a-summary.md
import { describe, it, expect, afterAll } from "vitest";
import { spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const root = path.resolve(__dirname, "../..");
const modulePath = "../media";
// The module does not exist on the base, so it is loaded inside each case.
const load = async (): Promise<any> => import(/* @vite-ignore */ modulePath);

const PAPER = [
  "---",
  "topic: a test paper",
  "---",
  "# A paper",
  "",
  "## Overview",
  "",
  "Opening paragraph.",
  "",
  "Sources: [A (2024)](https://example.org/a)",
  "",
  "## Timeline",
  "",
  "```mermaid",
  "timeline",
  "    2020 : First",
  "# not a heading",
  "",
  "    2022 : Third",
  "```",
  "",
  "## Key Findings",
  "",
  "### First finding",
  "",
  "Paragraph one of the first finding.",
  "",
  "Sources: [B (2025)](https://example.org/b)",
  "",
  "Paragraph two of the first finding.",
  "",
  "**Sources:** [C (2025)](https://example.org/c)",
  "",
  "- list item one",
  "",
  "- list item two",
  "",
  "Closing paragraph of the first finding.",
  "",
  "### Second finding",
  "",
  "| Col | Val |",
  "| --- | --- |",
  "| a | 1 |",
  "",
  "Only paragraph of the second finding.",
  "",
  "## Open Questions",
  "",
  "- What next?",
  "",
].join("\n");

const image = (id: string, place_after: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: "image",
  url: `https://example.org/files/${id}.jpg`,
  source_page: `https://example.org/pages/${id}`,
  title: `Title of ${id}`,
  caption: `Caption of ${id}.`,
  credit: "An Agency",
  licence: "public domain",
  place_after,
  ...extra,
});
const youtube = (id: string, place_after: string, extra: Record<string, unknown> = {}) => ({
  ...image(id, place_after),
  kind: "youtube",
  url: "https://www.youtube.com/watch?v=abcdefghijk",
  source_page: "https://www.youtube.com/watch?v=abcdefghijk",
  youtube_id: "abcdefghijk",
  ...extra,
});
const video = (id: string, place_after: string, extra: Record<string, unknown> = {}) => ({
  ...image(id, place_after),
  kind: "video",
  url: `https://example.org/files/${id}.mp4`,
  ...extra,
});

const begin = (id: string) => `<!-- media:begin ${id} -->`;
const end = (id: string) => `<!-- media:end ${id} -->`;
/** The nearest non-blank line above an item's block. */
const lineAbove = (markdown: string, id: string): string => {
  const lines = markdown.split("\n");
  const at = lines.indexOf(begin(id));
  expect(at, `block ${id} is present`).toBeGreaterThan(0);
  expect(lines[at - 1], `one blank line above block ${id}`).toBe("");
  for (let i = at - 1; i >= 0; i--) if (lines[i].trim()) return lines[i];
  return "";
};
const blockOf = (markdown: string, id: string): string[] => {
  const lines = markdown.split("\n");
  return lines.slice(lines.indexOf(begin(id)), lines.indexOf(end(id)) + 1);
};

const temporary: string[] = [];
const folderWith = (summary: string | null, manifest: unknown): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "media-placement-"));
  temporary.push(dir);
  if (summary !== null) fs.writeFileSync(path.join(dir, "summary-a-test-paper.md"), summary);
  fs.writeFileSync(path.join(dir, "sources-a-test-paper.md"), "# Sources\n");
  if (manifest !== undefined) {
    fs.mkdirSync(path.join(dir, "media"));
    fs.writeFileSync(path.join(dir, "media", "media.json"), typeof manifest === "string" ? manifest : JSON.stringify(manifest));
  }
  return dir;
};
afterAll(() => {
  for (const dir of temporary) fs.rmSync(dir, { recursive: true, force: true });
});

describe("placing media in a summary", () => {
  it("puts the hero and any item placed at the top between the title and the Overview heading", async () => {
    const { applyMedia } = await load();
    const manifest = { hero: "hero-one", items: [image("second-top", "top"), image("under", "Second finding"), image("hero-one", "First finding")] };
    const result = applyMedia(PAPER, manifest);
    const lines = result.markdown.split("\n");
    expect(lineAbove(result.markdown, "hero-one")).toBe("# A paper");
    expect(lines.indexOf(begin("second-top"))).toBe(lines.indexOf(end("hero-one")) + 2);
    expect(lines.indexOf("## Overview")).toBe(lines.indexOf(end("second-top")) + 2);
    expect(result.placed).toEqual([
      { id: "second-top", heading: "top" },
      { id: "under", heading: "Second finding" },
      { id: "hero-one", heading: "top" },
    ]);
    expect(result.unplaced).toEqual([]);
  });

  it("puts a single item directly under its heading, matching the heading text without regard to case", async () => {
    const { applyMedia } = await load();
    const result = applyMedia(PAPER, { items: [image("one", "  second FINDING "), image("two", "key findings"), image("three", "First finding")] });
    expect(lineAbove(result.markdown, "one")).toBe("### Second finding");
    expect(lineAbove(result.markdown, "two")).toBe("## Key Findings");
    expect(lineAbove(result.markdown, "three")).toBe("### First finding");
    expect(result.placed).toEqual([
      { id: "one", heading: "Second finding" },
      { id: "two", heading: "Key Findings" },
      { id: "three", heading: "First finding" },
    ]);
  });

  it("spreads items that share a heading over the section's insertion points", async () => {
    const { applyMedia } = await load();
    const two = applyMedia(PAPER, { items: [image("a1", "First finding"), image("a2", "First finding")] }).markdown;
    expect(lineAbove(two, "a1")).toBe("### First finding");
    expect(lineAbove(two, "a2")).toBe("**Sources:** [C (2025)](https://example.org/c)");

    const three = applyMedia(PAPER, { items: ["b1", "b2", "b3"].map((id) => image(id, "First finding")) }).markdown;
    expect(lineAbove(three, "b1")).toBe("### First finding");
    expect(lineAbove(three, "b2")).toBe("Sources: [B (2025)](https://example.org/b)");
    expect(lineAbove(three, "b3")).toBe("- list item two");
  });

  it("never parts a paragraph from its Sources line or splits a list, and may use the end of the section", async () => {
    const { applyMedia } = await load();
    const ids = ["c1", "c2", "c3", "c4", "c5"];
    const five = applyMedia(PAPER, { items: ids.map((id) => image(id, "First finding")) }).markdown;
    expect(ids.map((id) => lineAbove(five, id))).toEqual([
      "### First finding",
      "Sources: [B (2025)](https://example.org/b)",
      "**Sources:** [C (2025)](https://example.org/c)",
      "- list item two",
      "Closing paragraph of the first finding.",
    ]);
    const lines = five.split("\n");
    expect(lines.indexOf("### Second finding")).toBe(lines.indexOf(end("c5")) + 2);

    const six = applyMedia(PAPER, { items: [...ids, "c6"].map((id) => image(id, "First finding")) }).markdown;
    expect(lineAbove(six, "c1")).toBe("### First finding");
    expect(lineAbove(six, "c2")).toBe(end("c1"));
    expect(lineAbove(six, "c6")).toBe("Closing paragraph of the first finding.");
  });

  it("places an item after a diagram that opens the section and leaves the diagram whole", async () => {
    const { applyMedia } = await load();
    const result = applyMedia(PAPER, { items: [image("t1", "Timeline"), image("t2", "Timeline")] }).markdown;
    expect(lineAbove(result, "t1")).toBe("```");
    expect(lineAbove(result, "t2")).toBe(end("t1"));
    const diagram = "```mermaid\ntimeline\n    2020 : First\n# not a heading\n\n    2022 : Third\n```\n";
    expect(result).toContain(diagram);
  });

  it("does not split a table and may place an item after it", async () => {
    const { applyMedia } = await load();
    const result = applyMedia(PAPER, { items: [image("s1", "Second finding"), image("s2", "Second finding")] }).markdown;
    expect(lineAbove(result, "s1")).toBe("### Second finding");
    expect(lineAbove(result, "s2")).toBe("| a | 1 |");
    expect(result).toContain("| Col | Val |\n| --- | --- |\n| a | 1 |\n");
  });

  it("collects items whose heading is absent under In pictures, before Open Questions", async () => {
    const { applyMedia } = await load();
    const result = applyMedia(PAPER, { items: [image("lost-one", "No such heading"), image("kept", "First finding"), image("lost-two", "Overview of nothing")] });
    expect(result.unplaced).toEqual(["lost-one", "lost-two"]);
    expect(result.placed).toEqual([{ id: "kept", heading: "First finding" }]);
    const lines = result.markdown.split("\n");
    const start = lines.indexOf("<!-- media:gallery-begin -->");
    const stop = lines.indexOf("<!-- media:gallery-end -->");
    expect(lines[start - 1]).toBe("");
    expect(lines[start - 2]).toBe("Only paragraph of the second finding.");
    expect(lines[start + 1]).toBe("## In pictures");
    expect(lines.indexOf(begin("lost-one"))).toBe(start + 3);
    expect(lines.indexOf(begin("lost-two"))).toBe(lines.indexOf(end("lost-one")) + 2);
    expect(stop).toBe(lines.indexOf(end("lost-two")) + 1);
    expect(lines.indexOf("## Open Questions")).toBe(stop + 2);
  });

  it("puts the gallery at the end when there is no Open Questions heading, and a hero there when there is no Overview", async () => {
    const { applyMedia } = await load();
    const bare = "# Short paper\n\n## Findings\n\nOne paragraph.\n";
    const result = applyMedia(bare, { hero: "hero-two", items: [image("hero-two", "top"), image("under", "Findings")] });
    expect(result.unplaced).toEqual(["hero-two"]);
    expect(result.placed).toEqual([{ id: "under", heading: "Findings" }]);
    const lines = result.markdown.split("\n");
    expect(lines.indexOf("<!-- media:gallery-begin -->")).toBe(lines.indexOf("One paragraph.") + 2);
    expect(lines.slice(-2)).toEqual(["<!-- media:gallery-end -->", ""]);
  });

  it("is repeatable and reversible, and replaces earlier blocks when the manifest changes", async () => {
    const { applyMedia, stripMedia } = await load();
    const full = {
      hero: "h-top",
      items: [image("h-top", "top"), image("x1", "First finding"), youtube("x2", "First finding"), video("x3", "Timeline"), image("x4", "Nowhere")],
    };
    const once = applyMedia(PAPER, full).markdown;
    expect(once).not.toBe(PAPER);
    expect(applyMedia(once, full).markdown).toBe(once);
    expect(stripMedia(once)).toBe(PAPER);
    expect(stripMedia(PAPER)).toBe(PAPER);

    const fewer = { items: [image("x1", "Second finding")] };
    const again = applyMedia(once, fewer).markdown;
    expect(again).toBe(applyMedia(PAPER, fewer).markdown);
    expect(again).not.toContain("media:begin h-top ");
    expect(again).not.toContain("media:gallery-begin");
    expect(lineAbove(again, "x1")).toBe("### Second finding");
    expect(applyMedia(once, { items: [] }).markdown).toBe(PAPER);
  });
});

describe("media block format", () => {
  it("renders an image as a Markdown image and a caption line", async () => {
    const { applyMedia } = await load();
    const item = image("img-one", "First finding", {
      title: "Smoke  over [Borneo]\nfrom space",
      caption: "Fires burn\n  across the island.",
      credit: "NASA Earth  Observatory",
      licence: "public\ndomain",
    });
    expect(blockOf(applyMedia(PAPER, { items: [item] }).markdown, "img-one")).toEqual([
      "<!-- media:begin img-one -->",
      "![Smoke over Borneo from space](https://example.org/files/img-one.jpg)",
      "",
      "*Fires burn across the island. Credit: NASA Earth Observatory (public domain). [Source](https://example.org/pages/img-one)*",
      "<!-- media:end img-one -->",
    ]);
  });

  it("renders a YouTube item as a privacy-mode embed, landscape unless the item says 9:16", async () => {
    const { applyMedia } = await load();
    const wide = youtube("yt-wide", "First finding", { title: 'The "big" one' });
    const tall = youtube("yt-tall", "Second finding", { aspect: "9:16" });
    const markdown = applyMedia(PAPER, { items: [wide, tall] }).markdown;
    expect(blockOf(markdown, "yt-wide")).toEqual([
      "<!-- media:begin yt-wide -->",
      '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" title="The &quot;big&quot; one" width="100%" style="aspect-ratio: 16 / 9; border: 0;" loading="lazy" allowfullscreen></iframe>',
      "",
      "*Caption of yt-wide. Credit: An Agency (public domain). [Source](https://www.youtube.com/watch?v=abcdefghijk) · [Watch on YouTube](https://www.youtube.com/watch?v=abcdefghijk)*",
      "<!-- media:end yt-wide -->",
    ]);
    expect(blockOf(markdown, "yt-tall")[1]).toBe(
      '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" title="Title of yt-tall" width="360" style="max-width: 100%; aspect-ratio: 9 / 16; border: 0;" loading="lazy" allowfullscreen></iframe>',
    );
  });

  it("renders a video file as a video element, with a poster only when one is given", async () => {
    const { applyMedia } = await load();
    const withPoster = video("vid-one", "First finding", { poster: "https://example.org/files/still.jpg" });
    const without = video("vid-two", "Second finding");
    const markdown = applyMedia(PAPER, { items: [withPoster, without] }).markdown;
    expect(blockOf(markdown, "vid-one")).toEqual([
      "<!-- media:begin vid-one -->",
      '<video controls preload="none" width="100%" poster="https://example.org/files/still.jpg" src="https://example.org/files/vid-one.mp4"></video>',
      "",
      "*Caption of vid-one. Credit: An Agency (public domain). [Source](https://example.org/pages/vid-one)*",
      "<!-- media:end vid-one -->",
    ]);
    expect(blockOf(markdown, "vid-two")[1]).toBe('<video controls preload="none" width="100%" src="https://example.org/files/vid-two.mp4"></video>');
  });
});

describe("manifest validation", () => {
  const good = () => ({
    version: 1,
    topic: "a-test",
    hero: "ok-image",
    items: [
      image("ok-image", "top", { local: "media/ok-image.jpg", from_sources: true, date: "2026-11" }),
      youtube("ok-youtube", "First finding", { aspect: "16:9" }),
      video("ok-video", "First finding", { poster: "https://example.org/files/still.jpg" }),
    ],
  });
  const withItem = (change: (item: any) => void, index = 0) => {
    const manifest: any = good();
    change(manifest.items[index]);
    return manifest;
  };
  const bad: [string, () => unknown, RegExp][] = [
    ["an id with capitals or underscores", () => withItem((i) => { i.id = "Bad_ID"; }, 1), /id/],
    ["a repeated id", () => withItem((i) => { i.id = "ok-image"; }, 1), /ok-image.*duplicate/],
    ["an unknown kind", () => withItem((i) => { i.kind = "gif"; }, 2), /ok-video.*kind/],
    ["a url that is not https", () => withItem((i) => { i.url = "http://example.org/a.jpg"; }), /ok-image.*url/],
    ["a url holding a bracket", () => withItem((i) => { i.url = "https://example.org/a_(1).jpg"; }), /ok-image.*url/],
    ["a url holding a quote", () => withItem((i) => { i.url = 'https://example.org/a".jpg'; }), /ok-image.*url/],
    ["a missing source page", () => withItem((i) => { delete i.source_page; }), /ok-image.*source_page/],
    ["a poster that is not https", () => withItem((i) => { i.poster = "still.jpg"; }, 2), /ok-video.*poster/],
    ["a missing title", () => withItem((i) => { i.title = " "; }), /ok-image.*title/],
    ["a missing caption", () => withItem((i) => { delete i.caption; }), /ok-image.*caption/],
    ["a missing credit", () => withItem((i) => { i.credit = ""; }), /ok-image.*credit/],
    ["a missing licence", () => withItem((i) => { delete i.licence; }), /ok-image.*licence/],
    ["a missing place_after", () => withItem((i) => { delete i.place_after; }, 1), /ok-youtube.*place_after/],
    ["a YouTube item with no id", () => withItem((i) => { delete i.youtube_id; }, 1), /ok-youtube.*youtube_id/],
    ["a YouTube id of the wrong length", () => withItem((i) => { i.youtube_id = "abcdefghij"; }, 1), /ok-youtube.*youtube_id/],
    ["an em dash in a title", () => withItem((i) => { i.title = "Before \u2014 after"; }), /ok-image.*em dash/],
    ["an em dash in a caption", () => withItem((i) => { i.caption = "Before \u2014 after."; }, 2), /ok-video.*em dash/],
    ["an unknown aspect", () => withItem((i) => { i.aspect = "4:3"; }, 1), /ok-youtube.*aspect/],
    ["a hero that is not an item", () => ({ ...good(), hero: "missing" }), /hero/],
    ["items that are not a list", () => ({ ...good(), items: { a: 1 } }), /items/],
  ];

  it("accepts a complete manifest, extra fields included", async () => {
    const { validateMediaManifest, applyMedia } = await load();
    expect(validateMediaManifest(good())).toEqual([]);
    expect(validateMediaManifest({ items: [] })).toEqual([]);
    expect(applyMedia(PAPER, good()).unplaced).toEqual([]);
  });

  it.each(bad)("reports exactly one problem for %s", async (_name, make, pattern) => {
    const { validateMediaManifest } = await load();
    const problems = validateMediaManifest(make());
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(pattern);
  });

  it("refuses to place anything from an invalid manifest and names every problem", async () => {
    const { applyMedia, validateMediaManifest } = await load();
    const manifest: any = good();
    manifest.items[0].url = "http://example.org/a.jpg";
    manifest.items[1].aspect = "4:3";
    const problems = validateMediaManifest(manifest);
    expect(problems).toHaveLength(2);
    let message = "";
    try {
      applyMedia(PAPER, manifest);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain(problems[0]);
    expect(message).toContain(problems[1]);
  });
});

describe("applying a manifest to an output folder", () => {
  const manifest = { hero: "f-hero", items: [image("f-hero", "top"), image("f-one", "First finding"), image("f-lost", "Nowhere")] };

  it("reports without writing under check, then writes once and is unchanged the second time", async () => {
    const { applyMediaToFolder, applyMedia } = await load();
    const dir = folderWith(PAPER, manifest);
    const summary = path.join(dir, "summary-a-test-paper.md");

    const checked = applyMediaToFolder(dir, { check: true });
    expect(checked).toEqual({
      summaryPath: summary,
      placed: [
        { id: "f-hero", heading: "top" },
        { id: "f-one", heading: "First finding" },
      ],
      unplaced: ["f-lost"],
      changed: true,
    });
    expect(fs.readFileSync(summary, "utf8")).toBe(PAPER);

    expect(applyMediaToFolder(dir).changed).toBe(true);
    expect(fs.readFileSync(summary, "utf8")).toBe(applyMedia(PAPER, manifest).markdown);
    expect(applyMediaToFolder(dir).changed).toBe(false);
    expect(fs.readFileSync(summary, "utf8")).toBe(applyMedia(PAPER, manifest).markdown);
    expect(fs.readFileSync(path.join(dir, "sources-a-test-paper.md"), "utf8")).toBe("# Sources\n");
    expect(fs.readdirSync(dir).sort()).toEqual(["media", "sources-a-test-paper.md", "summary-a-test-paper.md"]);
  });

  it("stops with a clear error and leaves the summary alone when the folder is not ready", async () => {
    const { applyMediaToFolder } = await load();
    expect(() => applyMediaToFolder(folderWith(null, manifest))).toThrow(/summary/i);
    const twice = folderWith(PAPER, manifest);
    fs.writeFileSync(path.join(twice, "summary-another.md"), PAPER);
    expect(() => applyMediaToFolder(twice)).toThrow(/summary/i);
    expect(() => applyMediaToFolder(folderWith(PAPER, undefined))).toThrow(/manifest/i);
    expect(() => applyMediaToFolder(folderWith(PAPER, "{ not json"))).toThrow(/JSON/);

    const invalid = folderWith(PAPER, { items: [image("Bad_ID", "First finding")] });
    expect(() => applyMediaToFolder(invalid)).toThrow(/Bad_ID/);
    expect(fs.readFileSync(path.join(invalid, "summary-a-test-paper.md"), "utf8")).toBe(PAPER);
    expect(fs.readFileSync(path.join(twice, "summary-a-test-paper.md"), "utf8")).toBe(PAPER);
  });
});

describe("the media:apply command", () => {
  const run = (args: string[]) =>
    spawnSync(path.join(root, "node_modules", ".bin", "ts-node"), ["apply-media.ts", ...args], { cwd: root, encoding: "utf-8" });
  const manifest = { hero: "k-hero", items: [image("k-hero", "top"), image("k-one", "First finding"), image("k-lost", "Nowhere")] };

  it("is wired as an npm script and named in the two guides", () => {
    const scripts = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts;
    expect(scripts["media:apply"]).toBe("npx ts-node apply-media.ts");
    for (const guide of ["AGENTS.md", "README.md"]) {
      const text = fs.readFileSync(path.join(root, guide), "utf8");
      expect(text, guide).toContain("npm run media:apply -- ");
      expect(text, guide).toContain("media/media.json");
      expect(text, guide).toContain("--check");
    }
  });

  it("prints the placement report, writes only without --check, and exits 1 or 2 on bad input", async () => {
    const { applyMedia } = await load();
    const dir = folderWith(PAPER, manifest);
    const summary = path.join(dir, "summary-a-test-paper.md");

    const checked = run([dir, "--check"]);
    expect(checked.status).toBe(0);
    expect(checked.stdout.trimEnd().split("\n")).toEqual([
      "summary-a-test-paper.md: 2 placed, 1 in gallery (check only, nothing written)",
      "  k-hero -> top",
      "  k-one -> First finding",
      "  k-lost -> In pictures",
    ]);
    expect(fs.readFileSync(summary, "utf8")).toBe(PAPER);

    const written = run([dir]);
    expect(written.status).toBe(0);
    expect(written.stdout.split("\n")[0]).toBe("summary-a-test-paper.md: 2 placed, 1 in gallery");
    expect(fs.readFileSync(summary, "utf8")).toBe(applyMedia(PAPER, manifest).markdown);
    expect(run([dir]).stdout.split("\n")[0]).toBe("summary-a-test-paper.md: 2 placed, 1 in gallery (already up to date)");

    const invalid = run([folderWith(PAPER, { items: [image("Bad_ID", "First finding")] })]);
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toContain("Bad_ID");
    expect(invalid.stdout).toBe("");

    const usage = run([]);
    expect(usage.status).toBe(2);
    expect(usage.stderr).toContain("npm run media:apply -- <output-folder> [--check]");
  }, 120_000);
});
// AUTOMETTA-CONTRACT-END
