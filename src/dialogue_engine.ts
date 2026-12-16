export type DialogueIntent = "greeting" | "work" | "money" | "help" | "trust" | "threat" | "rumor" | "business" | "personal" | "farewell" | "general";
export type DialogueProfile = {
  name: string; role: string; category: string; temperament: string;
  influence: number; playerReputation: number; charisma: number; negotiation: number;
  affinity: number; previousTopic?: string | null;
};
export type DialogueResult = { intent: DialogueIntent; topic: string; text: string; affinityDelta: number };

const banks: Record<string, {open:string[]; answer:string[]; close:string[]}> = {
 resident: {
  open:["Je t'ai remarqué dans le quartier.","Les nouvelles vont vite ici.","Je peux te consacrer une minute.","On finit toujours par recroiser les mêmes visages.","J'espère que tu viens avec une bonne raison.","J'ai entendu ton nom ces derniers temps.","La ville est petite quand on sait regarder.","Tu veux me demander quelque chose ?"],
  answer:["Les gens parlent, mais peu savent vraiment ce qui se passe.","Je connais quelqu'un qui pourrait t'orienter.","Ne prends pas chaque rumeur pour une vérité.","Il faut parfois rendre service avant d'en demander un.","Je peux te donner un avis, pas une garantie.","Tu devrais observer davantage avant de te décider.","Certains détails ne se racontent pas dans la rue.","Je retiens ce que tu viens de me dire."],
  close:["Repasse quand tu auras du nouveau.","Prends soin de toi, la ville change vite.","Je garde ça dans un coin de ma tête.","On en reparlera peut-être.","Bonne route à toi.","Ne me fais pas regretter cette conversation."]
 },
 corporate: {
  open:["Je dispose de peu de temps, allons à l'essentiel.","Votre dossier a attiré mon attention.","Les résultats parlent mieux que les promesses.","Je vous écoute, mais soyez précis.","Chaque partenariat commence par une discussion.","Votre réputation vous précède, dans un sens comme dans l'autre.","Je peux envisager une rencontre plus formelle.","Parlons objectifs et responsabilités."],
  answer:["Une proposition sérieuse doit tenir compte du risque et du calendrier.","Je peux transmettre votre demande au comité.","Montrez-moi des résultats mesurables et nous reparlerons.","La confiance se construit avec de la constance.","Je ne signe rien sur une simple poignée de main.","Il existe peut-être une place pour votre profil.","Je préfère un engagement clair à une promesse spectaculaire.","Votre approche mérite un examen plus approfondi."],
  close:["Faites suivre un dossier propre.","Nous reprendrons après vérification.","Je note votre démarche.","La prochaine étape dépendra de vos résultats.","Merci pour votre franchise.","Gardons un canal ouvert."]
 },
 high_society: {
  open:["Les apparences comptent, mais elles ne font pas tout.","Je connais votre nom. Je cherche encore à savoir ce qu'il signifie.","Une invitation se mérite parfois davantage qu'une fortune.","Je vous en prie, asseyez-vous.","Les bonnes relations valent autant que les actifs.","Je vous accorde quelques instants.","Dans certains cercles, tout se sait avant même d'être annoncé.","Vous semblez vouloir accéder à un autre monde."],
  answer:["Le carnet d'adresses ne remplace pas le jugement.","Je peux vous présenter, pas vous garantir un accueil.","La discrétion est une monnaie rare.","Votre ambition est visible. Votre patience l'est moins.","Il faudra montrer que vous comprenez les codes.","Je connais une personne qui pourrait vous recevoir.","La loyauté se mesure lorsque les intérêts divergent.","Ne confondez pas proximité et confiance."],
  close:["Nous nous reverrons lors d'une réception.","Je vous ferai peut-être signe.","Ne brûlez pas les étapes.","Une porte entrouverte n'est pas une invitation permanente.","Je retiendrai votre nom.","Bonne continuation."]
 },
 underworld: {
  open:["Parle bas. Les murs ont parfois des oreilles.","Tu sais à qui tu t'adresses ?","Je n'aime pas perdre mon temps.","Tu as trente secondes.","La confiance ne se réclame pas, elle se prouve.","J'ai entendu parler de toi. Pas toujours en bien.","Ici, chacun protège ses intérêts.","Dis ce que tu as à dire."],
  answer:["Les paroles ne valent rien sans actes.","Je peux faire passer un message, rien de plus.","Tu n'as pas encore fait tes preuves.","Il y a des gens qu'il vaut mieux ne pas décevoir.","Je vais réfléchir à ce que tu proposes.","Une dette finit toujours par être réclamée.","Tu viens de gagner un peu de mon attention.","Ne prends pas mon calme pour une faiblesse."],
  close:["La conversation s'arrête ici.","On te recontactera si nécessaire.","Ne prononce pas mon nom ailleurs.","Reviens avec quelque chose de concret.","Tu sais où me trouver.","Garde la tête froide."]
 },
 authority: {
  open:["Je vais vous demander de rester calme.","Vous avez quelque chose à déclarer ?","Je peux répondre dans les limites de ma fonction.","Votre nom apparaît dans un rapport.","Expliquez-moi pourquoi vous êtes ici.","Je vous écoute. Soyez cohérent.","Je préfère les faits aux rumeurs.","Cette conversation peut être consignée."],
  answer:["Je vais vérifier les éléments avant de conclure.","Vous pouvez transmettre les informations dont vous disposez.","Ne cherchez pas à influencer une procédure.","Votre coopération sera notée.","Je ne peux pas commenter une enquête en cours.","Restez disponible si nous avons d'autres questions.","Une déclaration contradictoire soulève forcément des doutes.","Je prends note de votre version."],
  close:["Vous pouvez disposer pour le moment.","Nous vous contacterons si nécessaire.","Ne quittez pas la ville sans mettre vos affaires en ordre.","Merci de votre coopération.","La procédure suit son cours.","Bonne journée."]
 },
 media: {
  open:["Je prépare un sujet sur les changements de la ville.","Vous acceptez de répondre à quelques questions ?","Je cherche un témoignage qui ne soit pas une publicité.","Les habitants ont envie de comprendre ce qui se passe.","Votre point de vue pourrait intéresser nos lecteurs.","Je peux protéger mes sources, selon les circonstances.","Je vérifie toujours avant de publier.","Qu'avez-vous réellement vu ?"],
  answer:["Une information doit pouvoir être recoupée.","Je ne publierai pas une accusation sans preuve.","Votre témoignage apporte un angle intéressant.","Je peux garder votre identité confidentielle.","Les lecteurs veulent des faits, pas des slogans.","Je vais chercher une seconde source.","Cette histoire mérite une enquête plus longue.","Je préfère attendre plutôt que publier trop vite."],
  close:["Je vous recontacterai après vérification.","Merci pour votre temps.","N'hésitez pas à m'envoyer un élément vérifiable.","Je garde mon carnet ouvert.","L'article ne sortira pas avant recoupement.","À bientôt."]
 },
 business: {
  open:["Je cherche des partenaires fiables.","Le commerce local traverse une période intéressante.","Vous avez déjà travaillé dans ce secteur ?","Je peux vous montrer les chiffres.","Une bonne affaire doit profiter aux deux parties.","J'ai besoin de quelqu'un de régulier.","Vous arrivez au bon moment.","Parlons de ce que chacun peut apporter."],
  answer:["Je peux envisager un essai limité.","Les marges sont serrées, mais il y a une opportunité.","Je préfère commencer petit et mesurer le résultat.","Votre expérience peut nous être utile.","Je vais comparer votre proposition aux autres offres.","Il me faut une garantie sur les délais.","On peut négocier les conditions.","Je ne veux pas d'un partenaire fantôme."],
  close:["Envoyez-moi votre proposition.","On fait le point après la prochaine échéance.","Je garde votre contact.","Revenez avec des chiffres précis.","On peut tenter quelque chose.","Merci, je vous tiens au courant."]
 },
 cyber: {
  open:["J'ai vu passer une anomalie dans les données de la ville.","Tu veux parler technique ou conséquences ?","Je ne partage pas mes conclusions sans contexte.","Les traces numériques racontent rarement toute l'histoire.","J'ai besoin de savoir ce que tu cherches.","Une information vaut surtout par sa source.","Je peux examiner un indice public.","Ne confonds pas vitesse et précision."],
  answer:["Je peux vérifier la cohérence de cette information.","Il manque encore une pièce au puzzle.","Je préfère documenter avant de tirer une conclusion.","Ce signal peut avoir plusieurs explications.","Je peux te montrer comment lire le rapport public.","Je ne vais pas inventer une certitude.","Garde une copie des éléments vérifiables.","Je vais comparer avec les incidents précédents."],
  close:["Je te recontacte après analyse.","Ne diffuse rien avant vérification.","On en reparle quand les données seront complètes.","Merci pour le signalement.","Je garde cette piste.","Fin de transmission."]
 },
 specialist: {
  open:["Je peux t'aider si tu poses la bonne question.","Chaque problème a plusieurs angles.","Je vais avoir besoin de détails.","Je ne promets pas de solution immédiate.","Explique-moi ce que tu veux obtenir.","Tu as déjà essayé quelque chose ?","Je préfère comprendre avant de répondre.","Voyons ce qui est réellement possible."],
  answer:["La meilleure option dépend de tes contraintes.","Je peux te donner une piste, pas faire le travail à ta place.","Il faut distinguer le symptôme de la cause.","On peut avancer étape par étape.","Je vais comparer les possibilités.","Ton raisonnement tient, mais il manque une vérification.","Je peux t'orienter vers la bonne personne.","N'écarte pas les conséquences à long terme."],
  close:["Reviens avec le résultat de tes recherches.","On pourra approfondir plus tard.","Je te laisse y réfléchir.","Garde ces éléments pour la suite.","Bonne chance pour la prochaine étape.","À une prochaine fois."]
 }
};

