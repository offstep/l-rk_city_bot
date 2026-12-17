import type { Context } from "telegraf";
import { pool } from "./db.js";

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(n:string|number)=>Number(n).toLocaleString("fr-FR")+" ₡";

async function player(ctx:Context){
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;level:number;reputation:number;crimes_committed:number;cash:string;strength:number;intelligence:number;stealth:number;discipline:number;street_smarts:number;endurance:number;perception:number;dexterity:number;charisma:number}>(
  "SELECT id,level,reputation,crimes_committed,cash::text,strength,intelligence,stealth,discipline,street_smarts,endurance,perception,dexterity,charisma FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}

export async function gangsCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [gangs,membership]=await Promise.all([
  pool.query<{id:string;name:string;gang_type:string;description:string;district_slug:string;influence:number;leader:string;leader_role:string}>(
   "SELECT g.id,g.name,g.gang_type,g.description,g.district_slug,g.influence,n.display_name leader,n.role leader_role FROM npc_gangs g JOIN npc_characters n ON n.id=g.leader_npc_id WHERE g.is_recruiting ORDER BY g.influence DESC"),
  pool.query<{name:string;member_rank:string}>("SELECT g.name,m.member_rank FROM player_npc_gangs m JOIN npc_gangs g ON g.id=m.gang_id WHERE m.player_id=$1",[p.id])
 ]);
 const current=membership.rows[0];
 const lines=gangs.rows.map(g=>`<b>${esc(g.name)}</b> · ${g.gang_type==="street_gang"?"Gang de rue":g.gang_type==="cartel"?"Cartel":"Mafia"}
⭐ Influence : ${g.influence}/100 · 📍 ${esc(g.district_slug)}
👤 ${esc(g.leader)} — ${esc(g.leader_role)}
${esc(g.description)}`);
 await ctx.reply("<b>🏴 LES RÉSEAUX DE LÜRK CITY</b>\n<code>────────────────────</code>\n"+(current?"Ton affiliation : <b>"+esc(current.name)+"</b> · "+esc(current.member_rank):"Tu n'appartiens à aucun réseau.")+"\n\n"+lines.join("\n\n")+"\n\n<i>Personne n'est recruté automatiquement. Les recruteurs doivent d'abord te remarquer.</i>",{parse_mode:"HTML"});
}

