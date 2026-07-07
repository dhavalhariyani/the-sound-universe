/**
 * Server-scoped persistence, replacing lib/store/persistence.ts's
 * localStorage-backed saveRecord()/loadRecords() for signed-in users.
 * Audio bytes are already in Vercel Blob by the time this runs (see
 * app/api/sounds/upload-url/route.ts) — this route only analyzes + persists
 * the metadata row.
 */

import { NextRequest, NextResponse } from "next/server";
import { eq, and } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { soundRecords } from "@/lib/db/schema";
import { analyzeAudioServer } from "@/lib/audio/analyzeServer";
import type { SoundRecord } from "@/lib/store/persistence";
import { computeLinks } from "@/lib/universe/similarity";
import { upsertGalaxyCache } from "@/lib/db/galaxyCache";

export const maxDuration = 60;

function toSoundRecord(row: typeof soundRecords.$inferSelect): SoundRecord {
  return {
    seedHex: row.seedHex,
    features: row.features,
    createdAt: row.createdAt.getTime(),
    mimeType: row.mimeType,
  };
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const rows = await db.query.soundRecords.findMany({
    where: eq(soundRecords.userId, session.user.id),
  });
  return NextResponse.json(rows.map(toSoundRecord));
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in required to save a sound." }, { status: 401 });
  }
  const userId = session.user.id;

  const { blobUrl, mimeType } = await req.json();
  if (!blobUrl || !mimeType) {
    return NextResponse.json({ error: "blobUrl and mimeType are required." }, { status: 400 });
  }

  let bytes: ArrayBuffer;
  try {
    const res = await fetch(blobUrl);
    if (!res.ok) throw new Error(`Blob fetch failed: ${res.status}`);
    bytes = await res.arrayBuffer();
  } catch {
    return NextResponse.json({ error: "Could not fetch the uploaded audio." }, { status: 502 });
  }

  let seedHex: string, features: SoundRecord["features"];
  try {
    ({ seedHex, features } = await analyzeAudioServer(bytes));
  } catch {
    return NextResponse.json({ error: "Could not analyze audio." }, { status: 422 });
  }

  // Idempotent on (userId, seedHex) — same sound, same record, mirroring
  // saveRecord()'s local dedup behavior exactly.
  const inserted = await db
    .insert(soundRecords)
    .values({ userId, seedHex, features, mimeType, audioBlobUrl: blobUrl })
    .onConflictDoNothing({
      target: [soundRecords.userId, soundRecords.seedHex],
    })
    .returning();

  const row =
    inserted[0] ??
    (await db.query.soundRecords.findFirst({
      where: and(eq(soundRecords.userId, userId), eq(soundRecords.seedHex, seedHex)),
    }));
  if (!row) {
    return NextResponse.json({ error: "Could not save the record." }, { status: 500 });
  }

  // Only recompute the expensive similarity graph when a genuinely new
  // record was inserted — a re-upload of an existing sound changes nothing.
  if (inserted[0]) {
    await upsertGalaxyCache(userId);
  }

  return NextResponse.json(toSoundRecord(row));
}
