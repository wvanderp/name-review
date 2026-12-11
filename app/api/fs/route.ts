import { listDirectory } from "@/lib/filesystem/browse";
import { errorMessage, forbidden, isSameOrigin } from "@/lib/http";

/** POST { path?: string } → DirectoryListing (sub-directories and .sln/.slnx/.csproj files). */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return forbidden();
  const body = (await request.json().catch(() => ({}))) as { path?: string };
  try {
    return Response.json(await listDirectory(body.path));
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 400 });
  }
}
