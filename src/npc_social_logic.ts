export type DialogueChoice = "ask"|"share"|"offer"|"challenge"|"help"|"business"|"prove"|"draw_weapon"|"deescalate"|"observe"|"ask_witness"|"call_security";
export type RelationshipDelta = {trust:number;respect:number;affinity:number;fear:number};
export type ReplyContext = {
 npcName:string;role:string;temperament:string;category:string;choice:DialogueChoice;
 mode:"talk"|"recruit"|"negotiate";turn:number;worldClass:string|null;districtName:string|null;
 playerReputation:number;charisma:number;negotiation:number;leadership:number;streetSmarts:number;
 trust:number;respect:number;affinity:number;fear:number;influence:number;memories:string[];
};
const pick=(values:string[])=>values[Math.floor(Math.random()*values.length)]!;
const cautious=(temperament:string)=>/méfiant|froid|distant|prudent|hostile|calculateur/i.test(temperament);
const worlds:Record<string,string>={
 underworld:"les réseaux de l'ombre",high_society:"les cercles de la haute société",
 corporate:"les affaires et les entreprises",citizen:"la vie du quartier"
};
export function relationshipDelta(choice:DialogueChoice,temperament:string):RelationshipDelta{
 const guarded=cautious(temperament);
 switch(choice){
  case "ask":return {trust:guarded?0:1,respect:1,affinity:0,fear:0};
  case "share":return {trust:guarded?0:2,respect:1,affinity:2,fear:0};
  case "offer":return {trust:1,respect:2,affinity:0,fear:0};
  case "business":return {trust:2,respect:2,affinity:0,fear:0};
  case "help":return {trust:4,respect:3,affinity:1,fear:0};
  case "prove":return {trust:2,respect:4,affinity:1,fear:0};
  case "challenge":return guarded?{trust:-3,respect:1,affinity:-1,fear:2}:{trust:1,respect:2,affinity:0,fear:0};
  case "draw_weapon":return {trust:-10,respect:-6,affinity:-8,fear:20};
  case "deescalate":return {trust:4,respect:3,affinity:1,fear:-6};
  case "observe":return {trust:0,respect:2,affinity:0,fear:0};
  case "ask_witness":return {trust:1,respect:2,affinity:0,fear:0};
  case "call_security":return {trust:0,respect:0,affinity:-1,fear:4};
 }
}
export function buildNpcReply(c:ReplyContext):string{
 const guarded=cautious(c.temperament);
 const influence=c.playerReputation+Math.floor(c.charisma/2)+c.negotiation+Math.floor(c.leadership/3);
 const trusted=c.trust>=20||influence>=65;
 const world=c.worldClass?worlds[c.worldClass]??"la ville":"la ville";
 const place=c.districtName? ` Ici, à ${c.districtName}, `:" ";
 const memory=c.memories[0];
 const memoryNudge=memory&&c.turn>0?pick([
  "Je n'ai pas oublié ce que tu as fait la dernière fois.",
  "Tes actes précédents comptent toujours dans cette discussion."
 ]):"";
 const lines:Record<DialogueChoice,string[]>={
  ask:trusted?["Tu poses les bonnes questions. Je vais te donner un peu plus de contexte.","Je peux t'en dire davantage. Mais réfléchis à ce que tu feras de cette information."]:["Pourquoi veux-tu savoir ça ? On ne se connaît pas assez.","Il y a des choses qu'il vaut mieux découvrir soi-même. Commence par me dire ce que tu cherches."],
  share:trusted?["Au moins, tu joues cartes sur table. Je peux travailler avec quelqu'un comme ça.","Je respecte les gens qui savent ce qu'ils veulent. Parlons franchement."]:["C'est bien de parler. Maintenant, montre-moi que tu le penses.","Je t'écoute, mais je ne promets rien. Les paroles ne suffisent pas."],
  offer:["Un service peut ouvrir des portes. Explique-moi ce que tu proposes concrètement.","Je connais peut-être quelqu'un qui aurait besoin de toi. Mais je veux des garanties."],
  business:["Parlons chiffres, délais et garanties. Le reste ne m'intéresse pas.","Une proposition sérieuse mérite un rendez-vous. Qu'as-tu en tête ?"],
  help:["C'est une attitude plus raisonnable. Je vais en tenir compte.","Très bien. Commençons par les faits, pas les rumeurs."],
  challenge:guarded?["Tu prends des risques avec tes questions. Choisis mieux tes mots.","Tu veux me mettre à l'épreuve ? Ce n'est peut-être pas le meilleur endroit pour ça."]:["J'aime les gens qui vont droit au but. Quelle est ta vraie question ?","Tu veux une réponse franche ? Alors écoute bien."],
  prove:["Les actes parleront pour toi. Je vais retenir cette conversation.","D'accord. Une occasion se présentera peut-être plus vite que tu ne le crois."],
  draw_weapon:["Tu viens de franchir une limite. Range ça, maintenant.","Tu crois vraiment que brandir une arme va régler cette conversation ?"],
  deescalate:["C'est mieux. On peut encore parler calmement.","Tu as fait le bon choix. Reprenons depuis le début."],
  observe:["Tu prends le temps de regarder autour de toi. C'est plus prudent que de tirer des conclusions trop vite.","Tu observes les réactions et les détails du lieu avant de répondre."],
  ask_witness:["Je ne veux pas être mêlé à ça… mais j'ai remarqué quelque chose.","Je peux te dire ce que j'ai vu, mais ne cite pas mon nom."],
  call_security:["La sécurité est prévenue. Restons calmes et laissons les agents clarifier la situation.","Les agents arrivent pour séparer les personnes et recueillir les versions."]
 };
 let reply=pick(lines[c.choice]);
 if(c.mode==="recruit"&&c.choice==="prove")reply=trusted?"Tu as déjà montré une certaine constance. Je peux envisager de te confier une première tâche.":"Tu veux faire tes preuves ? Très bien. Je jugerai tes actes, pas tes promesses. Commence par te rendre utile et ne mets personne en danger.";
 if(c.npcName.toLowerCase().includes("dembe")&&c.choice==="prove")reply="Alors fais preuve de discernement. Aide quelqu'un sans rien attendre en retour. C'est ainsi que je saurai qui tu es.";
 if(c.choice==="draw_weapon")reply=c.npcName.toLowerCase().includes("dembe")?"Dembe ne hausse même pas la voix : « Range cette arme. Je ne veux pas que quelqu'un soit blessé. Si tu la gardes pointée, cette conversation est terminée. »":"L'atmosphère se glace. Ton interlocuteur recule et considère désormais ta présence comme une menace.";
 if(c.choice==="deescalate")reply=c.npcName.toLowerCase().includes("dembe")?"Dembe relâche légèrement ses épaules : « Merci. Le courage, c'est aussi savoir retenir sa main. Maintenant, parle-moi. »":"La tension retombe légèrement. Ton interlocuteur accepte de reprendre la discussion.";
 if(c.mode==="negotiate"&&(c.choice==="business"||c.choice==="offer"))reply=trusted?"Ta proposition mérite une vraie discussion. Nous pouvons parler des conditions.":"Prépare une proposition claire et des garanties. Nous reparlerons des conditions.";
 if(c.choice==="help"&&c.category==="authority")reply="Ta coopération est notée. Je vais vérifier les éléments avant de me prononcer.";
 if(c.choice==="business"&&c.category==="underworld")reply="Les affaires ne se règlent pas avec des promesses. Qui prend le risque et qu'est-ce que chacun y gagne ?";
 if(c.choice==="offer"&&c.category==="resident")reply="Un coup de main peut compter dans ce quartier. Dis-moi exactement ce que tu es prêt à faire.";
 if(c.worldClass&&c.turn===0)reply+=` Je sais que tu évolues dans ${world}.`;
 if(c.districtName&&c.turn===0)reply+=` ${place.trim()}les nouvelles vont vite.`;
 if(memoryNudge)reply+=` ${memoryNudge}`;
 if(c.fear>=30)reply+=" Je préfère toutefois que nous gardions nos distances.";
 else if(c.affinity>=30)reply+=" Je commence à apprécier nos échanges.";
 else if(c.respect>=30)reply+=" Tu as gagné mon respect, ce qui n'arrive pas souvent.";
 if(c.turn>=2&&c.leadership>=35)reply+=" Tu prends naturellement les choses en main. Je l'ai remarqué.";
 if(c.streetSmarts>=35&&c.choice==="challenge")reply+=" Tu sais lire entre les lignes. C'est rare.";
 if(c.charisma>=40&&c.choice==="share")reply+=" Tu sais trouver les mots, je te l'accorde.";
 if(c.influence>=75&&c.choice==="business")reply+=" Ton poids dans la ville peut rendre cet accord intéressant.";
 return reply;
}
