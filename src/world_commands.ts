import type { Context } from "telegraf";
import type { Telegraf } from "telegraf";
import { pool } from "./db.js";
import { gangsCommand, streetCommand } from "./gangs.js";
import { blackMarketCommand } from "./banking.js";
import { crimeCommand } from "./crime_systems.js";
import { sceneCommand } from "./narrative.js";
import { propertiesCommand, economyCommand } from "./world_economy.js";
import { leaderboardCommand, businessesCommand, workCommand } from "./commands.js";
import { institutionsCommand } from "./organizations.js";
import { careerCommand } from "./career.js";
import { businessManageCommand } from "./business_simulation.js";
import { cityCommand } from "./world_destinations.js";
import { cityMissionsCommand } from "./banking.js";
import { electionsCommand } from "./politics.js";

type World = "underworld" | "high_society" | "corporate" | "citizen";
type Entry = { world: World; description: string; handler: (ctx: Context) => Promise<unknown> };

const entries: Record<string, Entry> = {
 crew: {world:"underworld",description:"Réseaux, gangs et recrutement",handler:gangsCommand},
 streetjob: {world:"underworld",description:"Mission de rue clandestine",handler:streetCommand},
 blackdeal: {world:"underworld",description:"Marché parallèle",handler:blackMarketCommand},
 operation: {world:"underworld",description:"Opérations criminelles fictives",handler:crimeCommand},
 gala: {world:"high_society",description:"Réceptions et vie mondaine",handler:sceneCommand},
 estate: {world:"high_society",description:"Patrimoine immobilier",handler:propertiesCommand},
 influence: {world:"high_society",description:"Classement et influence",handler:leaderboardCommand},
 benefactors: {world:"high_society",description:"Institutions et mécénat",handler:institutionsCommand},
 company: {world:"corporate",description:"Entreprises et opportunités",handler:businessesCommand},
 finance: {world:"corporate",description:"Économie et indicateurs",handler:economyCommand},
 recruit: {world:"corporate",description:"Carrière et recrutements",handler:careerCommand},
 boardroom: {world:"corporate",description:"Gestion de ton entreprise",handler:businessManageCommand},
 neighborhood: {world:"citizen",description:"Vie du quartier",handler:cityCommand},
 publicwork: {world:"citizen",description:"Travail et services publics",handler:workCommand},
 localmissions: {world:"citizen",description:"Missions de proximité",handler:cityMissionsCommand},
 vote: {world:"citizen",description:"Élections et vie citoyenne",handler:electionsCommand}
};

const labels: Record<World,string> = {
 underworld:"Monde criminel",high_society:"Haute société",corporate:"Monde corporate",citizen:"Monde des citoyens"
};

export function getWorldCommandList(world: string | null) {
 const common = [
  {command:"start",description:"Créer ou retrouver ton citoyen"},
  {command:"menu",description:"Ouvrir tes raccourcis"},
  {command:"profile",description:"Consulter ton profil"},
  {command:"work",description:"Travail rémunéré"},
  {command:"profession",description:"Missions de ton métier"},
  {command:"daily",description:"Bonus quotidien"},
  {command:"city",description:"Explorer toutes les villes"},
  {command:"travel",description:"Voyager entre les villes"},
  {command:"worldchange",description:"Changer d'univers après ta peine"},
  {command:"help",description:"Aide et commandes"}
 ];
 return [...common,...Object.entries(entries).filter(([,entry])=>entry.world===world).map(([command,entry])=>({command,description:entry.description}))];
}

export function registerWorldCommands(bot: Telegraf) {
 for (const [command,entry] of Object.entries(entries)) bot.command(command,entry.handler);
}

export async function worldCommandGate(ctx: Context): Promise<boolean> {
 if (!ctx.from || !("text" in (ctx.message ?? {})) || typeof (ctx.message as {text?:string}).text !== "string") return false;
 const raw=(ctx.message as {text:string}).text.trim();
 const match=raw.match(/^\/([a-z0-9_]+)(?:@[^\s]+)?/i);
 if(!match)return false;
 const entry=entries[match[1]!.toLowerCase()];
 if(!entry)return false;
 const result=await pool.query<{world_class:World|null}>("SELECT world_class FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const current=result.rows[0]?.world_class;
 if(current===entry.world)return false;
 await ctx.reply("🔒 Cette commande est réservée à l'univers <b>"+labels[entry.world]+"</b>.\nTon univers actuel : <b>"+(current?labels[current]:"non défini")+"</b>.\nTu peux voyager dans toutes les villes, mais ces activités restent propres à ton univers.",{parse_mode:"HTML"});
 return true;
}
