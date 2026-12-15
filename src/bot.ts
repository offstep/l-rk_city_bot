import { Telegraf } from "telegraf";
import { config } from "./config.js";
import { cityCommand, helpCommand, newsCommand, profileCommand, startCommand } from "./commands.js";

export const bot = new Telegraf(config.TELEGRAM_BOT_TOKEN, {
  handlerTimeout: 9_000
});

bot.start(startCommand);
bot.command("help", helpCommand);
bot.command("profile", profileCommand);
bot.command("city", cityCommand);
bot.command("news", newsCommand);

// Unknown text gets a useful response. Do not install bot.catch here:
// swallowing command errors makes the webhook acknowledge failed updates.
bot.on("text", async (ctx) => {
  await ctx.reply("Je n'ai pas reconnu cette commande. Utilise /help pour voir les commandes disponibles.");
});
