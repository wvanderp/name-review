import { describe, expect, it } from "vitest";
import { kindLabel, namePrefix, nameWithSuffix, resultsText, shuffle } from "../lib/client/review";
import { sliceDiff } from "../lib/git/diff";
import { parseNameStatus } from "../lib/git/git";
import { chooseDefaults } from "../lib/project";
import type { ReviewSymbol } from "../lib/types";

const symbol = (overrides: Partial<ReviewSymbol>): ReviewSymbol => ({
  id: "x",
  kind: "method",
  name: "ProcessData",
  displayName: "OrderProcessingService.ProcessData",
  qualifiedName: "Company.Services.OrderProcessingService.ProcessData",
  namespace: "Company.Services",
  changeKind: "added",
  filePath: "a.cs",
  lineNumber: 1,
  startLine: 1,
  endLine: 1,
  ...overrides,
});

describe("review helpers", () => {
  it("shuffles without losing or duplicating items", () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const shuffled = shuffle(items);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(items);
    expect(shuffled).not.toEqual(items);
    expect(items[0]).toBe(0); // input untouched
  });

  it("labels symbol kinds like the card design", () => {
    expect(kindLabel(symbol({ kind: "class" }))).toBe("Class");
    expect(kindLabel(symbol({ accessibility: "private" }))).toBe("Private method");
    expect(kindLabel(symbol({ accessibility: "protected internal" }))).toBe("Protected internal method");
    expect(kindLabel(symbol({ kind: "enumMember" }))).toBe("Enum member");
    expect(kindLabel(symbol({ kind: "recordStruct" }))).toBe("Record struct");
  });

  it("splits the containing type from the emphasised name", () => {
    const s = symbol({ name: "Map", displayName: "Mapper.Map<TResult>" });
    expect(namePrefix(s)).toBe("Mapper.");
    expect(nameWithSuffix(s)).toBe("Map<TResult>");
    expect(namePrefix(symbol({ kind: "class", name: "Foo", displayName: "Foo" }))).toBe("");
  });

  it("produces one fully qualified name per line and nothing else", () => {
    expect(
      resultsText([
        symbol({}),
        symbol({ qualifiedName: "Company.Services.OrderService.Process(string)" }),
      ]),
    ).toBe("Company.Services.OrderProcessingService.ProcessData\nCompany.Services.OrderService.Process(string)");
  });
});

describe("git helpers", () => {
  it("parses name-status output including renames", () => {
    expect(parseNameStatus("M\0a.cs\0R087\0old.cs\0new.cs\0A\0b c.cs\0D\0gone.cs\0")).toEqual([
      { status: "M", path: "a.cs" },
      { status: "R", path: "new.cs", oldPath: "old.cs", similarity: 87 },
      { status: "A", path: "b c.cs" },
      { status: "D", path: "gone.cs" },
    ]);
  });

  it("keeps only the diff lines around a declaration", () => {
    const diff = [
      "diff --git a/x.cs b/x.cs",
      "--- a/x.cs",
      "+++ b/x.cs",
      "@@ -1,3 +1,3 @@",
      " line1",
      "-old2",
      "+new2",
      " line3",
      "@@ -20,3 +20,3 @@ class X",
      " line20",
      "-old21",
      "+new21",
      " line22",
    ].join("\n");
    const sliced = sliceDiff(diff, 20, 22)!;
    expect(sliced).toContain("+new21");
    expect(sliced).not.toContain("new2\n");
    expect(sliced).toContain("--- a/x.cs");
    expect(sliceDiff(diff, 50, 60)).toBeUndefined();
  });

  it("defaults to main/master as base and the current branch as target", () => {
    const b = (name: string, kind: "local" | "remote" = "local") => ({ name, kind, commit: "0" });
    expect(chooseDefaults([b("main"), b("feature")], "feature")).toEqual({ defaultBase: "main", defaultTarget: "feature" });
    expect(chooseDefaults([b("master"), b("feature")], "master")).toEqual({ defaultBase: "master", defaultTarget: "feature" });
    expect(chooseDefaults([b("dev"), b("origin/main", "remote")], "dev")).toEqual({ defaultBase: "origin/main", defaultTarget: "dev" });
  });
});
