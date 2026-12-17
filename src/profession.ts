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
type Mission = { title: string; objective: string };
const missions: Record<Role, Mission[]> = {
 lawyer: [
  {title:"Défense d'urgence",objective:"Étudier les pièces d'un dossier et préparer une stratégie de défense avant l'audience."},
  {title:"Négociation à l'amiable",objective:"Trouver un accord entre deux parties et éviter une procédure longue."},
  {title:"Conseil juridique",objective:"Vérifier un contrat commercial et signaler les clauses risquées à ton client."}
 ],
 doctor: [
  {title:"Consultation prioritaire",objective:"Examiner un patient, établir un diagnostic et proposer un traitement adapté."},
  {title:"Garde médicale",objective:"Prendre en charge plusieurs urgences et stabiliser les patients."},
  {title:"Visite de prévention",objective:"Réaliser un bilan de santé et conseiller un habitant sur sa prévention."}
 ],
 nurse: [
  {title:"Soins post-opératoires",objective:"Préparer le matériel, suivre les constantes et accompagner la convalescence."},
  {title:"Tournée des patients",objective:"Effectuer les soins prescrits et mettre à jour les dossiers médicaux."},
  {title:"Urgence de quartier",objective:"Assister le médecin et organiser la prise en charge d'un blessé."}
 ],
 teacher: [
  {title:"Cours de rattrapage",objective:"Préparer une leçon et aider un élève à combler ses lacunes."},
  {title:"Atelier collectif",objective:"Animer un atelier et évaluer les progrès d'un petit groupe."},
  {title:"Orientation scolaire",objective:"Accompagner un étudiant dans le choix de sa prochaine étape."}
 ],
 journalist: [
  {title:"Enquête de terrain",objective:"Recouper trois témoignages et vérifier une information avant publication."},
  {title:"Reportage économique",objective:"Interroger des commerçants et rédiger un point sur l'activité locale."},
  {title:"Interview exclusive",objective:"Préparer les questions, conduire l'entretien et vérifier les citations."}
 ],
 trader: [
  {title:"Analyse de marché",objective:"Comparer les tendances, mesurer le risque et préparer une recommandation."},
  {title:"Gestion de portefeuille",objective:"Rééquilibrer un portefeuille fictif selon les objectifs d'un client."},
  {title:"Veille financière",objective:"Repérer une variation importante et rédiger une note de marché."}
 ],
 engineer: [
  {title:"Audit technique",objective:"Inspecter une installation et identifier la cause d'une panne."},
  {title:"Optimisation énergétique",objective:"Proposer un réglage qui réduit la consommation d'un bâtiment."},
  {title:"Contrôle qualité",objective:"Tester un prototype et documenter les corrections nécessaires."}
 ],
 developer: [
  {title:"Correction urgente",objective:"Reproduire un bug, corriger le comportement et vérifier la fonctionnalité."},
  {title:"Livraison d'une interface",objective:"Construire un écran accessible et vérifier son affichage sur mobile."},
  {title:"Sécurisation applicative",objective:"Examiner les entrées d'un formulaire et corriger les validations manquantes."}
 ],
 chef: [
  {title:"Service du midi",objective:"Organiser la préparation, coordonner la cuisine et envoyer les commandes."},
  {title:"Menu du jour",objective:"Composer un menu équilibré avec les produits disponibles."},
  {title:"Commande événementielle",objective:"Préparer une commande importante en respectant les délais et la qualité."}
 ],
 driver: [
  {title:"Course urgente",objective:"Prendre en charge un client et le conduire à destination sans retard."},
  {title:"Livraison commerciale",objective:"Acheminer un colis fragile et confirmer sa remise au destinataire."},
  {title:"Navette de quartier",objective:"Effectuer une série de trajets en optimisant l'itinéraire."}
 ],
 real_estate: [
  {title:"Visite immobilière",objective:"Faire visiter un logement, répondre aux questions et recueillir les retours."},
  {title:"Estimation d'un bien",objective:"Comparer les biens du quartier et préparer une estimation argumentée."},
  {title:"Mandat de location",objective:"Vérifier un dossier locataire et organiser la signature du bail."}
 ],
 accountant: [
  {title:"Clôture comptable",objective:"Rapprocher les factures, vérifier les écritures et signaler les écarts."},
  {title:"Audit de trésorerie",objective:"Contrôler les entrées et sorties et produire un état de trésorerie."},
  {title:"Déclaration fiscale",objective:"Préparer les justificatifs et vérifier la cohérence des montants déclarés."}
 ],
 police: [
  {title:"Patrouille préventive",objective:"Effectuer une ronde, dialoguer avec les habitants et signaler les incidents."},
  {title:"Enquête de voisinage",objective:"Recueillir des témoignages et transmettre un rapport circonstancié."},
  {title:"Sécurisation d'un événement",objective:"Organiser les accès et prévenir les troubles pendant un rassemblement."}
 ],
 security: [
  {title:"Protection rapprochée",objective:"Évaluer les risques et accompagner un client pendant son déplacement."},
  {title:"Contrôle d'accès",objective:"Vérifier les autorisations et tenir le registre des visiteurs."},
  {title:"Surveillance de site",objective:"Effectuer une ronde et rédiger un rapport de sécurité."}
 ],
 mechanic: [
  {title:"Diagnostic moteur",objective:"Identifier une panne, commander la pièce adaptée et vérifier la réparation."},
  {title:"Révision complète",objective:"Contrôler les freins, les pneus et les éléments de sécurité d'un véhicule."},
  {title:"Dépannage mobile",objective:"Intervenir sur un véhicule immobilisé et le remettre en état de marche."}
 ],
 architect: [
  {title:"Plan d'aménagement",objective:"Dessiner un plan fonctionnel pour rénover un espace urbain."},
  {title:"Permis de construire",objective:"Vérifier les contraintes du terrain et préparer un dossier de permis."},
  {title:"Projet durable",objective:"Concevoir un bâtiment économe en énergie et adapté au quartier."}
 ]
};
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
 const missionList=missions[prof.profession];const mission=missionList[Math.floor(Math.random()*missionList.length)]!;
 const reward=role.pay+(prof.professional_level-1)*65;const xp=role.xp;
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const locked=await c.query("SELECT last_task_at FROM player_professions WHERE player_id=$1 FOR UPDATE",[p.id]);
  if(locked.rows[0]?.last_task_at&&Date.now()-new Date(locked.rows[0].last_task_at).getTime()<30*60*1000){await c.query("ROLLBACK");await ctx.reply("⏳ Ta prochaine mission sera disponible dans 30 minutes.");return;}
  await c.query("UPDATE player_professions SET professional_xp=professional_xp+$1,professional_level=LEAST(20,((professional_xp+$1)/100)::int+1),last_task_at=NOW(),updated_at=NOW() WHERE player_id=$2",[xp,p.id]);
  await c.query("UPDATE players SET cash=cash+$1,experience=experience+10,reputation=LEAST(1000,reputation+1) WHERE id=$2",[reward,p.id]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'profession_work',$2::jsonb)",[p.id,JSON.stringify({profession:prof.profession,mission:mission.title,objective:mission.objective,reward,xp})]);
  await c.query("COMMIT");
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 await ctx.reply("<b>✅ MISSION TERMINÉE</b>\n"<b>"+mission.title+"</b>\\n"+mission.objective+"\n💰 +"+reward.toLocaleString("fr-FR")+" ₡\n⭐ +"+xp+" XP métier · +10 XP citoyen · +1 réputation",{parse_mode:"HTML",...Markup.inlineKeyboard([[Markup.button.callback("📊 Mon métier","quick:profession")],[Markup.button.callback("🏙️ Menu","quick:menu")]])});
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
