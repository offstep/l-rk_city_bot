import type { Context } from "telegraf";
import { pool } from "./db.js";
import { updateNpcRelationships } from "./relationships.js";

type Npc = {
 id:string; display_name:string; role:string; district_slug:string; temperament:string;
 biography:string; public_goal:string; secret:string; active_hours:string; activity_days:string;
 influence:number; category:string; rare:boolean; spawn_rule:string; alias:string|null;
};
type PlayerContext = { id:string; level:number; cash:string; bank_balance:string; district_slug:string|null; crime_level:number };

const npcLabel=(n:Npc)=>n.alias?`${n.display_name} « ${n.alias} »`:n.display_name;
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const districtName=(slug:string)=>slug.split("-").map(x=>x[0]?.toUpperCase()+x.slice(1)).join(" ");
const aliases:Record<string,string>={nyx:"nyx",rook:"rook",miravoid:"miravoid",mira:"miravoid","zero-day":"zeroday",zeroday:"zeroday",casscrown:"casscrown",moth:"moth",vincenzo:"vincenzo",red:"raymondreddington",reddington:"raymondreddington",raymond:"raymondreddington",raymondreddington:"raymondreddington",dembe:"dembe","dembe zuma":"dembe",dembezuma:"dembe"};
const scenes:Record<string,string[]> = {
 nyx:["Une analyste te fait parvenir une donnée incomplète. « Le reste se mérite. Ne pose pas de questions au mauvais contact. »","Un terminal inconnu affiche une coordonnée puis s'éteint. Une note est signée N."],
 rook:["Un chasseur de primes te demande si tu as entendu parler d'une cible recherchée au port.","Un contrat circule dans les bars de l'Old Harbor. Le nom du commanditaire a été masqué."],
 miravoid:["Une invitation chiffrée annonce une vente privée à Neon Heights.","Un intermédiaire te propose une marchandise que le marché officiel ne référence pas."],
 zeroday:["Une alerte signale une collecte de données suspecte dans une entreprise locale.","Un message prévient qu'une panne pourrait toucher un réseau du quartier industriel."],
 casscrown:["Une proposition confidentielle t'attend dans le Financial District.","Un rendez-vous discret est proposé au nom d'un investisseur que personne ne veut nommer."],
 moth:["Un colis est déposé à proximité. À l'intérieur : un message sans signature et une heure de rendez-vous.","Une silhouette te reconnaît dans la rue, incline la tête et disparaît dans la foule."],
 vincenzo:["Un inconnu te remet une carte sans nom. Au dos : « Les équilibres changent. »","Un message transmis par trois intermédiaires indique qu'un grand opérateur suit tes activités."],
 raymondreddington:["Un homme élégant t’invite à prendre un verre. Il connaît déjà ton nom, tes dettes et une affaire que tu croyais enterrée. « Tout le monde a un prix. La question est de savoir qui fixe le vôtre. »","Une enveloppe crème t’attend à ton adresse. À l’intérieur : une photographie, un numéro de compte et une invitation signée R. Reddington."],
 dembe:["Dembe t’aborde avec calme. Il veut savoir si tu as vu Reddington et te conseille de réfléchir avant d’accepter une faveur qui semble gratuite.","Dembe te remet un message de Reddington, mais ajoute son propre avertissement : « Vous pouvez encore choisir ce que vous devenez. »"]
};
const genericScenes:Record<string,string[]> = {
 resident:["Un habitant du quartier t'interpelle : il a entendu parler de tes dernières activités.","Une connaissance croisée dans la rue te propose un petit service contre rémunération."],
 authority:["Un agent en service te pose quelques questions sur les récents incidents du quartier.","Une patrouille a remarqué un mouvement inhabituel et cherche des témoins."],
 media:["Une journaliste cherche à vérifier une information qui circule en ville.","Un reporter te propose de parler sous couvert d'anonymat."],
 business:["Un commerçant te propose un arrangement ou une opportunité locale.","Un professionnel du quartier cherche un partenaire pour une opération limitée."],
 cyber:["Un spécialiste des réseaux t'envoie une alerte technique et demande de l'aide.","Un contact numérique te signale une activité inhabituelle sur un système local."],
 underworld:["Un intermédiaire te glisse une proposition discrète.","Une personne du milieu te fait comprendre qu'un service pourrait être échangé."],
 corporate:["Un représentant d'entreprise t'invite à une discussion confidentielle.","Une proposition d'affaires arrive par un canal officiel, sans explication détaillée."]
};

