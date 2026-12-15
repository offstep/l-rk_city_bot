import { pool } from "../src/db.js";

type VercelRequest = { method?: string };
type VercelResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  try {
    await pool.query("SELECT 1");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("LÜRK CITY API and database are healthy.");
  } catch (error) {
    console.error("[health] Database check failed:", error instanceof Error ? error.message : "Unknown error");
    res.statusCode = 503;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("LÜRK CITY is temporarily unavailable.");
  }
}
