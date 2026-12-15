import { Telegraf } from "telegraf";
import { config } from "./config.js";
import { checkDatabase, pool } from "./db.js";
import { cityCommand, helpCommand, newsCommand, profileCommand, startCommand } from "./commands.js";

const bot = new Telegraf(config.TELEGRAM_BOT_TOKEN);

bot.start(startCommand);
bot.command("help", helpCommand);
bot.command("profile", profileCommand);
bot.command("city", cityCommand);
bot.command("news", newsCommand);

bot.catch((error, ctx) => {
  console.error(`[telegram] Error while handling update ${ctx.update.update_id}:`, error);
});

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
  console.info("[telegram] LÜRK CITY bot is running.");
}

main().catch(async (error) => {
  console.error("[app] Fatal startup error:", error);
  await pool.end();
  process.exit(1);
});