async function getPlayer(ctx:Context):Promise<PlayerContext|null>{
 if(!ctx.from)return null;
 const r=await pool.query<PlayerContext>(
  "SELECT p.id,p.level,p.cash::text,p.bank_balance::text,d.slug AS district_slug,COALESCE(d.crime_level,0)::int AS crime_level FROM players p LEFT JOIN districts d ON d.id=p.district_id WHERE p.telegram_id=$1",
  [ctx.from.id]
 );
 return r.rows[0]??null;
}

export async function npcCommand(ctx:Context){
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1).join(" ").toLowerCase();
 const player=await getPlayer(ctx);
 if(!player){await ctx.reply("Commence par /start pour créer ton personnage.");return;}
 const visible=await pool.query<Npc>(
  "SELECT n.id,n.display_name,n.role,n.district_slug,n.temperament,n.biography,n.public_goal,n.secret,n.active_hours,n.activity_days,n.influence,n.category,n.rare,n.spawn_rule,n.alias FROM npc_characters n WHERE n.status='active' AND (n.is_core=TRUE OR EXISTS(SELECT 1 FROM npc_discoveries x WHERE x.npc_id=n.id AND x.player_id=$1)) ORDER BY n.is_core DESC,n.influence DESC",
  [player.id]
 );
 if(!raw || raw==="liste" || raw==="annuaire"){
  const lines=visible.rows.map(n=>`🤖 <b>${esc(npcLabel(n))}</b> · ${esc(n.role)}\n📍 ${esc(districtName(n.district_slug))} · Influence ${n.influence}/100\n<i>${esc(n.temperament)}</i>`);
  await ctx.reply("<b>🤖 DOSSIERS DE LA VILLE</b>\n<code>────────────────────</code>\nLes habitants inconnus ne figurent pas encore dans ton répertoire. Explore la ville pour les rencontrer.\n\n"+lines.join("\n\n")+"\n\n<code>/npc nom</code> — ouvrir un dossier\n<code>/npc agenda</code> — horaires des personnes connues",{parse_mode:"HTML"});return;
 }
 if(raw==="agenda"){
  const lines=visible.rows.map(n=>`<b>${esc(npcLabel(n))}</b> · ${esc(districtName(n.district_slug))}\n🕒 ${esc(n.active_hours)} · ${esc(n.activity_days)}`);
  await ctx.reply("<b>🗓️ PRÉSENCES CONNUES</b>\n\n"+lines.join("\n\n")+"\n\n<i>Les horaires sont des fenêtres de présence possibles. Les apparitions rares dépendent aussi des conditions du monde.</i>",{parse_mode:"HTML"});return;
 }
 const key=aliases[raw]??raw.replace(/\s+/g,"");
 const n=visible.rows.find(x=>x.id===key||x.display_name.toLowerCase()===raw||x.display_name.toLowerCase().startsWith(raw+" ")||x.alias?.toLowerCase()===raw);
 if(!n){await ctx.reply("Dossier introuvable ou pas encore découvert. Continue d'explorer les quartiers et de participer à la vie de la ville.");return;}
 const recent=await pool.query<{outcome:string;created_at:Date}>("SELECT outcome,created_at FROM npc_interactions WHERE npc_id=$1 AND player_id=$2 ORDER BY created_at DESC LIMIT 4",[n.id,player.id]);
 const history=recent.rows.length?recent.rows.map(x=>`• ${esc(x.outcome)} <i>(${new Date(x.created_at).toLocaleDateString("fr-FR")})</i>`).join("\n"):"Aucune interaction enregistrée avec toi.";
 const districtMap:Record<string,string>={"black-alley":"underground","old-harbor":"harbor","neon-heights":"central","industrial-zone":"industrial","financial-district":"central","downtown":"central","oldtown":"oldtown"};
 const encounterDistrict=districtMap[n.district_slug]??n.district_slug;
 const hour=new Date().getUTCHours();
 const [districtInfo,nearby,population,eventResult]=await Promise.all([
  pool.query<{id:string;name:string;security_level:number;crime_level:number}>("SELECT id::text,name,security_level,crime_level FROM districts WHERE slug=$1",[encounterDistrict]),
  pool.query<{count:string}>("SELECT COUNT(*)::text count FROM npc_characters WHERE status='active' AND district_slug=$1 AND id<>$2 AND (spawn_rule<>'time_window' OR (schedule_start_hour<=schedule_end_hour AND $3 BETWEEN schedule_start_hour AND schedule_end_hour) OR (schedule_start_hour>schedule_end_hour AND ($3>=schedule_start_hour OR $3<schedule_end_hour)))",[n.district_slug,n.id,hour]),
  pool.query<{residents:string}>("SELECT COALESCE(cp.resident_count,0)::text residents FROM districts d LEFT JOIN city_population_pools cp ON cp.district_id=d.id WHERE d.slug=$1",[encounterDistrict]),
  pool.query<{title:string;description:string;event_type:string;severity:number}>("SELECT e.title,e.description,e.event_type,e.severity FROM world_events e LEFT JOIN districts d ON d.id=e.district_id WHERE e.status='active' AND (e.district_id IS NULL OR d.slug=$1) AND (e.expires_at IS NULL OR e.expires_at>NOW()) ORDER BY e.severity DESC,e.created_at DESC LIMIT 1",[encounterDistrict])
 ]);
 const info=districtInfo.rows[0];
 const local=player.district_slug===encounterDistrict;
 const companions=Number(nearby.rows[0]?.count??0);
 const residents=Number(population.rows[0]?.residents??0);
 const event=eventResult.rows[0];
 const publicPlace=["resident","authority","media","business"].includes(n.category)||n.category==="corporate";
 const witnessesPresent=local&&(residents>=15000||(hour>=7&&hour<=21&&(info?.crime_level??50)<78)||(info?.security_level??0)>=70);
 const guardsPresent=local&&(((info?.security_level??0)>=72)||/police|patrol|security|sécurité/i.test(event?.event_type??"")||(n.category==="authority"&&(info?.security_level??0)>=48));
 const setting=!local?"contact à distance / échange de messages":n.category==="underworld"?(hour>=20||hour<6?"arrière-salle discrète ou rue secondaire":"terrasse peu fréquentée près du quartier"):n.category==="corporate"||n.category==="business"?(hour>=8&&hour<19?"hall d'immeuble ou café d'affaires":"entrée d'un établissement fermé"):n.category==="authority"?"espace public sous surveillance":n.category==="media"?"café fréquenté ou entrée de rédaction":publicPlace?"rue commerçante ou terrasse":"rue résidentielle du quartier";
 const riskScore=Math.max(0,Math.min(100,Math.round(((info?.crime_level??40)*0.55)+((100-(info?.security_level??50))*0.45)+(event?event.severity*4:0))));
 const risk=riskScore>=65?"ÉLEVÉ":riskScore>=38?"MODÉRÉ":"FAIBLE";
 const crowd=companions>0?companions+" autre(s) PNJ actif(s) sont susceptibles d'être dans le secteur.":"Aucun autre PNJ actif n'est attendu dans ce secteur : "+n.display_name+" pourrait être seul.";
 const witnessLine=witnessesPresent?"Témoins : oui, des passants ou clients peuvent observer la scène.":"Témoins : peu probables, aucun témoin n'est confirmé.";
 const guardLine=guardsPresent?"Sécurité présente : oui, agents, vigiles ou patrouille peuvent intervenir.":"Sécurité présente : non confirmée.";
 const eventLine=event?"Événement actif : "+event.title+" — "+event.description:"Événement local : aucun incident majeur actif n'est signalé.";
 const sceneType=event?(/police|patrol|security|sécurité/i.test(event.event_type)?"Contrôle et présence des autorités": "Incident local en cours"):guardsPresent?"Rencontre sous surveillance":witnessesPresent?"Rencontre en lieu fréquenté":n.category==="underworld"?"Rendez-vous discret":"Rencontre ordinaire";
 const sceneDetail=event
  ? (/police|patrol|security|sécurité/i.test(event.event_type)?"Une patrouille contrôle le secteur après un incident. Les passants ralentissent et observent la scène.":"Un événement perturbe la vie du quartier. Les commerces et les habitants réagissent à leur manière.")
  : guardsPresent?"Le lieu est filtré par des agents. Les entrées sont surveillées et les conversations restent mesurées."
  : witnessesPresent?"La terrasse ou le trottoir est animé. Des clients discutent, un employé passe régulièrement et plusieurs personnes peuvent entendre des éclats de voix."
  : n.category==="underworld"?"Le rendez-vous se déroule dans un endroit discret. Le gérant garde ses distances et l'ambiance est tendue."
  : n.category==="corporate"||n.category==="business"?"Le hall est calme : accueil, employés de passage et rendez-vous professionnels se succèdent."
  : n.category==="authority"?"Le lieu est administratif. Les visiteurs attendent leur tour et le personnel garde un œil sur les échanges."
  : "Le quartier semble calme. Quelques habitants passent sans prêter attention à votre présence.";
 const circumstances="Scène : "+sceneType+". "+sceneDetail+" Lieu : "+(info?.name??districtName(n.district_slug))+". Cadre : "+setting+". "+(local?"Tu es physiquement dans le même quartier.":"Tu es dans un autre quartier : cette première conversation se déroule à distance, pas face à face.")+" Présence : "+crowd+" "+witnessLine+" "+guardLine+" "+eventLine+" Sécurité du quartier : "+(info?.security_level??"?")+"/100. Criminalité : "+(info?.crime_level??"?")+"/100. Risque estimé : "+risk+" ("+riskScore+"/100). Heure de référence : "+String(hour).padStart(2,"0")+" h UTC.";
 const encounterContext={district:encounterDistrict,local,hour,sceneType,sceneDetail,setting,witnessesPresent,guardsPresent,nearbyNpcCount:companions,residentCount:residents,securityLevel:info?.security_level??null,crimeLevel:info?.crime_level??null,riskScore,event:event?{title:event.title,type:event.event_type,severity:event.severity}:null};
 const dossierEncounter=await pool.query<{id:string}>("INSERT INTO npc_conversations(player_id,npc_id,encounter_text,encounter_context,status) VALUES($1,$2,$3,$4::jsonb,'open') RETURNING id",[player.id,n.id,circumstances,JSON.stringify(encounterContext)]);
 const dossierEncounterId=dossierEncounter.rows[0]?.id;
 await ctx.reply("<b>🗂️ DOSSIER — "+esc(npcLabel(n).toUpperCase())+"</b>\n<code>────────────────────</code>\n<b>"+esc(n.role)+"</b>\n📍 "+esc(districtName(n.district_slug))+"\n🧠 "+esc(n.temperament)+"\n⭐ Influence : "+n.influence+"/100\n\n<b>⚠️ CIRCONSTANCES DE LA RENCONTRE</b>\n"+esc(circumstances)+"\n\n<b>Biographie</b>\n"+esc(n.biography)+"\n\n<b>Objectif connu</b>\n"+esc(n.public_goal)+"\n\n<b>Présence habituelle</b>\n"+esc(n.active_hours)+" · "+esc(n.activity_days)+"\n\n<b>Dernières traces</b>\n"+history+"\n\n<b>Tu veux lui parler ?</b>",{parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"💬 Discuter",callback_data:"npc:talk:"+dossierEncounterId},{text:"🤝 Demander un recrutement",callback_data:"npc:recruit:"+dossierEncounterId}],[{text:"💰 Négocier",callback_data:"npc:negotiate:"+dossierEncounterId}]]}});
}

