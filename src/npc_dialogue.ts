import type { Context } from "telegraf";
import { pool } from "./db.js";
import { buildNpcReply, relationshipDelta, type DialogueChoice, type RelationshipDelta } from "./npc_social_logic.js";

type Mode = "talk" | "recruit" | "negotiate";
type Choice = DialogueChoice | "leave";
type DialogueRow = {
 id:string; player_id:string; npc_id:string; encounter_text:string; status:string;
 action:string|null; outcome:string|null; display_name:string; role:string; temperament:string;
 category:string; influence:number; level:number; reputation:number; charisma:number;
 intelligence:number; negotiation:number; leadership:number; street_smarts:number;
 world_class:string|null; district_name:string|null;
 trust:number; respect:number; affinity:number; fear:number; familiarity:number;
};
type MemoryRow = { summary:string; memory_type:string; importance:number };
type LoadedDialogue = DialogueRow & { memories:MemoryRow[] };

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const modes:Record<Mode,string>={talk:"discussion",recruit:"recrutement",negotiate:"négociation"};
const labels:Record<DialogueChoice,string>={
 ask:"En savoir plus",share:"Parler de mes intentions",offer:"Proposer un service",
 challenge:"Poser une question directe",help:"Coopérer / apporter une preuve",
 business:"Parler affaires",prove:"Faire mes preuves"
};

function optionsFor(e:DialogueRow,turn:number):{id:Choice;label:string}[]{
 const options:{id:Choice;label:string}[]=[];
 if(turn===0) options.push({id:"ask",label:"❓ En savoir plus"});
 options.push({id:"share",label:"🗣️ Parler de mes intentions"});
 if(e.category==="business"||e.category==="corporate"||e.category==="media") options.push({id:"business",label:"💼 Parler affaires"});
 if(e.category==="underworld"||e.category==="cyber"||e.category==="resident") options.push({id:"offer",label:"🤝 Proposer un service"});
 if(e.category==="authority"||/méfiant|hostile|strict/i.test(e.temperament)) options.push({id:"help",label:"🧾 Coopérer / apporter une preuve"});
 if(e.influence>=45||e.reputation>=25) options.push({id:"challenge",label:"♟️ Poser une question directe"});
 if(turn>=1) options.push({id:"prove",label:"⭐ Faire mes preuves"});
 const unique=options.slice(0,4);
 return [...unique,{id:"leave",label:"🚶 Mettre fin à la conversation"}];
}

function keyboard(e:DialogueRow,turn:number){
 const rows=optionsFor(e,turn).map(x=>[{text:x.label,callback_data:`npc:reply:${e.id}:${x.id}`}]);
 return {inline_keyboard:rows};
}

async function load(ctx:Context,id:string):Promise<LoadedDialogue|null>{
 if(!ctx.from)return null;
 const q=await pool.query<DialogueRow>(
  `SELECT c.id,c.player_id,c.npc_id,c.encounter_text,c.status,c.action,c.outcome,
   n.display_name,n.role,n.temperament,n.category,n.influence,
   p.level,p.reputation,p.charisma,p.intelligence,p.negotiation,p.leadership,p.street_smarts,
   p.world_class,d.name AS district_name,
   COALESCE(r.trust,0)::int AS trust,COALESCE(r.respect,0)::int AS respect,
   COALESCE(r.affinity,0)::int AS affinity,COALESCE(r.fear,0)::int AS fear,
   COALESCE(r.familiarity,0)::int AS familiarity
   FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id
   JOIN players p ON p.id=c.player_id
   LEFT JOIN districts d ON d.id=p.district_id
   LEFT JOIN npc_player_relationships r ON r.player_id=p.id AND r.npc_id=n.id
   WHERE c.id=$1 AND p.telegram_id=$2`,[id,ctx.from.id]);
 const e=q.rows[0];if(!e)return null;
 const memories=await pool.query<MemoryRow>(
  `SELECT summary,memory_type,importance FROM npc_player_memories
   WHERE player_id=$1 AND npc_id=$2 ORDER BY importance DESC,created_at DESC LIMIT 4`,
  [e.player_id,e.npc_id]);
 return {...e,memories:memories.rows};
}
function turns(e:DialogueRow){return (e.outcome??"").split("\n").filter(Boolean).length;}

function relationshipLine(e:LoadedDialogue){
 const parts:string[]=[];
 if(e.trust>=35)parts.push("confiance installée");
 else if(e.trust<=-10)parts.push("méfiance persistante");
 if(e.respect>=35)parts.push("respect mutuel");
 if(e.affinity>=35)parts.push("une certaine proximité");
 if(e.fear>=25)parts.push("une tension palpable");
 return parts.length?parts.join(" · "):"relation encore à construire";
}
function memoryLine(e:LoadedDialogue){
 const memory=e.memories[0];
 if(!memory)return "";
 return `\n\n<i>Il n'a pas oublié : « ${esc(memory.summary)} »</i>`;
}

