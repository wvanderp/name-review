/**
 * Extracts the part of a unified diff that is relevant to a declaration: hunk lines whose
 * new-side line numbers fall inside [startLine, endLine] (plus a little context).
 */
export function sliceDiff(diff: string, startLine: number, endLine: number, context = 2): string | undefined {
  if (!diff.trim()) return undefined;
  const lines = diff.replace(/\r\n/g, "\n").split("\n");
  const header: string[] = [];
  let i = 0;
  while (i < lines.length && !lines[i].startsWith("@@")) {
    if (lines[i].startsWith("---") || lines[i].startsWith("+++") || lines[i].startsWith("rename ") || lines[i].startsWith("similarity")) {
      header.push(lines[i]);
    }
    i++;
  }

  const low = startLine - context;
  const high = endLine + context;
  const out: string[] = [];

  while (i < lines.length) {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(lines[i]);
    if (!match) {
      i++;
      continue;
    }
    let oldLine = Number(match[1]);
    let newLine = Number(match[2]);
    const suffix = match[3];
    i++;

    const kept: string[] = [];
    let firstOld = -1;
    let firstNew = -1;
    let oldCount = 0;
    let newCount = 0;
    while (i < lines.length && !lines[i].startsWith("@@")) {
      const line = lines[i];
      const marker = line[0];
      if (marker === "\\") {
        i++;
        continue;
      }
      if (marker !== "+" && marker !== "-" && marker !== " ") {
        i++;
        continue;
      }
      const inRange = newLine >= low && newLine <= high;
      if (inRange) {
        if (firstOld < 0) {
          firstOld = oldLine;
          firstNew = newLine;
        }
        kept.push(line);
        if (marker !== "+") oldCount++;
        if (marker !== "-") newCount++;
      }
      if (marker !== "+") oldLine++;
      if (marker !== "-") newLine++;
      i++;
    }

    if (kept.some((l) => l[0] === "+" || l[0] === "-")) {
      out.push(`@@ -${firstOld},${oldCount} +${firstNew},${newCount} @@${suffix}`, ...kept);
    }
  }

  if (out.length === 0) return undefined;
  const result = [...header, ...out];
  const maxLines = 400;
  return result.length > maxLines ? [...result.slice(0, maxLines), `… ${result.length - maxLines} more lines`].join("\n") : result.join("\n");
}
