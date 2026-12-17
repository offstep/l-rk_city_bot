import type { Context } from "telegraf";
import { pool } from "./db.js";

type Mode = "talk" | "recruit" | "negotiate";
type Choice = "ask" | "share" | "offer" | "challenge" | "help" | "business" | "prove" | "leave";
type DialogueRow = {
 id:string; player_id:string; npc_id:string; encounter_text:string; status:string;
 action:string|null; outcome:string|null; display_name:string; role:string; temperament:string;
 category:string; influence:number; level:number; reputation:number; charisma:number;
 intelligence:number; negotiation:number; leadership:number; street_smarts:number;
};

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const pick=<T,>(items:T[])=>items[Math.floor(Math.random()*items.length)]!;
const modes:Record<Mode,string>={talk:"discussion",recruit:"recrutement",negotiate:"négociation"};

function optionsFor(e:DialogueRow,turn:number):{id:Choice;label:string}[]{
 const options:{id:Choice;label:string}[]=[];
 if(turn===0) options.push({id:"ask",label:"❓ En savoir plus"});
 options.push({id:"share",label:"🗣️ Parler de mes intentions"});
 if(e.category==="business"||e.category==="corporate"||e.category==="media") options.push({id:"business",label:"💼 Parler affaires"});
 if(e.category==="underworld"||e.category==="cyber"||e.category==="resident") options.push({id:"offer",label:"🤝 Proposer un service"});
 if(e.category==="authority"||/méfiant|hostile|strict/i.test(e.temperament)) options.push({id:"help",label:"🧾 Coopérer / apporter une preuve"});
 if(e.influence>=45||e.reputation>=25) options.push({id:"challenge",label:"♟️ Poser une question directe"});
 if(turn>=1) options.push({id:"prove",label:"⭐ Faire mes preuves"});
 options.push({id:"leave",label:"🚶 Mettre fin à la conversation"});
 return options.slice(0,5).concat(options.includes({id:"leave",label:"🚶 Mettre fin à la conversation"})?[]:[]);
}

function responseFor(e:DialogueRow,choice:Choice,turn:number,mode:Mode){
 const trust=e.reputation+Math.floor(e.influence/5)+e.charisma+e.negotiation;
 const cautious=/méfiant|froid|distant|prudent|hostile/i.test(e.temperament);
 const strong=trust>=55;
 const lines:Record<Choice,string[]> = {
  ask: strong?["« Tu poses les bonnes questions. Mais chaque réponse a un prix. »","« Je peux t'en dire davantage, si tu sais garder ça pour toi. »"]:["« Pourquoi veux-tu savoir ça ? On ne se connaît pas assez. »","« Il y a des choses qu'il vaut mieux découvrir soi-même. »"],
  share: strong?["« Au moins, tu joues cartes sur table. Continue. »","« Je respecte les gens qui savent ce qu'ils veulent. »"]:["« C'est bien de parler. Maintenant, montre-moi que tu le penses. »","« Je t'écoute, mais je ne promets rien. »"],
  offer: ["« Un service peut ouvrir des portes. Explique-moi ce que tu proposes. »","« Je connais peut-être quelqu'un qui aurait besoin de toi. »"],
  business: ["« Parlons chiffres, délais et garanties. Le reste ne m'intéresse pas. »","« Une proposition sérieuse mérite un rendez-vous. Qu'as-tu en tête ? »"],
  help: ["« C'est une attitude plus raisonnable. Je vais t'écouter. »","« Très bien. Commençons par les faits, pas les rumeurs. »"],
  challenge: cautious?["« Tu prends des risques avec tes questions. Choisis mieux tes mots. »"]:["« J'aime les gens qui vont droit au but. Quelle est ta vraie question ? »","« Tu veux une réponse franche ? Alors écoute bien. »"],
  prove: ["« Les actes parleront pour toi. Je vais retenir cette conversation. »","« D'accord. Une occasion se présentera peut-être plus vite que tu ne le crois. »"],
  leave: ["« Nous en resterons là pour aujourd'hui. »"]
 };
 let reply=pick(lines[choice]??lines.share);
 if(cautious&&choice==="challenge") reply="« Tu vas un peu vite. Je n'ai aucune raison de te faire confiance. »";
 if(mode==="recruit"&&choice==="prove") reply="« Tu veux rejoindre mon réseau ? Commence par te rendre utile. Je te contacterai si une place se libère. »";
 if(mode==="negotiate"&&(choice==="business"||choice==="offer")) reply="« Voilà quelque chose de concret. Prépare une proposition et nous reparlerons des conditions. »";
 if(turn>=2&&choice!=="leave"&&strong) reply+=" « Tu as gagné un peu de mon attention. On pourra reprendre cette discussion. »";
 return reply;
}

function keyboard(e:DialogueRow,turn:number){
 const rows=optionsFor(e,turn).map(x=>[{text:x.label,callback_data:`npc:reply:${e.id}:${x.id}`}]);
 return {inline_keyboard:rows};
}

