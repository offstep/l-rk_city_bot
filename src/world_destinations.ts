import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { pool } from "./db.js";
import { uiHeader, UI_RULE } from "./format.js";

const safe=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const stories:Record<string,{story:string;advice:string}>={
 babi:{story:"Les nuits de Babi appartiennent aux négociateurs, aux artistes et aux entrepreneurs. Une bonne réputation peut transformer une rencontre en contrat.",advice:"Pour développer ton réseau, fréquente les lieux d’affaires et les événements culturels."},
 molenbeek:{story:"À Molenbeek, tout le monde connaît quelqu’un. Les réputations se construisent dans la rue, les commerces et les alliances de voisinage.",advice:"Commence par les petits contrats et gagne la confiance des habitants."},
 belgrade:{story:"Belgrade ne dort jamais vraiment. Les nuits sont faites de musique, de paris, de négociations et de rivalités.",advice:"La vie nocturne et les réseaux de contacts sont tes meilleurs leviers."},
 monaco:{story:"À Monaco, les fortunes se rencontrent sous les lustres des casinos. Le prestige, le sang-froid et la maîtrise du jeu font la différence.",advice:"Tu veux exceller dans les casinos ? Monaco est la destination idéale pour développer ta réputation de joueur."},
 paname:{story:"Paname récompense ceux qui savent se faire remarquer. La mode, les médias et les affaires s’entremêlent dans les salons de la capitale.",advice:"Développe ton image, noue des contacts et vise les contrats prestigieux."},
 "the-district":{story:"The District est le territoire des tours vitrées, des rooftops et des transactions à plusieurs zéros. Tout semble légal, jusqu’à ce que les portes se ferment.",advice:"Vise les affaires, la finance et les relations avec les décideurs."},
 marrakech:{story:"Derrière les patios et les palais de Marrakech, les grandes fortunes aiment traiter loin du bruit.",advice:"Mise sur l’hospitalité, le commerce de prestige et les relations privées."},
 bamenda:{story:"Bamenda est un district de caractère. Les alliances locales comptent autant que les ressources et le courage.",advice:"Construis ton réseau local avant de viser les opérations importantes."},
 lyon:{story:"Lyon est un carrefour de gastronomie, d’industrie et de fortunes discrètes. Les meilleures opportunités naissent souvent autour d’une table.",advice:"Développe une activité rentable et des relations dans les milieux d’affaires."},
 cocody:{story:"À Cocody, les villas, les institutions et les cercles privés donnent le ton. L’influence se cultive avec patience.",advice:"Travaille ton statut social et approche les cercles professionnels et mondains."},
 douala:{story:"Douala tourne au rythme du port et du commerce. Les cargaisons, les entreprises et les flux d’argent créent des occasions permanentes.",advice:"Le commerce, la logistique et l’entrepreneuriat sont les voies les plus prometteuses."},
 chelsea:{story:"Chelsea cultive l’élégance : galeries, clubs privés et rendez-vous où chaque détail compte.",advice:"Pour accéder aux cercles huppés, développe ton prestige et ton carnet d’adresses."},
 madrid:{story:"Madrid vit tard. Le sport, les affaires et la nuit créent un terrain idéal pour les ambitieux.",advice:"Profite des événements, du réseau sportif et des opportunités de la vie nocturne."}
};
const curated=Object.keys(stories);
export async function cityCommand(ctx:Context){
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1).join(" ").toLowerCase();
 if(raw.includes("casino")||raw.includes("casinos")||raw.includes("joueur")){
  await ctx.reply("🎰 <b>Conseil de carrière : Monaco</b>\n\nTu veux exceller dans les casinos ? Monaco est le meilleur district pour bâtir une réputation de joueur, découvrir les établissements de jeu et rencontrer les grands habitués.\n\n<i>Le prestige ouvre les portes, mais seule la maîtrise te fera durer.</i>",{parse_mode:"HTML"});return;
 }
 const r=await pool.query<{slug:string;name:string;description:string;security_level:number;crime_level:number;economic_activity:number}>("SELECT slug,name,description,security_level,crime_level,economic_activity FROM districts WHERE slug=ANY($1::text[]) ORDER BY economic_activity DESC", [curated]);
 const hotels=await pool.query<{name:string;district_slug:string;description:string;access_level:number}>("SELECT name,district_slug,description,access_level FROM underworld_hotels ORDER BY access_level DESC,name");
 const destinations=await pool.query<{name:string;location_label:string;category:string;description:string}>("SELECT name,location_label,category,description FROM city_destinations ORDER BY category,name");
 const items=r.rows.map(d=>{const lore=stories[d.slug];return `<b>📍 ${safe(d.name)}</b>\n${safe(d.description)}\n<i>${safe(lore?.story??"")}</i>\n💡 ${safe(lore?.advice??"")}\n🛡️ Sécurité ${d.security_level}/100 · 🌑 Criminalité ${d.crime_level}/100 · 📈 Économie ${d.economic_activity}/100`;});
 items.push("<b>✨ DESTINATIONS DE PRESTIGE</b>\n"+destinations.rows.map(d=>`• <b>${safe(d.name)}</b> — ${safe(d.location_label)} · ${safe(d.category)}\n  ${safe(d.description)}`).join("\n"));
 items.push("<b>🏨 HÔTELS DE LA PÈGRE — établissements fictifs</b>\n"+hotels.rows.map(h=>`• <b>${safe(h.name)}</b> — ${safe(h.district_slug)} (accès niv. ${h.access_level})\n  ${safe(h.description)}`).join("\n"));
 items.push("<i>Astuce : /city casino pour obtenir une recommandation de district selon ton ambition.</i>");
 let message=`${uiHeader("🗺️","LÜRK CITY • Districts & histoires")}<code>${UI_RULE}</code>`;
 for(const item of items){if((message+"\n\n"+item).length>3500){await ctx.reply(message,{parse_mode:"HTML"});message=item;}else message+="\n\n"+item;}
 if(message)await ctx.reply(message,{parse_mode:"HTML"});
}
export async function travelCommand(ctx:Context){
 if(!ctx.from)return;const p=await pool.query<{id:string;cash:string;district_id:string|null;home_world_id:string|null}>("SELECT id,cash::text,district_id,home_world_id FROM players WHERE telegram_id=$1",[ctx.from.id]);const player=p.rows[0];
 if(!player){await ctx.reply("Ton personnage n'existe pas encore. Utilise /start.");return;}
 const slug=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[1]?.toLowerCase();
 if(!slug){await ctx.reply("Usage : /travel cocody\nDistricts : "+curated.join(" · "));return;}
 const d=await pool.query<{id:string;name:string;slug:string}>("SELECT id,name,slug FROM districts WHERE slug=$1 AND slug=ANY($2::text[]) LIMIT 1",[slug,curated]);
 if(!d.rows[0]){await ctx.reply("District introuvable. Consulte /city pour la carte.");return;}
 if(!player.home_world_id){await ctx.reply("Choisis d’abord ton monde avec /start.");return;}\n if(player.home_world_id!==d.rows[0].id){await ctx.reply("🔒 Ton monde est verrouillé. Tu ne peux pas voyager volontairement vers un autre monde.");return;}\n if(player.district_id===d.rows[0].id){await ctx.reply("Tu es déjà dans ce district.");return;}
 if(BigInt(player.cash)<50n){await ctx.reply("Il te faut 50 ₡ pour te déplacer.");return;}
 await pool.query("UPDATE players SET cash=cash-50,district_id=$1 WHERE id=$2",[d.rows[0].id,player.id]);
 await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'travel',$2::jsonb)",[player.id,JSON.stringify({district:d.rows[0].name,cost:50})]);
 await ctx.reply(`🚕 Tu arrives à <b>${safe(d.rows[0].name)}</b>. Frais : 50 ₡.`,{parse_mode:"HTML"});
}


