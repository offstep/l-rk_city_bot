import type { Context } from "telegraf";
import { pool } from "./db.js";
import { crimeNarration } from "./narrative.js";
import { policeEncounter } from "./police.js";

type CrimeType = "robbery" | "cyber" | "heist";
type Stage = { title:string; story:string; a:string; b:string; risk:number };
const plans:Record<CrimeType,Stage[]> = {
 robbery:[
  {title:"Repérage",story:"Dans cette fiction, ton équipe observe un commerce inventé et évalue la pression autour du quartier. Aucun détail réel n'est utilisé.",a:"Attendre une fenêtre narrative",b:"Accélérer le scénario",risk:1},
  {title:"Tension",story:"Un imprévu bouleverse le scénario. Tu dois choisir entre préserver l'équipe ou poursuivre l'objectif fictif.",a:"Priorité à la discrétion",b:"Prendre un risque calculé",risk:2},
  {title:"Dénouement",story:"La scène finale se joue. La ville réagira selon tes choix et ton niveau de recherche.",a:"Clôture prudente",b:"Final audacieux",risk:3}
 ],
 cyber:[
  {title:"Défi numérique",story:"Tu affrontes un mini-jeu entièrement fictif contre le pare-feu imaginaire d'une entreprise inventée. Pas de véritable système, de code ni de technique d'intrusion.",a:"Analyser les indices du jeu",b:"Tenter une approche risquée",risk:2},
  {title:"Contre-mesures",story:"Le système fictif déclenche une alerte. Il faut gérer une jauge abstraite de traçabilité.",a:"Réduire la trace virtuelle",b:"Forcer le passage scénaristique",risk:3},
  {title:"Extraction de données fictives",story:"Dernière manche du mini-jeu : seul le résultat simulé compte. Aucun accès ni donnée réelle n'est concerné.",a:"Quitter avec un gain limité",b:"Viser le bonus maximal",risk:4}
 ],
 heist:[
  {title:"Constitution de l'équipe",story:"Tu réunis des personnages et répartis des rôles narratifs pour un grand scénario de fiction.",a:"Équipe expérimentée",b:"Équipe réduite et rapide",risk:1},
  {title:"Planification",story:"Un événement imprévu force l'équipe à adapter le plan fictif. Les choix modifient directement le score de préparation.",a:"Plan de secours",b:"Maintenir le plan initial",risk:3},
  {title:"Opération finale",story:"Le casse fictif atteint son dénouement. L'issue dépend de la préparation, des compétences de jeu et de la chance.",a:"Sécuriser le résultat",b:"Tenter le gros lot",risk:4}
 ]
};
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(n:string|number)=>Number(n).toLocaleString("fr-FR")+" ₡";
const label=(t:CrimeType)=>t==="robbery"?"Braquage fictif":t==="cyber"?"Cyber-défi fictif":"Crime planifié";
async function getPlayer(ctx:Context){
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;level:number;cash:string;social_path:string;intelligence:number;stealth:number;wanted_level:number;strength:number;endurance:number;discipline:number;street_smarts:number;perception:number;dexterity:number;leadership:number;charisma:number;negotiation:number}>(
  "SELECT id,level,cash::text,social_path,intelligence,stealth,wanted_level,strength,endurance,discipline,street_smarts,perception,dexterity,leadership,charisma,negotiation FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}
function usage(){return "🎭 <b>SIMULATEUR CRIMINEL — FICTION</b>\n/crime list — voir les scénarios\n/crime start robbery | Lieu fictif — braquage narratif (niveau 3)\n/crime start cyber — lancer un défi cyber fictif (niveau 5)\n/crime start heist | Nom du lieu fictif — préparer un grand casse (niveau 8 + organisation)\n/crime choose ID A ou /crime choose ID B — décider à chaque étape\n/crime status — voir ton opération active\n/crime abandon — abandonner l'opération\n\n<i>Tout se déroule dans LÜRK CITY : aucune cible, méthode ou infrastructure réelle.</i>";}
export async function crimeCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").trim();
 const parts=raw.split(/\s+/);const sub=(parts[1]??"").toLowerCase();
 if(!sub||sub==="help"){await ctx.reply(usage(),{parse_mode:"HTML"});return;}
 if(sub==="list"){await ctx.reply("🎭 <b>SCÉNARIOS DISPONIBLES</b>\n\n💰 <b>Braquage narratif</b> — petite opération en 3 actes. Niveau 3.\n💻 <b>Cyber-défi</b> — mini-jeu numérique abstrait contre un système imaginaire. Niveau 5.\n🧩 <b>Crime planifié</b> — scénario d'équipe en 3 actes. Niveau 8 et affiliation à une organisation criminelle.\n\n/crime start robbery\n/crime start cyber\n/crime start heist | Lieu fictif",{parse_mode:"HTML"});return;}
 if(sub==="status"){
  const r=await pool.query<{id:string;crime_type:CrimeType;target_label:string;current_stage:number;risk_score:number}>("SELECT id,crime_type,target_label,current_stage,risk_score FROM player_crime_operations WHERE player_id=$1 AND status='active'",[p.id]);
  const x=r.rows[0];if(!x){await ctx.reply("Aucune opération active. /crime list");return;}
  const stage=plans[x.crime_type][x.current_stage-1]!;
  await ctx.reply("🎭 <b>"+label(x.crime_type)+" #"+x.id+"</b>\nCible fictive : "+esc(x.target_label)+"\nÉtape "+x.current_stage+"/3 : "+stage.title+"\nRisque narratif : "+x.risk_score+"/5\n\n"+stage.story+"\n\n/crime choose "+x.id+" A\n/crime choose "+x.id+" B",{parse_mode:"HTML"});return;
 }
 if(sub==="abandon"){
  const r=await pool.query("UPDATE player_crime_operations SET status='abandoned',updated_at=NOW(),completed_at=NOW() WHERE player_id=$1 AND status='active' RETURNING id",[p.id]);
  await ctx.reply(r.rowCount?"Opération abandonnée. Tu peux préparer un autre scénario.":"Aucune opération active.");return;
 }
 if(sub==="start"){
  const kind=parts[2] as CrimeType; if(!["robbery","cyber","heist"].includes(kind)){await ctx.reply(usage(),{parse_mode:"HTML"});return;}
  const min=kind==="robbery"?3:kind==="cyber"?5:8;
  if(p.level<min){await ctx.reply("Progression insuffisante : niveau "+min+" requis pour ce scénario.");return;}
  if(p.social_path!=="underworld"){await ctx.reply("Ces scénarios sont réservés au parcours Underworld. /path underworld");return;}
  if(kind==="heist"){
   const member=await pool.query("SELECT 1 FROM organization_members m JOIN player_organizations o ON o.id=m.organization_id WHERE m.player_id=$1 AND o.organization_type IN ('gang','cartel','mafia') LIMIT 1",[p.id]);
   if(!member.rowCount){await ctx.reply("Un crime planifié exige une équipe : rejoins un gang, une mafia ou un cartel avant de le lancer.");return;}
  }
  const target=parts.slice(3).join(" ").replace(/^\|\s*/,"").trim();
  const safeTarget=target.slice(0,80)|| (kind==="robbery"?"Commerce fictif du quartier":kind==="cyber"?"Réseau fictif de LÜRK":"Lieu fictif confidentiel");
  try{
   const r=await pool.query<{id:string}>("INSERT INTO player_crime_operations(player_id,crime_type,target_label) VALUES($1,$2,$3) RETURNING id",[p.id,kind,safeTarget]);
   await pool.query("INSERT INTO player_crime_team_members(operation_id,player_id,role) VALUES($1,$2,'leader') ON CONFLICT DO NOTHING",[r.rows[0]?.id,p.id]);
   const first=plans[kind][0]!;
   await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'crime_operation_started',$2)",[p.id,JSON.stringify({operation_id:r.rows[0]?.id,crime_type:kind})]);
   await ctx.reply("🎬 <b>SCÉNARIO LANCÉ · DOSSIER #"+r.rows[0]?.id+"</b>\n<code>────────────────────</code>\n\n🎭 "+label(kind)+"\n📍 Décor : "+esc(safeTarget)+"\n\n<b>CHAPITRE 01/03 · "+first.title.toUpperCase()+"</b>\n"+first.story+"\n\n<code>CHOISIS TA SUITE</code>\n🅰️ "+first.a+"\n🅱️ "+first.b+"\n\n<code>/crime choose "+r.rows[0]?.id+" A</code>\n<code>/crime choose "+r.rows[0]?.id+" B</code>",{parse_mode:"HTML"});
  }catch(e){if((e as {code?:string})?.code==="23505")await ctx.reply("Tu as déjà une opération en cours. Termine-la ou utilise /crime abandon.");else{console.error("[crime] start",e);await ctx.reply("Impossible de lancer ce scénario.");}}return;
 }
 if(sub==="choose"){
  const id=Number(parts[2]),choice=(parts[3]??"").toUpperCase();
  if(!Number.isSafeInteger(id)||id<1||!["A","B"].includes(choice)){await ctx.reply("Format : /crime choose ID A ou /crime choose ID B");return;}
  const c=await pool.connect();
  try{
   await c.query("BEGIN");
   const q=await c.query<{crime_type:CrimeType;target_label:string;current_stage:number;risk_score:number}>("SELECT crime_type,target_label,current_stage,risk_score FROM player_crime_operations WHERE id=$1 AND player_id=$2 AND status='active' FOR UPDATE",[id,p.id]);
   const op=q.rows[0];if(!op){await c.query("ROLLBACK");await ctx.reply("Opération introuvable ou déjà terminée.");return;}
   const stage=plans[op.crime_type][op.current_stage-1]!;
   const crewRows=await c.query<{player_id:string;strength:number;intelligence:number;stealth:number;endurance:number;discipline:number;street_smarts:number;perception:number;dexterity:number;leadership:number;charisma:number;negotiation:number;wanted_level:number}>(
    "SELECT p.id player_id,p.strength,p.intelligence,p.stealth,p.endurance,p.discipline,p.street_smarts,p.perception,p.dexterity,p.leadership,p.charisma,p.negotiation,p.wanted_level FROM player_crime_team_members m JOIN players p ON p.id=m.player_id WHERE m.operation_id=$1 ORDER BY m.joined_at",[id]);
   const team=crewRows.rows.length?crewRows.rows:[p];
   const skillOf=(x:{strength:number;intelligence:number;stealth:number;endurance:number;discipline:number;street_smarts:number;perception:number;dexterity:number;leadership:number;charisma:number})=>{
    if(op.crime_type==="cyber")return x.intelligence*0.28+x.perception*0.20+x.discipline*0.18+x.dexterity*0.10+x.street_smarts*0.14+x.charisma*0.10;
    if(op.crime_type==="heist")return x.leadership*0.18+x.intelligence*0.15+x.street_smarts*0.14+x.endurance*0.14+x.perception*0.14+x.dexterity*0.10+x.strength*0.10+x.discipline*0.05;
    return x.strength*0.10+x.stealth*0.22+x.street_smarts*0.16+x.dexterity*0.16+x.perception*0.12+x.discipline*0.12+x.endurance*0.12;
   };
   const averageSkill=team.reduce((sum,x)=>sum+skillOf(x),0)/team.length;
   const teamBonus=Math.min(12,Math.max(0,(team.length-1)*3));
   const approachBonus=choice==="A"?8:0;
   const wantedPenalty=Math.min(18,Math.max(...team.map(x=>x.wanted_level))*3);
   const bankTarget=/bank|banque|aurum|exchange|bourse|financial/i.test(op.target_label);
   const guard=await c.query<{rating:number}>(
    "SELECT COALESCE(MAX(security_rating),0)::int rating FROM atlas_security_posts WHERE status='active' AND (location_label ILIKE '%'||$1||'%' OR ($2::boolean AND (location_label ILIKE '%bank%' OR location_label ILIKE '%banque%' OR location_label ILIKE '%exchange%')))",
    [op.target_label,bankTarget]);
   const atlasSecurity=bankTarget?Math.round((guard.rows[0]?.rating??0)*0.35):0;
   const score=Math.max(0,Math.min(100,Math.round(averageSkill+teamBonus+approachBonus-wantedPenalty)));
   const difficulty=42+stage.risk*11+atlasSecurity;
   const success=score>=difficulty;
   await c.query("UPDATE player_crime_operations SET last_skill_score=$1,last_difficulty=$2,atlas_security_score=$3 WHERE id=$4",[score,difficulty,atlasSecurity,id]);
   const nextRisk=Math.min(5,op.risk_score+(choice==="B"?1:0));
   if(!success){
    const fine=Math.max(80,Math.floor((difficulty-score)*25+stage.risk*40));
    const crew=await c.query<{player_id:string}>("SELECT player_id FROM player_crime_team_members WHERE operation_id=$1 ORDER BY joined_at",[id]);
    const failureMembers=crew.rows.length?crew.rows:[{player_id:p.id}];
    for(const member of failureMembers){await c.query("UPDATE players SET cash=GREATEST(0,cash-$1),wanted_level=LEAST(5,wanted_level+1),karma=karma-2 WHERE id=$2",[Math.floor(fine/failureMembers.length),member.player_id]);}
    await c.query("UPDATE player_crime_operations SET status='failed',last_choice=$1,outcome='Échec du scénario; perte de liquidités et hausse de la pression policière.',updated_at=NOW(),completed_at=NOW() WHERE id=$2",[choice,id]);
    await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'crime_operation_failed',$2)",[p.id,JSON.stringify({operation_id:id,stage:op.current_stage,fine,skill_score:score,difficulty,atlas_security:atlasSecurity})]);
    await c.query("COMMIT");
    await ctx.reply(crimeNarration(op.crime_type,op.current_stage,stage.title,false)+"\n\n🚨 <b>SCÉNARIO COMPROMIS</b>\nPerte simulée : "+money(fine)+"\nNiveau de recherche : +1\nLa ville garde une trace de cette tentative.",{parse_mode:"HTML"});await policeEncounter(ctx,p.id);return;
   }
   if(op.current_stage<3){
    await c.query("UPDATE player_crime_operations SET current_stage=current_stage+1,risk_score=$1,last_choice=$2,updated_at=NOW() WHERE id=$3",[nextRisk,choice,id]);
    await c.query("COMMIT");
    const following=plans[op.crime_type][op.current_stage]!;
    await ctx.reply(crimeNarration(op.crime_type,op.current_stage,stage.title,true)+"\n\n<b>ACTE "+(op.current_stage+1)+" — "+following.title+"</b>\n"+following.story+"\n\n🅰️ "+following.a+"\n🅱️ "+following.b+"\n\n/crime choose "+id+" A ou B",{parse_mode:"HTML"});await policeEncounter(ctx,p.id);return;
   }
   const base=op.crime_type==="robbery"?850:op.crime_type==="cyber"?1200:2600;
   const payout=Math.floor(base*(0.7+score/200));
   const crew=await c.query<{player_id:string}>("SELECT player_id FROM player_crime_team_members WHERE operation_id=$1 ORDER BY joined_at",[id]);
   const members=crew.rows.length?crew.rows:[{player_id:p.id}];
   const baseShare=Math.floor(payout/members.length);let distributed=0;
   for(let i=0;i<members.length;i++){const member=members[i]!;const share=i===0?payout-distributed:baseShare;distributed+=share;await c.query("UPDATE players SET cash=cash+$1,experience=experience+45,reputation=reputation+8,crimes_committed=crimes_committed+1,wanted_level=LEAST(5,wanted_level+1),karma=karma-4 WHERE id=$2",[share,member.player_id]);await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'crime_team_reward',$2)",[member.player_id,JSON.stringify({operation_id:id,share,members:members.length,skill_score:score,difficulty,atlas_security:atlasSecurity})]);}
   await c.query("UPDATE player_crime_operations SET status='success',payout=$1,last_choice=$2,outcome='Scénario fictif terminé.',last_skill_score=$4,last_difficulty=$5,atlas_security_score=$6,updated_at=NOW(),completed_at=NOW() WHERE id=$3",[payout,choice,id,score,difficulty,atlasSecurity]);
   await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'crime_operation_completed',$2)",[p.id,JSON.stringify({operation_id:id,crime_type:op.crime_type,payout})]);
   await c.query("COMMIT");
   await ctx.reply(crimeNarration(op.crime_type,op.current_stage,stage.title,true)+"\n\n🏁 <b>SCÉNARIO TERMINÉ</b>\n"+label(op.crime_type)+" réussi.\n💰 Récompense : +"+money(payout)+"\n✨ +45 XP · ⭐ +8 réputation\n🚨 Niveau de recherche : +1\nTon nom circule désormais dans les rues de LÜRK CITY.",{parse_mode:"HTML"});await policeEncounter(ctx,p.id);
  }catch(e){await c.query("ROLLBACK");console.error("[crime] choose",e);await ctx.reply("Impossible d'enregistrer ton choix.");}finally{c.release();}
  return;
 }
 await ctx.reply(usage(),{parse_mode:"HTML"});
}
