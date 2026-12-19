import type { Instrumentation } from "next";

/**
 * Logs unhandled server errors through the redacting logger.
 *
 * Only the error type, digest, route and method are recorded. The error message,
 * query string and headers are deliberately excluded because they can contain
 * customer data or credentials. The digest matches the one shown to the user.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const { getLogger } = await import("@/lib/logger");
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : undefined;

  getLogger().error("unhandled server error", {
    errorType: error instanceof Error ? error.name : typeof error,
    digest,
    path: request.path.split("?")[0],
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
