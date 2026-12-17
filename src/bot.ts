import { Markup, Telegraf } from "telegraf";
import { pool } from "./db.js";
import { npcCommand, maybeNpcIntervention, playerStatsCommand } from "./npc.js";
import { npcDialogueStart, npcDialogueReply } from "./npc_dialogue.js";
import { cityCommand, travelCommand, cityCallback, worldSelectionGate, chooseWorldCommand } from "./world_destinations.js";
import { config } from "./config.js";
import { economyCommand, npcCompaniesCommand, propertiesCommand, propertyCommand, populationCommand } from "./world_economy.js";
import { demographyCommand, electionsCommand, governmentCommand, runPoliticsTick } from "./politics.js";
import { bankCommand, bankCallback, criminalBankCommand, blackMarketCommand, cityMissionsCommand, claimCityMissionCommand } from "./banking.js";
import { sendCommand, payCommand, contractsCommand, claimContractCommand, historyCommand } from "./systems.js";
import { npcRelationsCommand } from "./relationships.js";
import { titlesCommand } from "./titles.js";
import { organizationCommand, organizationsCommand, foundInstitutionCommand, institutionsCommand } from "./organizations.js";
import { businessManageCommand, businessQuickAction, businessQuickMenu } from "./business_simulation.js";
import { criminalContractCommand } from "./criminal_contracts.js";
import { crimeCommand } from "./crime_systems.js";
import { dialogueCommand, lawyerCommand, sceneCommand, unknownCommandReply } from "./narrative.js";
import { jailCommand, policeCommand, policeGate, maybePolicePatrol } from "./police.js";
import { courtCommand } from "./court.js";
import { pathCommand } from "./paths.js";
import { worldChangeCommand, worldChangeCallback } from "./world_transition.js";
import { gangsCommand, streetCommand, gangOffersCommand, gangJoinCommand } from "./gangs.js";
import { careerCommand, acceptJobCommand, maybeCareerOffer } from "./career.js";
import { professionCommand, professionCallback } from "./profession.js";
import { quickMenuCommand, quickAction, quickHelpCommand, earningCenter } from "./quick_menu.js";
import { registerWorldCommands, worldCommandGate, getWorldCommandList } from "./world_commands.js";
import {
 businessesCommand,createBusinessCommand,dailyCommand,helpCommand,intelCommand,
 leaderboardCommand,menuCommand,newsCommand,
 profileCommand,startCommand,workCommand
} from "./commands.js";

export const bot = new Telegraf(config.TELEGRAM_BOT_TOKEN,{handlerTimeout:8_000});

