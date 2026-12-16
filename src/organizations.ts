import type { Context } from "telegraf";
import { pool } from "./db.js";
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(n:string|number)=>Number(n).toLocaleString("fr-FR")+" ₡";
async function getPlayer(ctx:Context){
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;cash:string;district_id:string|null;display_name:string;level:number;reputation:number}>("SELECT id,cash::text,district_id,display_name,level,reputation FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}
export async function organizationCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").trim();
 const [sub,...rest]=raw.split(/\s+/);
 if(sub?.toLowerCase()!=="create"){await ctx.reply("Créer une organisation :\n/org create gang | Nom | Description\n/org create cartel | Nom | Description\n/org create mafia | Nom | Description\n/org create corporation | Nom | Description\n/org create association | Nom | Description\nCoût : 500 000 ₡.");return;}
 const parts=rest.join(" ").split("|").map(x=>x.trim()),type=parts[0]?.toLowerCase(),name=parts[1],description=parts[2];
 if(p.level<15||p.reputation<100){await ctx.reply("La fondation d’une organisation est réservée aux citoyens confirmés : niveau 15 et 100 points de réputation minimum. Commence par gagner ta place dans la ville.");return;}
 if(!["gang","cartel","mafia","corporation","association"].includes(type??"")||!name||!description||name.length>80||description.length>400){await ctx.reply("Format : /org create gang | Nom | Description");return;}
 const c=await pool.connect();try{
  await c.query("BEGIN");
  const lock=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  if(!lock.rows[0]||BigInt(lock.rows[0].cash)<500000n){await c.query("ROLLBACK");await ctx.reply("Il faut 500 000 ₡ en espèces.");return;}
  const created=await c.query<{id:string}>("INSERT INTO player_organizations(name,organization_type,description,founder_player_id,district_id) VALUES($1,$2,$3,$4,$5) RETURNING id",[name,type,description,p.id,p.district_id]);
  const id=created.rows[0]?.id;if(!id)throw new Error("missing organization id");
  await c.query("INSERT INTO organization_members(organization_id,player_id,role) VALUES($1,$2,'founder')",[id,p.id]);
  await c.query("UPDATE players SET cash=cash-500000,social_path=CASE WHEN $2 = ANY($3::text[]) THEN $4 WHEN $2=$5 THEN $6 ELSE social_path END WHERE id=$1",[p.id,type,["gang","cartel","mafia"],"underworld","corporation","high_society"]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'organization_created',$2)",[p.id,JSON.stringify({organization_id:id,type,name})]);
  await c.query("COMMIT");await ctx.reply("🏛️ <b>ORGANISATION FONDÉE</b>\n"+esc(name)+" (#"+id+")\nType : "+esc(type??"")+"\nFondateur : "+esc(p.display_name)+"\nTrésorerie : 0 ₡",{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[org] create failed",e);await ctx.reply("Création impossible : nom déjà utilisé ou erreur de base de données.");}finally{c.release();}
}
export async function organizationsCommand(ctx:Context){
 const r=await pool.query<{id:string;name:string;organization_type:string;description:string;treasury:string;reputation:number;founder:string;members:string}>("SELECT o.id,o.name,o.organization_type,o.description,o.treasury::text,o.reputation,p.display_name founder,COUNT(m.player_id)::text members FROM player_organizations o JOIN players p ON p.id=o.founder_player_id LEFT JOIN organization_members m ON m.organization_id=o.id GROUP BY o.id,p.display_name ORDER BY o.reputation DESC,o.created_at");
 const lines=r.rows.map(o=>"<b>#"+o.id+" · "+esc(o.name)+"</b>\n"+esc(o.organization_type)+" · Fondateur : "+esc(o.founder)+"\nMembres : "+o.members+" · Réputation : "+o.reputation+"/100 · Trésorerie : "+money(o.treasury)+"\n"+esc(o.description));
 await ctx.reply("<b>🏴 ORGANISATIONS DE LÜRK CITY</b>\n<code>────────────────────</code>\n\n"+(lines.join("\n\n")||"Aucune organisation fondée.\n/org create gang | Nom | Description"),{parse_mode:"HTML"});
}
export async function foundInstitutionCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").replace(/^\/found\s+/i,"");
 const parts=raw.split("|").map(x=>x.trim()),type=parts[0]?.toLowerCase(),name=parts[1],description=parts[2];
 if(!["bank","exchange","media","security","hospital","university"].includes(type??"")||!name||!description||name.length>80||description.length>400){await ctx.reply("Fonder une institution :\n/found bank | Nom | Description\nTypes : bank, exchange, media, security, hospital, university\nCapital : 25 000 ₡.");return;}
 const c=await pool.connect();try{
  await c.query("BEGIN");const lock=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  if(!lock.rows[0]||BigInt(lock.rows[0].cash)<25000n){await c.query("ROLLBACK");await ctx.reply("Il faut 25 000 ₡ en espèces.");return;}
  const r=await c.query<{id:string}>("INSERT INTO city_institutions(name,institution_type,description,owner_player_id,district_id,capital) VALUES($1,$2,$3,$4,$5,25000) RETURNING id",[name,type,description,p.id,p.district_id]);
  await c.query(`INSERT INTO atlas_security_posts(site_kind,site_id,location_label,district_slug,guard_npc_id,security_rating,shift_name)
   SELECT 'institution',$1,$2,d.slug,g.npc_id,g.rating,'24/7'
   FROM (VALUES ('atlas-chief-guard',92),('atlas-guard-01',88),('atlas-guard-02',84),('atlas-guard-03',86)) g(npc_id,rating)
   LEFT JOIN city_institutions i ON i.id=$1 LEFT JOIN districts d ON d.id=i.district_id
   ON CONFLICT(site_kind,site_id,guard_npc_id) DO UPDATE SET status='active'`,
   [r.rows[0]?.id,name]);
  await c.query("UPDATE players SET cash=cash-25000 WHERE id=$1",[p.id]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'institution_created',$2)",[p.id,JSON.stringify({institution_id:r.rows[0]?.id,type,name})]);
  await c.query("COMMIT");await ctx.reply("🏦 <b>INSTITUTION FONDÉE</b>\n"+esc(name)+" (#"+r.rows[0]?.id+")\nCatégorie : "+esc(type??"")+"\nCapital initial : 25 000 ₡\nPropriétaire : "+esc(p.display_name),{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[institution] create failed",e);await ctx.reply("Création impossible : nom déjà utilisé ou erreur de base de données.");}finally{c.release();}
}
export async function institutionsCommand(ctx:Context){
 const r=await pool.query<{id:string;name:string;institution_type:string;description:string;capital:string;reputation:number;owner:string;district:string|null}>("SELECT i.id,i.name,i.institution_type,i.description,i.capital::text,i.reputation,p.display_name owner,d.name district FROM city_institutions i JOIN players p ON p.id=i.owner_player_id LEFT JOIN districts d ON d.id=i.district_id WHERE i.status='active' ORDER BY i.reputation DESC,i.created_at");
 const lines=r.rows.map(i=>"<b>#"+i.id+" · "+esc(i.name)+"</b>\n"+esc(i.institution_type)+" · Propriétaire : "+esc(i.owner)+"\nCapital : "+money(i.capital)+" · Réputation : "+i.reputation+"/100 · "+esc(i.district??"Ville")+"\n"+esc(i.description));
 await ctx.reply("<b>🏛️ INSTITUTIONS PRIVÉES</b>\n<code>────────────────────</code>\n\n"+(lines.join("\n\n")||"Aucune institution fondée par les joueurs.\n/found pour en créer une."),{parse_mode:"HTML"});
}
