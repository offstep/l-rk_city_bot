import { Telegraf } from "telegraf";
import { config } from "./config.js";
import {
 bankCommand,businessesCommand,cityCommand,dailyCommand,helpCommand,intelCommand,
 investCommand,leaderboardCommand,marketCommand,menuCommand,missionsCommand,newsCommand,
 portfolioCommand,profileCommand,startCommand,tradeCommand,travelCommand,workCommand
} from "./commands.js";

export const bot = new Telegraf(config.TELEGRAM_BOT_TOKEN,{handlerTimeout:8_000});
bot.start(startCommand);
bot.command("help",helpCommand);
bot.command("menu",menuCommand);
bot.command("profile",profileCommand);
bot.command("bank",bankCommand);
bot.command("daily",dailyCommand);
bot.command("work",workCommand);
bot.command("city",cityCommand);
bot.command("travel",travelCommand);
bot.command("top",leaderboardCommand);
bot.command("businesses",businessesCommand);
bot.command("invest",investCommand);
bot.command("market",marketCommand);
bot.command("buy",ctx=>tradeCommand(ctx,"buy"));
bot.command("sell",ctx=>tradeCommand(ctx,"sell"));
bot.command("portfolio",portfolioCommand);
bot.command("missions",missionsCommand);
bot.command("intel",intelCommand);
bot.command("news",newsCommand);

bot.action("menu:profile",async ctx=>{await ctx.answerCbQuery();await profileCommand(ctx);});
bot.action("menu:bank",async ctx=>{await ctx.answerCbQuery();await bankCommand(ctx);});
bot.action("menu:city",async ctx=>{await ctx.answerCbQuery();await cityCommand(ctx);});
bot.action("menu:news",async ctx=>{await ctx.answerCbQuery();await newsCommand(ctx);});
bot.action("menu:work",async ctx=>{await ctx.answerCbQuery();await workCommand(ctx);});
bot.action("menu:daily",async ctx=>{await ctx.answerCbQuery();await dailyCommand(ctx);});
bot.action("menu:businesses",async ctx=>{await ctx.answerCbQuery();await businessesCommand(ctx);});
bot.action("menu:market",async ctx=>{await ctx.answerCbQuery();await marketCommand(ctx);});
bot.action("menu:missions",async ctx=>{await ctx.answerCbQuery();await missionsCommand(ctx);});
bot.action("menu:intel",async ctx=>{await ctx.answerCbQuery();await intelCommand(ctx);});

bot.on("text",async ctx=>{await ctx.reply("Commande inconnue. Ouvre /menu ou consulte /help.");});
