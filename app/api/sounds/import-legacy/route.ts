/**
 * Claims a signed-in visitor's pre-account browser data. Reads come from the
 * client's existing loadRecords()/getAudio() (lib/store/persistence.ts,
 * unchanged) — the server has no visibility into localStorage/IndexedDB, so
 * the client must package and send what it already has.
 */

import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { soundRecords } from "@/lib/db/schema";
import { upsertGalaxyCache } from "@/lib/db/galaxyCache";
import type { AudioFeatures } from "@/lib/audio/analyze";

interface LegacyItem {
  seedHex: string;
  features: AudioFeatures;
  createdAt: number;
  mimeType: string;
  /** Base64-encoded audio bytes, or omitted if the blob was never archived locally. */
  audioBase64?: string;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const userId = session.user.id;
  const { items } = (await req.json()) as { items: LegacyItem[] };
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ imported: 0 });
  }

  let imported = 0;
  for (const item of items) {
    if (!item.audioBase64) continue; // nothing to archive without the original bytes
    const bytes = Buffer.from(item.audioBase64, "base64");
    const blob = await put(`legacy-${item.seedHex}`, bytes, {
      access: "public",
      addRandomSuffix: true,
      contentType: item.mimeType,
    });

    const inserted = await db
      .insert(soundRecords)
      .values({
        userId,
        seedHex: item.seedHex,
        features: item.features,
        createdAt: new Date(item.createdAt),
        mimeType: item.mimeType,
        audioBlobUrl: blob.url,
      })
      .onConflictDoNothing({ target: [soundRecords.userId, soundRecords.seedHex] })
      .returning();

    if (inserted[0]) imported++;
  }

  if (imported > 0) await upsertGalaxyCache(userId);
  return NextResponse.json({ imported });
}
