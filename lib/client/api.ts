import type { AnalysisEvent, AnalysisResult, DirectoryListing, ProjectInfo } from "../types";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({ error: `Request failed (${response.status})` }));
  if (!response.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${response.status})`);
  return data as T;
}

export const listDirectory = (path?: string) => postJson<DirectoryListing>("/api/fs", { path });

export const inspectProject = (path: string) => postJson<ProjectInfo>("/api/project", { path });

export class AnalysisFailure extends Error {
  constructor(
    message: string,
    public readonly warnings: string[] = [],
  ) {
    super(message);
  }
}

/** Starts an analysis and reports streamed status messages until the result arrives. */
export async function runAnalysis(
  request: { projectPath: string; baseBranch: string; targetBranch: string },
  onStatus: (message: string) => void,
  signal?: AbortSignal,
): Promise<AnalysisResult> {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    throw new AnalysisFailure((data as { error?: string }).error ?? `Analysis request failed (${response.status}).`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as AnalysisEvent;
      if (event.type === "status") onStatus(event.message);
      else if (event.type === "result") return event.result;
      else throw new AnalysisFailure(event.message, event.warnings ?? []);
    }
    if (done) break;
  }
  throw new AnalysisFailure("The analysis ended without a result.");
}
