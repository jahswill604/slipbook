import { auth } from "@clerk/nextjs/server";

/**
 * Returns the signed-in Clerk user id, or sends the visitor to sign in.
 *
 * Call this at the top of every protected page, route handler and server
 * action. A layout check alone is not enough because layouts are not re-run
 * on every client navigation.
 */
export async function requireUserId(): Promise<string> {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn();
  return userId;
}