// Native Telegram typing indicator for commands and inline-menu actions.
bot.use(async (ctx,next)=>{
 const chatId=ctx.chat?.id;
 if(chatId) void ctx.telegram.sendChatAction(chatId,"typing").catch(()=>undefined);
 return next();
});
bot.use(async (ctx,next)=>{ await runPoliticsTick(); return next(); });
bot.use(async (ctx,next)=>{ if(await worldSelectionGate(ctx)) return; return next(); });
bot.use(async (ctx,next)=>{ if(await worldCommandGate(ctx)) return; return next(); });
bot.use(policeGate);
bot.start(async ctx=>{await startCommand(ctx);if(ctx.from){const q=await pool.query<{world_class:string|null}>("SELECT world_class FROM players WHERE telegram_id=$1",[ctx.from.id]);await ctx.telegram.setMyCommands(getWorldCommandList(q.rows[0]?.world_class??null),{scope:{type:"chat",chat_id:ctx.from.id}});}});
registerWorldCommands(bot);
bot.command("help",quickHelpCommand);
bot.command("aide",quickHelpCommand);
bot.command("profil",profileCommand);
bot.command("travail",async ctx=>{const done=await workCommand(ctx);if(done)await maybeCareerOffer(ctx);});
bot.command("ville",ctx=>cityCommand(ctx));
bot.command("gagner",earningCenter);
bot.command("menu",quickMenuCommand);
bot.command("profession",professionCommand);
bot.command("metier",professionCommand);
bot.command("profile",profileCommand);
bot.command("bank",ctx=>bankCommand(ctx));
bot.command("crimebank",criminalBankCommand);
bot.command("blackmarket",blackMarketCommand);
bot.command("market",blackMarketCommand); // raccourci simple du marché noir
bot.command("missions",cityMissionsCommand);
bot.command("mission",async ctx=>{const t=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\\s+/);if(t[1]==="claim")await claimCityMissionCommand(ctx);else await cityMissionsCommand(ctx);});
bot.command("daily",async ctx=>{await dailyCommand(ctx);await maybeNpcIntervention(ctx,"daily");});
bot.command("work",async ctx=>{const completed=await workCommand(ctx);if(completed){await maybeCareerOffer(ctx);await maybePolicePatrol(ctx);}await maybeNpcIntervention(ctx,"work");});
bot.command("career",careerCommand);
bot.command("jobaccept",acceptJobCommand);
bot.command("city",ctx=>cityCommand(ctx));
bot.command("worldchange",worldChangeCommand);
bot.command("changerunivers",worldChangeCommand);
bot.command("travel",async ctx=>{await travelCommand(ctx);await maybePolicePatrol(ctx);await maybeNpcIntervention(ctx,"travel");});
bot.command("top",leaderboardCommand);
bot.command("businesses",businessesCommand);
bot.command("npccompanies",npcCompaniesCommand);
bot.command("economy",economyCommand);
bot.command("properties",propertiesCommand);
bot.command("property",propertyCommand);
bot.command("business",createBusinessCommand);
bot.command("biz",ctx=>businessManageCommand(ctx));
bot.command("contracthit",criminalContractCommand);
bot.command("crime",crimeCommand);
bot.command("police",policeCommand);
bot.command("jail",jailCommand);
bot.command("court",courtCommand);
bot.command("scene",sceneCommand);
bot.command("lawyer",lawyerCommand);
bot.command("dialogue",dialogueCommand);
bot.command("path",pathCommand);
bot.command("gangs",gangsCommand);
bot.command("street",streetCommand);
bot.command("gangoffers",gangOffersCommand);
bot.command("gangjoin",gangJoinCommand);
bot.command("org",organizationCommand);
bot.command("orgs",organizationsCommand);
bot.command("found",foundInstitutionCommand);
bot.command("institutions",institutionsCommand);
bot.command("population",demographyCommand);
bot.command("elections",electionsCommand);
bot.command("government",governmentCommand);
bot.command("titles",titlesCommand);

bot.command("intel",intelCommand);
bot.command("news",newsCommand);
bot.command("npc",npcCommand);
bot.command("stats",playerStatsCommand);
bot.action(/^world:choose:([a-z_-]+)$/,async ctx=>{ await chooseWorldCommand(ctx,ctx.match[1]!);if(ctx.from){await ctx.telegram.setMyCommands(getWorldCommandList(ctx.match[1]!),{scope:{type:"chat",chat_id:ctx.from.id}});}});
bot.action(/^profession:/,professionCallback);
bot.action(/^quick:/,quickAction);
bot.action(/^bank:(deposit|withdraw):\d{1,15}$/,bankCallback);
bot.action(/^bank:loan:\d{1,12}:(7|14|30)$/,bankCallback);
bot.action("bank:transfer",async ctx=>{await ctx.answerCbQuery();await ctx.reply("<b>↗️ TRANSFÉRER DES FONDS</b>\\nChoisis le compte à débiter :",{parse_mode:"HTML",...Markup.inlineKeyboard([[Markup.button.callback("💵 Espèces","bank:transfer:cash"),Markup.button.callback("🏦 Banque","bank:transfer:bank")],[Markup.button.callback("₿ Crypto","bank:transfer:crypto")]])});});
bot.action(/^bank:transfer:(cash|bank|crypto)$/,async ctx=>{await ctx.answerCbQuery();const source=ctx.match[1];const usage=source==="crypto"?"/transfer @pseudo crypto BTC quantité":"/transfer @pseudo montant "+source;await ctx.reply("<b>TRANSFERT · "+(source==="cash"?"ESPÈCES":source==="bank"?"COMPTE BANCAIRE":"CRYPTO")+"</b>\\nUtilise : <code>"+usage+"</code>\\nAucun motif n'est demandé. Le transfert est annulé intégralement si une vérification échoue.",{parse_mode:"HTML"});});
bot.action(/^biz:(create|staff|payroll|invest|opening|hire|project|partner)(?::(\d+))?(?::(\d+))?$/,async ctx=>businessQuickAction(ctx,ctx.match[1]!,ctx.match[2],ctx.match[3]));
bot.action(/^contract:claim:([a-z0-9_-]+)$/,async ctx=>{await ctx.answerCbQuery();await claimContractCommand(ctx,ctx.match[1]!);});
bot.action(/^city:(inspect|travel):([a-z-]+)$/,cityCallback);
bot.action(/^city:page:(\d+)$/,cityCallback);
bot.action(/^worldchange:confirm:(underworld|high_society|corporate|citizen)$/,worldChangeCallback);
bot.action(/^npc:reply:([0-9a-f-]{36}):(ask|share|offer|challenge|help|business|prove|draw_weapon|deescalate|observe|ask_witness|call_security|leave)$/,async ctx=>{
 await npcDialogueReply(ctx,ctx.match[1]!,ctx.match[2] as "ask"|"share"|"offer"|"challenge"|"help"|"business"|"prove"|"draw_weapon"|"deescalate"|"observe"|"ask_witness"|"call_security"|"leave");
});
bot.action(/^npc:(talk|recruit|negotiate):([0-9a-f-]{36})$/,async ctx=>{
 await npcDialogueStart(ctx,ctx.match[1] as "talk"|"recruit"|"negotiate",ctx.match[2]!);
});
bot.command("relations",npcRelationsCommand);
bot.command("transfer",sendCommand);
bot.command("send",sendCommand); // alias historique
bot.command("pay",payCommand);
bot.command("contracts",contractsCommand);
bot.command("contract",async ctx=>{const text=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/);if(text[1]==="claim"){await claimContractCommand(ctx,text[2]);}else{await ctx.reply("Ouvre /contracts et utilise le bouton « Réclamer » quand un objectif est terminé.");}});
bot.command("history",historyCommand);

