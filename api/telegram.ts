import { timingSafeEqual } from "node:crypto";
import type { Update } from "telegraf/types";
import { bot } from "../src/bot.js";

type VercelRequest = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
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

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const receivedSecret = req.headers["x-telegram-bot-api-secret-token"];
  const secret = Array.isArray(receivedSecret) ? receivedSecret[0] : receivedSecret;

  if (!expectedSecret || !isValidSecret(secret, expectedSecret)) {
    res.statusCode = 401;
    res.end("Unauthorized");
    return;
  }

  const update = req.body as Update | undefined;
  if (!update || typeof update !== "object" || !("update_id" in update)) {
    console.warn("[telegram] Rejected malformed update.");
    res.statusCode = 400;
    res.end("Invalid Telegram update");
    return;
  }

  console.info(`[telegram] Update ${update.update_id} received.`);
  try {
    await bot.handleUpdate(update);
    console.info(`[telegram] Update ${update.update_id} processed.`);
    res.statusCode = 200;
    res.end("OK");
  } catch (error) {
    console.error(`[telegram] Update ${update.update_id} failed:`, error);
    res.statusCode = 500;
    res.end("Webhook processing failed");
  }
}
