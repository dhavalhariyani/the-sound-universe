import NextAuth, { type Session } from "next-auth";
import Google from "next-auth/providers/google";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { db, isDbConfigured } from "@/lib/db";
import * as schema from "@/lib/db/schema";

/**
 * Persist-only gate: this config is never enforced by middleware. `/` stays
 * fully public; auth() is called inline only inside the routes that write
 * data (app/api/sounds/**). See components/SoundDrop.tsx and
 * components/AccountBadge.tsx for where sessions actually get used.
 */
const { handlers, auth: rawAuth, signIn, signOut } = NextAuth({
  adapter: DrizzleAdapter(db, {
    usersTable: schema.users,
    accountsTable: schema.accounts,
    sessionsTable: schema.sessions,
    verificationTokensTable: schema.verificationTokens,
  }),
  session: { strategy: "database" },
  providers: [Google],
});

/**
 * Before the Neon/OAuth setup steps are done, treat every visitor as
 * signed-out rather than crashing — every page and route calls this instead
 * of the raw auth() so anonymous viewing keeps working regardless of backend
 * setup state.
 */
async function auth(): Promise<Session | null> {
  if (!isDbConfigured) return null;
  try {
    return await rawAuth();
  } catch {
    return null;
  }
}

export { handlers, auth, signIn, signOut };
