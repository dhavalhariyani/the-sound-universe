"use client";

import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";

/**
 * Thin client wrapper so app/layout.tsx can stay a Server Component and
 * fetch the session once via auth() rather than every client component
 * re-fetching it — see app/layout.tsx.
 */
export function AuthProvider({
  session,
  children,
}: {
  session: Session | null;
  children: React.ReactNode;
}) {
  return <SessionProvider session={session}>{children}</SessionProvider>;
}
