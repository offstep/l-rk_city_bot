import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { pool } from "./db.js";
import { uiHeader } from "./format.js";
const safe=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const stories:Record<string,string>={
 babi:"Vie locale, commerces, services et réseaux de quartier.",
 molenbeek:"Voisinage, petits contrats et alliances locales.",
 belgrade:"Vie nocturne, négociations et rivalités.",
 monaco:"Fortunes, prestige, clubs privés et grandes propriétés.",
 paname:"Mode, médias, culture et affaires.",
 "the-district":"Tours de bureaux, finance et sièges sociaux.",
 marrakech:"Hospitalité, tourisme, commerce et relations privées.",
 bamenda:"Ressources locales, agriculture et alliances.",
 lyon:"Gastronomie, industrie, innovation et commerce.",
 cocody:"Villas, institutions, services et cercles privés.",
 douala:"Port, logistique, transport et commerce.",
 chelsea:"Galeries, clubs privés, sport et élégance.",
 madrid:"Sport, tourisme, affaires et vie nocturne.",
 central:"Administration, banques et services publics.",
 harbor:"Port, logistique et échanges commerciaux.",
 oldtown:"Patrimoine, marchés et commerces de proximité.",
 industrial:"Usines, entrepôts et production.",
 underground:"Réseaux clandestins et économie souterraine."
};
const level=(n:number)=>n>=75?"Élevé":n>=45?"Modéré":"Faible";
const bar=(n:number)=>"▰".repeat(Math.round(n/10))+"▱".repeat(10-Math.round(n/10));
async function cityDetails(ctx:Context,slug:string){
 const r=await pool.query<{id:string;slug:string;name:string;description:string;security_level:number;crime_level:number;economic_activity:number;development_level:number;city_growth_rate:string;world_class:string;mayor:string|null;population:string|null}>(
 `SELECT d.id::text,d.slug,d.name,d.description,d.security_level,d.crime_level,d.economic_activity,d.development_level,d.city_growth_rate::text,d.world_class,
  (SELECT p.display_name FROM city_government_offices o JOIN players p ON p.id=o.player_id WHERE o.office_type='mayor' AND o.district_id=d.id AND o.active AND o.term_ends_at>NOW() LIMIT 1) mayor,
  (SELECT resident_count::text FROM city_population_pools cp WHERE cp.district_id=d.id) population
 FROM districts d WHERE d.slug=$1`,[slug]);
 const d=r.rows[0];if(!d){await ctx.reply("Ville introuvable.");return;}
 const klass:Record<string,string>={underworld:"🌑 Criminel",high_society:"💎 Haute société",corporate:"🏢 Corporate",citizen:"🏘️ Lambda"};
 await ctx.reply(uiHeader("🏙️",d.name)+
  "\n"+safe(stories[d.slug]??d.description)+
  "\n\nUnivers d'origine : "+(klass[d.world_class]??"Inconnu")+
  "\nPopulation : "+(d.population?Number(d.population).toLocaleString("fr-FR"):"Non renseignée")+
  "\n\n🛡️ Sécurité : "+d.security_level+"/100 · "+level(d.security_level)+"\n"+bar(d.security_level)+
  "\n🚨 Criminalité : "+d.crime_level+"/100 · "+level(d.crime_level)+"\n"+bar(d.crime_level)+
  "\n💹 Économie : "+d.economic_activity+"/100 · "+level(d.economic_activity)+"\n"+bar(d.economic_activity)+
  "\n🏗️ Développement : "+d.development_level+"/100\n"+bar(d.development_level)+
  "\n📈 Croissance horaire : "+Number(d.city_growth_rate).toFixed(2)+"%"+
  "\n👑 Maire : "+(d.mayor?safe(d.mayor):"Élection à organiser"),
  {parse_mode:"HTML",...Markup.inlineKeyboard([
   [Markup.button.callback("🚕 Voyager ici","city:travel:"+d.slug)],
   [Markup.button.callback("🗺️ Toutes les villes","quick:city"),Markup.button.callback("🏙️ Menu","quick:menu")]
  ])});
}
export async function cityCommand(ctx:Context){
 const text=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/);
 const slug=text[1]?.toLowerCase();
 if(slug){await cityDetails(ctx,slug);return;}
 const r=await pool.query<{slug:string;name:string;world_class:string;security_level:number;crime_level:number;economic_activity:number;development_level:number}>(
  "SELECT slug,name,world_class,security_level,crime_level,economic_activity,development_level FROM districts ORDER BY name");
 const group:Record<string,string>={underworld:"🌑 Monde criminel",high_society:"💎 Haute société",corporate:"🏢 Monde corporate",citizen:"🏘️ Monde lambda"};
 
 const intro="<b>🗺️ TOUTES LES VILLES DE LÜRK CITY</b>\nTu peux visiter librement toutes les villes, quel que soit ton univers. Sélectionne une ville pour voir ses indicateurs et voyager.";
 const grouped=r.rows.reduce((acc,d)=>{(acc[d.world_class]??=[]).push(d);return acc;},{} as Record<string,typeof r.rows>);
 const sections=Object.entries(grouped).map(([k,items])=>"<b>"+group[k]+"</b>\n"+items.map(d=>"• "+safe(d.name)+" — 🛡️ "+d.security_level+" · 🚨 "+d.crime_level+" · 💹 "+d.economic_activity+" · 🏗️ "+d.development_level).join("\n")).join("\n\n");
 const buttons=r.rows.map(d=>[Markup.button.callback("🏙️ "+d.name,"city:inspect:"+d.slug)]);
 await ctx.reply(intro+"\n\n"+sections,{parse_mode:"HTML",...Markup.inlineKeyboard(buttons.concat([[Markup.button.callback("🏙️ Menu rapide","quick:menu")]]))});
}
export async function travelToDistrict(ctx:Context,slug:string){
 if(!ctx.from)return;
 const q=await pool.query<{id:string;cash:string;district_id:string|null}>("SELECT id,cash::text,district_id FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const p=q.rows[0];if(!p){await ctx.reply("Fais /start d'abord.");return;}
 const d=await pool.query<{id:string;name:string;security_level:number;crime_level:number}>("SELECT id,name,security_level,crime_level FROM districts WHERE slug=$1",[slug]);
 if(!d.rows[0]){await ctx.reply("Cette ville n'existe pas.");return;}
 if(p.district_id===d.rows[0].id){await ctx.reply("Tu es déjà dans cette ville.");return;}
 const cost=50;if(BigInt(p.cash)<BigInt(cost)){await ctx.reply("Il te faut 50 ₡ pour voyager.");return;}
 await pool.query("UPDATE players SET cash=cash-$1,district_id=$2 WHERE id=$3",[cost,d.rows[0].id,p.id]);
 await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'travel',$2::jsonb)",[p.id,JSON.stringify({district:d.rows[0].name,cost})]);
 await ctx.reply("🚕 Tu arrives à <b>"+safe(d.rows[0].name)+"</b>.\n🛡️ Sécurité : "+d.rows[0].security_level+"/100 · 🚨 Criminalité : "+d.rows[0].crime_level+"/100\nFrais : 50 ₡.",{parse_mode:"HTML",...Markup.inlineKeyboard([[Markup.button.callback("🗺️ Voir les villes","quick:city")],[Markup.button.callback("🏙️ Menu","quick:menu")]])});
}
export async function travelCommand(ctx:Context){
 const slug=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[1]?.toLowerCase();
 if(!slug){await ctx.reply("Exemple : /travel cocody. Utilise /city pour choisir parmi toutes les villes.");return;}
 await travelToDistrict(ctx,slug);
}
export async function cityCallback(ctx:Context){
 const data=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
 if(data.startsWith("city:inspect:")){await ctx.answerCbQuery();await cityDetails(ctx,data.slice("city:inspect:".length));}
 else if(data.startsWith("city:travel:")){await ctx.answerCbQuery();await travelToDistrict(ctx,data.slice("city:travel:".length));}
}


