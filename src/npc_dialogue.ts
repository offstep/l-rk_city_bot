import type { Context } from "telegraf";
import { pool } from "./db.js";
import { buildNpcReply, relationshipDelta, type DialogueChoice } from "./npc_social_logic.js";

type Mode = "talk" | "recruit" | "negotiate";
type Choice = DialogueChoice | "leave";
type EncounterContext = { local?:boolean; witnessesPresent?:boolean; guardsPresent?:boolean; nearbyNpcCount?:number; riskScore?:number; event?:{title:string;type:string;severity:number}|null; sceneType?:string; setting?:string };
type DialogueRow = {
 id:string; player_id:string; npc_id:string; encounter_text:string; encounter_context:EncounterContext; status:string;
 action:string|null; outcome:string|null; display_name:string; role:string; temperament:string;
 category:string; influence:number; level:number; reputation:number; charisma:number;
 intelligence:number; negotiation:number; leadership:number; street_smarts:number; perception:number; discipline:number; wanted_level:number;
 world_class:string|null; district_name:string|null;
 trust:number; respect:number; affinity:number; fear:number; familiarity:number;
 strength:number; agility:number; accuracy:number;
};
type MemoryRow = { summary:string; memory_type:string; importance:number };
type LoadedDialogue = DialogueRow & { memories:MemoryRow[] };

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const modes:Record<Mode,string>={talk:"discussion",recruit:"recrutement",negotiate:"négociation"};
const labels:Record<DialogueChoice,string>={
 ask:"En savoir plus",share:"Parler de mes intentions",offer:"Proposer un service",
 challenge:"Poser une question directe",help:"Coopérer / apporter une preuve",
 business:"Parler affaires",prove:"Faire mes preuves",observe:"Observer les alentours",ask_witness:"Interroger un témoin",call_security:"Appeler la sécurité",draw_weapon:"Dégainer une réplique d’arme",deescalate:"Désamorcer la tension"
};

function optionsFor(e:DialogueRow,turn:number):{id:Choice;label:string}[]{
 const options:{id:Choice;label:string}[]=[];
 const dembe=/dembe/i.test(e.display_name);
 const dangerous=e.category==="underworld"||dembe||/violent|agressif|hostile/i.test(e.temperament);
 const scene=e.encounter_context??{};
 if(scene.local) options.push({id:"observe",label:"👁️ Observer les alentours"});
 if(scene.witnessesPresent) options.push({id:"ask_witness",label:"🗣️ Interroger un témoin"});
 if(scene.guardsPresent) options.push({id:"call_security",label:"🚨 Appeler la sécurité"});
 if(turn===0) options.push({id:"ask",label:"❓ En savoir plus"});
 if(e.action==="recruit"||turn>=1) options.push({id:"prove",label:"⭐ Faire mes preuves"});
 if(dangerous){
  if(scene.local) options.push({id:"draw_weapon",label:"🔫 Dégainer une réplique"});
  options.push({id:"deescalate",label:"🖐️ Désamorcer la tension"});
  if(e.category==="underworld") options.push({id:"offer",label:"🤝 Proposer un service"});
 }else{
  options.push({id:"share",label:"🗣️ Parler franchement"});
  if(e.category==="business"||e.category==="corporate"||e.category==="media") options.push({id:"business",label:"💼 Parler affaires"});
  if(e.category==="authority"||/méfiant|hostile|strict/i.test(e.temperament)) options.push({id:"help",label:"🧾 Coopérer / apporter une preuve"});
  if(e.influence>=45||e.reputation>=25) options.push({id:"challenge",label:"♟️ Poser une question directe"});
 }
 const unique=options.filter((x,i,a)=>a.findIndex(y=>y.id===x.id)===i).slice(0,5);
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
   n.display_name,n.role,n.temperament,n.category,n.influence,c.encounter_context,
   p.level,p.reputation,p.charisma,p.intelligence,p.negotiation,p.leadership,p.street_smarts,
   p.strength,p.agility,p.accuracy,p.perception,p.discipline,p.wanted_level,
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
export async function npcDialogueStart(ctx:Context,mode:Mode,id:string){
 const e=await load(ctx,id);
 if(!e){await ctx.answerCbQuery("Cette rencontre n'est plus disponible.",{show_alert:true});return;}
 if(e.status!=="open"){await ctx.answerCbQuery("Cette conversation est terminée.",{show_alert:true});return;}
 let opening=e.memories.length
  ? `« ${e.memories[0]!.summary}. Je me souviens de toi. Qu'est-ce qui t'amène ? »`
  : mode==="talk"
   ? "« Tu voulais me parler ? Je t'écoute. »"
   : mode==="recruit"
    ? "« Tu souhaites rejoindre mon réseau ? Dis-moi d'abord ce que tu peux apporter. »"
    : "« Tu veux négocier avec moi ? Très bien. Qu'as-tu à proposer ? »";
 const scene=e.encounter_context??{};
 if(scene.event)opening+=/dembe/i.test(e.display_name)
  ? " Dembe a remarqué l'agitation liée à "+scene.event.title+" et garde un œil sur les alentours."
  : " "+e.display_name+" fait référence à l'incident en cours : "+scene.event.title+".";
 if(scene.guardsPresent)opening+=" La présence des agents rend la conversation plus prudente.";
 else if(scene.witnessesPresent)opening+=" Des regards se tournent parfois vers vous ; les gens autour semblent suivre la discussion.";
 if(scene.nearbyNpcCount===0&&scene.local)opening+=" Le secteur paraît calme et "+e.display_name+" semble être seul pour le moment.";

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
  `🤖 <b>${esc(e.display_name.toUpperCase())} — ${modes[mode].toUpperCase()}</b>\n\n<b>⚠️ CIRCONSTANCES</b>\n${esc(e.encounter_text)}\n\n<b>${esc(e.display_name)} :</b> ${esc(opening)}\n\n<i>Relation : ${esc(relationshipLine(e))}</i>\n\n<b>Que fais-tu ?</b>`,
  {parse_mode:"HTML",reply_markup:keyboard(e,0)});
}

