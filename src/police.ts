import type { Context } from "telegraf";
import { pool } from "./db.js";

const money=(n:number)=>n.toLocaleString("fr-FR")+" ₡";
const safe=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const bar="────────────────────";
const arrestLines=[
 "Les agents de la brigade urbaine te reconnaissent à la sortie d'une ruelle. Après vérification de ton dossier, tu es placé en garde à vue.",
 "Un contrôle de routine tourne court : ton signalement remonte sur le terminal de la patrouille. Les policiers procèdent à ton arrestation.",
 "Une équipe d'enquêteurs te retrouve dans un lieu public. Le commissariat confirme ton placement en détention provisoire.",
 "Ton nom apparaît dans un dossier prioritaire. Une patrouille intervient et t'emmène au commissariat pour la suite de la procédure."
];
const policeNotices=[
 "La brigade financière recoupe plusieurs déclarations et ouvre une enquête préliminaire.",
 "Le commissariat reçoit un nouveau témoignage. Ton dossier est transmis à l'unité d'investigation.",
 "Une patrouille renforce les contrôles dans ton quartier. Ton signalement reste actif.",
 "Le parquet fictif demande des vérifications complémentaires avant toute décision."
];

export async function policeEncounter(ctx:Context,playerId:string){
 const q=await pool.query<{wanted_level:number;jailed_until:Date|null;stealth:number;dexterity:number;perception:number;discipline:number;street_smarts:number}>("SELECT wanted_level,jailed_until,stealth,dexterity,perception,discipline,street_smarts FROM players WHERE id=$1",[playerId]);
 const p=q.rows[0];if(!p||p.jailed_until&&new Date(p.jailed_until).getTime()>Date.now()||p.wanted_level<2)return false;
 const evasion=Math.round(p.stealth*0.25+p.dexterity*0.25+p.perception*0.25+p.discipline*0.15+p.street_smarts*0.10);
 const policePressure=p.wanted_level*20;
 if(policePressure<evasion+20){
  if(policePressure>=evasion){
   const notice=policeNotices[p.wanted_level%policeNotices.length]??policeNotices[0]!;
   await pool.query("INSERT INTO police_cases(player_id,case_type,wanted_level,summary) VALUES($1,'investigation',$2,$3)",[playerId,p.wanted_level,notice]);
   await ctx.reply("🚔 <b>AVIS DE LA POLICE</b>\n<code>"+bar+"</code>\n"+notice+"\n\nPression policière : "+policePressure+" · Capacité d'évasion : "+evasion+"\nTon niveau de recherche reste à "+p.wanted_level+"/5. Utilise /police pour consulter ton dossier.",{parse_mode:"HTML"});
  }
  return false;
 }
 const minutes=Math.min(90,12*p.wanted_level);
 const bail=500*p.wanted_level;
 const reason="Interpellation après accumulation de signalements fictifs.";
 const r=await pool.query<{jailed_until:Date}>(
  "UPDATE players SET jailed_until=NOW()+($1::text||' minutes')::interval,jail_reason=$2,jail_count=jail_count+1,last_police_check_at=NOW() WHERE id=$3 AND (jailed_until IS NULL OR jailed_until<=NOW()) RETURNING jailed_until",
  [minutes,reason,playerId]);
 if(!r.rowCount)return false;
 const policeCase=await pool.query<{id:string}>("INSERT INTO police_cases(player_id,case_type,wanted_level,summary) VALUES($1,'arrest',$2,$3) RETURNING id",[playerId,p.wanted_level,reason]);
 await pool.query("INSERT INTO court_cases(player_id,police_case_id,charge,hearing_at) VALUES($1,$2,$3,NOW()+INTERVAL '10 minutes')",[playerId,policeCase.rows[0]!.id,"Infraction liée aux activités criminelles fictives (niveau de recherche "+p.wanted_level+")."]);
 await ctx.reply("🚨 <b>INTERPELLATION — LÜRK CITY POLICE</b>\n<code>"+bar+"</code>\n\n"+(arrestLines[p.wanted_level%arrestLines.length]??arrestLines[0])+"\n\n🔒 Détention : <b>"+minutes+" minutes</b>\n💰 Caution : <b>"+money(bail)+"</b>\n⭐ Recherche : "+p.wanted_level+"/5\n\n/jail status — consulter ta détention\n/jail bail — payer la caution si tu as les fonds",{parse_mode:"HTML"});
 return true;
}


export async function maybePolicePatrol(ctx:Context){
 if(!ctx.from)return false;
 const r=await pool.query<{id:string}>("SELECT id FROM players WHERE telegram_id=$1",[ctx.from.id]);
 if(!r.rows[0])return false;
 return policeEncounter(ctx,r.rows[0].id);
}

export async function policeCommand(ctx:Context){
 if(!ctx.from)return;
 const q=await pool.query<{id:string;display_name:string;wanted_level:number;jailed_until:Date|null;jail_reason:string|null;district_name:string|null}>(
  "SELECT p.id,p.display_name,p.wanted_level,p.jailed_until,p.jail_reason,d.name district_name FROM players p LEFT JOIN districts d ON d.id=p.district_id WHERE p.telegram_id=$1",[ctx.from.id]);
 const p=q.rows[0];if(!p){await ctx.reply("Utilise /start pour créer ton dossier citoyen.");return;}
 const cases=await pool.query<{case_type:string;summary:string;created_at:Date;status:string}>("SELECT case_type,summary,created_at,status FROM police_cases WHERE player_id=$1 ORDER BY created_at DESC LIMIT 4",[p.id]);
 const active=p.jailed_until&&new Date(p.jailed_until).getTime()>Date.now();
 const lines=cases.rows.map(x=>"• "+safe(x.summary)+" — "+new Date(x.created_at).toLocaleString("fr-FR")).join("\n")||"• Aucun dossier récent.";
 await ctx.reply("🚔 <b>LÜRK CITY POLICE — DOSSIER CITOYEN</b>\n<code>"+bar+"</code>\n\n👤 "+safe(p.display_name)+"\n📍 Secteur : "+safe(p.district_name??"Inconnu")+"\n⭐ Niveau de recherche : <b>"+p.wanted_level+"/5</b>\n🔒 Statut : <b>"+(active?"En détention":"Libre")+"</b>\n"+(active?"⏳ Fin estimée : "+new Date(p.jailed_until!).toLocaleString("fr-FR")+"\n":"")+
  "\n<b>Derniers rapports</b>\n"+lines+"\n\n/jail — consulter les règles de détention",{parse_mode:"HTML"});
}