const intentRules: [DialogueIntent, RegExp, string][] = [
 ["greeting",/\b(salut|bonjour|bonsoir|yo|hello|hey|coucou)\b/i,"salutations"],
 ["work",/\b(job|travail|emploi|recrut|poste|embauche|carrière|carriere)\b/i,"travail"],
 ["money",/\b(argent|prix|payer|paie|salaire|budget|fortune|crédit|credit|dette)\b/i,"finances"],
 ["help",/\b(aide|aider|conseil|besoin|problème|probleme|comment|pourquoi)\b/i,"entraide"],
 ["trust",/\b(confiance|secret|loyal|promesse|ami|alliance|fidèle|fidele)\b/i,"confiance"],
 ["threat",/\b(menaces?|menacer|tue|mort|dégage|degage|peur|vengeance|attaque)\b/i,"tension"],
 ["rumor",/\b(rumeur|nouvelle|info|entendu|journal|presse|scandale)\b/i,"rumeurs"],
 ["business",/\b(entreprise|affaire|contrat|partenaire|invest|commerce|marché|marche)\b/i,"affaires"],
 ["personal",/\b(famille|passé|passe|histoire|toi|vous|vie|secret)\b/i,"personnel"],
 ["farewell",/\b(au revoir|à bientôt|a bientot|bye|adieu|merci)\b/i,"conclusion"]
];

