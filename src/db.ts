import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

// Force full certificate and hostname verification even when the provider URL
// defaults to sslmode=require. Never log this URL: it contains credentials.
const databaseUrl = new URL(config.DATABASE_URL);
databaseUrl.searchParams.set("sslmode", "verify-full");

// One connection per warm serverless instance prevents each invocation from
// opening a large pool against Neon. The module-level pool is reused by Vercel.
export const pool = new Pool({
  connectionString: databaseUrl.toString(),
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
