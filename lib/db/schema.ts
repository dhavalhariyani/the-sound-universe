/**
 * Drizzle schema. The users/accounts/sessions/verificationTokens tables are
 * copied verbatim from @auth/drizzle-adapter's own Postgres reference schema
 * (node_modules/@auth/drizzle-adapter/lib/pg.js) rather than hand-designed —
 * the adapter depends on these exact shapes.
 */

import {
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type { AudioFeatures } from "@/lib/audio/analyze";
import type { Link } from "@/lib/universe/similarity";

// --- Auth.js adapter tables (verbatim shape) ---

export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({ columns: [account.provider, account.providerAccountId] }),
  ]
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })]
);

// --- App tables ---

/**
 * The server-side mirror of SoundRecord (lib/store/persistence.ts). Unique
 * on (userId, seedHex), NOT a global seedHex primary key — two different
 * users uploading identical audio must get independent records, since
 * there's no cross-user collision concept in the original per-browser model.
 */
export const soundRecords = pgTable(
  "sound_record",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seedHex: text("seedHex").notNull(),
    features: jsonb("features").$type<AudioFeatures>().notNull(),
    createdAt: timestamp("createdAt", { mode: "date" }).notNull().defaultNow(),
    mimeType: text("mimeType").notNull(),
    audioBlobUrl: text("audioBlobUrl").notNull(),
  },
  (t) => [unique("sound_record_user_seed_unique").on(t.userId, t.seedHex)]
);

/**
 * Caches only the O(n^2) computeLinks() output (lib/universe/similarity.ts).
 * Galaxy/SolarSystem/GalaxyField are intentionally NOT persisted — they're
 * cheap pure functions of SoundRecord[] and stay computed client-side.
 * Self-healing: recompute whenever recordCount drifts from the live count.
 */
export const galaxyCache = pgTable("galaxy_cache", {
  userId: text("userId")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  linksJson: jsonb("linksJson").$type<Link[]>().notNull(),
  recordCount: integer("recordCount").notNull(),
  computedAt: timestamp("computedAt", { mode: "date" }).notNull().defaultNow(),
});
