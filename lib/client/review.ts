import type { ReviewSymbol, SymbolKind } from "../types";

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const KIND_LABELS: Record<SymbolKind, string> = {
  class: "Class",
  record: "Record",
  recordStruct: "Record struct",
  struct: "Struct",
  interface: "Interface",
  enum: "Enum",
  enumMember: "Enum member",
  method: "Method",
};

/** "Class", "Private method", "Protected internal method", "Enum member", … */
export function kindLabel(symbol: Pick<ReviewSymbol, "kind" | "accessibility" | "explicitInterface">): string {
  if (symbol.kind !== "method") return KIND_LABELS[symbol.kind];
  if (symbol.explicitInterface) return "Explicit interface method";
  const accessibility = symbol.accessibility ?? "";
  if (!accessibility) return "Method";
  return `${accessibility.charAt(0).toUpperCase()}${accessibility.slice(1)} method`;
}

/** The prefix shown in a lighter style before the reviewed name, e.g. "OrderService." */
export function namePrefix(symbol: ReviewSymbol): string {
  const index = symbol.displayName.lastIndexOf(symbol.name);
  return index > 0 ? symbol.displayName.slice(0, index) : "";
}

/** The emphasised part: the name plus generic parameters, e.g. "Map<TResult>". */
export function nameWithSuffix(symbol: ReviewSymbol): string {
  const index = symbol.displayName.lastIndexOf(symbol.name);
  return index >= 0 ? symbol.displayName.slice(index) : symbol.name;
}

/** Plain-text list of rejected symbols, one fully qualified name per line. */
export function resultsText(rejected: readonly ReviewSymbol[]): string {
  return rejected.map((s) => s.qualifiedName).join("\n");
}
