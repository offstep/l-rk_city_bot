import { bot } from "./bot.js";
import { checkDatabase, pool } from "./db.js";

async function shutdown(signal: string): Promise<void> {
  console.info(`[app] ${signal} received, shutting down…`);
  bot.stop(signal);
  await pool.end();
  process.exit(0);
}

async function main(): Promise<void> {
  await checkDatabase();
  await bot.launch();
  console.info("[telegram] LÜRK CITY bot is running in local long-polling mode.");
}

// Vercel uses this file as the root Node entrypoint. Polling is local-only;
// production Telegram updates are handled by /api/telegram.
if (process.env.VERCEL !== "1") {
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  main().catch(async (error) => {
    console.error("[app] Fatal startup error:", error);
    await pool.end();
    process.exit(1);
  });
}

type RootRequest = { method?: string };
type RootResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export default async function handler(_req: RootRequest, res: RootResponse): Promise<void> {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    res.statusCode = 500;
    res.end("Telegram webhook secret is not configured.");
    return;
  }

  const webhookUrl = "https://lurk-city.vercel.app/api/telegram";
  try {
    // Always refresh the webhook so Telegram also receives the current secret token.
    // Checking only the URL is insufficient: the URL can be correct while the secret is stale.
    await bot.telegram.setWebhook(webhookUrl, {
      secret_token: secret,
      allowed_updates: ["message"]
    });

    const current = await bot.telegram.getWebhookInfo();
    if (current.url !== webhookUrl) {
      throw new Error("Telegram did not confirm the expected webhook URL.");
    }

    console.info("[telegram] Production webhook refreshed and verified.");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("LÜRK CITY is online. Telegram webhook refreshed and verified.");
  } catch (error) {
    console.error("[telegram] Webhook setup failed:", error);
    res.statusCode = 500;
    res.end("Telegram webhook setup failed.");
  }
}
