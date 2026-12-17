import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { pool } from "./db.js";

const roles = {
 lawyer: { label: "Avocat", icon: "⚖️", task: "Défendre un dossier juridique", pay: 420, xp: 32, worlds: ["corporate","high_society","citizen","underworld"] },
 doctor: { label: "Médecin", icon: "🩺", task: "Effectuer une consultation", pay: 380, xp: 30, worlds: ["corporate","high_society","citizen","underworld"] },
 journalist: { label: "Journaliste", icon: "📰", task: "Réaliser un reportage", pay: 320, xp: 28, worlds: ["corporate","high_society","citizen","underworld"] },
 trader: { label: "Trader", icon: "📈", task: "Analyser le marché", pay: 460, xp: 34, worlds: ["corporate","high_society","underworld","citizen"] },
 mechanic: { label: "Mécanicien", icon: "🔧", task: "Réparer un véhicule", pay: 350, xp: 30, worlds: ["underworld","corporate","citizen","high_society"] },
 security: { label: "Agent de sécurité", icon: "🛡️", task: "Assurer une mission de protection", pay: 390, xp: 32, worlds: ["high_society","corporate","underworld","citizen"] },
 nurse: { label: "Infirmier", icon: "🩹", task: "Assister une équipe médicale", pay: 340, xp: 28, worlds: ["underworld","high_society","corporate","citizen"] },
 teacher: { label: "Enseignant", icon: "📚", task: "Donner un cours et accompagner un élève", pay: 330, xp: 30, worlds: ["underworld","high_society","corporate","citizen"] },
 engineer: { label: "Ingénieur", icon: "⚙️", task: "Résoudre un problème technique", pay: 480, xp: 36, worlds: ["underworld","high_society","corporate","citizen"] },
 developer: { label: "Développeur", icon: "💻", task: "Livrer une fonctionnalité numérique", pay: 470, xp: 36, worlds: ["underworld","high_society","corporate","citizen"] },
 chef: { label: "Chef cuisinier", icon: "👨‍🍳", task: "Préparer un service en cuisine", pay: 350, xp: 30, worlds: ["underworld","high_society","corporate","citizen"] },
 driver: { label: "Chauffeur", icon: "🚕", task: "Effectuer une course en ville", pay: 310, xp: 26, worlds: ["underworld","high_society","corporate","citizen"] },
 real_estate: { label: "Agent immobilier", icon: "🏠", task: "Organiser une visite immobilière", pay: 430, xp: 34, worlds: ["underworld","high_society","corporate","citizen"] },
 accountant: { label: "Comptable", icon: "🧾", task: "Vérifier les comptes d'une entreprise", pay: 410, xp: 34, worlds: ["underworld","high_society","corporate","citizen"] },
 police: { label: "Policier", icon: "👮", task: "Effectuer une patrouille citoyenne", pay: 400, xp: 34, worlds: ["underworld","high_society","corporate","citizen"] },
 architect: { label: "Architecte", icon: "📐", task: "Concevoir un projet urbain", pay: 450, xp: 35, worlds: ["underworld","high_society","corporate","citizen"] }
} as const;
type Role = keyof typeof roles;
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const xpNeeded=(level:number)=>level*100;
async function getPlayer(ctx:Context) {
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;cash:string;world_class:string|null;display_name:string}>("SELECT id,cash::text,world_class,display_name FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}
function roleKeyboard(){
 return Markup.inlineKeyboard([
  [Markup.button.callback("⚖️ Avocat","profession:choose:lawyer"),Markup.button.callback("🩺 Médecin","profession:choose:doctor")],
  [Markup.button.callback("🩹 Infirmier","profession:choose:nurse"),Markup.button.callback("📚 Enseignant","profession:choose:teacher")],
  [Markup.button.callback("📰 Journaliste","profession:choose:journalist"),Markup.button.callback("📈 Trader","profession:choose:trader")],
  [Markup.button.callback("⚙️ Ingénieur","profession:choose:engineer"),Markup.button.callback("💻 Développeur","profession:choose:developer")],
  [Markup.button.callback("👨‍🍳 Cuisinier","profession:choose:chef"),Markup.button.callback("🚕 Chauffeur","profession:choose:driver")],
  [Markup.button.callback("🏠 Agent immobilier","profession:choose:real_estate"),Markup.button.callback("🧾 Comptable","profession:choose:accountant")],
  [Markup.button.callback("🔧 Mécanicien","profession:choose:mechanic"),Markup.button.callback("🛡️ Sécurité","profession:choose:security")],
  [Markup.button.callback("👮 Policier","profession:choose:police"),Markup.button.callback("📐 Architecte","profession:choose:architect")],
  [Markup.button.callback("🏙️ Menu","quick:menu")]
 ]);
}
export async function professionCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Fais /start d'abord.");return;}
 const arg=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[1]?.toLowerCase();
 if(arg==="work"){await professionWork(ctx);return;}
 if(arg==="cases"){await lawyerCases(ctx);return;}
 if(arg==="defend"){const id=Number(((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[2]);await defendCase(ctx,id);return;}
 const r=await pool.query<{profession:Role;professional_level:number;professional_xp:string;last_task_at:Date|null}>("SELECT profession,professional_level,professional_xp::text,last_task_at FROM player_professions WHERE player_id=$1",[p.id]);
 const profile=r.rows[0];
 if(!profile){await ctx.reply("<b>🎓 CHOISIS TON MÉTIER</b>\nChoisis une profession. Tu pourras gagner de l'argent et de l'expérience en réalisant ses missions.",{parse_mode:"HTML",...roleKeyboard()});return;}
 const role=roles[profile.profession];const needed=xpNeeded(profile.professional_level);
 await ctx.reply("<b>"+role.icon+" "+role.label.toUpperCase()+"</b>\nGrade professionnel : <b>Niveau "+profile.professional_level+"</b>\nProgression : "+profile.professional_xp+" / "+needed+" XP\n\n/profession work — effectuer une mission\n"+(profile.profession==="lawyer"?"/profession cases — dossiers à défendre":""),{parse_mode:"HTML",...Markup.inlineKeyboard([
  [Markup.button.callback("💼 Mission professionnelle","profession:work")],
  ...(profile.profession==="lawyer"?[[Markup.button.callback("⚖️ Dossiers à défendre","profession:cases")]]:[]),
  [Markup.button.callback("🏙️ Menu rapide","quick:menu")]
 ])});
}
async function professionWork(ctx:Context){
 const p=await getPlayer(ctx);if(!p)return;
 const q=await pool.query<{profession:Role;professional_level:number;professional_xp:string;last_task_at:Date|null}>("SELECT profession,professional_level,professional_xp::text,last_task_at FROM player_professions WHERE player_id=$1",[p.id]);
 const prof=q.rows[0];if(!prof){await ctx.reply("Choisis d'abord ton métier avec /profession.");return;}
 const role=roles[prof.profession];
 if(prof.last_task_at&&Date.now()-new Date(prof.last_task_at).getTime()<30*60*1000){const left=Math.ceil((30*60*1000-(Date.now()-new Date(prof.last_task_at).getTime()))/60000);await ctx.reply("⏳ Prochaine mission dans "+left+" min.");return;}
 const reward=role.pay+(prof.professional_level-1)*65;const xp=role.xp;
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const locked=await c.query("SELECT last_task_at FROM player_professions WHERE player_id=$1 FOR UPDATE",[p.id]);
  if(locked.rows[0]?.last_task_at&&Date.now()-new Date(locked.rows[0].last_task_at).getTime()<30*60*1000){await c.query("ROLLBACK");await ctx.reply("⏳ Ta prochaine mission sera disponible dans 30 minutes.");return;}
  await c.query("UPDATE player_professions SET professional_xp=professional_xp+$1,professional_level=LEAST(20,((professional_xp+$1)/100)::int+1),last_task_at=NOW(),updated_at=NOW() WHERE player_id=$2",[xp,p.id]);
  await c.query("UPDATE players SET cash=cash+$1,experience=experience+10,reputation=LEAST(1000,reputation+1) WHERE id=$2",[reward,p.id]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'profession_work',$2::jsonb)",[p.id,JSON.stringify({profession:prof.profession,reward,xp})]);
  await c.query("COMMIT");
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 await ctx.reply("<b>✅ MISSION TERMINÉE</b>\n"+role.task+"\n💰 +"+reward.toLocaleString("fr-FR")+" ₡\n⭐ +"+xp+" XP métier · +10 XP citoyen · +1 réputation",{parse_mode:"HTML",...Markup.inlineKeyboard([[Markup.button.callback("📊 Mon métier","quick:profession")],[Markup.button.callback("🏙️ Menu","quick:menu")]])});
}
async function lawyerCases(ctx:Context){
 const p=await getPlayer(ctx);if(!p)return;
 const r=await pool.query<{id:string;display_name:string;charge:string;hearing_at:Date}>("SELECT c.id,target.display_name,c.charge,c.hearing_at FROM court_cases c JOIN players target ON target.id=c.player_id WHERE c.status='pending' AND c.player_id<>$1 AND target.world_class=$2 AND c.defense_lawyer_player_id IS NULL ORDER BY c.hearing_at ASC LIMIT 8",[p.id,p.world_class]);
 if(!r.rows.length){await ctx.reply("Aucun dossier disponible pour le moment.");return;}
 const buttons=r.rows.map(x=>[Markup.button.callback("Dossier #"+x.id+" · "+x.display_name.slice(0,18),"profession:defend:"+x.id)]);
 await ctx.reply("<b>⚖️ DOSSIERS À DÉFENDRE</b>\nChaque défense rapporte une prime et de l'expérience métier.\n\n"+r.rows.map(x=>"#"+x.id+" · "+esc(x.display_name)+"\n"+esc(x.charge)+" · Audience "+new Date(x.hearing_at).toLocaleString("fr-FR")).join("\n\n"),{parse_mode:"HTML",...Markup.inlineKeyboard([...buttons,[Markup.button.callback("↩️ Retour métier","quick:profession")]])});
}
async function defendCase(ctx:Context,id:number){
 const p=await getPlayer(ctx);if(!p)return;
 if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Dossier invalide.");return;}
 const prof=await pool.query("SELECT 1 FROM player_professions WHERE player_id=$1 AND profession='lawyer'",[p.id]);
 if(!prof.rowCount){await ctx.reply("Seuls les avocats peuvent prendre un dossier.");return;}
 const r=await pool.query<{id:string;charge:string;display_name:string}>("UPDATE court_cases c SET defense_lawyer_player_id=$1 FROM players target WHERE c.id=$2 AND c.player_id=target.id AND c.player_id<>$1 AND target.world_class=$3 AND c.status='pending' AND c.defense_lawyer_player_id IS NULL RETURNING c.id,c.charge,target.display_name",[p.id,id,p.world_class]);
 if(!r.rows[0]){await ctx.reply("Ce dossier n'est plus disponible.");return;}
 await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'lawyer_case_taken',$2::jsonb)",[p.id,JSON.stringify({case_id:id})]);
 await ctx.reply("⚖️ Tu es officiellement l'avocat de "+esc(r.rows[0].display_name)+" dans le dossier #"+id+". Tu recevras ta rémunération à la clôture de l'audience.");
}
export async function professionCallback(ctx:Context){
 const data=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
 if(data.startsWith("profession:choose:")){
  const role=data.split(":")[2] as Role;const p=await getPlayer(ctx);if(!p)return;
  if(!(role in roles)){await ctx.answerCbQuery("Métier invalide.");return;}
  await pool.query("INSERT INTO player_professions(player_id,profession) VALUES($1,$2) ON CONFLICT(player_id) DO NOTHING",[p.id,role]);
  await ctx.answerCbQuery("Métier enregistré.");await professionCommand(ctx);return;
 }
 if(data==="profession:work"){await ctx.answerCbQuery();await professionWork(ctx);return;}
 if(data==="profession:cases"){await ctx.answerCbQuery();await lawyerCases(ctx);return;}
 if(data.startsWith("profession:defend:")){await ctx.answerCbQuery();await defendCase(ctx,Number(data.split(":")[2]));}
}