export async function jailCommand(ctx:Context){
 if(!ctx.from)return;
 const args=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/);
 const sub=(args[1]??"status").toLowerCase();
 const q=await pool.query<{id:string;cash:string;wanted_level:number;jailed_until:Date|null;jail_reason:string|null}>("SELECT id,cash::text,wanted_level,jailed_until,jail_reason FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const p=q.rows[0];if(!p){await ctx.reply("Utilise /start.");return;}
 const active=!!p.jailed_until&&new Date(p.jailed_until).getTime()>Date.now();
 if(sub==="bail"){
  if(!active){await ctx.reply("Tu n'es pas en détention. /jail status");return;}
  const cost=500*Math.max(1,p.wanted_level);
  const r=await pool.query("UPDATE players SET cash=cash-$1,jailed_until=NULL,jail_reason=NULL,wanted_level=GREATEST(0,wanted_level-1) WHERE id=$2 AND cash >= $1 AND jailed_until>NOW() RETURNING id",[cost,p.id]);
  if(!r.rowCount){await ctx.reply("💸 Caution insuffisante. Montant requis : "+money(cost)+".");return;}
  await pool.query("INSERT INTO police_cases(player_id,case_type,wanted_level,summary,status,closed_at) VALUES($1,'release',$2,$3,'closed',NOW())",[p.id,p.wanted_level,"Libération après paiement de la caution."]);
  await ctx.reply("🔓 <b>LIBÉRATION SOUS CAUTION</b>\n\n"+money(cost)+" ont été débités. Tu retrouves ta liberté. Ton niveau de recherche baisse d'un point.",{parse_mode:"HTML"});return;
 }
 if(sub==="rules"||sub==="help"){
  await ctx.reply("⚖️ <b>RÈGLES DE DÉTENTION</b>\n\n• Les actions criminelles augmentent ton niveau de recherche.\n• À partir du niveau 2, la police peut ouvrir une enquête ou tenter une interpellation.\n• La détention dure de 24 à 60 minutes selon ton niveau de recherche.\n• Tu peux attendre ta libération ou payer une caution de 500 ₡ par niveau de recherche.\n• En détention, les activités de ville sont suspendues.\n\n/jail status\n/jail bail",{parse_mode:"HTML"});return;
 }
 if(!active){await ctx.reply("🔓 <b>Tu es libre.</b>\nAucune détention en cours.\n⭐ Niveau de recherche : "+p.wanted_level+"/5\n\n/police — consulter ton dossier",{parse_mode:"HTML"});return;}
 const remaining=Math.max(0,Math.ceil((new Date(p.jailed_until!).getTime()-Date.now())/60000));
 await ctx.reply("🔒 <b>CENTRE PÉNITENTIAIRE DE LÜRK</b>\n<code>"+bar+"</code>\n\nStatut : détenu\nMotif : "+safe(p.jail_reason??"Dossier en cours")+
  "\n⏳ Temps restant : <b>"+remaining+" min</b>\n💰 Caution : <b>"+money(500*Math.max(1,p.wanted_level))+"</b>\n⭐ Recherche : "+p.wanted_level+"/5\n\n/jail bail — demander une libération sous caution",{parse_mode:"HTML"});
}

export async function policeGate(ctx:any,next:()=>Promise<void>){
 const user=ctx.from;if(!user)return next();
 const messageText=ctx.message&&"text" in ctx.message?ctx.message.text as string:"";
 const command=messageText.startsWith("/")?(messageText.slice(1).split(/[ @]/)[0]??"").toLowerCase():"";
 const allowed=["start","help","menu","profile","police","jail","court","lawyer","scene","dialogue"];
 if(command&&allowed.includes(command))return next();
 // Keep read-only menu navigation available, but stop actions while detained.
 if(ctx.callbackQuery){
  const data="data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
  if(data==="menu:help"||data==="menu:profile"||data==="menu:police"||data==="menu:jail"||data==="menu:court"){return next();}
 }
 const q=await pool.query<{jailed_until:Date|null}>("SELECT jailed_until FROM players WHERE telegram_id=$1",[user.id]);
 const until=q.rows[0]?.jailed_until;
 if(until&&new Date(until).getTime()>Date.now()){
  const remaining=Math.max(1,Math.ceil((new Date(until).getTime()-Date.now())/60000));
  await ctx.reply("🔒 <b>Tu es actuellement détenu.</b>\nTes activités sont suspendues pour encore "+remaining+" minute(s).\n\n/jail status — consulter ta détention\n/jail bail — payer ta caution\n/police — consulter ton dossier",{parse_mode:"HTML"});
  return;
 }
 if(until)await pool.query("UPDATE players SET jailed_until=NULL,jail_reason=NULL WHERE telegram_id=$1 AND jailed_until<=NOW()",[user.id]);
 return next();
}