export async function streetCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const lock=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  const prog=await c.query<{completed_jobs:number;reputation:number;last_job_at:Date|null}>("SELECT completed_jobs,reputation,last_job_at FROM player_street_progress WHERE player_id=$1 FOR UPDATE",[p.id]);
  const last=prog.rows[0]?.last_job_at;
  if(last&&Date.now()-new Date(last).getTime()<30*60*1000){await c.query("ROLLBACK");const mins=Math.ceil((30*60*1000-(Date.now()-new Date(last).getTime()))/60000);await ctx.reply("Les rues ont une mémoire. Reviens dans "+mins+" min pour une nouvelle opportunité.");return;}
  const jobs=[
   {name:"Objet perdu",story:"Un passant affirme avoir perdu un petit objet dans la foule. Ton observation et ton instinct déterminent si tu résous l'affaire.",reward:90,xp:8,rep:2,difficulty:28,score:p.perception*0.45+p.street_smarts*0.35+p.discipline*0.20},
   {name:"Téléphone égaré",story:"Une rumeur circule autour d'un téléphone disparu. Tu dois faire preuve de perception, de dextérité et de sang-froid.",reward:130,xp:12,rep:3,difficulty:42,score:p.perception*0.30+p.dexterity*0.30+p.street_smarts*0.25+p.discipline*0.15},
   {name:"Petite combine",story:"Un contact de quartier cherche quelqu'un pour une course douteuse. Ton instinct, ta discrétion et ton charisme comptent.",reward:160,xp:15,rep:4,difficulty:48,score:p.street_smarts*0.35+p.stealth*0.30+p.charisma*0.20+p.discipline*0.15},
   {name:"Test de confiance",story:"Un inconnu veut savoir si tu sais garder un secret. L'enjeu est ta discipline et ta réputation dans le quartier.",reward:110,xp:14,rep:5,difficulty:38,score:p.discipline*0.35+p.charisma*0.25+p.intelligence*0.20+p.reputation*0.20}
  ];
  const job=[...jobs].sort((a,b)=>(b.score-b.difficulty)-(a.score-a.difficulty))[0]!;
  const success=job.score>=job.difficulty;
  const earned=success?job.reward:Math.max(20,Math.floor(job.reward*Math.max(0.25,job.score/job.difficulty*0.5)));
  await c.query("UPDATE players SET cash=cash+$1,experience=experience+$2,crimes_committed=crimes_committed+$3,reputation=reputation+$4 WHERE id=$5",[earned,job.xp,success?1:0,job.rep,p.id]);
  await c.query("INSERT INTO player_street_progress(player_id,completed_jobs,reputation,last_job_at) VALUES($1,1,$2,NOW()) ON CONFLICT(player_id) DO UPDATE SET completed_jobs=player_street_progress.completed_jobs+1,reputation=player_street_progress.reputation+EXCLUDED.reputation,last_job_at=NOW(),updated_at=NOW()",[p.id,job.rep]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'street_job',$2)",[p.id,JSON.stringify({job:job.name,reward:earned,success})]);
  const progress=await c.query<{completed_jobs:number;reputation:number}>("SELECT completed_jobs,reputation FROM player_street_progress WHERE player_id=$1",[p.id]);
  const offers=await c.query(
   `INSERT INTO gang_recruitment_offers(player_id,gang_id,recruiter_npc_id)
    SELECT $1,g.id,g.leader_npc_id FROM npc_gangs g
    WHERE g.is_recruiting AND NOT EXISTS(SELECT 1 FROM player_npc_gangs m WHERE m.player_id=$1)
    AND $2>=g.recruitment_min_level AND $3>=g.recruitment_min_reputation
    AND $4>=g.recruitment_min_street_jobs AND $5>=g.recruitment_min_crimes
    ON CONFLICT(player_id,gang_id) DO NOTHING RETURNING id`,
   [p.id,p.level,p.reputation+job.rep,progress.rows[0]?.completed_jobs??1,p.crimes_committed+(success?1:0)]);
  await c.query("COMMIT");
  await ctx.reply("<b>🌒 PETITE MISSION DE RUE</b>\n<code>────────────────────</code>\n<b>"+esc(job.name)+"</b>\n"+esc(job.story)+"\n\n"+(earned===job.reward?"<b>Mission réussie</b>":"Mission partiellement ratée")+"\n💵 Gain : <b>+"+money(earned)+"</b> · ✨ +"+job.xp+" XP\n⭐ Réputation de rue : +"+job.rep+"\n\n📊 Épreuves accomplies : "+(progress.rows[0]?.completed_jobs??1)+"\n🤝 Nouvelles propositions : "+offers.rowCount+"\n\n/gangoffers pour consulter tes contacts.",{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[street] mission failed",e);await ctx.reply("Impossible de lancer cette mission pour le moment.");}finally{c.release();}
}

export async function gangOffersCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const r=await pool.query<{id:string;name:string;gang_type:string;influence:number;recruiter:string;role:string}>(
  "SELECT o.id,g.name,g.gang_type,g.influence,n.display_name recruiter,n.role FROM gang_recruitment_offers o JOIN npc_gangs g ON g.id=o.gang_id JOIN npc_characters n ON n.id=o.recruiter_npc_id WHERE o.player_id=$1 AND o.status='pending' ORDER BY g.influence DESC",[p.id]);
 if(!r.rows.length){await ctx.reply("Aucune proposition pour le moment. Fais-toi remarquer dans les rues avec /street, puis laisse les recruteurs te repérer.");return;}
 await ctx.reply("<b>🤝 PROPOSITIONS DE RECRUTEMENT</b>\n\n"+r.rows.map(o=>"<b>#"+o.id+" · "+esc(o.name)+"</b>\nRecruteur : "+esc(o.recruiter)+" · "+esc(o.role)+"\nInfluence : "+o.influence+"/100\n<code>/gangjoin "+o.id+"</code> pour accepter").join("\n\n"),{parse_mode:"HTML"});
}

export async function gangJoinCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const id=Number(((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[1]);
 if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Utilisation : /gangjoin ID");return;}
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const offer=await c.query<{gang_id:string;name:string;recruiter:string}>(
   "SELECT o.gang_id,g.name,n.display_name recruiter FROM gang_recruitment_offers o JOIN npc_gangs g ON g.id=o.gang_id JOIN npc_characters n ON n.id=o.recruiter_npc_id WHERE o.id=$1 AND o.player_id=$2 AND o.status='pending' FOR UPDATE OF o",[id,p.id]);
  if(!offer.rows[0]){await c.query("ROLLBACK");await ctx.reply("Cette proposition n'existe plus.");return;}
  const existing=await c.query("SELECT 1 FROM player_npc_gangs WHERE player_id=$1",[p.id]);
  if(existing.rowCount){await c.query("ROLLBACK");await ctx.reply("Tu appartiens déjà à un réseau. Tu ne peux pas cumuler les affiliations.");return;}
  await c.query("INSERT INTO player_npc_gangs(player_id,gang_id,member_rank) VALUES($1,$2,'recruit')",[p.id,offer.rows[0].gang_id]);
  await c.query("UPDATE gang_recruitment_offers SET status=CASE WHEN id=$1 THEN 'accepted' ELSE 'declined' END WHERE player_id=$2 AND status='pending'",[id,p.id]);
  await c.query("UPDATE players SET social_path='underworld',alignment='underworld',alignment_level=GREATEST(alignment_level,1) WHERE id=$1",[p.id]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'npc_gang_joined',$2)",[p.id,JSON.stringify({gang_id:offer.rows[0].gang_id,offer_id:id})]);
  await c.query("COMMIT");
  await ctx.reply("<b>🏴 RECRUTEMENT ACCEPTÉ</b>\n\n"+esc(offer.rows[0].recruiter)+" t'a ouvert les portes de <b>"+esc(offer.rows[0].name)+"</b>.\n\nTon rang : <b>Recrue</b>. Tu devras encore faire tes preuves avant d'obtenir des responsabilités.",{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[gang] join failed",e);await ctx.reply("Le recrutement n'a pas pu être finalisé.");}finally{c.release();}
}
