import { analyze } from "@/lib/analysis";
import { AnalyzerError } from "@/lib/analyzer/run";
import { errorMessage, forbidden, isSameOrigin } from "@/lib/http";
import type { AnalysisEvent } from "@/lib/types";

/**
 * POST { projectPath, baseBranch, targetBranch } → NDJSON stream of AnalysisEvent:
 * status messages while Git and Roslyn work, then a single result or error.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const body = (await request.json().catch(() => ({}))) as {
    projectPath?: string;
    baseBranch?: string;
    targetBranch?: string;
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: AnalysisEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          open = false;
        }
      };

      try {
        if (!body.projectPath || !body.baseBranch || !body.targetBranch) {
          throw new Error("A project, a base branch and a target branch are required.");
        }
        const result = await analyze(
          { projectPath: body.projectPath, baseBranch: body.baseBranch, targetBranch: body.targetBranch },
          (message) => send({ type: "status", message }),
          request.signal,
        );
        send({ type: "result", result });
      } catch (error) {
        send({
          type: "error",
          message: errorMessage(error),
          warnings: error instanceof AnalyzerError ? error.warnings : undefined,
        });
      } finally {
        open = false;
        try {
          controller.close();
        } catch {
          // already closed (client went away)
        }
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