const worlds=[
 {key:"underworld",label:"🌑 Monde criminel",defaultDistrict:"underground",description:"Gangs, cartels, réseaux clandestins et marchés parallèles."},
 {key:"high_society",label:"💎 Haute société",defaultDistrict:"monaco",description:"Prestige, grandes fortunes, clubs privés et influence."},
 {key:"corporate",label:"🏢 Monde corporate",defaultDistrict:"the-district",description:"Entreprises, finance, carrières et pouvoir économique."},
 {key:"citizen",label:"🏘️ Monde lambda",defaultDistrict:"babi",description:"Vie quotidienne, petits métiers, commerces et ascension sociale."}
] as const;
export function worldSelectionKeyboard(){
 return Markup.inlineKeyboard([
  [Markup.button.callback("🌑 Monde criminel","world:choose:underworld")],
  [Markup.button.callback("💎 Haute société","world:choose:high_society")],
  [Markup.button.callback("🏢 Corporate","world:choose:corporate")],
  [Markup.button.callback("🏘️ Citoyens lambda","world:choose:citizen")]
 ]);
}
export async function chooseWorldCommand(ctx:Context,key:string){
 if(!ctx.from)return;
 const world=worlds.find(w=>w.key===key);
 if(!world){await ctx.answerCbQuery("Univers invalide.");return;}
 // Acknowledge immediately so Telegram stops showing the button spinner.
 await ctx.answerCbQuery("Enregistrement de ton univers…");
 let selected:{name:string;slug:string}|null=null;
 let saveError:unknown=null;
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  const r=await client.query<{name:string;slug:string}>(
   `UPDATE players p
    SET home_world_id=d.id,district_id=d.id,world_class=$3,social_path=$3
    FROM districts d
    WHERE p.telegram_id=$1 AND d.slug=$2
      AND p.home_world_id IS NULL AND p.world_class IS NULL
      AND d.world_class=$3
    RETURNING d.name,d.slug`,
   [ctx.from.id,world.defaultDistrict,world.key]);
  if(!r.rows[0]){
   await client.query("ROLLBACK");
   const existing=await pool.query<{world_class:string|null;district_name:string|null}>(
    `SELECT p.world_class,d.name AS district_name
     FROM players p LEFT JOIN districts d ON d.id=p.home_world_id
     WHERE p.telegram_id=$1`,[ctx.from.id]);
   const row=existing.rows[0];
   const message=row?.world_class
    ? "🔒 Ton univers est déjà enregistré. Ce choix ne peut pas être modifié ici."
    : "⚠️ Ton personnage n'a pas encore pu être associé à ce territoire. Lance /start, puis réessaie.";
   await ctx.reply(message);
   return;
  }
  selected=r.rows[0];
  await client.query(
   "INSERT INTO player_actions(player_id,action_type,payload) SELECT id,'world_selection',jsonb_build_object('world',$2) FROM players WHERE telegram_id=$1",
   [ctx.from.id,world.key]);
  await client.query("COMMIT");
 }catch(error){
  await client.query("ROLLBACK").catch(()=>undefined);
  saveError=error;
  const detail=error&&typeof error==="object"
   ? {message:"message" in error?String(error.message):"unknown",code:"code" in error?String(error.code):undefined,detail:"detail" in error?String(error.detail):undefined,constraint:"constraint" in error?String(error.constraint):undefined}
   : {message:String(error)};
  console.error("[world-selection] Database save failed:",detail);
 }finally{
  client.release();
 }
 if(!selected){
  await ctx.reply("⚠️ L'enregistrement de ton univers a échoué. Réessaie avec les boutons ci-dessous.",{...worldSelectionKeyboard()});
  return;
 }
 const confirmation=
  "<b>"+safe(world.label)+"</b>\nTu commences ton aventure à <b>"+safe(selected.name)+"</b>.\n\n"+
  safe(world.description)+"\n\nTon univers d'origine est permanent. Tu peux néanmoins explorer librement les 18 villes de LÜRK CITY. "+
  "Un transfert vers un autre univers n'est possible que par le système spécial de changement d'univers, avec une peine de prison et une remise à zéro.";
 const keyboard=Markup.inlineKeyboard([
  [Markup.button.callback("🗺️ Explorer les villes","quick:city")],
  [Markup.button.callback("🏙️ Ouvrir le menu","quick:menu")]
 ]);
 try{
  // The database is already committed. Edit the selection message instead of
  // treating a Telegram display failure as a failed database save.
  await ctx.editMessageText(confirmation,{parse_mode:"HTML",...keyboard});
 }catch(displayError){
  console.error("[world-selection] Saved successfully, but confirmation edit failed:",
   displayError instanceof Error?displayError.message:String(displayError));
  await ctx.reply("✅ Ton univers est bien enregistré : "+world.label+" — "+selected.name+".",{...keyboard});
 }
}
export async function worldSelectionGate(ctx:Context):Promise<boolean>{
 if(!ctx.from)return false;
 const text=((ctx.message as {text?:string}|undefined)?.text??"").trim();
 const cb=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
 if(text.startsWith("/start")||cb.startsWith("world:choose:"))return false;
 const r=await pool.query<{selected:boolean}>("SELECT world_class IS NOT NULL AS selected FROM players WHERE telegram_id=$1",[ctx.from.id]);
 if(r.rows[0]?.selected)return false;
 if(cb)await ctx.answerCbQuery("Choisis d'abord ton univers.");
 await ctx.reply("<b>🌍 Choisis ton univers</b>\nCe choix définit ton point de départ et ton identité sociale.",{parse_mode:"HTML",...worldSelectionKeyboard()});
 return true;
}