export async function npcDialogueStart(ctx:Context,mode:Mode,id:string){
 const e=await load(ctx,id);
 if(!e){await ctx.answerCbQuery("Cette rencontre n'est plus disponible.",{show_alert:true});return;}
 if(e.status!=="open"){await ctx.answerCbQuery("Cette conversation est terminée.",{show_alert:true});return;}
 const opening=e.memories.length
  ? `« ${e.memories[0]!.summary}. Je me souviens de toi. Qu'est-ce qui t'amène ? »`
  : mode==="talk"
   ? "« Tu voulais me parler ? Je t'écoute. »"
   : mode==="recruit"
    ? "« Tu souhaites rejoindre mon réseau ? Dis-moi d'abord ce que tu peux apporter. »"
    : "« Tu veux négocier avec moi ? Très bien. Qu'as-tu à proposer ? »";
 await pool.query(
  `INSERT INTO npc_player_relationships(player_id,npc_id,familiarity,interaction_count,last_interaction_at)
   VALUES($1,$2,1,1,NOW())
   ON CONFLICT(player_id,npc_id) DO UPDATE SET
    familiarity=LEAST(100,npc_player_relationships.familiarity+1),
    interaction_count=npc_player_relationships.interaction_count+1,last_interaction_at=NOW(),updated_at=NOW()`,
  [e.player_id,e.npc_id]);
 await pool.query("UPDATE npc_conversations SET action=$2,outcome=COALESCE(outcome,'') WHERE id=$1",[id,mode]);
 await ctx.answerCbQuery(e.memories.length?"Il se souvient de votre histoire.":"Conversation ouverte.");
 await ctx.editMessageText(
  `🤖 <b>${esc(e.display_name.toUpperCase())} — ${modes[mode].toUpperCase()}</b>\n\n<b>${esc(e.display_name)} :</b> ${esc(opening)}${memoryLine(e)}\n\n<i>Relation : ${esc(relationshipLine(e))}</i>\n\n<b>Que fais-tu ?</b>`,
  {parse_mode:"HTML",reply_markup:keyboard(e,0)});
}

function memoryFor(choice:DialogueChoice,mode:Mode,npcName:string,world:string|null,district:string|null){
 const place=[district,world].filter(Boolean).join(" · ");
 const action=labels[choice].toLowerCase();
 const summary=`tu as choisi de ${action} pendant une ${modes[mode]}${place?` à ${place}`:""}`;
 const memoryType:Record<DialogueChoice,string>={
  ask:"question",share:"confidence",offer:"offer",challenge:"challenge",
  help:"cooperation",business:"business",prove:"commitment"
 };
 const importance:Record<DialogueChoice,number>={ask:1,share:2,offer:3,challenge:3,help:4,business:3,prove:4};
 return {summary:`Lors de votre dernière rencontre, ${summary}`,memoryType:memoryType[choice],importance:importance[choice]};
}

function applyDelta(playerId:string,delta:RelationshipDelta){
 return pool.query(
  `INSERT INTO npc_player_relationships(player_id,npc_id,trust,respect,affinity,fear,familiarity,interaction_count,last_interaction_at)
   VALUES($1,$2,$3,$4,$5,$6,1,1,NOW())
   ON CONFLICT(player_id,npc_id) DO UPDATE SET
    trust=GREATEST(-100,LEAST(100,npc_player_relationships.trust+$3)),
    respect=GREATEST(-100,LEAST(100,npc_player_relationships.respect+$4)),
    affinity=GREATEST(-100,LEAST(100,npc_player_relationships.affinity+$5)),
    fear=GREATEST(0,LEAST(100,npc_player_relationships.fear+$6)),
    familiarity=LEAST(100,npc_player_relationships.familiarity+1),
    interaction_count=npc_player_relationships.interaction_count+1,
    last_interaction_at=NOW(),updated_at=NOW()`,
  [playerId,(delta as RelationshipDelta & {npcId?:string}).npcId??"",delta.trust,delta.respect,delta.affinity,delta.fear]);
}

