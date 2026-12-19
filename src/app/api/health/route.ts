import { connection } from "next/server";

/**
 * Liveness probe for uptime monitors and deployment checks.
 *
 * `connection()` opts out of build-time prerendering so every probe is answered
 * by the running server, not a static copy. Deliberately returns nothing about
 * the environment, versions or dependencies. Readiness checks (database, queue)
 * arrive with Phase 2 and will live on a separate, authenticated route.
 */
export async function GET() {
  await connection();
  return Response.json(
    { status: "ok" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
