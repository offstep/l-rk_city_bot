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

// Vercel treats src/index.ts as the project's root Node entrypoint.
// On Vercel, Telegram updates are handled exclusively by /api/telegram via webhook.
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

export default function handler(_req: RootRequest, res: RootResponse): void {
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("LÜRK CITY Telegram webhook service is online.");
}
