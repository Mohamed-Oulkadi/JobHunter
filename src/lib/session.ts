import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { UnauthorizedError } from "@/server/errors";

export async function getOptionalSession() {
  return auth.api.getSession({
    headers: await headers(),
  });
}

/**
 * Verifies the user's Better Auth session against PostgreSQL and redirects to /login when missing.
 */
export async function requireSession() {
  const session = await getOptionalSession();
  if (!session?.user) {
    redirect("/login");
  }
  return session;
}

/**
 * Verifies the user's Better Auth session for Server Actions and API Route Handlers.
 */
export async function requireAuthUser() {
  const session = await getOptionalSession();
  if (!session?.user) {
    throw new UnauthorizedError();
  }
  return session.user;
}