function memoryFor(choice:DialogueChoice,mode:Mode,world:string|null,district:string|null){
 const place=[district,world].filter(Boolean).join(" · ");
 const action=labels[choice].toLowerCase();
 const summary=`tu as choisi de ${action} pendant une ${modes[mode]}${place?` à ${place}`:""}`;
 const memoryType:Record<DialogueChoice,string>={
  ask:"question",share:"confidence",offer:"offer",challenge:"challenge",
  help:"cooperation",business:"business",prove:"commitment",
  draw_weapon:"challenge",deescalate:"cooperation",observe:"question",ask_witness:"question",call_security:"cooperation"
 };
 const importance:Record<DialogueChoice,number>={ask:1,share:2,offer:3,challenge:3,help:4,business:3,prove:4,draw_weapon:5,deescalate:4,observe:2,ask_witness:3,call_security:4};
 return {summary:`Lors de votre dernière rencontre, ${summary}`,memoryType:memoryType[choice],importance:importance[choice]};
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
 const scene=e.encounter_context??{};
 if(choice==="draw_weapon"&&!scene.local){await ctx.answerCbQuery("Tu es à distance : tu ne peux pas dégainer pendant cet échange.",{show_alert:true});return;}
 if(choice==="ask_witness"&&!scene.witnessesPresent){await ctx.answerCbQuery("Aucun témoin n'est présent dans cette scène.",{show_alert:true});return;}
 if(choice==="call_security"&&!scene.guardsPresent){await ctx.answerCbQuery("Aucun service de sécurité n'est signalé à proximité.",{show_alert:true});return;}
 if(choice==="draw_weapon"){
  const client=await pool.connect();
  try{
   await client.query("BEGIN");
   const item=await client.query<{item_id:string;quantity:number}>("SELECT v.item_id::text,v.quantity FROM city_black_market_inventory v JOIN city_black_market_items i ON i.id=v.item_id WHERE v.player_id=$1 AND v.quantity>0 AND i.category='Armes fictives' ORDER BY v.quantity DESC,i.id LIMIT 1 FOR UPDATE OF v",[e.player_id]);
   if(!item.rows[0]){await client.query("ROLLBACK");await ctx.answerCbQuery("Tu ne possèdes aucune réplique d’arme dans ton inventaire. Consulte /market.",{show_alert:true});return;}
   await client.query("UPDATE city_black_market_inventory SET quantity=quantity-1,updated_at=NOW() WHERE player_id=$1 AND item_id=$2",[e.player_id,item.rows[0].item_id]);
   const publicScene=!!scene.witnessesPresent||!!scene.guardsPresent;
   await client.query("UPDATE players SET wanted_level=LEAST(5,wanted_level+$2) WHERE id=$1",[e.player_id,scene.guardsPresent?2:publicScene?1:1]);
   if(publicScene)await client.query("INSERT INTO police_cases(player_id,case_type,wanted_level,summary) SELECT id,'investigation',wanted_level,'Signalement après incident lors d’une rencontre avec un personnage.' FROM players WHERE id=$1",[e.player_id]);
   await client.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'npc_weapon_drawn',$2)",[e.player_id,JSON.stringify({npc_id:e.npc_id,item_id:item.rows[0].item_id,public_scene:publicScene,guards_present:!!scene.guardsPresent})]);
   if(choice==="call_security")await client.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'npc_security_called',$2)",[e.player_id,JSON.stringify({npc_id:e.npc_id,district:scene.district??null,event:scene.event?.title??null})]);
  await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }
 const delta=relationshipDelta(choice,e.temperament);
 let reply=buildNpcReply({
  npcName:e.display_name,role:e.role,temperament:e.temperament,category:e.category,
  choice,mode,turn,worldClass:e.world_class,districtName:e.district_name,
  playerReputation:e.reputation,charisma:e.charisma,negotiation:e.negotiation,
  leadership:e.leadership,streetSmarts:e.street_smarts,
  trust:e.trust,respect:e.respect,affinity:e.affinity,fear:e.fear,influence:e.influence,
  memories:e.memories.map(x=>x.summary)
 });
 if(choice==="draw_weapon"){
  const score=e.strength+e.agility+e.intelligence;
  const dembe=/dembe/i.test(e.display_name);
  reply=dembe
   ? "Dembe ne hausse pas la voix : « Range cette réplique. Éloigne-toi des passants. Je ne laisserai personne être blessé pour une conversation. »"
   : scene.guardsPresent
    ? "Les agents de sécurité réagissent immédiatement. Ils s'interposent, mettent les personnes à distance et demandent du renfort. La rencontre est terminée."
    : scene.witnessesPresent
     ? "Les passants s'écartent. Plusieurs témoins sortent leur téléphone et quelqu'un appelle les autorités. Ton interlocuteur ne veut plus discuter."
     : score>=e.influence+25
      ? "Ton geste impose un silence lourd. Ton interlocuteur recule, mais la confiance est brisée et le risque d'escalade augmente."
      : "Ton geste manque d'assurance. Ton interlocuteur garde ses distances et la situation devient plus risquée.";
  if(score<e.influence+25){delta.trust=-15;delta.respect=-8;delta.affinity=-10;delta.fear=24;}
 }
 if(choice==="observe"){
  const score=e.perception+e.intelligence+e.street_smarts;
  const risk=scene.riskScore??50;
  reply=score>=risk+45
   ? (scene.guardsPresent?"Tu repères les agents avant qu'ils ne se rapprochent. La scène est surveillée.":scene.witnessesPresent?"Tu remarques plusieurs regards insistants et identifies les issues publiques.":"Tu confirmes que le secteur est relativement calme, sans pouvoir exclure une présence discrète.")
   : "Tu prends quelques secondes pour observer, mais tu ne distingues pas clairement les mouvements autour de toi.";
 }
 if(choice==="ask_witness"){
  const score=e.charisma+e.perception+e.intelligence;
  reply=score>=90
   ? "Le témoin accepte de parler à voix basse : il a remarqué un échange tendu juste avant ton arrivée. Il ne veut pas être impliqué davantage."
   : "Le témoin hésite, regarde autour de lui et préfère ne pas donner de détails. Il te conseille de ne pas insister.";
 }
 if(choice==="call_security"){
  reply=/dembe/i.test(e.display_name)
   ? "Dembe acquiesce : « C’est préférable. La sécurité pourra entendre chacun séparément. »"
   : e.category==="underworld"
    ? "Ton interlocuteur se ferme : il considère ton appel comme une rupture de confiance. Les agents arrivent et la discussion s’arrête."
    : "Tu demandes l’intervention de la sécurité. Les agents se rapprochent, séparent les personnes et demandent à chacun de garder son calme.";
 }
 if(choice==="deescalate"){
  const score=e.intelligence+e.street_smarts+e.charisma;
  reply=score>=e.influence+20?"Tu lis correctement la situation et trouves les mots pour faire retomber la pression.":"Tu essaies d’apaiser les choses, mais tes mots ne suffisent pas encore à convaincre.";
  if(score<e.influence+20){delta.trust=1;delta.respect=0;delta.affinity=0;delta.fear=-2;}
 }
 const transcript=`\nJoueur : ${labels[choice]}\n${e.display_name} : ${reply}`;
 const closeAfterIncident=choice==="draw_weapon"&&(!!scene.guardsPresent||/dembe/i.test(e.display_name));
 const memory=memoryFor(choice,mode,e.world_class,e.district_name);
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  await client.query(
   "UPDATE npc_conversations SET outcome=COALESCE(outcome,'') || $2,status=CASE WHEN $3 THEN 'closed' ELSE status END,closed_at=CASE WHEN $3 THEN NOW() ELSE closed_at END WHERE id=$1 AND status='open'",
   [id,transcript,closeAfterIncident]);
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
  `🤖 <b>${esc(e.display_name.toUpperCase())}</b>\n\n<b>Toi :</b> ${esc(labels[choice])}\n<b>${esc(e.display_name)} :</b> ${esc(reply)}\n\n<i>Échange ${nextTurn} · ${esc(relation)}</i>\n\n${closeAfterIncident?"<b>La rencontre est interrompue : la sécurité intervient et le dossier peut être signalé.</b>":"<b>Comment poursuis-tu ?</b>"}`,
  {parse_mode:"HTML",...(closeAfterIncident?{}:{reply_markup:keyboard(e,nextTurn)})});
}