bot.action("menu:profile",async ctx=>{await ctx.answerCbQuery();await profileCommand(ctx);});
bot.action("menu:titles",async ctx=>{await ctx.answerCbQuery();await titlesCommand(ctx);});
bot.action("menu:population",async ctx=>{await ctx.answerCbQuery();await populationCommand(ctx);});
bot.action("menu:city",async ctx=>{await ctx.answerCbQuery();await cityCommand(ctx);});
bot.action("menu:news",async ctx=>{await ctx.answerCbQuery();await newsCommand(ctx);});
bot.action("menu:work",async ctx=>{await ctx.answerCbQuery();const completed=await workCommand(ctx);if(completed){await maybeCareerOffer(ctx);await maybePolicePatrol(ctx);}await maybeNpcIntervention(ctx,"work");});
bot.action("menu:daily",async ctx=>{await ctx.answerCbQuery();await dailyCommand(ctx);});
bot.action("menu:businesses",async ctx=>{await ctx.answerCbQuery();await businessesCommand(ctx);});
bot.action("menu:organizations",async ctx=>{await ctx.answerCbQuery();await organizationsCommand(ctx);});
bot.action("menu:institutions",async ctx=>{await ctx.answerCbQuery();await institutionsCommand(ctx);});
bot.action("menu:bank",async ctx=>{await ctx.answerCbQuery();await bankCommand(ctx);});
bot.action("menu:crimebank",async ctx=>{await ctx.answerCbQuery();await criminalBankCommand(ctx);});
bot.action("menu:blackmarket",async ctx=>{await ctx.answerCbQuery();await blackMarketCommand(ctx);});

bot.action("menu:missions",async ctx=>{await ctx.answerCbQuery();await cityMissionsCommand(ctx);});
bot.action("menu:intel",async ctx=>{await ctx.answerCbQuery();await intelCommand(ctx);});
bot.action("menu:contracts",async ctx=>{await ctx.answerCbQuery();await contractsCommand(ctx);});
bot.action("menu:career",async ctx=>{await ctx.answerCbQuery();await careerCommand(ctx);});
bot.action("menu:gangs",async ctx=>{await ctx.answerCbQuery();await gangsCommand(ctx);});
bot.action("menu:crimes",async ctx=>{await ctx.answerCbQuery();await crimeCommand(ctx);});
bot.action("menu:police",async ctx=>{await ctx.answerCbQuery();await policeCommand(ctx);});
bot.action("menu:jail",async ctx=>{await ctx.answerCbQuery();await jailCommand(ctx);});
bot.action("menu:court",async ctx=>{await ctx.answerCbQuery();await courtCommand(ctx);});
bot.action("menu:help",async ctx=>{await ctx.answerCbQuery();await helpCommand(ctx);});

bot.on("text",unknownCommandReply);