export async function npcDialogueReply(ctx:Context,id:string,choice:Choice){
 const e=await load(ctx,id);
 if(!e){await ctx.answerCbQuery("Conversation introuvable.",{show_alert:true});return;}
 if(e.status!=="open"){await ctx.answerCbQuery("Cette conversation est déjà terminée.",{show_alert:true});return;}
 const mode=(e.action==="recruit"||e.action==="negotiate"?e.action:"talk") as Mode;
 const turn=turns(e);
 if(choice==="leave"){
  await pool.query("UPDATE npc_conversations SET status='closed',closed_at=NOW(),outcome=COALESCE(outcome,'') || $2 WHERE id=$1 AND status='open'",[id,"\nJoueur : met fin à la conversation."]);
  await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,'dialogue_closed',$2,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1", [id,"Fin de conversation après "+turn+" échange(s)."]);
  await ctx.answerCbQuery("Conversation terminée.");
  await ctx.editMessageText(`🤖 <b>${esc(e.display_name.toUpperCase())}</b>\n\nLa conversation prend fin après <b>${turn} échange(s)</b>.\n\n<i>Ton historique et votre relation sont conservés. Tu pourras revenir lui parler plus tard.</i>`,{parse_mode:"HTML"});
  return;
 }
 const delta=relationshipDelta(choice,e.temperament);
 const reply=buildNpcReply({
  npcName:e.display_name,role:e.role,temperament:e.temperament,category:e.category,
  choice,mode,turn,worldClass:e.world_class,districtName:e.district_name,
  playerReputation:e.reputation,charisma:e.charisma,negotiation:e.negotiation,
  leadership:e.leadership,streetSmarts:e.street_smarts,
  trust:e.trust,respect:e.respect,affinity:e.affinity,fear:e.fear,
  memories:e.memories.map(x=>x.summary)
 });
 const transcript=`\nJoueur : ${labels[choice]}\n${e.display_name} : ${reply}`;
 const memory=memoryFor(choice,mode,e.display_name,e.world_class,e.district_name);
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  await client.query(
   "UPDATE npc_conversations SET outcome=COALESCE(outcome,'') || $2 WHERE id=$1 AND status='open'",
   [id,transcript]);
  await client.query(
   `INSERT INTO npc_player_relationships(player_id,npc_id,trust,respect,affinity,fear,familiarity,interaction_count,last_interaction_at)
    VALUES($1,$2,$3,$4,$5,$6,1,1,NOW())
    ON CONFLICT(player_id,npc_id) DO UPDATE SET
     trust=GREATEST(-100,LEAST(100,npc_player_relationships.trust+$3)),
     respect=GREATEST(-100,LEAST(100,npc_player_relationships.respect+$4)),
     affinity=GREATEST(-100,LEAST(100,npc_player_relationships.affinity+$5)),
     fear=GREATEST(0,LEAST(100,npc_player_relationships.fear+$6)),
     familiarity=LEAST(100,npc_player_relationships.familiarity+1),
     interaction_count=npc_player_relationships.interaction_count+1,
     last_interaction_at=NOW(),updated_at=NOW()`,
   [e.player_id,e.npc_id,delta.trust,delta.respect,delta.affinity,delta.fear]);
  await client.query(
   `INSERT INTO npc_player_memories(player_id,npc_id,memory_type,summary,importance,metadata)
    VALUES($1,$2,$3,$4,$5,$6::jsonb)`,
   [e.player_id,e.npc_id,memory.memoryType,memory.summary,memory.importance,
    JSON.stringify({choice,mode,world:e.world_class,district:e.district_name,turn})]);
  await client.query(
   "INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,'dialogue_turn',$2,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1",
   [id,labels[choice]+" — "+reply]);
  await client.query("COMMIT");
 }catch(error){
  await client.query("ROLLBACK");throw error;
 }finally{client.release();}
 await ctx.answerCbQuery("Il a pris note de ton attitude.");
 const nextTurn=turn+1;
 const nextTrust=e.trust+delta.trust;
 const nextRespect=e.respect+delta.respect;
 const nextAffinity=e.affinity+delta.affinity;
 const nextFear=e.fear+delta.fear;
 const relation=[nextTrust>=35?"confiance":nextTrust<=-10?"méfiance":"relation en construction",
  nextRespect>=35?"respect":null,nextAffinity>=35?"proximité":null,nextFear>=25?"tension":null].filter(Boolean).join(" · ");
 await ctx.editMessageText(
  `🤖 <b>${esc(e.display_name.toUpperCase())}</b>\n\n<b>Toi :</b> ${esc(labels[choice])}\n<b>${esc(e.display_name)} :</b> ${esc(reply)}\n\n<i>Échange ${nextTurn} · ${esc(relation)}</i>\n\n<b>Comment poursuis-tu ?</b>`,
  {parse_mode:"HTML",reply_markup:keyboard(e,nextTurn)});
}
