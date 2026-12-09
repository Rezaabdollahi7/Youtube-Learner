import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./index";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
}

/** Current user or null. Memoised per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  const u = session?.user;
  if (!u?.id || !u.email) return null;
  return { id: u.id, email: u.email, name: u.name ?? null };
});

/** For pages and server actions: the signed-in user, or a redirect to /login. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}
