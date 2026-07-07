import "server-only";
import { eq } from "drizzle-orm";
import { db } from "./index";
import { galaxyCache, soundRecords } from "./schema";
import { computeLinks, type Link } from "@/lib/universe/similarity";
import { generateSystem } from "@/lib/universe/systemGenerator";
import type { SoundRecord } from "@/lib/store/persistence";

function toSoundRecord(row: typeof soundRecords.$inferSelect): SoundRecord {
  return {
    seedHex: row.seedHex,
    features: row.features,
    createdAt: row.createdAt.getTime(),
    mimeType: row.mimeType,
  };
}

/** Recomputes and upserts a user's link cache. Called after every new record. */
export async function upsertGalaxyCache(userId: string): Promise<Link[]> {
  const rows = await db.query.soundRecords.findMany({
    where: eq(soundRecords.userId, userId),
  });
  const records = rows.map(toSoundRecord);
  const links = computeLinks(
    records.map((r) => ({
      seedHex: r.seedHex,
      features: r.features,
      position: generateSystem(r.features, r.seedHex).position,
    }))
  );

  await db
    .insert(galaxyCache)
    .values({ userId, linksJson: links, recordCount: records.length })
    .onConflictDoUpdate({
      target: galaxyCache.userId,
      set: { linksJson: links, recordCount: records.length, computedAt: new Date() },
    });

  return links;
}

/** Self-healing read: recomputes if the cache is stale or missing. */
export async function getGalaxyLinks(userId: string, currentRecordCount: number): Promise<Link[]> {
  const cached = await db.query.galaxyCache.findFirst({
    where: eq(galaxyCache.userId, userId),
  });
  if (cached && cached.recordCount === currentRecordCount) {
    return cached.linksJson;
  }
  return upsertGalaxyCache(userId);
}
