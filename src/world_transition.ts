import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { pool } from "./db.js";
const worlds=[
 {key:"underworld",label:"🌑 Monde criminel",spawn:"underground"},
 {key:"high_society",label:"💎 Haute société",spawn:"monaco"},
 {key:"corporate",label:"🏢 Monde corporate",spawn:"the-district"},
 {key:"citizen",label:"🏘️ Monde lambda",spawn:"babi"}
] as const;
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
export async function worldChangeCommand(ctx:Context){
 if(!ctx.from)return;
 const r=await pool.query<{id:string;world_class:string|null;world_change_target:string|null;world_change_ready_at:Date|null;jailed_until:Date|null}>(
  "SELECT id::text,world_class,world_change_target,world_change_ready_at,jailed_until FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const p=r.rows[0];if(!p){await ctx.reply("Fais /start d'abord.");return;}
 if(p.world_change_target&&p.world_change_ready_at){
  const remaining=new Date(p.world_change_ready_at).getTime()-Date.now();
  if(remaining>0){await ctx.reply("🔒 Ton transfert est en attente. Tu dois purger ta peine avant de changer d'univers.\nTemps restant : "+Math.ceil(remaining/3600000)+" heure(s).");return;}
  await completeWorldChange(ctx,p.id,p.world_change_target,p.world_class??"citizen");return;
 }
 const buttons=worlds.filter(w=>w.key!==p.world_class).map(w=>[Markup.button.callback(w.label,"worldchange:confirm:"+w.key)]);
 await ctx.reply("<b>🌍 CHANGER D'UNIVERS</b>\nCe choix est lourd de conséquences. Tu devras purger une peine de prison, abandonner tes biens et repartir avec des statistiques de base.\n\nSi tu diriges un cartel, la peine est de 7 jours. Pour les autres citoyens, elle est de 24 heures.\n\nChoisis ton nouvel univers :",{parse_mode:"HTML",...Markup.inlineKeyboard([...buttons,[Markup.button.callback("↩️ Annuler","quick:menu")]])});
}
export async function worldChangeCallback(ctx:Context){
 const data=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
 const target=data.split(":")[2];const world=worlds.find(w=>w.key===target);
 if(!ctx.from||!world){await ctx.answerCbQuery("Univers invalide.");return;}
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const p=await c.query<{id:string;world_class:string|null;world_change_target:string|null;world_change_ready_at:Date|null}>("SELECT id::text,world_class,world_change_target,world_change_ready_at FROM players WHERE telegram_id=$1 FOR UPDATE",[ctx.from.id]);
  const player=p.rows[0];if(!player){await c.query("ROLLBACK");await ctx.answerCbQuery("Personnage introuvable.");return;}
  if(player.world_class===world.key){await c.query("ROLLBACK");await ctx.answerCbQuery("Tu es déjà dans cet univers.");return;}
  if(player.world_change_target){await c.query("ROLLBACK");await ctx.answerCbQuery("Un transfert est déjà en cours.");return;}
  const gang=await c.query<{boss:boolean}>(`SELECT EXISTS(SELECT 1 FROM player_npc_gangs m JOIN npc_gangs g ON g.id=m.gang_id WHERE m.player_id=$1 AND g.gang_type='cartel' AND m.member_rank IN ('boss','leader','chef','cartel_boss')) boss`,[player.id]);
  const cartelBoss=!!gang.rows[0]?.boss;const hours=cartelBoss?168:24;
  await c.query("UPDATE players SET world_change_target=$1,world_change_ready_at=NOW()+($2::text||' hours')::interval,world_change_sentence_hours=$2,world_change_cartel_leader=$5,jailed_until=NOW()+($2::text||' hours')::interval,jail_reason=$3,jail_count=jail_count+1,ever_jailed=TRUE WHERE id=$4",
   [world.key,hours,cartelBoss?"Peine de prison après abandon de la direction d'un cartel et changement d'univers.":"Peine de prison pour changement d'univers.",player.id,cartelBoss]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'world_change_started',$2::jsonb)",[player.id,JSON.stringify({from:player.world_class,to:world.key,sentence_hours:hours,cartel_boss:cartelBoss})]);
  await c.query("COMMIT");
  await ctx.answerCbQuery("Peine enregistrée.");
  await ctx.editMessageText("<b>🔒 TRANSFERT D'UNIVERS ENREGISTRÉ</b>\nNouvel univers : "+world.label+"\nPeine : <b>"+(hours/24)+" jour(s)</b>.\n\nÀ la fin de ta peine, utilise /worldchange pour terminer le transfert. Tes biens seront confisqués et tes statistiques remises à zéro.",{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
async function completeWorldChange(ctx:Context,playerId:string,target:string,from:string){
 const world=worlds.find(w=>w.key===target);if(!world){await ctx.reply("Univers de destination invalide. Contacte un administrateur.");return;}
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const locked=await c.query<{id:string;world_change_target:string|null;world_change_ready_at:Date|null;world_change_sentence_hours:number|null;world_change_cartel_leader:boolean;jailed_until:Date|null}>("SELECT id::text,world_change_target,world_change_ready_at,world_change_sentence_hours,world_change_cartel_leader,jailed_until FROM players WHERE id=$1 FOR UPDATE",[playerId]);
  const p=locked.rows[0];if(!p||p.world_change_target!==target||!p.world_change_ready_at||new Date(p.world_change_ready_at).getTime()>Date.now()||p.jailed_until&&new Date(p.jailed_until).getTime()>Date.now()){
   await c.query("ROLLBACK");await ctx.reply("Ta peine n'est pas encore terminée.");return;
  }
  const d=await c.query<{id:string}>("SELECT id::text FROM districts WHERE slug=$1",[world.spawn]);if(!d.rows[0])throw new Error("Destination district missing");
  const assets=await c.query<{properties:number;businesses:number;shares:number;crypto:number;inventory:number}>(`SELECT
   (SELECT COUNT(*)::int FROM city_properties WHERE owner_player_id=$1) properties,
   (SELECT COUNT(*)::int FROM city_businesses WHERE owner_player_id=$1) businesses,
   (SELECT COUNT(*)::int FROM player_business_shares WHERE player_id=$1) shares,
   (SELECT COUNT(*)::int FROM player_crypto_holdings WHERE player_id=$1) crypto,
   (SELECT COALESCE(SUM(quantity),0)::int FROM city_black_market_inventory WHERE player_id=$1) inventory`,[playerId]);
  await c.query("DELETE FROM player_business_shares WHERE player_id=$1",[playerId]);
  await c.query("DELETE FROM player_crypto_holdings WHERE player_id=$1",[playerId]);
  await c.query("DELETE FROM city_black_market_inventory WHERE player_id=$1",[playerId]);
  await c.query("DELETE FROM player_npc_gangs WHERE player_id=$1",[playerId]);
  await c.query("DELETE FROM player_professions WHERE player_id=$1",[playerId]);
  await c.query("DELETE FROM organization_members WHERE player_id=$1",[playerId]);
  await c.query("DELETE FROM player_organizations WHERE founder_player_id=$1",[playerId]);
  await c.query("UPDATE city_properties SET owner_player_id=NULL,is_listed=TRUE,updated_at=NOW() WHERE owner_player_id=$1",[playerId]);
  await c.query("DELETE FROM city_businesses WHERE owner_player_id=$1",[playerId]);
  await c.query("UPDATE city_property_leases SET status='ended' WHERE tenant_player_id=$1 AND status='active'",[playerId]);
  await c.query("SELECT set_config('app.world_transfer','true',true)");
  await c.query(`UPDATE players SET home_world_id=$1,district_id=$1,world_class=$2,
   cash=1000,bank_balance=0,level=1,experience=0,reputation=0,energy=100,
   crimes_committed=0,ever_jailed=FALSE,prison_escape=FALSE,karma=0,stealth=0,
   intelligence=10,strength=10,accuracy=0,luck=0,casino_winnings=0,follower_count=0,
   wanted_level=0,alignment='neutral',alignment_level=0,badge_count=0,social_path=$2,
   jailed_until=NULL,jail_reason=NULL,jail_count=0,last_police_check_at=NULL,
   charisma=10,discipline=10,street_smarts=10,endurance=10,perception=10,
   negotiation=10,leadership=10,dexterity=10,last_daily_at=NULL,last_work_at=NULL,
   world_change_target=NULL,world_change_ready_at=NULL,world_change_sentence_hours=NULL,world_change_cartel_leader=FALSE
   WHERE id=$3`,[d.rows[0].id,target,playerId]);
  await c.query("INSERT INTO player_world_transfers(player_id,from_world,to_world,sentence_hours,cartel_leader,assets_confiscated) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
   [playerId,from,target,p.world_change_sentence_hours??0,p.world_change_cartel_leader,JSON.stringify(assets.rows[0]??{})]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'world_change_completed',$2::jsonb)",[playerId,JSON.stringify({from,to:target,assets:assets.rows[0]})]);
  await c.query("COMMIT");
  await ctx.reply("<b>🌍 NOUVELLE VIE</b>\nTu as rejoint "+world.label+".\n\nTes anciens biens ont été confisqués. Tu repars avec 1 000 ₡, niveau 1 et des statistiques de base.\n\nBienvenue dans ta nouvelle vie.",{parse_mode:"HTML",...Markup.inlineKeyboard([[Markup.button.callback("🏙️ Ouvrir le menu","quick:menu")],[Markup.button.callback("🗺️ Explorer les villes","quick:city")]])});
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
