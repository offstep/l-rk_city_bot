import { timingSafeEqual } from "node:crypto";
import type { Update } from "telegraf/types";
import { bot } from "../src/bot.js";
import { pool } from "../src/db.js";

type VercelRequest = {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
};
type VercelResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

function isValidSecret(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isTelegramUpdate(value: unknown): value is Update {
  if (!value || typeof value !== "object" || !("update_id" in value)) return false;
  const id = (value as { update_id?: unknown }).update_id;
  return typeof id === "number" && Number.isSafeInteger(id) && id >= 0;
}

function respond(res: VercelResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end(body);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    respond(res, 405, "Method not allowed");
    return;
  }

  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expectedSecret || expectedSecret.length < 32) {
    console.error("[telegram] Webhook secret is missing or too short.");
    respond(res, 503, "Webhook is not configured");
    return;
  }

  const rawHeader = req.headers?.["x-telegram-bot-api-secret-token"];
  const receivedSecret = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!isValidSecret(receivedSecret, expectedSecret)) {
    respond(res, 401, "Unauthorized");
    return;
  }

  if (!isTelegramUpdate(req.body)) {
    console.warn("[telegram] Rejected malformed update.");
    respond(res, 400, "Invalid Telegram update");
    return;
  }

  const update = req.body;
  try {
    const claim = await pool.query(
      `INSERT INTO telegram_updates (update_id, status)
       VALUES ($1, 'processing')
       ON CONFLICT (update_id) DO UPDATE
         SET status = 'processing', received_at = NOW(), processed_at = NULL
         WHERE telegram_updates.status = 'processing'
           AND telegram_updates.received_at < NOW() - INTERVAL '2 minutes'
       RETURNING update_id`,
      [update.update_id]
    );

    if (claim.rowCount === 0) {
      const previous = await pool.query<{ status: string }>(
        "SELECT status FROM telegram_updates WHERE update_id = $1",
        [update.update_id]
      );
      if (previous.rows[0]?.status === "processed") {
        respond(res, 200, "Already processed");
      } else {
        res.setHeader("Retry-After", "2");
        respond(res, 503, "Update is still processing");
      }
      return;
    }

    console.info(`[telegram] Update ${update.update_id} received.`);
    await bot.handleUpdate(update);

    await pool.query(
      "UPDATE telegram_updates SET status = 'processed', processed_at = NOW() WHERE update_id = $1",
      [update.update_id]
    );

    // Keep the deduplication table bounded while retaining a generous retry window.
    if (update.update_id % 500 === 0) {
      try {
        await pool.query("DELETE FROM telegram_updates WHERE received_at < NOW() - INTERVAL '30 days'");
      } catch (cleanupError) {
        console.warn("[telegram] Update-retention cleanup failed:", cleanupError instanceof Error ? cleanupError.message : "Unknown database error");
      }
    }

    console.info(`[telegram] Update ${update.update_id} processed.`);
    respond(res, 200, "OK");
  } catch (error) {
    console.error(
      `[telegram] Update ${update.update_id} failed:`,
      error instanceof Error ? error.message : "Unknown processing error"
    );
    try {
      await pool.query("DELETE FROM telegram_updates WHERE update_id = $1 AND status = 'processing'", [update.update_id]);
    } catch (cleanupError) {
      console.error("[telegram] Failed to release update claim:", cleanupError instanceof Error ? cleanupError.message : "Unknown database error");
    }
    respond(res, 500, "Webhook processing failed");
  }
}
