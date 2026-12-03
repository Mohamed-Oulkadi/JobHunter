import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[migrate] DATABASE_URL environment variable is required.");
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseUrl });
const db = drizzle(pool);

try {
  console.log("[migrate] Applying PostgreSQL migrations from ./drizzle...");
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("[migrate] Database migrations complete.");
} finally {
  await pool.end();
}
