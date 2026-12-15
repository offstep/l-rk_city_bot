import { bot } from "./bot.js";
import { checkDatabase, pool } from "./db.js";

async function shutdown(signal: string): Promise<void> {
  console.info(`[app] ${signal} received, shutting down…`);
  bot.stop(signal);
  await pool.end();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

async function main(): Promise<void> {
  await checkDatabase();
  await bot.launch();
  console.info("[telegram] LÜRK CITY bot is running in long-polling mode.");
}

main().catch(async (error) => {
  console.error("[app] Fatal startup error:", error);
  await pool.end();
  process.exit(1);
});