export async function maybeNpcIntervention(ctx:Context,trigger:string){
 if(!ctx.from || Math.random()>0.28)return;
 try{
  const player=await getPlayer(ctx);
  if(!player)return;
  const hour=new Date().getUTCHours();
  const q=await pool.query<Npc>(
   `SELECT n.id,n.display_name,n.role,n.district_slug,n.temperament,n.biography,n.public_goal,n.secret,n.active_hours,n.activity_days,n.influence,n.category,n.rare,n.spawn_rule,n.alias
    FROM npc_characters n
    WHERE n.status='active'
      AND NOT EXISTS(SELECT 1 FROM npc_interactions i WHERE i.player_id=$1 AND i.npc_id=n.id AND i.created_at>NOW()-INTERVAL '6 hours')
      AND (
       n.is_core=TRUE
       OR (n.spawn_rule='time_window' AND ((n.schedule_start_hour<=n.schedule_end_hour AND $2 BETWEEN n.schedule_start_hour AND n.schedule_end_hour) OR (n.schedule_start_hour>n.schedule_end_hour AND ($2>=n.schedule_start_hour OR $2<n.schedule_end_hour))))
       OR (n.spawn_rule='district' AND n.spawn_district=$3)
       OR (n.spawn_rule='crime' AND $4>=n.min_crime)
       OR (n.spawn_rule='wealth' AND ($5::bigint+$6::bigint)>=n.min_wealth)
       OR (n.spawn_rule='level' AND $7>=n.min_level)
       OR (n.spawn_rule='event' AND EXISTS(SELECT 1 FROM world_events e WHERE e.status='active' AND (e.district_id IS NULL OR e.district_id=(SELECT district_id FROM players WHERE id=$1)) AND (e.expires_at IS NULL OR e.expires_at>NOW())))
       OR (n.spawn_rule='random' AND random()<0.14)
       OR (n.spawn_rule='action' AND $8 IN ('work','daily','travel','invest','buy','sell'))
      )
    ORDER BY (n.spawn_weight*random()) DESC LIMIT 1`,
   [player.id,hour,player.district_slug,player.crime_level,player.cash,player.bank_balance,player.level,trigger]
  );
  const n=q.rows[0];if(!n)return;
  const options=scenes[n.id]??genericScenes[n.category]??["Un habitant du quartier remarque ta présence et cherche à entrer en contact."];
  const scene=options[Math.floor(Math.random()*options.length)]??"Un contact local cherche à entrer en relation avec toi.";
  const result=Math.random()<0.52?1:-1;
  const wealthDelta=result*(50+Math.floor(Math.random()*451));
  const influenceDelta=result*(1+Math.floor(Math.random()*3));
  const districtMap:Record<string,string>={"black-alley":"underground","old-harbor":"harbor","neon-heights":"central","industrial-zone":"industrial","financial-district":"central","downtown":"central","oldtown":"oldtown"};
  const districtSlug:string=districtMap[n.district_slug] || "central";
  const district=await pool.query<{id:string}>("SELECT id FROM districts WHERE slug=$1",[districtSlug]);
  await pool.query("INSERT INTO npc_discoveries(player_id,npc_id,discovery_reason) VALUES($1,$2,$3) ON CONFLICT(player_id,npc_id) DO NOTHING",[player.id,n.id,"condition:"+n.spawn_rule]);
  await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) VALUES($1,$2,$3,$4,$5)",[n.id,player.id,trigger,scene,n.district_slug]);
  await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'npc_intervention',$2)",[player.id,JSON.stringify({npc_id:n.id,trigger,spawn_rule:n.spawn_rule})]);
  await pool.query("UPDATE npc_characters SET wealth=GREATEST(0,wealth+$2),influence=LEAST(100,GREATEST(0,influence+$3)),reputation=LEAST(100,GREATEST(0,reputation+$3)),last_action_at=NOW() WHERE id=$1",[n.id,wealthDelta,influenceDelta]);
  await updateNpcRelationships(n.id,influenceDelta);
  if(district.rows[0]){
   await pool.query("UPDATE districts SET economic_activity=LEAST(100,GREATEST(0,economic_activity+$2)),crime_level=LEAST(100,GREATEST(0,crime_level+$3)) WHERE id=$1",[district.rows[0].id,result,n.category==="underworld"||n.category==="authority"?result:0]);
   await pool.query("INSERT INTO world_events(event_type,title,description,district_id,severity,source_type,metadata,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW()+INTERVAL '24 hours')",["npc_activity",n.display_name+" : mouvement détecté",scene,district.rows[0].id,Math.abs(influenceDelta)>=2?2:1,"npc",JSON.stringify({npc_id:n.id,trigger,spawn_rule:n.spawn_rule})]);
  }
  const rarity=n.rare?"<b>✦ RENCONTRE RARE</b>\n":"";
  const encounter=await pool.query<{id:string}>(`INSERT INTO npc_conversations(player_id,npc_id,encounter_text,status,created_at) VALUES($1,$2,$3,'open',NOW()) RETURNING id`,[player.id,n.id,scene]);
  const encounterId=encounter.rows[0]?.id;
  await ctx.reply(`🤖 ${rarity}<b>RENCONTRE — ${esc(n.display_name.toUpperCase())}</b>\n\n${esc(scene)}\n\n<code>/npc ${n.id}</code> · Dossier ajouté à ton répertoire\n\n<b>Comment réagir ?</b>`,{parse_mode:"HTML",reply_markup:{inline_keyboard:[
   [{text:"💬 Discuter",callback_data:`npc:talk:${encounterId}`},{text:"🤝 Demander un recrutement",callback_data:`npc:recruit:${encounterId}`}],
   [{text:"💰 Négocier",callback_data:`npc:negotiate:${encounterId}`}]
  ]}});
 }catch(error){console.error("[npc] intervention failed",error instanceof Error?error.message:"unknown error");}
}


