// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/05-the-subscription-sdks-reach-the-current-models.md
import * as fs from "fs";
import * as path from "path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const readJson = (name: string): any => JSON.parse(fs.readFileSync(path.join(root, name), "utf-8"));

const AGENT_SDK = "@anthropic-ai/claude-agent-sdk";
const CODEX_SDK = "@openai/codex-sdk";
const CODEX_CLI = "@openai/codex";

// The floors are the versions the providers named or accepted on 2026-12-25:
// the Claude route refused claude-fable-5-2 below Claude Code 2.1.290 (Agent
// SDK 0.3.290), and the Codex route refused gpt-6.3-astra on 0.157.1 and
// accepted it on 0.180.0.
const FLOORS: Record<string, [number, number, number]> = {
  [AGENT_SDK]: [0, 3, 290],
  [CODEX_SDK]: [0, 180, 0],
};

const UNCHANGED_RANGES = {
  dependencies: {
    "@anthropic-ai/sdk": "^0.128.0",
    "@google/genai": "^2.5.0",
    jsonrepair: "^3.15.0",
    openai: "^6.3.0",
  },
  devDependencies: {
    "@types/node": "^20.0.0",
    "@vitest/coverage-v8": "^4.1.5",
    "ts-node": "^10.9.2",
    typescript: "^5.4.5",
    vitest: "^4.1.5",
  },
};

const UNCHANGED_RESOLVED: Record<string, string> = {
  "@anthropic-ai/sdk": "0.128.0",
  "@google/genai": "2.5.0",
  jsonrepair: "3.15.0",
  openai: "6.33.0",
  "@types/node": "20.19.37",
  "@vitest/coverage-v8": "4.1.5",
  "ts-node": "10.9.2",
  typescript: "5.9.3",
  vitest: "4.1.5",
};

function parseVersion(version: unknown): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  if (!match) throw new Error(`not a plain x.y.z version: ${String(version)}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function atLeast(version: [number, number, number], floor: [number, number, number]): boolean {
  for (let i = 0; i < 3; i++) {
    if (version[i] !== floor[i]) return version[i] > floor[i];
  }
  return true;
}

// A declared range is either an exact x.y.z or a caret ^x.y.z. Returns the
// base version and whether a resolved version sits inside the range.
function readRange(range: unknown): { base: [number, number, number]; admits: (v: [number, number, number]) => boolean } {
  const match = /^(\^?)(\d+\.\d+\.\d+)$/.exec(String(range));
  if (!match) throw new Error(`range must be x.y.z or ^x.y.z: ${String(range)}`);
  const base = parseVersion(match[2]);
  const caret = match[1] === "^";
  return {
    base,
    admits: (v) => {
      if (!caret) return v[0] === base[0] && v[1] === base[1] && v[2] === base[2];
      if (!atLeast(v, base)) return false;
      if (base[0] > 0) return v[0] === base[0];
      if (base[1] > 0) return v[0] === 0 && v[1] === base[1];
      return v[0] === 0 && v[1] === 0 && v[2] === base[2];
    },
  };
}

const lockedVersion = (lock: any, name: string): unknown => lock.packages?.[`node_modules/${name}`]?.version;

describe("stage 05: the subscription SDKs reach the current models", () => {
  const pkg = readJson("package.json");
  const lock = readJson("package-lock.json");

  it("locks the Agent SDK at or above 0.3.290, the first release that carries Fable 5.2", () => {
    expect(atLeast(parseVersion(lockedVersion(lock, AGENT_SDK)), FLOORS[AGENT_SDK])).toBe(true);
  });

  it("locks the Codex SDK at or above 0.180.0, the release that accepts Astra 6.3", () => {
    expect(atLeast(parseVersion(lockedVersion(lock, CODEX_SDK)), FLOORS[CODEX_SDK])).toBe(true);
  });

  it("locks the bundled Codex CLI at the same version as the Codex SDK", () => {
    expect(String(lockedVersion(lock, CODEX_CLI))).toMatch(/^\d+\.\d+\.\d+$/);
    expect(lockedVersion(lock, CODEX_CLI)).toBe(lockedVersion(lock, CODEX_SDK));
  });

  it.each([AGENT_SDK, CODEX_SDK])("declares a range for %s that cannot resolve below its floor", (name) => {
    const range = readRange(pkg.dependencies[name]);
    expect(atLeast(range.base, FLOORS[name])).toBe(true);
  });

  it.each([AGENT_SDK, CODEX_SDK])("keeps the locked %s inside the range package.json declares", (name) => {
    const range = readRange(pkg.dependencies[name]);
    expect(range.admits(parseVersion(lockedVersion(lock, name)))).toBe(true);
  });

  it("keeps the lockfile root in step with package.json", () => {
    expect(Object.keys(pkg.dependencies).length).toBeGreaterThan(0);
    expect(lock.packages[""].dependencies).toEqual(pkg.dependencies);
    expect(lock.packages[""].devDependencies).toEqual(pkg.devDependencies);
  });

  it("moves no other direct dependency, declared or locked", () => {
    const { [AGENT_SDK]: _agent, [CODEX_SDK]: _codex, ...otherDependencies } = pkg.dependencies;
    expect(otherDependencies).toEqual(UNCHANGED_RANGES.dependencies);
    expect(pkg.devDependencies).toEqual(UNCHANGED_RANGES.devDependencies);
    for (const [name, version] of Object.entries(UNCHANGED_RESOLVED)) {
      expect(lockedVersion(lock, name), name).toBe(version);
    }
  });
});
// AUTOMETTA-CONTRACT-END
