import { errorMessage, forbidden, isSameOrigin } from "@/lib/http";
import { inspectProject } from "@/lib/project";

/** POST { path: string } → ProjectInfo (repository root, branches and default selections). */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const body = (await request.json().catch(() => ({}))) as { path?: string };
  try {
    return Response.json(await inspectProject(body.path ?? ""));
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 400 });
  }
}
