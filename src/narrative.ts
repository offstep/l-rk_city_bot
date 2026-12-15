import type { Context } from "telegraf";
import { pool } from "./db.js";

type CrimeKind = "robbery" | "cyber" | "heist";
const safe=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const choose = <T,>(items:T[]):T => items[Math.floor(Math.random()*items.length)]!;
const pick = (items:string[]) => choose(items);
const lines = {
 time:["À l'aube","Sous la pluie de minuit","À l'heure de pointe","Dans le calme trompeur du dimanche","Alors que les néons s'allument","Au cœur d'une nuit sans lune","Pendant une matinée électrique","À la sortie des bureaux"],
 weather:["la pluie frappe les vitres","un vent froid traverse les avenues","une chaleur lourde colle aux façades","un brouillard avale les toits","les enseignes colorées tremblent dans les flaques","un orage gronde au-dessus du port"],
 district:["du Financial District","de Neon Heights","du Vieux-Port","des ruelles de Black Alley","du quartier Central","des hauteurs de Crystal Bay","du marché de South Gate","du secteur industriel"],
 crowd:["les taxis klaxonnent sans patience","les commerçants ferment leurs rideaux","des étudiants débattent devant un café","un livreur traverse la place en courant","les conversations s'éteignent à ton passage","les écrans géants diffusent les dernières nouvelles","un groupe de touristes cherche son chemin"],
 rumors:["un dirigeant préparerait une annonce surprise","une société chercherait discrètement des investisseurs","un témoin aurait changé sa version des faits","un réseau influent serait en pleine réorganisation","une fortune anonyme aurait changé de mains","un journaliste enquêterait sur un marché public","un recrutement important serait sur le point d'ouvrir","une alliance inattendue ferait parler les salons"],
 witnesses:["« Je n'ai rien vu, et je préfère que ça reste ainsi. »","« Cette ville a deux visages. Tu viens de voir le mauvais. »","« Pose tes questions ailleurs. Ici, les murs ont des oreilles. »","« Je peux te donner un nom, pas une adresse. »","« Tout le monde connaît la rumeur. Personne ne veut être le premier à parler. »","« Reviens demain. Les langues se délient après le café. »"],
 journalists:["Notre rédaction confirme qu'une enquête est en cours, sans préjuger de ses conclusions.","La mairie promet la transparence, mais plusieurs questions restent sans réponse.","Les marchés ont réagi à une annonce que les dirigeants refusent encore de commenter.","Un nouveau témoignage relance le débat public à LÜRK CITY.","La prudence reste de mise : les informations disponibles sont encore fragmentaires."],
 lawyers:["Maître, chaque mot compte. Avant de répondre, demandons à consulter le dossier complet.","Vous avez le droit de garder le silence pendant cette audition fictive. Je vous conseille de ne rien improviser.","Je vais demander un délai et examiner les pièces. Nous ne signerons rien dans la précipitation.","Une accusation n'est pas une condamnation. Nous allons distinguer les faits, les preuves et les rumeurs.","Je peux vous représenter dans cette affaire de jeu, mais aucune conversation ne remplace un avocat réel."],
 police:["Police de LÜRK CITY : veuillez rester disponible pour une audition dans le cadre de cette enquête fictive.","Le commissariat confirme l'ouverture d'une enquête. Aucun commentaire supplémentaire ne sera fait pour le moment.","Votre nom apparaît dans un rapport. Vous pouvez demander à être assisté par un conseil.","Une patrouille sécurise le secteur. Merci de suivre les consignes des agents dans cette scène.","Le dossier est transmis au parquet fictif. La suite dépendra des éléments recueillis."],
 corporate:["Le conseil d'administration attend votre décision avant la clôture du marché.","Votre directrice financière réclame une validation écrite du budget.","Un investisseur souhaite obtenir un rendez-vous confidentiel avec vous.","Les salariés attendent des réponses après l'annonce de la restructuration.","Le service juridique a signalé une clause à examiner avant signature."],
 underworld:["Un intermédiaire vous fait parvenir une enveloppe sans signature.","Dans les arrière-salles, votre nom circule avec prudence.","Un ancien contact réapparaît après plusieurs semaines de silence.","Le réseau attend de savoir si vous êtes fiable avant de vous confier davantage.","Une dette ancienne refait surface au pire moment."],
 replies:["« Je t'écoute. Mais ne me fais pas perdre mon temps. »","« Tu veux une réponse ou tu veux la vérité ? Ce n'est pas toujours pareil. »","« Je peux arranger une rencontre. Le reste dépendra de toi. »","« Pas au téléphone. On parlera quand tu seras en ville. »","« Tu as ma parole. Pour le reste, lis les petites lignes. »","« Je ne confirme ni ne démens. Tu connais la règle. »","« Très bien. Envoie-moi le dossier et je te répondrai. »","« Tu arrives tard. La décision a déjà commencé à se prendre. »"],
};
const crimeOpen:Record<CrimeKind,string[]> = {
 robbery:["La ville retient son souffle. Dans le scénario, ton équipe arrive au moment où tout peut basculer.","Un silence étrange tombe sur le décor fictif. Chacun attend ton signal, sans savoir comment la scène va finir.","La tension monte dans cette histoire inventée. Une décision va déterminer la suite."],
 cyber:["Un écran fictif s'allume dans la pièce. Le défi est entièrement simulé : aucun vrai réseau ni compte n'est concerné.","Le tableau de bord imaginaire affiche une alerte. Tu dois résoudre le défi narratif avant la fin du compte à rebours.","Une interface de jeu affiche des indices contradictoires. La réussite dépend de tes choix dans cette fiction."],
 heist:["Les membres de l'équipe se retrouvent autour d'une table. Le dossier est incomplet, les avis divergent et le temps presse.","Le grand scénario commence. Chaque personnage a ses propres intérêts et personne ne connaît encore le dénouement.","La ville poursuit sa nuit pendant que votre équipe entre dans une histoire à plusieurs embranchements."]
};
const crimePressure=["Une sirène lointaine traverse le quartier. Personne ne sait si elle est liée à votre histoire.","Un visage inconnu apparaît dans le décor. L'équipe hésite : simple figurant ou complication narrative ?","Un message tombe au mauvais moment et remet en question les certitudes du groupe.","Le silence devient pesant. Les conséquences de la dernière décision se font sentir.","Un témoin fictif change soudainement sa version. Le scénario prend une tournure inattendue."];
const crimeEnd=["Au petit matin, la ville ne parle que de cette affaire fictive. Les versions se contredisent déjà.","Le dossier est refermé, mais plusieurs personnages n'ont pas dit leur dernier mot.","La tension retombe lentement. Une nouvelle page de ton histoire vient de s'écrire.","Dans les rues, les rumeurs courent plus vite que les faits. Ton prochain choix aura un prix."];
const legalTopics=["une convocation","un contrat commercial","un litige entre associés","une accusation fictive","une succession","une rupture de partenariat","une audience","une demande de réparation"];
const legalQuestions=["Avez-vous reçu un document officiel ou seulement un message ?","Existe-t-il un contrat signé par les deux parties ?","Qui peut confirmer votre version des faits ?","Souhaitez-vous contester les faits ou négocier un accord ?","Avez-vous conservé les échanges et les pièces du dossier ?"];
const legalDisclaimers="Cette scène est un dialogue fictif de LÜRK CITY, pas un conseil juridique réel. Pour une affaire réelle, consulte un avocat qualifié.";

