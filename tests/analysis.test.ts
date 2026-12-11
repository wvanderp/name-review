/**
 * End-to-end analysis tests against a real Git repository containing a real .NET solution.
 * Requires git and the .NET 10 SDK; run `pnpm build:analyzer` first (pnpm test does this).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyze, TEMP_PREFIX } from "../lib/analysis";
import type { AnalysisResult } from "../lib/types";
import { CORE, SLN, SLNX, createSampleRepo, demoScenario, expectedFor, scenarios, type Scenario } from "./fixtures/scenarios";

let root: string;
let statusBefore: string;
let headBefore: string;
let tempEntriesBefore: Set<string>;

const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const tempEntries = () => new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith(TEMP_PREFIX)));

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "naming-review-test-repo-"));
  createSampleRepo(root);
  statusBefore = git("status", "--porcelain=v1", "--untracked-files=all");
  headBefore = git("rev-parse", "HEAD") + git("symbolic-ref", "HEAD");
  tempEntriesBefore = tempEntries();
});

afterAll(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

function review(project: string, target: string, base = "main"): Promise<AnalysisResult> {
  return analyze({ projectPath: path.join(root, project), baseBranch: base, targetBranch: target });
}

const names = (result: AnalysisResult) => result.symbols.map((s) => s.qualifiedName).sort();

// Every scenario against the project file; scenarios with solution-specific expectations
// (and a sample of the others) also against the .sln / .slnx.
const cases: Array<{ scenario: Scenario; project: string }> = [
  ...scenarios.map((scenario) => ({ scenario, project: CORE })),
  ...scenarios
    .filter((s) => s.expectedFor || ["scenario/partial-class", "scenario/linked-file", "scenario/rename-class"].includes(s.branch))
    .flatMap((scenario) => [
      { scenario, project: SLN },
      { scenario, project: SLNX },
    ]),
];

describe.concurrent("symbol detection", () => {
  for (const { scenario, project } of cases) {
    it(`${scenario.description} [${scenario.branch}, ${path.basename(project)}]`, async () => {
      const result = await review(project, scenario.branch);
      expect(names(result)).toEqual([...expectedFor(scenario, project)].sort());
      // No duplicate cards.
      expect(new Set(result.symbols.map((s) => s.id)).size).toBe(result.symbols.length);
      expect(result.warnings.filter((w) => /fall(ing)? back|could not/i.test(w))).toEqual([]);
    });
  }
});

describe("demo branch", () => {
  let result: AnalysisResult;

  beforeAll(async () => {
    result = await review(SLN, demoScenario.branch);
  });

  it("finds exactly the expected symbols", () => {
    expect(names(result)).toEqual([...demoScenario.expected].sort());
  });

  it("uses the merge base rather than the tip of main", () => {
    expect(result.mergeBaseCommit).not.toBe(result.baseCommit);
    expect(names(result)).not.toContain("Shop.Core.Services.AuditTrail");
  });

  it("reports renames with their previous names and context", () => {
    const pipeline = result.symbols.find((s) => s.qualifiedName === "Shop.Core.Services.OrderPipeline")!;
    expect(pipeline.changeKind).toBe("renamed");
    expect(pipeline.previousName).toBe("OrderProcessingService");
    expect(pipeline.kind).toBe("class");
    expect(pipeline.filePath).toBe("src/Shop.Core/Services/OrderPipeline.cs");
    expect(pipeline.previousFilePath).toBe("src/Shop.Core/Services/OrderProcessingService.cs");
    expect(pipeline.members?.some((m) => m.includes("HandleStuff"))).toBe(true);

    const method = result.symbols.find((s) => s.name === "HandleStuff")!;
    expect(method.changeKind).toBe("renamed");
    expect(method.previousName).toBe("ProcessData");
    expect(method.containingType).toBe("OrderPipeline");
    expect(method.accessibility).toBe("public");
    expect(method.returnType).toBe("Order");
    expect(method.parameters).toEqual(["string payload"]);
    expect(method.documentation).toContain("Turns a raw payload into an order.");
    expect(method.sourceCode).toContain("public Order HandleStuff(string payload)");
    expect(method.gitDiff).toContain("+    public Order HandleStuff(string payload)");
    expect(method.gitDiff).toContain("-    public Order ProcessData(string payload)");

    const check = result.symbols.find((s) => s.name === "Check")!;
    expect(check.changeKind).toBe("added");
    expect(check.accessibility).toBe("private");
    expect(check.displayName).toBe("CheckoutManager.Check");

    const member = result.symbols.find((s) => s.kind === "enumMember")!;
    expect(member.displayName).toBe("OrderStatus.SomeOtherState");
  });

  it("reports full semantic analysis for the sample solution", () => {
    expect(result.stats.semanticAnalysis).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  it("disambiguates overloads only where needed", () => {
    expect(names(result)).toContain("Shop.Core.Services.OrderService.Process(int)");
    expect(names(result)).toContain("Shop.Core.Services.CheckoutManager.DoCheckout");
  });
});

describe("repository safety", () => {
  it("rejects branches that do not exist", async () => {
    await expect(review(CORE, "does-not-exist")).rejects.toThrow(/not found/);
  });

  it("reports a project that does not exist in the target revision", async () => {
    fs.mkdirSync(path.join(root, "src/Later"), { recursive: true });
    fs.writeFileSync(path.join(root, "src/Later/Later.csproj"), '<Project Sdk="Microsoft.NET.Sdk" />');
    try {
      await expect(review("src/Later/Later.csproj", demoScenario.branch)).rejects.toThrow(/does not exist in the target revision/);
    } finally {
      fs.rmSync(path.join(root, "src/Later"), { recursive: true, force: true });
    }
  });

  it("leaves the working tree, index, HEAD and temp directory untouched", () => {
    expect(git("status", "--porcelain=v1", "--untracked-files=all")).toBe(statusBefore);
    expect(git("rev-parse", "HEAD") + git("symbolic-ref", "HEAD")).toBe(headBefore);
    expect(git("stash", "list")).toBe("");
    expect(git("worktree", "list").trim().split("\n")).toHaveLength(1);
    const leftovers = [...tempEntries()].filter((n) => !tempEntriesBefore.has(n));
    expect(leftovers).toEqual([]);
  });
});

describe("analysis failures", () => {
  let brokenRoot: string;

  beforeAll(() => {
    brokenRoot = fs.mkdtempSync(path.join(os.tmpdir(), "naming-review-test-broken-"));
    createSampleRepo(brokenRoot);
    const g = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: brokenRoot });
    // Drop the fixture's deliberate uncommitted work before committing anything here.
    g("checkout", "-q", "--", ".");
    fs.rmSync(path.join(brokenRoot, "src/Shop.Core/Models/Draft.cs"));
    g("checkout", "-q", "-b", "broken-sdk", "main");
    // An SDK that does not exist makes MSBuild fail: the analyzer must fall back to syntax analysis.
    fs.writeFileSync(path.join(brokenRoot, "global.json"), JSON.stringify({ sdk: { version: "1.0.100", rollForward: "disable" } }));
    fs.writeFileSync(
      path.join(brokenRoot, "src/Shop.Core/Services/Fallback.cs"),
      "namespace Shop.Core.Services;\n\npublic class FallbackDetector\n{\n    public void Detect()\n    {\n    }\n}\n",
    );
    g("add", "-A");
    g("commit", "-q", "-m", "Break the SDK");
    g("checkout", "-q", "-b", "no-sources", "main");
    for (const dir of ["src/Shop.Core/Services", "src/Shop.Core/Models", "src/Shop.Core/Enums", "src/Shop.Core/Repositories", "src/Shop.Core/Utilities", "shared"]) {
      fs.rmSync(path.join(brokenRoot, dir), { recursive: true });
    }
    fs.writeFileSync(path.join(brokenRoot, "src/Shop.Core/Shop.Core.csproj"), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>');
    g("add", "-A");
    g("commit", "-q", "-m", "Remove all sources");
  });

  afterAll(() => {
    if (brokenRoot) fs.rmSync(brokenRoot, { recursive: true, force: true });
  });

  it("falls back to syntax analysis and reports that results may be incomplete", async () => {
    const result = await analyze({ projectPath: path.join(brokenRoot, CORE), baseBranch: "main", targetBranch: "broken-sdk" });
    expect(names(result)).toEqual(["Shop.Core.Services.FallbackDetector", "Shop.Core.Services.FallbackDetector.Detect"]);
    expect(result.warnings.some((w) => /incomplete/i.test(w))).toBe(true);
    expect(result.stats.semanticAnalysis).toBe(false);
  });

  it("does not report a project without C# sources as an empty review", async () => {
    await expect(
      analyze({ projectPath: path.join(brokenRoot, CORE), baseBranch: "main", targetBranch: "no-sources" }),
    ).rejects.toThrow(/No C# source files/);
  });
});
