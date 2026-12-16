import type { Context } from "telegraf";
import { formatInteger } from "./format.js";
import { pool } from "./db.js";

const money=(n:string|number|bigint)=>formatInteger(n)+" ₡";
const safe=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const bar="────────────────────";

export async function courtCommand(ctx:Context){
 if(!ctx.from)return;
 const args=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/);
 const sub=(args[1]??"status").toLowerCase();
 const detail=(args[2]??"").toLowerCase();
 const q=await pool.query<{id:string;cash:string;reputation:number;level:number;wanted_level:number}>("SELECT id,cash::text,reputation,level,wanted_level FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const p=q.rows[0];if(!p){await ctx.reply("Utilise /start pour créer ton dossier citoyen.");return;}
 const latest=await pool.query<{id:string;police_case_id:string|null;charge:string;status:string;plea:string|null;lawyer_hired:boolean;hearing_at:Date;verdict:string|null;fine_amount:string;sentence_minutes:number;created_at:Date}>(
  "SELECT id,police_case_id,charge,status,plea,lawyer_hired,hearing_at,verdict,fine_amount::text,sentence_minutes,created_at FROM court_cases WHERE player_id=$1 ORDER BY created_at DESC LIMIT 1",[p.id]);
 const c=latest.rows[0];

 if(sub==="lawyer"){
  if(!c||c.status!=="pending"){await ctx.reply("⚖️ Tu n'as aucune affaire en attente. /court");return;}
  const cost=1500;
  const client=await pool.connect();
  try{
   await client.query("BEGIN");
   const locked=await client.query<{status:string;lawyer_hired:boolean}>(
    "SELECT status,lawyer_hired FROM court_cases WHERE id=$1 AND player_id=$2 FOR UPDATE",[c.id,p.id]
   );
   if(!locked.rows[0]||locked.rows[0].status!=="pending"){
    await client.query("ROLLBACK");await ctx.reply("Cette affaire n'est plus en attente.");return;
   }
   if(locked.rows[0].lawyer_hired){
    await client.query("ROLLBACK");await ctx.reply("👩‍⚖️ Maître Éléonore Vasseur est déjà inscrite à ton dossier.");return;
   }
   const debit=await client.query("UPDATE players SET cash=cash-$1 WHERE id=$2 AND cash >= $1 RETURNING id",[cost,p.id]);
   if(!debit.rowCount){
    await client.query("ROLLBACK");await ctx.reply("Honoraires insuffisants. Il faut "+money(cost)+".");return;
   }
   await client.query("UPDATE court_cases SET lawyer_hired=TRUE WHERE id=$1",[c.id]);
   await client.query("COMMIT");
  }catch(error){
   await client.query("ROLLBACK");
   console.error("[court] lawyer engagement failed",error instanceof Error?error.message:"unknown error");
   await ctx.reply("Impossible de finaliser le mandat pour le moment.");return;
  }finally{client.release();}
  await ctx.reply("⚖️ <b>MANDAT SIGNÉ</b>\n\nMaître Éléonore Vasseur accepte de défendre ton personnage.\nHonoraires : "+money(cost)+"\nElle préparera une défense pour l'audience fictive.",{parse_mode:"HTML"});return;
 }
 if(sub==="plead"){
  if(!c||c.status!=="pending"){await ctx.reply("Aucune affaire en attente. /court");return;}
  if(detail!=="guilty"&&detail!=="contest"){await ctx.reply("Choisis : /court plead guilty ou /court plead contest");return;}
  await pool.query("UPDATE court_cases SET plea=$1 WHERE id=$2 AND status='pending'",[detail,c.id]);
  await ctx.reply(detail==="guilty"?"📝 Tu reconnais les faits dans cette affaire fictive. Le juge en tiendra compte.":"🛡️ Tu contestes les accusations. Les éléments du dossier seront examinés à l'audience.",{parse_mode:"HTML"});return;
 }
 if(sub==="hearing"){
  if(!c||c.status!=="pending"){await ctx.reply("Aucune audience en attente. /court");return;}
  if(new Date(c.hearing_at).getTime()>Date.now()){
   const mins=Math.ceil((new Date(c.hearing_at).getTime()-Date.now())/60000);
   await ctx.reply("🏛️ L'audience n'a pas encore commencé. Rendez-vous dans "+mins+" minute(s).");return;
  }
  const roll=Math.random()*100;
  const defenseBonus=(c.lawyer_hired?30:0)+(c.plea==="contest"?10:0)+(p.reputation>=70?8:0);
  const convictionChance=Math.max(12,Math.min(88,68-defenseBonus));
  const convicted=roll<convictionChance;
  const verdict=convicted?"guilty":"acquitted";
  const fine=convicted?(c.plea==="guilty"?Math.max(300,p.wanted_level*350):Math.max(700,p.wanted_level*650)):0;
  const sentence=convicted?Math.min(45,8+p.wanted_level*5):0;
  const client=await pool.connect();
  try{
   await client.query("BEGIN");
   const lock=await client.query("SELECT status FROM court_cases WHERE id=$1 FOR UPDATE",[c.id]);
   if(lock.rows[0]?.status!=="pending"){await client.query("ROLLBACK");await ctx.reply("Cette affaire a déjà été jugée.");return;}
   const pay=await client.query("UPDATE players SET cash=GREATEST(0,cash-$1),jailed_until=CASE WHEN $2::int>0 THEN GREATEST(COALESCE(jailed_until,NOW()),NOW())+($2::text||' minutes')::interval ELSE jailed_until END,jail_reason=CASE WHEN $2::int>0 THEN 'Peine prononcée par le tribunal fictif.' ELSE jail_reason END,wanted_level=CASE WHEN $3='acquitted' THEN GREATEST(0,wanted_level-1) ELSE wanted_level END WHERE id=$4 RETURNING id",[fine,sentence,verdict,p.id]);
   await client.query("UPDATE court_cases SET status='decided',verdict=$1,fine_amount=$2,sentence_minutes=$3,decided_at=NOW() WHERE id=$4",[verdict,fine,sentence,c.id]);
   if(c.police_case_id)await client.query("UPDATE police_cases SET status='closed',closed_at=NOW() WHERE id=$1",[c.police_case_id]);
   await client.query("COMMIT");
  }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
  await ctx.reply("🏛️ <b>TRIBUNAL DE LÜRK CITY — VERDICT</b>\n<code>"+bar+"</code>\n\nAffaire n° "+c.id+"\nAccusation : "+safe(c.charge)+"\nDéfense : "+(c.lawyer_hired?"Maître Vasseur":"Sans avocat")+"\n\n"+(convicted?"<b>COUPABLE</b>\nLe tribunal prononce une amende de "+money(fine)+" et une peine supplémentaire de "+sentence+" minutes.":"<b>NON COUPABLE</b>\nLe personnage est acquitté. Son niveau de recherche baisse d'un point.")+"\n\nTon casier a été mis à jour.",{parse_mode:"HTML"});return;
 }
 if(sub==="record"){
  const r=await pool.query<{charge:string;verdict:string|null;fine_amount:string;created_at:Date}>("SELECT charge,verdict,fine_amount::text,created_at FROM court_cases WHERE player_id=$1 AND status='decided' ORDER BY decided_at DESC LIMIT 8",[p.id]);
  const rows=r.rows.map(x=>"• "+safe(x.charge)+" — "+(x.verdict==="guilty"?"Condamné":x.verdict==="acquitted"?"Acquitté":"Classé")+" · "+money(Number(x.fine_amount))+" · "+new Date(x.created_at).toLocaleDateString("fr-FR"));
  await ctx.reply("📁 <b>CASIER JUDICIAIRE — LÜRK CITY</b>\n<code>"+bar+"</code>\n\n"+(rows.join("\n")||"Aucune décision enregistrée."),{parse_mode:"HTML"});return;
 }
 if(!c){await ctx.reply("🏛️ <b>TRIBUNAL DE LÜRK CITY</b>\n\nAucune affaire ouverte. Une affaire est créée automatiquement après une arrestation.\n\n/court record — consulter ton casier",{parse_mode:"HTML"});return;}
 if(c.status==="decided"){await ctx.reply("🏛️ <b>DERNIÈRE DÉCISION</b>\nAffaire n° "+c.id+" : "+(c.verdict==="guilty"?"Condamné": "Acquitté")+".\n/court record — historique du casier",{parse_mode:"HTML"});return;}
 const remaining=Math.max(0,Math.ceil((new Date(c.hearing_at).getTime()-Date.now())/60000));
 await ctx.reply("🏛️ <b>TRIBUNAL DE LÜRK CITY</b>\n<code>"+bar+"</code>\n\nAffaire n° "+c.id+"\nAccusation : "+safe(c.charge)+"\nStatut : <b>En attente</b>\nAudience : "+(remaining===0?"Prête à être ouverte":"dans "+remaining+" min")+"\nDéfense : "+(c.lawyer_hired?"Avocat engagé":"Aucun avocat")+"\nDéclaration : "+(c.plea??"Non renseignée")+"\n\n/court lawyer — engager un avocat (1 500 ₡)\n/court plead contest — contester\n/court plead guilty — reconnaître les faits\n/court hearing — assister à l'audience\n/court record — casier judiciaire",{parse_mode:"HTML"});
}
