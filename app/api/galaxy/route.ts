/**
 * Replaces app/page.tsx's loadRecords() + both useMemos for signed-in users.
 * Galaxy/SolarSystem/GalaxyField stay computed client-side from the returned
 * records (cheap, pure) — only the O(n^2) similarity graph is server-cached.
 */

import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { soundRecords } from "@/lib/db/schema";
import { getGalaxyLinks } from "@/lib/db/galaxyCache";
import type { SoundRecord } from "@/lib/store/persistence";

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
    // No login wall: an anonymous visitor with no local data just sees an
    // empty universe, same as a brand-new signed-in account would.
    return NextResponse.json({ records: [], links: [] });
  }

  const rows = await db.query.soundRecords.findMany({
    where: eq(soundRecords.userId, session.user.id),
  });
  const records = rows.map(toSoundRecord);
  const links = await getGalaxyLinks(session.user.id, records.length);

  return NextResponse.json({ records, links });
}