const categoryKey = (category:string, role:string):string => {
 const c=(category+" "+role).toLowerCase();
 if(/underworld|gang|mafia|cartel|criminal/.test(c))return "underworld";
 if(/high|society|elite|investor|ceo|wealth/.test(c))return "high_society";
 if(/corporate|business|executive|director|recruit/.test(c))return "corporate";
 if(/police|authority|judge|law|officer/.test(c))return "authority";
 if(/media|journal|report/.test(c))return "media";
 if(/cyber|tech|analyst|hacker/.test(c))return "cyber";
 if(/merchant|shop|business|owner|trader/.test(c))return "business";
 if(/resident|citizen|civilian|neighbor/.test(c))return "resident";
 return "specialist";
};

const hash = (value:string):number => {
 let h=2166136261;
 for(let i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,16777619);}
 return h>>>0;
};
const pick = (items:string[],seed:number):string => items[seed%items.length] ?? items[0] ?? "";

export function classifyDialogueIntent(message:string):{intent:DialogueIntent;topic:string}{
 for(const [intent,re,topic] of intentRules)if(re.test(message))return {intent,topic};
 return {intent:"general",topic:"discussion"};
}

export function buildNpcReply(profile:DialogueProfile,message:string,seed=0):DialogueResult{
 const clean=message.trim().slice(0,500);
 const classified=classifyDialogueIntent(clean);
 const bank=banks[categoryKey(profile.category,profile.role)] ?? banks.specialist!;
 const temperament=profile.temperament.toLowerCase();
 const hostile=/hostile|violent|agressif|méfiant|mefiant/.test(temperament);
 const warm=/chaleureux|bienveillant|amical|ouvert|loyal/.test(temperament);
 const score=profile.charisma+profile.negotiation+Math.max(-30,Math.min(30,profile.playerReputation))+profile.affinity;
 const baseSeed=hash(profile.name+"|"+clean+"|"+String(seed)+"|"+String(profile.affinity));
 let answer=pick(bank.answer,baseSeed>>>3);
 if(classified.intent==="greeting")answer=warm?"Content de te voir. Comment se passent les choses pour toi ?":pick(["Je t'ai entendu. Qu'est-ce qui t'amène ?","Bonjour. Allons droit au but.","Salut. Tu voulais me parler ?"],baseSeed>>>4);
 if(classified.intent==="farewell")answer=pick(["À bientôt. La prochaine fois, apporte-moi du nouveau.","Prends soin de toi. Je retiens notre échange.","Bonne route. On se recroisera."],baseSeed>>>5);
 if(classified.intent==="money")answer=pick(["Je ne parle jamais d'argent sans connaître les conditions.","Les chiffres doivent être clairs avant tout engagement.","Je peux discuter d'un montant, pas d'une promesse vague."],baseSeed>>>6);
 if(classified.intent==="work")answer=pick(["Je peux transmettre ton nom si ton profil correspond.","Les postes se gagnent par la régularité, pas par l'insistance.","Fais-moi parvenir ton expérience et tes disponibilités."],baseSeed>>>7);
 if(classified.intent==="threat"||hostile)answer=pick(["Baisse d'un ton. Cette discussion peut s'arrêter maintenant.","Tu devrais réfléchir aux conséquences de tes paroles.","Je ne laisserai pas cette conversation devenir une menace."],baseSeed>>>8);
 if(classified.intent==="trust"&&score>=45)answer="Je commence à penser que tu sais tenir parole. Ne me donne pas tort.";
 else if(classified.intent==="trust"&&score<10)answer="On ne se connaît pas assez pour parler de confiance. Le temps fera son travail.";
 if(score>=100&&!hostile)answer+=" Tu as gagné une considération que je n'accorde pas facilement.";
 else if(score<0||hostile)answer+=" Ne prends pas mon attention pour de la sympathie.";
 const opening=pick(bank.open,baseSeed>>>10);
 const closing=pick(bank.close,baseSeed>>>15);
 const continuity=profile.previousTopic?(profile.previousTopic===classified.topic?" Nous avions déjà abordé "+profile.previousTopic+". Je me souviens de notre dernier échange.":" Tu changes de sujet depuis notre dernière discussion sur "+profile.previousTopic+"."): "";
 const relationshipBand=Math.max(0,Math.min(9,Math.floor((profile.affinity+100)/20)));
 const relationshipLine=relationshipBand>=8?" Notre relation a beaucoup évolué depuis notre première rencontre.":relationshipBand<=1?" Je préfère garder une certaine distance entre nous.":"";
 const echo=clean.length>0?" J'ai bien entendu ce que tu dis au sujet de « "+clean.replace(/[<>]/g,"").slice(0,90)+" ».":"";
 const affinityDelta=classified.intent==="greeting"||classified.intent==="help"||classified.intent==="business"?1:classified.intent==="threat"?-3:classified.intent==="farewell"?0:score>=60?1:0;
 const text=opening+" "+answer+continuity+relationshipLine+echo+" "+closing;
 return {intent:classified.intent,topic:classified.topic,text,affinityDelta};
}

export function dialogueVariantCapacity():number{
 const categories=Object.keys(banks).length;
 const perCategory=banks.resident!.open.length*banks.resident!.answer.length*banks.resident!.close.length;
 // 11 intents × 10 relationship bands × 6 remembered-topic states.
 return categories*perCategory*11*10*6;
}
