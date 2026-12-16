import { Telegraf } from "telegraf";
import { pool } from "./db.js";
import { npcCommand, maybeNpcIntervention, npcEncounterAction, npcQuickReply, playerStatsCommand, npcRecoveryGate } from "./npc.js";
import { cityCommand, travelCommand } from "./world_destinations.js";
import { config } from "./config.js";
import { bankCommand, criminalBankCommand, blackMarketCommand, cityMissionsCommand, claimCityMissionCommand } from "./banking.js";
import { sendCommand, payCommand, contractsCommand, claimContractCommand, historyCommand } from "./systems.js";
import { npcRelationsCommand } from "./relationships.js";
import { titlesCommand } from "./titles.js";
import { organizationCommand, organizationsCommand, foundInstitutionCommand, institutionsCommand } from "./organizations.js";
import { businessManageCommand } from "./business_simulation.js";
import { criminalContractCommand } from "./criminal_contracts.js";
import { crimeCommand } from "./crime_systems.js";
import { atlasCommand } from "./atlas.js";
import { duelCommand } from "./conflicts.js";
import { socialClassCommand, hireFriendCommand, hireOfferResponseCommand, stocksCommand, stockTradeCommand, portfolioCommand, npcEconomicPulse, crimeTeamCommand } from "./living_city.js";
import { dialogueCommand, lawyerCommand, sceneCommand, unknownCommandReply } from "./narrative.js";
import { jailCommand, policeCommand, policeGate, maybePolicePatrol } from "./police.js";
import { courtCommand } from "./court.js";
import { pathCommand } from "./paths.js";
import { gangsCommand, streetCommand, gangOffersCommand, gangJoinCommand } from "./gangs.js";
import { careerCommand, acceptJobCommand, maybeCareerOffer } from "./career.js";
import {
 businessesCommand,createBusinessCommand,dailyCommand,helpCommand,intelCommand,populationCommand,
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
bot.use(async (ctx,next)=>{
 if(ctx.from)void pool.query("UPDATE players SET last_seen_at=NOW() WHERE telegram_id=$1",[ctx.from.id]).catch(error=>console.warn("[activity] last_seen update failed",error instanceof Error?error.message:"unknown"));
 return next();
});
bot.use(policeGate);
bot.use(npcRecoveryGate);
bot.start(startCommand);
bot.command("help",helpCommand);
bot.command("menu",menuCommand);
bot.command("profile",profileCommand);
bot.command("bank",async ctx=>{await bankCommand(ctx);await npcEconomicPulse();});
bot.command("crimebank",criminalBankCommand);
bot.command("blackmarket",blackMarketCommand);
bot.command("missions",cityMissionsCommand);
bot.command("mission",async ctx=>{const t=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\\s+/);if(t[1]==="claim")await claimCityMissionCommand(ctx);else await cityMissionsCommand(ctx);});
bot.command("daily",async ctx=>{await dailyCommand(ctx);await maybeNpcIntervention(ctx,"daily");});
bot.command("work",async ctx=>{const completed=await workCommand(ctx);if(completed){await maybeCareerOffer(ctx);await maybePolicePatrol(ctx);}await maybeNpcIntervention(ctx,"work");});
bot.command("career",careerCommand);
bot.command("jobaccept",acceptJobCommand);
bot.command("city",cityCommand);
bot.command("travel",async ctx=>{await travelCommand(ctx);await maybePolicePatrol(ctx);await maybeNpcIntervention(ctx,"travel");});
bot.command("top",leaderboardCommand);
bot.command("businesses",businessesCommand);
bot.command("business",createBusinessCommand);
bot.command("biz",businessManageCommand);
bot.command("social",socialClassCommand);
bot.command("hireoffer",hireFriendCommand);
bot.command("hireaccept",ctx=>hireOfferResponseCommand(ctx,true));
bot.command("hiredecline",ctx=>hireOfferResponseCommand(ctx,false));
bot.command("stocks",stocksCommand);
bot.command("stock",stockTradeCommand);
bot.command("portfolio",portfolioCommand);
bot.command("crewcrime",crimeTeamCommand);
bot.command("contracthit",criminalContractCommand);
bot.command("crime",crimeCommand);
bot.command("atlas",atlasCommand);
bot.command("duel",duelCommand);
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
bot.command("institutions",async ctx=>{await institutionsCommand(ctx);await npcEconomicPulse();});
bot.command("population",populationCommand);
bot.command("titles",titlesCommand);

bot.command("intel",intelCommand);
bot.command("news",newsCommand);
bot.command("npc",npcCommand);
bot.command("stats",playerStatsCommand);
bot.action(/^npc:quick:([0-9a-f-]{36}):(prove|file|leave)$/,async ctx=>{
 await npcQuickReply(ctx,ctx.match[1]!,ctx.match[2] as "prove"|"file"|"leave");
});
bot.action(/^npc:(talk|recruit|negotiate|intel|favor|partner|threaten):([0-9a-f-]{36})$/,async ctx=>{
 const action=ctx.match[1] as "talk"|"recruit"|"negotiate"|"intel"|"favor"|"partner"|"threaten";
 const encounterId=ctx.match[2]!;
 await npcEncounterAction(ctx,action,encounterId);
});
bot.command("relations",npcRelationsCommand);
bot.command("transfer",sendCommand);
bot.command("send",sendCommand); // alias historique
bot.command("pay",payCommand);
bot.command("contracts",contractsCommand);
bot.command("contract",async ctx=>{const text=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/);if(text[1]==="claim"){await claimContractCommand(ctx);}else{await ctx.reply("Utilisation : /contract claim CODE");}});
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
bot.action("menu:atlas",async ctx=>{await ctx.answerCbQuery();await atlasCommand(ctx);});
bot.action("menu:institutions",async ctx=>{await ctx.answerCbQuery();await institutionsCommand(ctx);await npcEconomicPulse();});
bot.action("menu:bank",async ctx=>{await ctx.answerCbQuery();await bankCommand(ctx);await npcEconomicPulse();});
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