async function load(ctx:Context,id:string){
 if(!ctx.from)return null;
 const q=await pool.query<DialogueRow>(
  `SELECT c.id,c.player_id,c.npc_id,c.encounter_text,c.status,c.action,c.outcome,
   n.display_name,n.role,n.temperament,n.category,n.influence,
   p.level,p.reputation,p.charisma,p.intelligence,p.negotiation,p.leadership,p.street_smarts
   FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id
   JOIN players p ON p.id=c.player_id
   WHERE c.id=$1 AND p.telegram_id=$2`,[id,ctx.from.id]);
 return q.rows[0]??null;
}
function turns(e:DialogueRow){return (e.outcome??"").split("\n").filter(Boolean).length;}

export async function npcDialogueStart(ctx:Context,mode:Mode,id:string){
 const e=await load(ctx,id);
 if(!e){await ctx.answerCbQuery("Cette rencontre n'est plus disponible.",{show_alert:true});return;}
 if(e.status!=="open"){await ctx.answerCbQuery("Cette conversation est terminée.",{show_alert:true});return;}
 const opening=mode==="talk"
  ? `« Tu voulais me parler ? Je t'écoute. »`
  : mode==="recruit"
   ? `« Tu souhaites rejoindre mon réseau ? Dis-moi d'abord ce que tu peux apporter. »`
   : `« Tu veux négocier avec moi ? Très bien. Qu'as-tu à proposer ? »`;
 await pool.query("UPDATE npc_conversations SET action=$2,outcome=COALESCE(outcome,'') WHERE id=$1",[id,mode]);
 await ctx.answerCbQuery("Conversation ouverte.");
 await ctx.editMessageText(`🤖 <b>${esc(e.display_name.toUpperCase())} — ${modes[mode].toUpperCase()}</b>\n\n<b>${esc(e.display_name)} :</b> ${esc(opening)}\n\n<i>La discussion reste ouverte. Tes choix influencent les réponses suivantes.</i>\n\n<b>Que fais-tu ?</b>`,{parse_mode:"HTML",reply_markup:keyboard(e,0)});
}

export async function npcDialogueReply(ctx:Context,id:string,choice:Choice){
 const e=await load(ctx,id);
 if(!e){await ctx.answerCbQuery("Conversation introuvable.",{show_alert:true});return;}
 if(e.status!=="open"){await ctx.answerCbQuery("Cette conversation est déjà terminée.",{show_alert:true});return;}
 const mode=(e.action==="recruit"||e.action==="negotiate"?e.action:"talk") as Mode;
 const turn=turns(e);
 if(choice==="leave"){
  await pool.query("UPDATE npc_conversations SET status='closed',closed_at=NOW(),outcome=COALESCE(outcome,'') || $2 WHERE id=$1 AND status='open'",[id,"\nJoueur : met fin à la conversation."]);
  await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,'dialogue_closed',$2,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1",[id,"Fin de conversation après "+turn+" échange(s)."]);
  await ctx.answerCbQuery("Conversation terminée.");
  await ctx.editMessageText(`🤖 <b>${esc(e.display_name.toUpperCase())}</b>\n\nLa conversation prend fin après <b>${turn} échange(s)</b>.\n\n<i>Ton historique avec ce personnage est conservé. Tu pourras revenir lui parler plus tard.</i>`,{parse_mode:"HTML"});
  return;
 }
 const reply=responseFor(e,choice,turn,mode);
 const labels:Record<Choice,string>={ask:"En savoir plus",share:"Parler de mes intentions",offer:"Proposer un service",challenge:"Poser une question directe",help:"Coopérer / apporter une preuve",business:"Parler affaires",prove:"Faire mes preuves",leave:"Partir"};
 const transcript=`\nJoueur : ${labels[choice]}\n${e.display_name} : ${reply}`;
 const delta=choice==="help"||choice==="prove"?1:choice==="challenge"&&/méfiant|hostile/i.test(e.temperament)?-1:0;
 await pool.query("UPDATE npc_conversations SET outcome=COALESCE(outcome,'') || $2 WHERE id=$1 AND status='open'",[id,transcript]);
 if(delta) await pool.query("UPDATE players SET reputation=GREATEST(0,LEAST(100,reputation+$2)) WHERE id=$1",[e.player_id,delta]);
 await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,'dialogue_turn',$2,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1",[id,labels[choice]+" — "+reply]);
 await ctx.answerCbQuery("Réponse envoyée.");
 const refreshed={...e,outcome:(e.outcome??"")+transcript};
 const nextTurn=turn+1;
 await ctx.editMessageText(`🤖 <b>${esc(e.display_name.toUpperCase())}</b>\n\n<b>Toi :</b> ${esc(labels[choice])}\n<b>${esc(e.display_name)} :</b> ${esc(reply)}\n\n${delta?`<b>Réputation :</b> ${delta>0?"+":""}${delta}\n\n`:""}<i>Échange ${nextTurn} · Conversation toujours ouverte</i>\n\n<b>Comment poursuis-tu ?</b>`,{parse_mode:"HTML",reply_markup:keyboard(refreshed,nextTurn)});
}
