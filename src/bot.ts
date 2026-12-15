import { Telegraf } from "telegraf";
import { config } from "./config.js";
import { cityCommand, helpCommand, newsCommand, profileCommand, startCommand } from "./commands.js";

export const bot = new Telegraf(config.TELEGRAM_BOT_TOKEN);

bot.start(startCommand);
bot.command("help", helpCommand);
bot.command("profile", profileCommand);
bot.command("city", cityCommand);
bot.command("news", newsCommand);

bot.catch((error, ctx) => {
  console.error(`[telegram] Error while handling update ${ctx.update.update_id}:`, error);
});
