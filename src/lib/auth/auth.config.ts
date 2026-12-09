import type { NextAuthConfig } from "next-auth";

/** Edge-safe part of the Auth.js config (no DB, no argon2) — shared by the proxy. */
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  trustHost: true,
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const signedIn = Boolean(auth?.user);
      const isAuthPage = pathname === "/login" || pathname === "/register";
      if (isAuthPage) {
        return signedIn ? Response.redirect(new URL("/dashboard", request.nextUrl)) : true;
      }
      return signedIn; // false → redirect to pages.signIn with callbackUrl
    },
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
} satisfies NextAuthConfig;