const worldChoices=[
 ["babi","🌆 Babi"],["molenbeek","🏘️ Molenbeek"],["belgrade","🌃 Belgrade"],
 ["monaco","💎 Monaco"],["paname","🗼 Paname"],["the-district","🏙️ The District"],
 ["marrakech","🕌 Marrakech"],["bamenda","🌄 Bamenda"],["lyon","🍽️ Lyon"],
 ["cocody","🌴 Cocody"],["douala","⚓ Douala"],["chelsea","🎩 Chelsea"],["madrid","⚽ Madrid"]
] as const;

export function worldSelectionKeyboard(){
 return Markup.inlineKeyboard(worldChoices.map(([slug,label])=>Markup.button.callback(label,"world:choose:"+slug)),{columns:2});
}

export async function chooseWorldCommand(ctx:Context,slug:string){
 if(!ctx.from)return;
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const chosen=await c.query<{name:string;slug:string}>(`UPDATE players p SET home_world_id=d.id,district_id=d.id
   FROM districts d WHERE p.telegram_id=$1 AND d.slug=$2 AND d.slug=ANY($3::text[])
    AND p.home_world_id IS NULL RETURNING d.name,d.slug`,[ctx.from.id,slug,worldChoices.map(x=>x[0])]);
  if(chosen.rowCount){
   await c.query("INSERT INTO player_actions(player_id,action_type,payload) SELECT id,'world_selection',jsonb_build_object('world',$2) FROM players WHERE telegram_id=$1",[ctx.from.id,slug]);
   await c.query("COMMIT");
   await ctx.answerCbQuery("Monde verrouillé.");
   await ctx.reply(`<b>🌍 Monde choisi : ${safe(chosen.rows[0]!.name)}</b>\nCe choix est définitif. Tu ne peux pas changer volontairement de monde. Bienvenue dans ton territoire.`,{parse_mode:"HTML"});
   return;
  }
  await c.query("ROLLBACK");
  const existing=await pool.query<{name:string}>(`SELECT d.name FROM players p LEFT JOIN districts d ON d.id=p.home_world_id WHERE p.telegram_id=$1`,[ctx.from.id]);
  await ctx.answerCbQuery(existing.rows[0]?.name?"Ton monde est déjà verrouillé.":"Choix invalide.");
  if(existing.rows[0]?.name)await ctx.reply(`Ton monde est déjà verrouillé sur <b>${safe(existing.rows[0].name)}</b>. Aucun changement volontaire n'est possible.`,{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}

export async function worldSelectionGate(ctx:Context):Promise<boolean>{
 if(!ctx.from)return false;
 const text=((ctx.message as {text?:string}|undefined)?.text??"").trim();
 const callbackData=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
 if(text.startsWith("/start")||callbackData.startsWith("world:choose:"))return false;
 const r=await pool.query<{selected:boolean}>(`SELECT home_world_id IS NOT NULL AS selected FROM players WHERE telegram_id=$1`,[ctx.from.id]);
 if(r.rows[0]?.selected)return false;
 if(callbackData)await ctx.answerCbQuery("Choisis d'abord ton monde.");
 await ctx.reply("<b>🌍 Choisis ton monde pour commencer</b>\n\nCe choix détermine ton territoire de départ. Il est définitif : tu ne pourras pas changer volontairement de monde.\n\nSélectionne ton monde :",{parse_mode:"HTML",...worldSelectionKeyboard()});
 return true;
}
