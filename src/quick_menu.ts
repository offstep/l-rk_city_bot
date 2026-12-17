import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { profileCommand, workCommand, dailyCommand, cityCommand } from "./commands.js";
import { careerCommand } from "./career.js";
import { professionCommand } from "./profession.js";
import { cityMissionsCommand, bankCommand } from "./banking.js";
import { contractsCommand } from "./systems.js";
import { businessQuickMenu } from "./business_simulation.js";
export const quickKeyboard=()=>Markup.inlineKeyboard([
 [Markup.button.callback("👤 Profil","quick:profile"),Markup.button.callback("💼 Métier","quick:profession")],
 [Markup.button.callback("💰 Gagner de l'argent","quick:earn"),Markup.button.callback("🎁 Bonus","quick:daily")],
 [Markup.button.callback("🏦 Banque","quick:bank"),Markup.button.callback("📋 Contrats","quick:contracts")],
 [Markup.button.callback("🏢 Entreprise","quick:business"),Markup.button.callback("🗺️ Ville","quick:city")],
 [Markup.button.callback("🗺️ Ville","quick:city"),Markup.button.callback("🏢 Carrière","quick:career")],
 [Markup.button.callback("📖 Aide rapide","quick:help")]
]);
export async function quickMenuCommand(ctx:Context){await ctx.reply("<b>🏙️ LÜRK CITY</b>\nChoisis une action :",{parse_mode:"HTML",...quickKeyboard()});}
export async function quickHelpCommand(ctx:Context){
 await ctx.reply("<b>📖 AIDE RAPIDE</b>\n/menu — raccourcis\n/profile — personnage\n/profession — choisir ou gérer ton métier\n/work — travail classique\n/daily — bonus quotidien\n/missions — missions de ville\n/contracts — contrats\n/career — emploi en entreprise\n/city — villes de ton univers\n/travel VILLE — déplacement\n\nLes boutons ci-dessous donnent accès aux actions principales.",{parse_mode:"HTML",...quickKeyboard()});
}
export async function earningCenter(ctx:Context){
 await ctx.reply("<b>💰 GAGNER DE L'ARGENT ET DES POINTS</b>\n\n⚒️ Travail classique : argent + XP citoyen\n🎓 Missions de métier : salaire + XP professionnel\n🎯 Missions de ville : primes et réputation\n🤝 Contrats : récompenses selon l'objectif\n🎁 Bonus quotidien : argent, XP et énergie\n🏢 Entreprise : revenus et progression de carrière\n\nChoisis une activité :",{parse_mode:"HTML",...Markup.inlineKeyboard([
 [Markup.button.callback("⚒️ Travail","quick:work"),Markup.button.callback("🎓 Métier","quick:profession")],
 [Markup.button.callback("🎯 Missions","quick:missions"),Markup.button.callback("🤝 Contrats","quick:contracts")],
 [Markup.button.callback("🎁 Bonus","quick:daily"),Markup.button.callback("🏢 Carrière","quick:career")],
 [Markup.button.callback("🏙️ Menu","quick:menu")]
 ])});
}
export async function quickAction(ctx:Context){
 const data=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";await ctx.answerCbQuery();
 switch(data){
  case "quick:menu": return quickMenuCommand(ctx);
  case "quick:profile": return profileCommand(ctx);
  case "quick:profession": return professionCommand(ctx);
  case "quick:earn": return earningCenter(ctx);
  case "quick:work": await workCommand(ctx); return;
  case "quick:daily": return dailyCommand(ctx);
  case "quick:city": return cityCommand(ctx);
  case "quick:career": return careerCommand(ctx);
  case "quick:missions": return cityMissionsCommand(ctx);
  case "quick:contracts": return contractsCommand(ctx);
  case "quick:bank": return bankCommand(ctx);
  case "quick:business": return businessQuickMenu(ctx);
  case "quick:help": return quickHelpCommand(ctx);
 }
}
