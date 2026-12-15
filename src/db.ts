import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;
export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000
});

pool.on("error", (error) => {
  console.error("[database] Unexpected idle client error:", error);
});

export async function checkDatabase(): Promise<void> {
  const result = await pool.query<{ now: Date }>("SELECT NOW() AS now");
  console.info("[database] Connected at", result.rows[0]?.now.toISOString());
}