export function crimeNarration(kind:CrimeKind,stage:number,title:string,success:boolean){
 const opening=choose(crimeOpen[kind]);
 const pressure=choose(crimePressure);
 const ending=choose(crimeEnd);
 const result=success?choose(["Le choix porte ses fruits dans le jeu. Un membre de l'équipe laisse échapper un sourire nerveux.","La scène évolue en votre faveur, mais rien n'est encore acquis.","Un élément inattendu vous donne un léger avantage narratif."]):choose(["Le scénario se retourne contre l'équipe. La confiance vacille.","Une complication fictive fait échouer cette partie du plan.","Le groupe perd le contrôle de la situation et doit en assumer les conséquences."]);
 return `<b>🎞️ ${title.toUpperCase()} · ACTE ${stage}</b>\n\n${opening}\n\n${pressure}\n\n${result}\n\n${ending}`;
}
export async function sceneCommand(ctx:Context){
 if(!ctx.from)return;
 const r=await pool.query<{display_name:string;district_name:string|null;social_path:string;level:number}>(`SELECT p.display_name, d.name district_name, p.social_path,p.level FROM players p LEFT JOIN districts d ON d.id=p.district_id WHERE p.telegram_id=$1`,[ctx.from.id]);
 const p=r.rows[0];if(!p){await ctx.reply("Commence par /start pour entrer dans LÜRK CITY.");return;}
 const role=p.social_path==="underworld"?pick(lines.underworld):p.social_path==="high_society"?pick(lines.corporate):pick(lines.crowd);
 const rumor=pick(lines.rumors);
 const text=`<b>🌆 CHRONIQUE DE LA VILLE</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n\n<i>${pick(lines.time)}, ${pick(lines.weather)}.</i>\n\n${pick(lines.district)} : ${pick(lines.crowd)}.\n\n<b>À proximité</b>\n${role}\n\n<b>Conversation surprise</b>\n« ${pick(lines.replies)} »\n\n<b>Rumeur du jour</b>\nOn raconte que ${rumor}.\n\n<code>SCÈNE GÉNÉRÉE SANS IA · ${safe(p.display_name)}</code>`;
 await ctx.reply(text,{parse_mode:"HTML"});
}
export async function lawyerCommand(ctx:Context){
 if(!ctx.from)return;
 const r=await pool.query<{display_name:string;level:number}>(`SELECT display_name,level FROM players WHERE telegram_id=$1`,[ctx.from.id]);
 const p=r.rows[0];if(!p){await ctx.reply("Commence par /start.");return;}
 const topic=pick(legalTopics);
 const text=`<b>⚖️ CABINET JURIDIQUE · LÜRK CITY</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n\n<b>Maître Éléonore Vasseur</b>\nAvocate fictive · Droit des affaires et défense pénale\n\n« ${pick(lines.lawyers)} »\n\n<b>Dossier du jour : ${topic}</b>\n${pick(legalQuestions)}\n\n<i>${pick(lines.replies)}</i>\n\n<code>${legalDisclaimers}</code>`;
 await ctx.reply(text,{parse_mode:"HTML"});
}
export async function dialogueCommand(ctx:Context){
 const topic=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1).join(" ").toLowerCase();
 let poolLines=lines.replies;let label="RENCONTRE EN VILLE";
 if(topic.includes("police")||topic.includes("enquête")){poolLines=lines.police;label="COMMISSARIAT";}
 else if(topic.includes("journal")||topic.includes("presse")){poolLines=lines.journalists;label="RÉDACTION";}
 else if(topic.includes("entreprise")||topic.includes("patron")){poolLines=lines.corporate;label="BUREAU DE DIRECTION";}
 else if(topic.includes("rue")||topic.includes("gang")){poolLines=lines.underworld;label="CONTACT DE LA RUE";}
 await ctx.reply(`<b>💬 ${label}</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n\n« ${pick(poolLines)} »\n\n<i>${pick(lines.witnesses)}</i>\n\n${pick(lines.replies)}`,{parse_mode:"HTML"});
}
export async function unknownCommandReply(ctx:Context){
 const options=["Je ne connais pas cette commande. Le standard de la ville te conseille /menu ou /help.","Cette demande n'est pas enregistrée dans le système municipal. Essaie /help.","« Mauvais numéro », répond l'opérateur. Consulte /menu pour retrouver les services disponibles.","Le message arrive au mauvais service. Ouvre /menu et choisis le bon interlocuteur."];
 await ctx.reply(pick(options));
}
