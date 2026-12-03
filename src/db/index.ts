import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getServerEnv } from "@/lib/env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

/**
 * Transaction or top-level database handle accepted by domain services.
 */
export type DbClient = Pick<
  Database,
  "select" | "insert" | "update" | "delete" | "execute" | "query" | "transaction"
>;

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
  drizzleDb?: Database;
};

function createPool(): Pool {
  const env = getServerEnv();
  return new Pool({
    connectionString: env.DATABASE_URL,
  });
}

export const pool: Pool = globalForDb.pgPool ?? createPool();
export const db: Database = globalForDb.drizzleDb ?? drizzle(pool, { schema });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pgPool = pool;
  globalForDb.drizzleDb = db;
}
