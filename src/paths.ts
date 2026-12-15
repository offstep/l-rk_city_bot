import type { Context } from "telegraf";
import { pool } from "./db.js";
export async function pathCommand(ctx:Context){
 if(!ctx.from)return;
 const p=await pool.query<{id:string;cash:string;path:string}>("SELECT id,cash::text,social_path path FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const x=p.rows[0];if(!x){await ctx.reply("Utilise /start.");return;}
 const text=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[1]?.toLowerCase();
 if(!text){await ctx.reply("CHOISIS TON UNIVERS\n/path corporate — citoyen, salarié, commerçant\n/path high_society — dirigeant et haute finance\n/path underworld — réseaux clandestins, gangs et cartels\n\nLes organisations que tu fondes peuvent automatiquement faire évoluer ton parcours.");return;}
 if(!["corporate","high_society","underworld"].includes(text)){await ctx.reply("Parcours invalide.");return;}
 if(text==="high_society"){
  const q=await pool.query("SELECT EXISTS(SELECT 1 FROM city_businesses WHERE owner_player_id=$1) OR EXISTS(SELECT 1 FROM player_organizations WHERE founder_player_id=$1 AND organization_type='corporation') eligible",[x.id]);
  if(!q.rows[0]?.eligible){await ctx.reply("La Haute Société est réservée aux propriétaires d'entreprise et fondateurs de corporations.");return;}
 }
 if(text==="underworld"){
  const q=await pool.query("SELECT EXISTS(SELECT 1 FROM organization_members m JOIN player_organizations o ON o.id=m.organization_id WHERE m.player_id=$1 AND o.organization_type IN ('gang','cartel','mafia')) OR EXISTS(SELECT 1 FROM player_npc_gangs WHERE player_id=$1) eligible",[x.id]);
  if(!q.rows[0]?.eligible){await ctx.reply("L'Underworld est réservé aux membres d'un gang, d'une mafia ou d'un cartel.");return;}
 }
 await pool.query("UPDATE players SET social_path=$1 WHERE id=$2",[text,x.id]);
 await ctx.reply("Ton parcours est maintenant : "+(text==="corporate"?"Corporate":text==="high_society"?"Haute Société":"Underworld")+". Les commandes et opportunités de ton univers sont séparées.");
}