type EncounterAction = "talk" | "recruit" | "negotiate";
export async function npcEncounterAction(ctx:Context,action:EncounterAction,encounterId:string){
 if(!ctx.from)return;
 const result=await pool.query<{id:string;player_id:string;npc_id:string;encounter_text:string;status:string;display_name:string;role:string;temperament:string;category:string;influence:number;level:number;reputation:number;strength:number;intelligence:number;charisma:number;discipline:number;street_smarts:number;negotiation:number;leadership:number;wealth:string}>(
 `SELECT c.id,c.player_id,c.npc_id,c.encounter_text,c.status,n.display_name,n.role,n.temperament,n.category,n.influence,
 p.level,p.reputation,p.strength,p.intelligence,p.charisma,p.discipline,p.street_smarts,p.negotiation,p.leadership,p.cash::text wealth
 FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id JOIN players p ON p.id=c.player_id
 WHERE c.id=$1 AND p.telegram_id=$2`,[encounterId,ctx.from.id]);
 const e=result.rows[0];
 if(!e){await ctx.answerCbQuery("Cette rencontre n'est plus disponible.",{show_alert:true});return;}
 if(e.status!=="open"){await ctx.answerCbQuery("Cette conversation est déjà terminée.",{show_alert:true});return;}
 const skill=action==="talk"?e.charisma+e.intelligence:action==="recruit"?e.intelligence+e.discipline+e.leadership+e.reputation:e.charisma+e.negotiation+e.street_smarts+e.reputation;
 const indifferent=/indiff|détaché|desinteresse|désintéressé|pragmatique/.test(e.temperament.toLowerCase());
 const threshold=action==="talk"?20:action==="recruit"?35:30;
 const score=(indifferent?25:skill)+Math.min(30,e.level*2)+Math.floor(Math.random()*25);
 const hostile=((e.category==="underworld"&&e.reputation<5)||/violent|agressif|hostile/.test(e.temperament.toLowerCase()))&&Math.random()<0.2;
 let outcome:string;let delta=0;let extra="";
 if(hostile){
  outcome="Refus brutal";delta=-2;extra="Deux silhouettes te barrent le passage. L'une pose la main sur son arme : « Tu as entendu. Dégage avant que ça tourne mal. »";
 }else if(score>=threshold+28){
  if(action==="recruit"){outcome="Recrutement accepté";delta=4;extra="« Tu as du potentiel. Fais tes preuves dès aujourd'hui : je te donne ta chance. »";}
  else if(action==="negotiate"){outcome="Négociation favorable";delta=3;extra="« Tu sais défendre tes intérêts. On peut trouver un terrain d'entente. »";}
  else{outcome="Bonne impression";delta=3;extra="« Intéressant. Tu n'es pas aussi ordinaire que je le pensais. On va garder le contact. »";}
 }else if(score>=threshold){
  outcome="Ouverture prudente";delta=1;extra=action==="recruit"?"« Le patron n'est pas là. Laisse ton dossier, je transmettrai. »":action==="negotiate"?"« Peut-être. Reviens avec une proposition plus sérieuse. »":"« Je t'écoute, mais ne confonds pas cette conversation avec une promesse. »";
 }else if(score>=threshold-8){
  outcome="Demande ajournée";delta=0;extra="« Fais tes preuves d'abord. Ici, les paroles ne valent pas grand-chose. »";
 }else{
  outcome="Recalé";delta=-2;
  const refus=["« Tu te prends pour qui ? Je ne travaille pas avec des amateurs. »","« Bandit de bas étage. Je bosse avec des gens sérieux, pas des sous-merdes. »","« Le patron n'est pas là… et même s'il l'était, tu ne passerais pas la porte. »","Le garde te coupe la route : « Tu n'es pas attendu. Demi-tour. »"];
   extra=refus[Math.floor(Math.random()*refus.length)]??refus[0]??"Tu n'es pas attendu. Demi-tour.";
 }
 await pool.query("UPDATE npc_conversations SET status='closed',action=$2,outcome=$3,closed_at=NOW() WHERE id=$1 AND status='open'",[encounterId,action,outcome]);
 await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,$2,$3,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1",[encounterId,"conversation_"+action,outcome+": "+extra]);
 await pool.query("UPDATE players SET reputation=GREATEST(0,LEAST(100,reputation+$2)),charisma=LEAST(100,charisma+CASE WHEN $3='talk' AND $2>0 THEN 1 ELSE 0 END),intelligence=LEAST(100,intelligence+CASE WHEN $3='negotiate' AND $2>0 THEN 1 ELSE 0 END),negotiation=LEAST(100,negotiation+CASE WHEN $3='negotiate' AND $2>0 THEN 1 ELSE 0 END),leadership=LEAST(100,leadership+CASE WHEN $3='recruit' AND $2>0 THEN 1 ELSE 0 END) WHERE id=$1",[e.player_id,delta,action]);
 await pool.query("UPDATE npc_characters SET reputation=GREATEST(0,LEAST(100,reputation+CASE WHEN $2>0 THEN 1 ELSE -1 END)) WHERE id=$1",[e.npc_id,delta]);
 await ctx.answerCbQuery("Réponse enregistrée.");
 const label=action==="talk"?"DISCUSSION":action==="recruit"?"DEMANDE DE RECRUTEMENT":"NÉGOCIATION";
 await ctx.editMessageText(`<b>🤖 ${label} — ${esc(e.display_name.toUpperCase())}</b>\n\n${extra}\n\n<b>Résultat :</b> ${esc(outcome)}\n<b>Réputation :</b> ${delta>0?"+":""}${delta}\n\n<i>La réaction du personnage dépend de tes compétences, de ton niveau, de ta réputation et de son tempérament.</i>\n\n<b>Que réponds-tu ?</b>`,{parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"🗣️ Je peux faire mes preuves",callback_data:`npc:quick:${encounterId}:prove`}],[{text:"📄 Transmets-lui mon dossier",callback_data:`npc:quick:${encounterId}:file`}],[{text:"🤝 Je repasserai plus tard",callback_data:`npc:quick:${encounterId}:leave`}]]}});
}


