import type { Context } from "telegraf";
import { pool } from "./db.js";

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(n:string|number|bigint)=>new Intl.NumberFormat("fr-FR").format(Number(n))+" ₡";
const text=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim();
async function player(ctx:Context){if(!ctx.from)return null;const r=await pool.query<{id:string;cash:string}>("SELECT id,cash::text FROM players WHERE telegram_id=$1",[ctx.from.id]);return r.rows[0]??null;}

export async function atlasCommand(ctx:Context){
 const p=await player(ctx);const parts=text(ctx).split(/\s+/);const sub=(parts[1]??"").toLowerCase();
 if(sub==="protect"&&parts[2]==="me"){
  if(!p){await ctx.reply("Utilise /start.");return;}
  const c=await pool.connect();try{
   await c.query("BEGIN");
   const locked=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
   if(!locked.rows[0]||BigInt(locked.rows[0].cash)<30000n){await c.query("ROLLBACK");await ctx.reply("La mise en place d'une protection rapprochée ATLAS coûte 30 000 ₡.");return;}
   const existing=await c.query<{id:string;status:string}>("SELECT id,status FROM atlas_personal_protection_contracts WHERE player_id=$1 FOR UPDATE",[p.id]);
   if(existing.rows[0]?.status==="active"){await c.query("ROLLBACK");await ctx.reply("Tu bénéficies déjà d'une protection rapprochée ATLAS active.");return;}
   await c.query("UPDATE players SET cash=cash-30000 WHERE id=$1",[p.id]);
   await c.query("INSERT INTO atlas_personal_protection_contracts(player_id,monthly_fee,guards_count,status,last_billed_at) VALUES($1,15000,2,'active',NOW()) ON CONFLICT(player_id) DO UPDATE SET monthly_fee=15000,guards_count=2,status='active',last_billed_at=NOW()",[p.id]);
   await c.query("UPDATE city_businesses SET treasury=treasury+30000 WHERE name='ATLAS Protection'");
   await c.query("COMMIT");
   await ctx.reply("🛡️ <b>PROTECTION RAPPROCHÉE ACTIVÉE</b>\nDeux agents ATLAS sont affectés à ta sécurité personnelle.\nMise en place : 30 000 ₡\nAbonnement : 15 000 ₡/mois\n\nTa protection influence les rencontres dangereuses et les incidents de la ville.",{parse_mode:"HTML"});
  }catch(e){await c.query("ROLLBACK");console.error("[atlas] personal protection failed",e);await ctx.reply("Impossible d'activer la protection pour le moment.");}finally{c.release();}
  return;
 }
 if(sub==="cancel"&&parts[2]==="me"){
  if(!p){await ctx.reply("Utilise /start.");return;}
  const r=await pool.query("UPDATE atlas_personal_protection_contracts SET status='cancelled' WHERE player_id=$1 AND status='active' RETURNING id",[p.id]);
  await ctx.reply(r.rowCount?"Ton contrat de protection rapprochée ATLAS est résilié.":"Tu n'as pas de protection personnelle active.");return;
 }
 if(sub==="protect"){
  if(!p){await ctx.reply("Utilise /start.");return;}
  const kind=(parts[2]??"").toLowerCase(),id=Number(parts[3]);
  if(!["business","institution"].includes(kind)||!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /atlas protect business ID ou /atlas protect institution ID");return;}
  const result=await (async()=>{
   const c=await pool.connect();try{
    await c.query("BEGIN");
    const table=kind==="business"?"city_businesses":"city_institutions";
    const found=await c.query<{id:string;name:string;treasury?:string;valuation?:string;capital?:string}>(
     `SELECT id,name,${kind==="business"?"COALESCE(treasury,0)::text treasury,COALESCE(valuation,0)::text valuation":"capital::text capital"} FROM ${table} WHERE id=$1 AND owner_player_id=$2 FOR UPDATE`,[id,p.id]);
    if(!found.rows[0]){await c.query("ROLLBACK");return {error:"owner"};}
    const site=found.rows[0];
    const fee=BigInt(Math.max(5000,Math.floor(Number(kind==="business"?site.valuation??"0":site.capital??"0")/100)));
    const initial=fee*2n;
    const cash=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
    if(!cash.rows[0]||BigInt(cash.rows[0].cash)<initial){await c.query("ROLLBACK");return {error:"funds",initial};}
    const existing=await c.query("SELECT id FROM atlas_security_contracts WHERE site_kind=$1 AND site_id=$2 AND status='active' FOR UPDATE",[kind,id]);
    if(existing.rowCount){await c.query("ROLLBACK");return {error:"exists"};}
    const contract=await c.query<{id:string}>("INSERT INTO atlas_security_contracts(owner_player_id,site_kind,site_id,site_name,monthly_fee) VALUES($1,$2,$3,$4,$5) RETURNING id",[p.id,kind,id,site.name,fee.toString()]);
    await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[initial.toString(),p.id]);
    await c.query("UPDATE city_businesses SET treasury=treasury+$1 WHERE name='ATLAS Protection'",[initial.toString()]);
    await c.query(`INSERT INTO atlas_security_posts(site_kind,site_id,location_label,district_slug,guard_npc_id,security_rating,shift_name,contract_id)
     SELECT $1,$2,$3,d.slug,g.npc_id,g.rating,'24/7',$4
     FROM (VALUES ('atlas-chief-guard',92),('atlas-guard-01',88),('atlas-guard-02',84),('atlas-guard-03',86)) g(npc_id,rating)
     LEFT JOIN ${table} site ON site.id=$2 LEFT JOIN districts d ON d.id=site.district_id
     ON CONFLICT(site_kind,site_id,guard_npc_id) DO UPDATE SET status='active',contract_id=EXCLUDED.contract_id`,
     [kind,id,site.name,contract.rows[0]!.id]);
    await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'atlas_security_contract',$2)",[p.id,JSON.stringify({contract_id:contract.rows[0]!.id,site_kind:kind,site_id:id,monthly_fee:fee.toString()})]);
    await c.query("COMMIT");return {id:contract.rows[0]!.id,name:site.name,fee,initial};
   }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
  })();
  if("error" in result){await ctx.reply(result.error==="owner"?"Tu dois être propriétaire du site pour souscrire la protection ATLAS.":result.error==="funds"?"Fonds insuffisants. Frais initiaux : "+money(result.initial ?? 0n)+".": "Ce site possède déjà un contrat ATLAS actif.");return;}
  await ctx.reply("🛡️ <b>CONTRAT ATLAS ACTIVÉ</b>\n\nSite : <b>"+esc(result.name)+"</b>\nContrat : #"+result.id+"\nAgents déployés : 4 · Couverture : 24/7\nFrais initiaux : "+money(result.initial)+"\nAbonnement mensuel : "+money(result.fee)+"\n\nATLAS assurera la surveillance du site et enregistrera les incidents.",{parse_mode:"HTML"});return;
 }
 if(sub==="cancel"){
  if(!p){await ctx.reply("Utilise /start.");return;}
  const id=Number(parts[2]);if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /atlas cancel ID_CONTRAT");return;}
  const r=await pool.query("UPDATE atlas_security_contracts SET status='cancelled' WHERE id=$1 AND owner_player_id=$2 AND status='active' RETURNING site_name",[id,p.id]);
  if(!r.rows[0]){await ctx.reply("Contrat introuvable ou déjà fermé.");return;}
  await pool.query("UPDATE atlas_security_posts SET status='closed' WHERE contract_id=$1",[id]);
  await ctx.reply("Contrat ATLAS résilié pour "+esc((r.rows[0] as {site_name:string}).site_name)+".",{parse_mode:"HTML"});return;
 }
 const [company,posts,contracts,incidents,personal]=await Promise.all([
  pool.query<{id:string;treasury:string;employee_count:number;reputation:number}>("SELECT id,treasury::text,employee_count,reputation FROM city_businesses WHERE name='ATLAS Protection'"),
  pool.query<{site:string;district:string|null;guards:string;rating:number}>("SELECT location_label site, district_slug district,COUNT(*)::text guards,MAX(security_rating)::int rating FROM atlas_security_posts WHERE status='active' GROUP BY location_label,district_slug ORDER BY location_label LIMIT 20"),
  p?pool.query<{id:string;site_name:string;monthly_fee:string;status:string}>("SELECT id,site_name,monthly_fee::text,status FROM atlas_security_contracts WHERE owner_player_id=$1 ORDER BY created_at DESC LIMIT 10",[p.id]):Promise.resolve({rows:[] as {id:string;site_name:string;monthly_fee:string;status:string}[]}),
  pool.query<{total:string;prevented:string}>("SELECT COUNT(*)::text total,COUNT(*) FILTER(WHERE outcome='prevented')::text prevented FROM atlas_security_incidents WHERE created_at>NOW()-INTERVAL '30 days'"),
  p?pool.query<{status:string;monthly_fee:string;guards_count:number}>("SELECT status,monthly_fee::text,guards_count FROM atlas_personal_protection_contracts WHERE player_id=$1",[p.id]):Promise.resolve({rows:[] as {status:string;monthly_fee:string;guards_count:number}[]})
 ]);
 const a=company.rows[0];
 const sites=posts.rows.map(x=>"• <b>"+esc(x.site)+"</b> · "+esc(x.district??"Ville")+"\n"+x.guards+" agents · Niveau de protection "+x.rating+"/100");
 const mine=contracts.rows.map(x=>"#"+x.id+" · "+esc(x.site_name)+" · "+money(x.monthly_fee)+"/mois · "+esc(x.status));
 await ctx.reply("<b>🛡️ ATLAS PROTECTION</b>\n<code>━━━━━━━━━━━━━━━━━━</code>\nSociété privée de protection rapprochée, gardiennage, contrôle d'accès et surveillance des institutions stratégiques.\n\n<b>Direction</b> : Amina Kone\n<b>Opérations</b> : Malik Dossou\n<b>Effectif simulé</b> : "+(a?.employee_count??18)+" agents\n<b>Trésorerie</b> : "+money(a?.treasury??0)+"\n<b>Réputation</b> : "+(a?.reputation??92)+"/100\n\n<b>Sites surveillés</b>\n"+(sites.join("\n\n")||"Déploiements en préparation.")+"\n\n<b>Incidents suivis sur 30 jours</b> : "+incidents.rows[0]?.total+" · Prévenus : "+incidents.rows[0]?.prevented+"\n\n<b>Tes contrats</b>\n"+(mine.join("\n")||"Aucun contrat personnel.")+"\n\n<code>/atlas protect business ID</code>\n<code>/atlas protect institution ID</code>\n<code>/atlas cancel ID</code>",{parse_mode:"HTML"});
}
