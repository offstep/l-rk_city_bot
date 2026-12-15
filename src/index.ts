import { bot } from "./bot.js";
import { checkDatabase, pool } from "./db.js";

async function shutdown(signal: string): Promise<void> {
  console.info(`[app] ${signal} received, shutting down.`);
  bot.stop(signal);
  await pool.end();
}

async function main(): Promise<void> {
  await checkDatabase();
  await bot.launch({ dropPendingUpdates: false });
  console.info("[telegram] LÜRK CITY local polling started.");
}

if (process.env.VERCEL !== "1") {
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  main().catch(async (error) => {
    console.error("[app] Fatal startup error:", error);
    await pool.end();
    process.exitCode = 1;
  });
}
