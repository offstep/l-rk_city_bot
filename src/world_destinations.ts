import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { pool } from "./db.js";
import { uiHeader } from "./format.js";
const safe=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const worlds = [
 {key:"underworld",label:"🌑 Monde criminel",defaultDistrict:"underground",description:"Gangs, cartels, réseaux clandestins et marchés parallèles."},
 {key:"high_society",label:"💎 Haute société",defaultDistrict:"monaco",description:"Prestige, grandes fortunes, clubs privés et influence."},
 {key:"corporate",label:"🏢 Monde corporate",defaultDistrict:"the-district",description:"Entreprises, finance, carrières et pouvoir économique."},
 {key:"citizen",label:"🏘️ Monde lambda",defaultDistrict:"babi",description:"Vie quotidienne, petits métiers, commerces et ascension sociale."}
] as const;
const cityStories:Record<string,string>={babi:"Vie locale, commerce et réseaux de quartier.",molenbeek:"Voisinage, petits contrats et alliances locales.",belgrade:"Vie nocturne, négociations et rivalités.",monaco:"Fortunes, casinos fictifs et prestige.",paname:"Mode, médias et affaires.", "the-district":"Tours de bureaux, finance et grandes entreprises.",marrakech:"Hospitalité, commerce de prestige et relations privées.",bamenda:"Ressources locales et alliances.",lyon:"Gastronomie, industrie et affaires.",cocody:"Villas, institutions et cercles privés.",douala:"Port, logistique et commerce.",chelsea:"Galeries, clubs privés et élégance.",madrid:"Sport, affaires et vie nocturne.",central:"Administration et finance.",harbor:"Port et logistique.",oldtown:"Histoire et commerces de proximité.",industrial:"Usines et production.",underground:"Territoire clandestin et réseaux souterrains."};
export function worldSelectionKeyboard(){return Markup.inlineKeyboard([[Markup.button.callback("🌑 Monde criminel","world:choose:underworld")],[Markup.button.callback("💎 Haute société","world:choose:high_society")],[Markup.button.callback("🏢 Corporate","world:choose:corporate")],[Markup.button.callback("🏘️ Citoyens lambda","world:choose:citizen")]]);}
export async function chooseWorldCommand(ctx:Context,key:string){
 if(!ctx.from)return;const world=worlds.find(w=>w.key===key);if(!world){await ctx.answerCbQuery("Univers invalide.");return;}
 const c=await pool.connect();try{await c.query("BEGIN");
 const r=await c.query<{name:string;slug:string}>("UPDATE players p SET home_world_id=d.id,district_id=d.id,world_class=$3 FROM districts d WHERE p.telegram_id=$1 AND d.slug=$2 AND p.home_world_id IS NULL AND d.world_class=$3 RETURNING d.name,d.slug",[ctx.from.id,world.defaultDistrict,world.key]);
 if(!r.rows[0]){await c.query("ROLLBACK");const e=await pool.query<{world_class:string|null}>("SELECT world_class FROM players WHERE telegram_id=$1",[ctx.from.id]);await ctx.answerCbQuery(e.rows[0]?.world_class?"Ton univers est déjà verrouillé.":"Choix impossible.");return;}
 await c.query("INSERT INTO player_actions(player_id,action_type,payload) SELECT id,'world_selection',jsonb_build_object('world',$2) FROM players WHERE telegram_id=$1",[ctx.from.id,world.key]);await c.query("COMMIT");await ctx.answerCbQuery("Univers verrouillé.");
 await ctx.reply("<b>"+world.label+"</b>\nTu commences à "+safe(r.rows[0].name)+".\n\n"+world.description+"\n\nTon univers est définitif. Tu peux explorer les autres villes de cet univers, mais pas changer de monde.",{parse_mode:"HTML",...Markup.inlineKeyboard([[Markup.button.callback("🏙️ Ouvrir le menu","quick:menu")]])});
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
export async function worldSelectionGate(ctx:Context):Promise<boolean>{
 if(!ctx.from)return false;const text=((ctx.message as {text?:string}|undefined)?.text??"").trim();const cb=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
 if(text.startsWith("/start")||cb.startsWith("world:choose:"))return false;
 const r=await pool.query<{selected:boolean}>("SELECT world_class IS NOT NULL AS selected FROM players WHERE telegram_id=$1",[ctx.from.id]);if(r.rows[0]?.selected)return false;
 if(cb)await ctx.answerCbQuery("Choisis d'abord ton univers.");
 await ctx.reply("<b>🌍 Choisis ton univers</b>\nCe choix est définitif. Les villes sont des districts à l'intérieur de ton univers.",{parse_mode:"HTML",...worldSelectionKeyboard()});return true;
}
export async function cityCommand(ctx:Context){
 if(!ctx.from)return;const p=await pool.query<{world_class:string|null;district_id:string|null;current_slug:string|null}>("SELECT p.world_class,p.district_id,d.slug current_slug FROM players p LEFT JOIN districts d ON d.id=p.district_id WHERE p.telegram_id=$1",[ctx.from.id]);if(!p.rows[0]?.world_class){await ctx.reply("Choisis d'abord ton univers avec /start.");return;}
 const r=await pool.query<{slug:string;name:string;description:string;security_level:number;crime_level:number;economic_activity:number}>("SELECT slug,name,description,security_level,crime_level,economic_activity FROM districts WHERE world_class=$1 ORDER BY economic_activity DESC",[p.rows[0].world_class]);
 const items=r.rows.map(d=>"• <b>"+safe(d.name)+"</b>"+(d.slug===p.rows[0]?.current_slug?" · <i>Tu es ici</i>":"")+"\n"+safe(cityStories[d.slug]??d.description)+"\nÉconomie "+d.economic_activity+"/100 · Sécurité "+d.security_level+"/100 · Criminalité "+d.crime_level+"/100").join("\n\n");
 await ctx.reply(uiHeader("🗺️","Ton univers • villes")+"\n"+items+"\n\n/travel ville — te déplacer (50 ₡)",{parse_mode:"HTML",...Markup.inlineKeyboard(r.rows.filter(d=>d.slug!==p.rows[0]?.current_slug).slice(0,8).map(d=>[Markup.button.callback("🚕 "+d.name,"city:travel:"+d.slug)]).concat([[Markup.button.callback("🏙️ Menu rapide","quick:menu")]]))});
}
export async function travelToDistrict(ctx:Context,slug:string){
 if(!ctx.from)return;
 const q=await pool.query<{id:string;cash:string;district_id:string|null;world_class:string|null}>("SELECT id,cash::text,district_id,world_class FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const p=q.rows[0];if(!p){await ctx.reply("Fais /start d'abord.");return;}
 const d=await pool.query<{id:string;name:string}>("SELECT id,name FROM districts WHERE slug=$1 AND world_class=$2",[slug,p.world_class]);
 if(!d.rows[0]){await ctx.reply("Cette ville n'appartient pas à ton univers.");return;}
 if(p.district_id===d.rows[0].id){await ctx.reply("Tu es déjà dans cette ville.");return;}
 if(BigInt(p.cash)<50n){await ctx.reply("Il te faut 50 ₡.");return;}
 await pool.query("UPDATE players SET cash=cash-50,district_id=$1 WHERE id=$2",[d.rows[0].id,p.id]);
 await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'travel',$2::jsonb)",[p.id,JSON.stringify({district:d.rows[0].name,cost:50})]);
 await ctx.reply("🚕 Tu arrives à <b>"+safe(d.rows[0].name)+"</b>. Frais : 50 ₡.",{parse_mode:"HTML",...Markup.inlineKeyboard([[Markup.button.callback("🗺️ Voir les villes","quick:city")],[Markup.button.callback("🏙️ Menu","quick:menu")]])});
}
export async function travelCommand(ctx:Context){
 const slug=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\\s+/)[1]?.toLowerCase();
 if(!slug){await ctx.reply("Exemple : /travel cocody. Utilise /city pour voir tes villes.");return;}
 await travelToDistrict(ctx,slug);
}
