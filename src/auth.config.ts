import type { NextAuthConfig } from "next-auth";
import { SESSION_MAX_AGE_SEC } from "@/server/auth/session-constants";

const isProd = process.env.NODE_ENV === "production";

/**
 * Edge-safe Auth.js config (no providers, no database). Used by middleware to check that a session cookie
 * exists for panel pages. The full session check (revocation, idle timeout) runs in every API route.
 */
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SEC },
  trustHost: true,
  useSecureCookies: isProd,
  cookies: {
    sessionToken: {
      name: isProd ? "__Secure-authjs.session-token" : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProd,
      },
    },
  },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sid = (user as { sid?: string }).sid;
        token.uid = user.id;
      }
      return token;
    },
    session({ session, token }) {
      (session as unknown as { sid?: string }).sid = token.sid as string | undefined;
      return session;
    },
  },
} satisfies NextAuthConfig;
