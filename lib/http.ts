/** Rejects cross-site requests: the API exposes the local filesystem and must only serve this app. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function forbidden() {
  return Response.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
