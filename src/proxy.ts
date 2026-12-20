import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Makes the Clerk session available to server code (`auth()`).
 *
 * This deliberately does NOT decide who may see which page. Path matching here
 * can drift from how Next.js routes a request, so every protected page, route
 * handler and server action checks the session itself with `requireUserId()`
 * (src/lib/auth/session.ts). Row Level Security remains the final control.
 */
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip static assets, image optimisation and the health check.
    "/((?!_next/static|_next/image|favicon.ico|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
