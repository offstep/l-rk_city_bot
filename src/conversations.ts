import type { Context } from "telegraf";
import { pool } from "./db.js";
import { buildNpcReply } from "./dialogue_engine.js";

const escapeHtml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const commandText=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim();
const playerFor=async(ctx:Context)=>{
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;display_name:string;telegram_id:string}>("SELECT id,display_name,telegram_id::text FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
};
const parsePayload=(ctx:Context,command:string)=>{
 const raw=commandText(ctx).replace(new RegExp("^/"+command+"(?:@\\w+)?\\s*","i"),"");
 const split=raw.indexOf("|");
 if(split>=0)return {target:raw.slice(0,split).trim(),message:raw.slice(split+1).trim()};
 const first=raw.indexOf(" ");
 return first<0?{target:raw.trim(),message:""}:{target:raw.slice(0,first).trim(),message:raw.slice(first+1).trim()};
};

export async function talkCommand(ctx:Context){
 const p=await playerFor(ctx);if(!p){await ctx.reply("Commence par /start pour créer ton personnage.");return;}
 const {target,message}=parsePayload(ctx,"talk");
 if(!target||!message){await ctx.reply("Utilisation : /talk Nom_du_PNJ | ton message\\nExemple : /talk Raymond Reddington | Je souhaite vous rencontrer.");return;}
 if(message.length>500){await ctx.reply("Ton message est trop long. Limite : 500 caractères.");return;}
 const npc=await pool.query<{id:string;display_name:string;role:string;category:string;temperament:string;influence:number}>(
  "SELECT n.id,n.display_name,n.role,n.category,n.temperament,n.influence FROM npc_characters n WHERE n.status='active' AND (LOWER(n.display_name)=LOWER($1) OR LOWER(COALESCE(n.alias,''))=LOWER($1) OR LOWER(n.id)=LOWER($1)) ORDER BY n.is_core DESC LIMIT 1",[target]);
 if(!npc.rows[0]){await ctx.reply("Je ne trouve pas ce personnage. Utilise /npc pour consulter les personnes découvertes.");return;}
 const n=npc.rows[0];
 const client=await pool.connect();
 let replyText="",affinity=0,delta=0,topic="";
 try{
  await client.query("BEGIN");
  await client.query("INSERT INTO npc_dialogue_state(player_id,npc_id) VALUES($1,$2) ON CONFLICT(player_id,npc_id) DO NOTHING",[p.id,n.id]);
  const state=await client.query<{affinity:number;last_topic:string|null}>("SELECT affinity,last_topic FROM npc_dialogue_state WHERE player_id=$1 AND npc_id=$2 FOR UPDATE",[p.id,n.id]);
  const stats=await client.query<{reputation:number;charisma:number;negotiation:number}>("SELECT reputation,charisma,negotiation FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  const st=state.rows[0]!,player=stats.rows[0]!;
  const result=buildNpcReply({name:n.display_name,role:n.role,category:n.category,temperament:n.temperament,influence:n.influence,playerReputation:player.reputation,charisma:player.charisma,negotiation:player.negotiation,affinity:st.affinity,previousTopic:st.last_topic},message,Date.now());
  affinity=Math.max(-100,Math.min(100,st.affinity+result.affinityDelta));
  delta=result.affinityDelta;topic=result.topic;replyText=result.text;
  await client.query("INSERT INTO npc_dialogue_messages(player_id,npc_id,speaker,message,intent,topic) VALUES($1,$2,'player',$3,$4,$5)",[p.id,n.id,message,result.intent,result.topic]);
  await client.query("INSERT INTO npc_dialogue_messages(player_id,npc_id,speaker,message,intent,topic) VALUES($1,$2,'npc',$3,$4,$5)",[p.id,n.id,replyText,result.intent,result.topic]);
  await client.query("UPDATE npc_dialogue_state SET affinity=$3,last_topic=$4,last_player_message=$5,last_npc_reply=$6,updated_at=NOW() WHERE player_id=$1 AND npc_id=$2",[p.id,n.id,affinity,topic,message,replyText]);
  await client.query("COMMIT");
 }catch(error){
  await client.query("ROLLBACK");
  console.error("[dialogue] NPC conversation failed",error instanceof Error?error.message:"unknown error");
  await ctx.reply("La conversation n'a pas pu être enregistrée. Réessaie dans un instant.");return;
 }finally{client.release();}
 await ctx.reply("<b>💬 "+escapeHtml(n.display_name.toUpperCase())+"</b>\\n<code>────────────────────</code>\\n\\n<b>TOI</b>\\n"+escapeHtml(message)+"\\n\\n<b>"+escapeHtml(n.display_name.toUpperCase())+"</b>\\n"+escapeHtml(replyText)+"\\n\\n<code>Relation : "+(affinity>=0?"+":"")+affinity+" · Sujet : "+escapeHtml(topic)+"</code>",{parse_mode:"HTML"});
}

export async function whisperCommand(ctx:Context){
 const p=await playerFor(ctx);if(!p){await ctx.reply("Commence par /start pour créer ton personnage.");return;}
 const {target,message}=parsePayload(ctx,"whisper");
 const username=target.replace(/^@/,"").toLowerCase();
 if(!username||!message){await ctx.reply("Utilisation : /whisper @pseudo | ton message");return;}
 if(message.length>500){await ctx.reply("Ton message est trop long. Limite : 500 caractères.");return;}
 const recipient=await pool.query<{id:string;display_name:string;telegram_id:string}>("SELECT id,display_name,telegram_id::text FROM players WHERE LOWER(username)=LOWER($1)",[username]);
 const r=recipient.rows[0];
 if(!r){await ctx.reply("Joueur introuvable. Il doit avoir lancé /start et posséder un pseudo Telegram.");return;}
 if(r.id===p.id){await ctx.reply("Tu ne peux pas t'envoyer un message à toi-même.");return;}
 const client=await pool.connect();
 let savedId:string;
 try{
  await client.query("BEGIN");
  await client.query("SELECT id FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  const recent=await client.query<{count:string}>("SELECT COUNT(*)::text count FROM player_messages WHERE sender_id=$1 AND created_at>NOW()-INTERVAL '1 minute'",[p.id]);
  if(Number(recent.rows[0]?.count??0)>=5){await client.query("ROLLBACK");await ctx.reply("Tu envoies trop de messages. Attends une minute avant de réessayer.");return;}
  const saved=await client.query<{id:string}>("INSERT INTO player_messages(sender_id,receiver_id,body) VALUES($1,$2,$3) RETURNING id",[p.id,r.id,message]);
  savedId=saved.rows[0]!.id;
  await client.query("COMMIT");
 }catch(error){
  await client.query("ROLLBACK");
  console.error("[messages] Could not save private message",error instanceof Error?error.message:"unknown error");
  await ctx.reply("Le message n'a pas pu être enregistré. Réessaie.");return;
 }finally{client.release();}
 let delivered=true;
 try{
  await ctx.telegram.sendMessage(r.telegram_id,"<b>✉️ MESSAGE PRIVÉ — LÜRK CITY</b>\\nDe : <b>"+escapeHtml(p.display_name)+"</b>\\n\\n"+escapeHtml(message)+"\\n\\n<i>Pour répondre : /whisper @"+escapeHtml(ctx.from?.username??"pseudo")+" | ton message</i>",{parse_mode:"HTML"});
 }catch(error){delivered=false;console.warn("[messages] Telegram delivery unavailable",error instanceof Error?error.message:"unknown error");}
 await ctx.reply(delivered?"<b>✉️ Message envoyé à "+escapeHtml(r.display_name)+".</b>":"<b>✉️ Message enregistré.</b> Le joueur doit ouvrir le bot pour recevoir la notification. Il pourra le retrouver dans /inbox.",{parse_mode:"HTML"});
}

export async function inboxCommand(ctx:Context){
 const p=await playerFor(ctx);if(!p){await ctx.reply("Commence par /start pour créer ton personnage.");return;}
 const result=await pool.query<{id:string;display_name:string;username:string|null;body:string;created_at:Date;read_at:Date|null}>(
  "SELECT m.id,p.display_name,p.username,m.body,m.created_at,m.read_at FROM player_messages m JOIN players p ON p.id=m.sender_id WHERE m.receiver_id=$1 ORDER BY m.created_at DESC LIMIT 10",[p.id]);
 if(!result.rows.length){await ctx.reply("<b>📭 Ta boîte de réception est vide.</b>",{parse_mode:"HTML"});return;}
 const lines=result.rows.reverse().map(m=>"<b>"+escapeHtml(m.display_name)+"</b> (@"+escapeHtml(m.username??"sans_pseudo")+")\\n"+escapeHtml(m.body)+"\\n<code>"+new Date(m.created_at).toLocaleString("fr-FR")+"</code>");
 await pool.query("UPDATE player_messages SET read_at=NOW() WHERE receiver_id=$1 AND id=ANY($2::bigint[]) AND read_at IS NULL",[p.id,result.rows.map(m=>m.id)]);
 await ctx.reply("<b>📨 MESSAGES PRIVÉS</b>\\n<code>────────────────────</code>\\n\\n"+lines.join("\\n\\n"),{parse_mode:"HTML"});
}

export async function chatCommand(ctx:Context){
 const p=await playerFor(ctx);if(!p){await ctx.reply("Commence par /start pour créer ton personnage.");return;}
 const {target}=parsePayload(ctx,"chat");
 const username=target.replace(/^@/,"").toLowerCase();
 if(!username){await ctx.reply("Utilisation : /chat @pseudo");return;}
 const other=await pool.query<{id:string;display_name:string;username:string|null}>("SELECT id,display_name,username FROM players WHERE LOWER(username)=LOWER($1)",[username]);
 const o=other.rows[0];if(!o){await ctx.reply("Joueur introuvable.");return;}
 const messages=await pool.query<{sender_id:string;sender_name:string;body:string;created_at:Date}>(
  "SELECT m.sender_id::text,p.display_name sender_name,m.body,m.created_at FROM player_messages m JOIN players p ON p.id=m.sender_id WHERE (m.sender_id=$1 AND m.receiver_id=$2) OR (m.sender_id=$2 AND m.receiver_id=$1) ORDER BY m.created_at DESC LIMIT 12",[p.id,o.id]);
 if(!messages.rows.length){await ctx.reply("Aucun échange avec "+escapeHtml(o.display_name)+". Envoie le premier message avec /whisper @"+escapeHtml(username)+" | ton message.");return;}
 const lines=messages.rows.reverse().map(m=>"<b>"+(m.sender_id===p.id?"Toi":escapeHtml(m.sender_name))+"</b> · <code>"+new Date(m.created_at).toLocaleString("fr-FR")+"</code>\\n"+escapeHtml(m.body));
 await ctx.reply("<b>💬 CONVERSATION AVEC "+escapeHtml(o.display_name.toUpperCase())+"</b>\\n<code>────────────────────</code>\\n\\n"+lines.join("\\n\\n")+"\\n\\n<i>Répondre : /whisper @"+escapeHtml(username)+" | ton message</i>",{parse_mode:"HTML"});
}
