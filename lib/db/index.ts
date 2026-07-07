import "server-only";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "./schema";

export const isDbConfigured = Boolean(process.env.DATABASE_URL);

// A syntactically valid placeholder so client construction never throws at
// import time (app/layout.tsx calls auth() on every request, which touches
// this module). Before DATABASE_URL is set, any real query fails at call
// time instead — callers (auth.ts, API routes) treat that as "backend not
// configured yet" and fall back to anonymous/empty state rather than
// crashing every page load. See README setup steps.
const connectionString =
  process.env.DATABASE_URL ?? "postgresql://user:password@host.tld/dbname";

const sql = neon(connectionString);
export const db = drizzle(sql, { schema });
