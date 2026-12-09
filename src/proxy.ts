import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth/auth.config";

/**
 * Route protection (Next.js 16 "proxy", formerly middleware). Uses the DB-free config;
 * pages and actions still re-check the session with requireUser().
 */
const { auth } = NextAuth(authConfig);

export default auth;

export const config = {
  matcher: ["/dashboard/:path*", "/videos/:path*", "/design/:path*", "/login", "/register"],
};
