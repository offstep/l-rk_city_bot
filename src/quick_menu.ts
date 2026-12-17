import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { profileCommand, workCommand, dailyCommand, cityCommand, helpCommand } from "./commands.js";
import { careerCommand } from "./career.js";
import { professionCommand } from "./profession.js";
export const quickKeyboard=()=>Markup.inlineKeyboard([
 [Markup.button.callback("👤 Profil","quick:profile"),Markup.button.callback("💼 Métier","quick:profession")],
 [Markup.button.callback("💰 Gagner","quick:earn"),Markup.button.callback("🎁 Bonus","quick:daily")],
 [Markup.button.callback("🗺️ Ville","quick:city"),Markup.button.callback("🏢 Carrière","quick:career")],
 [Markup.button.callback("📖 Aide","quick:help")]
]);
export async function quickMenuCommand(ctx:Context){await ctx.reply("<b>🏙️ LÜRK CITY</b>\nQue veux-tu faire ?",{parse_mode:"HTML",...quickKeyboard()});}
export async function quickAction(ctx:Context){
 const data=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";await ctx.answerCbQuery();
 switch(data){
  case "quick:menu": return quickMenuCommand(ctx);
  case "quick:profile": return profileCommand(ctx);
  case "quick:profession": return professionCommand(ctx);
  case "quick:earn": await workCommand(ctx); return;
  case "quick:daily": return dailyCommand(ctx);
  case "quick:city": return cityCommand(ctx);
  case "quick:career": return careerCommand(ctx);
  case "quick:help": return helpCommand(ctx);
 }
}
