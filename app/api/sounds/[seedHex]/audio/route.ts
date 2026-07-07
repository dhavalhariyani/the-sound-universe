/**
 * Replaces getAudio(seedHex) (lib/store/persistence.ts) for server-scoped
 * records. Scoped by (session.userId, seedHex) — this is what prevents one
 * user from fetching another user's audio if two users ever share a seed.
 */

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { soundRecords } from "@/lib/db/schema";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ seedHex: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const { seedHex } = await params;

  const row = await db.query.soundRecords.findFirst({
    where: and(eq(soundRecords.userId, session.user.id), eq(soundRecords.seedHex, seedHex)),
  });
  if (!row) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  return NextResponse.redirect(row.audioBlobUrl);
}