export async function npcQuickReply(ctx:Context,encounterId:string,choice:"prove"|"file"|"leave"){
 if(!ctx.from)return;
 const found=await pool.query<{id:string;player_id:string;npc_id:string;display_name:string;status:string}>(
  `SELECT c.id,c.player_id,c.npc_id,c.status,n.display_name
   FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id
   JOIN players p ON p.id=c.player_id
   WHERE c.id=$1 AND p.telegram_id=$2`,[encounterId,ctx.from.id]);
 const c=found.rows[0];
 if(!c){await ctx.answerCbQuery("Cette conversation n'est plus disponible.",{show_alert:true});return;}
 if(c.status!=="closed"){await ctx.answerCbQuery("Réponds d'abord au personnage.",{show_alert:true});return;}
 const claimed=await pool.query<{id:string}>(
  "UPDATE npc_conversations SET outcome=COALESCE(outcome,'') || $2 WHERE id=$1 AND COALESCE(outcome,'') NOT LIKE '%[quick:%' RETURNING id",
  [encounterId," [quick:"+choice+"]"]);
 if(!claimed.rows[0]){await ctx.answerCbQuery("Tu as déjà répondu à ce personnage.",{show_alert:true});return;}
 const replies={
  prove:{player:"Je peux faire mes preuves.",npc:"« C'est ce qu'on verra. Je retiens ton nom. »",delta:1},
  file:{player:"Transmets-lui mon dossier.",npc:"« Je le lui remettrai. Ne me fais pas regretter ce geste. »",delta:1},
  leave:{player:"Je repasserai plus tard.",npc:"« À ta convenance. La porte n'est pas fermée. »",delta:0}
 } as const;
 const selected=replies[choice];
 await pool.query("UPDATE players SET reputation=GREATEST(0,LEAST(100,reputation+$2)) WHERE id=$1",[c.player_id,selected.delta]);
 await pool.query(
  "INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,'npc_quick_reply',$2,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1",
  [encounterId,selected.player+" "+selected.npc]);
 await ctx.answerCbQuery("Réponse envoyée.");
 await ctx.editMessageText(`<b>🤖 SUITE DE LA CONVERSATION — ${esc(c.display_name.toUpperCase())}</b>\n\n<b>Toi :</b> « ${esc(selected.player)} »\n\n<b>${esc(c.display_name)} :</b> ${esc(selected.npc)}\n\n<b>Réputation :</b> ${selected.delta>0?"+":""}${selected.delta}\n\n<i>La conversation est enregistrée dans ton historique.</i>`,{parse_mode:"HTML"});
}

