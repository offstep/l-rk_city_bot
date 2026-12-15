import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

// One connection per warm serverless instance prevents each invocation from
// opening a large pool against Neon. The module-level pool is reused by Vercel.
export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
  max: 1,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 5_000,
  allowExitOnIdle: true
});

pool.on("error", (error) => {
  console.error("[database] Idle client error:", error.message);
});

export async function checkDatabase(): Promise<void> {
  await pool.query("SELECT 1");
}