export async function playerStatsCommand(ctx:Context){
 if(!ctx.from)return;
 const r=await pool.query<{display_name:string;level:number;reputation:number;strength:number;intelligence:number;charisma:number;discipline:number;street_smarts:number;endurance:number;perception:number;negotiation:number;leadership:number;dexterity:number;agility:number;accuracy:number}>(
  "SELECT display_name,level,reputation,strength,intelligence,charisma,discipline,street_smarts,endurance,perception,negotiation,leadership,dexterity,agility,accuracy FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const p=r.rows[0];if(!p){await ctx.reply("Commence par /start.");return;}
 const stats:[string,number][]=[["💪 Force",p.strength],["🧠 Intelligence",p.intelligence],["🗣️ Charisme",p.charisma],["🎯 Discipline",p.discipline],["🌃 Instinct de la rue",p.street_smarts],["🫀 Endurance",p.endurance],["👁️ Perception",p.perception],["🤝 Négociation",p.negotiation],["👑 Leadership",p.leadership],["⚡ Dextérité",p.dexterity],["🏃 Agilité",p.agility],["🎯 Précision",p.accuracy]];
 const bar=(value:number)=>{const safe=Math.max(0,Math.min(100,Number(value)||0));const filled=Math.floor(safe/10);return "▰".repeat(filled)+"▱".repeat(10-filled);};
 const lines=stats.map(([name,value])=>`<b>${name}</b>  <code>${bar(value)}</code>  <b>${value}</b>`).join("\n");
 const rep=Math.max(0,Math.min(100,Number(p.reputation)||0));
 const message=[
  "<b>IDENTITÉ DU JOUEUR</b>",
  `<b>${esc(p.display_name.toUpperCase())}</b>`,
  `NIVEAU ${p.level}  ·  RÉPUTATION ${rep}/100`,
  `<code>${bar(rep)}</code>`,
  "<code>────────────────────</code>",
  "<b>APTITUDES</b>",
  lines,
  "<code>────────────────────</code>",
  "<i>Tes aptitudes évoluent avec tes choix et tes actions dans la ville.</i>"
 ].join("\n");
 await ctx.reply(message,{parse_mode:"HTML"});
}
