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
 dembe:["Dembe t’aborde avec calme. Il veut savoir si tu as vu Reddington et te conseille de réfléchir avant d’accepter une faveur qui semble gratuite.","Dembe te remet un message de Reddington, mais ajoute son propre avertissement : « Vous pouvez encore choisir ce que vous devenez. »"],
 "atlas-director":["Amina Kone consulte un rapport de sécurité. « ATLAS protège les lieux, mais surtout les personnes. Dites-moi ce qui vous amène. »","La directrice d’ATLAS te reçoit entre deux briefings. Elle connaît les contrats actifs et les incidents récents de la ville."],
 "atlas-chief-guard":["Malik Dossou vérifie le registre des postes. « Chaque site a ses procédures. Si vous avez une demande, elle doit être claire et vérifiable. »","Le directeur des opérations te montre le tableau des sites protégés et te demande si tu as remarqué une anomalie."],
 "atlas-guard-01":["Sofia Mensah termine un briefing d’équipe. Elle observe ton comportement avant de décider si elle peut te faire confiance.","La cheffe d’équipe d’ATLAS te demande si tu souhaites signaler un incident ou solliciter une protection."],
 "atlas-guard-02":["Yann Ahouandjinou effectue une ronde. Il te salue et reste attentif à ce qui se passe autour de vous.","L’agent d’ATLAS note un détail dans son rapport et te demande si tu as été témoin d’un incident."],
 "atlas-guard-03":["Nadia Soglo termine une mission de protection rapprochée. « La meilleure intervention est souvent celle qui évite le conflit. »","Nadia te demande si tu recherches une protection personnelle ou si tu viens signaler un risque."]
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
  "SELECT n.id,n.display_name,n.role,COALESCE(s.current_district_slug,n.district_slug) AS district_slug,n.temperament,n.biography,n.public_goal,n.secret,n.active_hours,n.activity_days,n.influence,n.category,n.rare,n.spawn_rule,n.alias FROM npc_characters n LEFT JOIN npc_routine_states s ON s.npc_id=n.id WHERE n.status='active' AND (n.is_core=TRUE OR EXISTS(SELECT 1 FROM npc_discoveries x WHERE x.npc_id=n.id AND x.player_id=$1)) ORDER BY n.is_core DESC,n.influence DESC",
  [player.id]
 );
 if(!raw || raw==="liste" || raw==="annuaire"){
  const lines=visible.rows.map(n=>`🤖 <b>${esc(npcLabel(n))}</b> · ${esc(n.role)}\n📍 ${esc(districtName(n.district_slug))} · Influence ${n.influence}/100\n<i>${esc(n.temperament)}</i>`);
  await ctx.reply("<b>🤖 DOSSIERS DE LA VILLE</b>\n<code>────────────────────</code>\nLes habitants inconnus ne figurent pas encore dans ton répertoire. Explore la ville pour les rencontrer.\n\n"+lines.join("\n\n")+"\n\n<code>/npc nom</code> — ouvrir un dossier\n<code>/npc agenda</code> — horaires connus · <code>/npc routines</code> — activité actuelle de la ville",{parse_mode:"HTML"});return;
 }

 if(raw==="routines"||raw==="ville"){
  const live=await pool.query<{display_name:string;role:string;current_activity:string;current_district_slug:string;mood:string;energy:number}>(
   "SELECT n.display_name,n.role,s.current_activity,s.current_district_slug,s.mood,s.energy FROM npc_routine_states s JOIN npc_characters n ON n.id=s.npc_id WHERE n.status='active' ORDER BY s.current_activity,n.influence DESC,n.display_name LIMIT 18");
  const activityLabels:Record<string,string>={sleep:"dort",home:"chez lui",work:"travaille",commute:"en déplacement",patrol:"patrouille",briefing:"en briefing",reporting:"rédige ses rapports",networking:"rencontre ses contacts",market:"gère ses affaires",night_work:"activité nocturne",leisure:"en détente",social:"sortie",investigation:"en enquête",research:"en recherche",errands:"en déplacement"};
  const lines=live.rows.map(x=>"<b>"+esc(x.display_name)+"</b> · "+esc(x.role)+"\n"+(activityLabels[x.current_activity]??esc(x.current_activity))+" · "+esc(districtName(x.current_district_slug))+" · "+esc(x.mood)+" · Énergie "+x.energy+"/100");
  await ctx.reply("<b>🌆 LÜRK CITY — VIE DES PNJ</b>\n<code>────────────────────</code>\nLes habitants suivent leurs horaires, se déplacent entre leur domicile et leurs activités, et se rencontrent dans les mêmes quartiers.\n\n"+(lines.join("\n\n")||"Les routines seront visibles après le prochain cycle de simulation.")+"\n\n<i>Les horaires évoluent à chaque cycle de simulation.</i>",{parse_mode:"HTML"});return;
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
 const bond=await pool.query<{trust:number;respect:number;fear:number;familiarity:number;memory_summary:string}>("SELECT trust,respect,fear,familiarity,memory_summary FROM npc_player_relationships WHERE npc_id=$1 AND player_id=$2",[n.id,player.id]);
 const relationship=bond.rows[0];
 await pool.query("INSERT INTO npc_player_relationships(npc_id,player_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[n.id,player.id]);
 const relationshipText=relationship?`Confiance ${relationship.trust}/100 · Respect ${relationship.respect}/100 · Crainte ${relationship.fear}/100 · Familiarité ${relationship.familiarity}/100\n${relationship.memory_summary?"Mémoire : "+esc(relationship.memory_summary):"Le personnage commence à se faire une opinion de toi."}`:"Première rencontre : aucune relation établie.";
 const dossierEncounter=await pool.query<{id:string}>("INSERT INTO npc_conversations(player_id,npc_id,encounter_text,status) VALUES($1,$2,$3,'open') RETURNING id",[player.id,n.id,"Ouverture du dossier : "+n.display_name]);
 const dossierEncounterId=dossierEncounter.rows[0]?.id;
 await ctx.reply(`<b>🗂️ DOSSIER — ${esc(npcLabel(n).toUpperCase())}</b>\n<code>────────────────────</code>\n<b>${esc(n.role)}</b>\n📍 ${esc(districtName(n.district_slug))}\n🧠 ${esc(n.temperament)}\n⭐ Influence : ${n.influence}/100\n\n<b>Biographie</b>\n${esc(n.biography)}\n\n<b>Objectif connu</b>\n${esc(n.public_goal)}\n\n<b>Présence habituelle</b>\n${esc(n.active_hours)} · ${esc(n.activity_days)}\n\n<b>Dernières traces</b>\n${history}\n\n<b>Tu veux lui parler ?</b>`,{parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"💬 Discuter",callback_data:`npc:talk:${dossierEncounterId}`},{text:"🤝 Recrutement",callback_data:`npc:recruit:${dossierEncounterId}`}],[{text:"💰 Négocier",callback_data:`npc:negotiate:${dossierEncounterId}`},{text:"🕵️ Renseignements",callback_data:`npc:intel:${dossierEncounterId}`}],[{text:"🫱 Demander une faveur",callback_data:`npc:favor:${dossierEncounterId}`},{text:"🏢 Partenariat",callback_data:`npc:partner:${dossierEncounterId}`}],[{text:"⚠️ Intimider",callback_data:`npc:threaten:${dossierEncounterId}`}]]}});
}

export async function maybeNpcIntervention(ctx:Context,trigger:string){
 if(!ctx.from)return;
 try{
  const player=await getPlayer(ctx);
  if(!player)return;
  const hour=new Date().getUTCHours();
  const recentContact=await pool.query("SELECT 1 FROM npc_interactions WHERE player_id=$1 AND created_at>NOW()-INTERVAL '2 hours' LIMIT 1",[player.id]);
  if(recentContact.rowCount)return;
  const q=await pool.query<Npc>(
   `SELECT n.id,n.display_name,n.role,COALESCE(s.current_district_slug,n.district_slug) AS district_slug,n.temperament,n.biography,n.public_goal,n.secret,n.active_hours,n.activity_days,n.influence,n.category,n.rare,n.spawn_rule,n.alias
    FROM npc_characters n LEFT JOIN npc_routine_states s ON s.npc_id=n.id
    WHERE n.status='active'
      AND NOT EXISTS(SELECT 1 FROM npc_interactions i WHERE i.player_id=$1 AND i.npc_id=n.id AND i.created_at>NOW()-INTERVAL '6 hours')
      AND (
       n.is_core=TRUE
       OR (n.spawn_rule='time_window' AND ((n.schedule_start_hour<=n.schedule_end_hour AND $2 BETWEEN n.schedule_start_hour AND n.schedule_end_hour) OR (n.schedule_start_hour>n.schedule_end_hour AND ($2>=n.schedule_start_hour OR $2<n.schedule_end_hour))))
       OR (n.spawn_rule='district' AND $3 IS NOT NULL AND COALESCE(s.current_district_slug,n.spawn_district)=$3)
       OR (n.spawn_rule='crime' AND $4>=n.min_crime)
       OR (n.spawn_rule='wealth' AND ($5::bigint+$6::bigint)>=n.min_wealth)
       OR (n.spawn_rule='level' AND $7>=n.min_level)
       OR (n.spawn_rule='event' AND EXISTS(SELECT 1 FROM world_events e WHERE e.status='active' AND (e.district_id IS NULL OR e.district_id=(SELECT district_id FROM players WHERE id=$1)) AND (e.expires_at IS NULL OR e.expires_at>NOW())))
       OR (n.spawn_rule='random' AND mod(abs(hashtext(n.id||CURRENT_DATE::text)::bigint),100)<14)
       OR (n.spawn_rule='action' AND $8 IN ('work','daily','travel','invest','buy','sell'))
      )
    ORDER BY CASE WHEN COALESCE(s.current_district_slug,n.district_slug)=$3 THEN 0 ELSE 1 END,n.spawn_weight DESC,n.influence DESC,n.id LIMIT 1`,
   [player.id,hour,player.district_slug,player.crime_level,player.cash,player.bank_balance,player.level,trigger]
  );
  const n=q.rows[0];if(!n)return;
  const options=scenes[n.id]??genericScenes[n.category]??["Un habitant du quartier remarque ta présence et cherche à entrer en contact."];
  const scene=options[(Number(player.id)+hour+trigger.length)%options.length]??"Un contact local cherche à entrer en relation avec toi.";
  const result=n.category==="authority"?(player.crime_level>0?-1:1):n.category==="underworld"?(player.crime_level>0?1:-1):(["work","daily","travel"].includes(trigger)?1:-1);
  const wealthDelta=result*(50+Math.floor(n.influence*4));
  const influenceDelta=result*(1+Math.floor(n.influence/40));
  const districtMap:Record<string,string>={"black-alley":"underground","old-harbor":"harbor","neon-heights":"central","industrial-zone":"industrial","financial-district":"central","downtown":"central","oldtown":"oldtown"};
  const districtSlug:string=districtMap[n.district_slug] || "central";
  const district=await pool.query<{id:string}>("SELECT id FROM districts WHERE slug=$1",[districtSlug]);
  await pool.query("INSERT INTO npc_discoveries(player_id,npc_id,discovery_reason) VALUES($1,$2,$3) ON CONFLICT(player_id,npc_id) DO NOTHING",[player.id,n.id,"condition:"+n.spawn_rule]);
  await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) VALUES($1,$2,$3,$4,$5)",[n.id,player.id,trigger,scene,n.district_slug]);
  await pool.query("INSERT INTO npc_player_relationships(npc_id,player_id,trust,respect,fear,familiarity,last_interaction_at,memory_summary) VALUES($1,$2,$3,$3,0,1,NOW(),$4) ON CONFLICT(npc_id,player_id) DO UPDATE SET trust=LEAST(100,GREATEST(-100,npc_player_relationships.trust+EXCLUDED.trust)),respect=LEAST(100,GREATEST(-100,npc_player_relationships.respect+EXCLUDED.respect)),familiarity=LEAST(100,npc_player_relationships.familiarity+1),last_interaction_at=NOW(),memory_summary=LEFT(CONCAT_WS(' | ',NULLIF(npc_player_relationships.memory_summary,''),EXCLUDED.memory_summary),500),updated_at=NOW()",
   [n.id,player.id,result>0?2:-2,trigger+" : "+scene]);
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
   [{text:"💬 Discuter",callback_data:`npc:talk:${encounterId}`},{text:"🤝 Recrutement",callback_data:`npc:recruit:${encounterId}`}],
   [{text:"💰 Négocier",callback_data:`npc:negotiate:${encounterId}`},{text:"🕵️ Renseignements",callback_data:`npc:intel:${encounterId}`}],
   [{text:"🫱 Faveur",callback_data:`npc:favor:${encounterId}`},{text:"🏢 Partenariat",callback_data:`npc:partner:${encounterId}`}],
   [{text:"⚠️ Intimider",callback_data:`npc:threaten:${encounterId}`}]
  ]}});
 }catch(error){console.error("[npc] intervention failed",error instanceof Error?error.message:"unknown error");}
}


type EncounterAction = "talk" | "recruit" | "negotiate" | "intel" | "favor" | "partner" | "threaten";
export async function npcEncounterAction(ctx:Context,action:EncounterAction,encounterId:string){
 if(!ctx.from)return;
 const result=await pool.query<{id:string;player_id:string;npc_id:string;encounter_text:string;status:string;display_name:string;role:string;temperament:string;category:string;influence:number;level:number;reputation:number;strength:number;intelligence:number;charisma:number;discipline:number;street_smarts:number;negotiation:number;leadership:number;endurance:number;perception:number;dexterity:number;wanted_level:number;wealth:string;bank_balance:string;trust:number;respect:number;fear:number;familiarity:number;memory_summary:string}>(
 `SELECT c.id,c.player_id,c.npc_id,c.encounter_text,c.status,n.display_name,n.role,n.temperament,n.category,n.influence,
 p.level,p.reputation,p.strength,p.intelligence,p.charisma,p.discipline,p.street_smarts,p.negotiation,p.leadership,
 p.endurance,p.perception,p.dexterity,p.wanted_level,p.cash::text wealth,p.bank_balance::text bank_balance,COALESCE(r.trust,0) trust,COALESCE(r.respect,0) respect,COALESCE(r.fear,0) fear,COALESCE(r.familiarity,0) familiarity,COALESCE(r.memory_summary,'') memory_summary
 FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id JOIN players p ON p.id=c.player_id LEFT JOIN npc_player_relationships r ON r.npc_id=n.id AND r.player_id=p.id
 WHERE c.id=$1 AND p.telegram_id=$2`,[encounterId,ctx.from.id]);
 const e=result.rows[0];
 if(!e){await ctx.answerCbQuery("Cette rencontre n'est plus disponible.",{show_alert:true});return;}
 if(e.status!=="open"){await ctx.answerCbQuery("Cette conversation est déjà terminée.",{show_alert:true});return;}
 const remembered=await pool.query<{memory_text:string}>("SELECT memory_text FROM npc_memory_events WHERE npc_id=$1 AND player_id=$2 ORDER BY importance DESC,created_at DESC LIMIT 3",[e.npc_id,e.player_id]);
 const rememberedText=remembered.rows.map(x=>x.memory_text).filter(Boolean);
 const skill=action==="talk"?e.charisma*0.45+e.intelligence*0.35+e.perception*0.20:
  action==="recruit"?e.leadership*0.30+e.discipline*0.25+e.intelligence*0.25+e.reputation*0.20:
  action==="negotiate"?e.negotiation*0.35+e.charisma*0.25+e.street_smarts*0.20+e.reputation*0.20:
  action==="intel"?e.perception*0.40+e.intelligence*0.35+e.street_smarts*0.25:
  action==="favor"?e.charisma*0.30+e.leadership*0.25+e.reputation*0.20+e.trust*0.25:
  action==="partner"?e.leadership*0.30+e.negotiation*0.30+e.intelligence*0.20+e.reputation*0.20:
  e.strength*0.35+e.discipline*0.20+e.street_smarts*0.25+e.perception*0.20;
 const indifferent=/indiff|détaché|desinteresse|désintéressé|pragmatique/.test(e.temperament.toLowerCase());
 const personalityPenalty=indifferent&&["talk","favor"].includes(action)?8:0;
 const score=Math.max(0,Math.min(120,Math.round(skill+Math.min(10,e.level/2)+e.trust*0.10+e.respect*0.10+e.familiarity*0.05-e.fear*0.05-personalityPenalty)));
 const threshold=35+Math.round(e.influence*0.25)+(action==="partner"?8:0)+(action==="threaten"?5:0);
 const isRed=e.npc_id==="raymondreddington";
 const personalProtection=await pool.query("SELECT 1 FROM atlas_personal_protection_contracts WHERE player_id=$1 AND status='active' LIMIT 1",[e.player_id]);
 const dangerScore=Math.max(0,(e.reputation<10?1:0)+(e.wanted_level>=4?2:e.wanted_level>=2?1:0)+(score<threshold-12?2:0)+(action==="threaten"?2:0)+(e.familiarity===0?1:0)-(personalProtection.rowCount?2:0));
 const redDanger=isRed&&dangerScore>=2;
 const hostile=(e.category==="underworld"&&e.reputation<5)||(/violent|agressif|hostile/.test(e.temperament.toLowerCase())&&score<threshold-10);
 let outcome:string;let delta=0;let extra="";let consequence:"none"|"robbed"|"tortured"|"killed"="none";
 if(redDanger){
  if(dangerScore>=5){consequence="killed";outcome="Élimination ordonnée";delta=-12;extra="Reddington estime que tu représentes un risque impossible à contrôler. Il met fin à la rencontre selon ses propres règles. Tu reviendras après ta convalescence, avec des pertes financières et physiques.";}
  else if(dangerScore>=3){consequence="tortured";outcome="Interrogatoire violent";delta=-8;extra="Reddington décide de te faire parler. Tu survis à un interrogatoire brutal, mais tu quittes les lieux blessé et affaibli. La scène reste volontairement non graphique.";}
  else{consequence="robbed";outcome="Reddington te dépouille";delta=-5;extra="Reddington repose tranquillement son verre. « Vous êtes venu négocier sans comprendre le prix de votre présence. » Tes liquidités et une partie de tes fonds disparaissent. Dembe te raccompagne jusqu'à la sortie.";}
 }else if(hostile&&score<threshold){
  outcome="Refus brutal";delta=-3;extra="Le personnage met fin à la rencontre. « Tu n'as pas compris à qui tu t'adresses. Cette conversation est terminée. »";
 }else if(score>=threshold+20){
  delta=4;
  if(action==="recruit"){outcome="Recrutement accepté";extra="« Tu as du potentiel. Fais tes preuves dès aujourd'hui : je te donne ta chance. »";}
  else if(action==="negotiate"){outcome="Négociation favorable";extra="« Tu sais défendre tes intérêts. On peut trouver un terrain d'entente. »";}
  else if(action==="intel"){outcome="Information accordée";extra="« Je vais te transmettre ce que je sais. Ne révèle jamais ta source. »";}
  else if(action==="favor"){outcome="Faveur accordée";extra="« Je vais t'aider cette fois. Souviens-toi de qui t'a ouvert cette porte. »";}
  else if(action==="partner"){outcome="Partenariat accepté";extra="« Ton projet mérite qu'on s'y intéresse. Voyons ce que chacun peut apporter. »";}
  else if(action==="threaten"){outcome="Rapport de force favorable";delta=1;extra="Tu imposes le respect, mais le personnage n'oubliera pas cette démonstration.";}
  else{outcome="Bonne impression";extra="« Intéressant. Tu n'es pas aussi ordinaire que je le pensais. On va garder le contact. »";}
 }else if(score>=threshold){
  outcome="Ouverture prudente";delta=1;
  extra=action==="recruit"?"« Laisse ton dossier. Je le transmettrai. »":action==="negotiate"?"« Peut-être. Reviens avec une proposition plus sérieuse. »":action==="intel"?"« J'ai entendu quelques rumeurs, mais je ne garantis rien. »":action==="favor"?"« Je peux peut-être t'aider, mais pas gratuitement. »":action==="partner"?"« Le projet est intéressant. Il me manque encore des garanties. »":action==="threaten"?"Le personnage ne cède pas, mais préfère éviter l'escalade.":"« Je t'écoute, mais ne confonds pas cette conversation avec une promesse. »";
 }else if(score>=threshold-10){
  outcome="Demande ajournée";delta=0;extra="« Fais tes preuves d'abord. Ici, les paroles ne valent pas grand-chose. »";
 }else{
  outcome="Recalé";delta=-2;
  const refus=["« Tu te prends pour qui ? Je ne travaille pas avec des amateurs. »","« Je bosse avec des gens sérieux, pas des sous-merdes. »","« Le patron n'est pas là… et même s'il l'était, tu ne passerais pas la porte. »","Le garde te coupe la route : « Tu n'es pas attendu. Demi-tour. »"];
  extra=refus[(e.influence+e.familiarity+e.reputation)%refus.length]??refus[0]??"Tu n'es pas attendu. Demi-tour.";
 }
 if(consequence==="none"&&score>=threshold&&action==="intel"){
  const intel=await pool.query<{title:string;description:string}>("SELECT title,description FROM world_events WHERE status='active' AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY severity DESC,created_at DESC LIMIT 2");
  if(intel.rows.length)extra+="\n\n🗞️ <b>Informations obtenues</b>\n"+intel.rows.map(x=>"• "+esc(x.title)+" — "+esc(x.description)).join("\n");
 }
 if(consequence==="none"&&score>=threshold&&action==="favor"){
  const amount=BigInt(e.wealth)>BigInt(100+e.influence*20)?BigInt(100+e.influence*20):BigInt(e.wealth);
  if(amount>0n){await pool.query("UPDATE npc_characters SET wealth=GREATEST(0,wealth-$1) WHERE id=$2",[amount.toString(),e.npc_id]);await pool.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[amount.toString(),e.player_id]);extra+="\n\n💵 Aide reçue : "+Number(amount).toLocaleString("fr-FR")+" ₡.";}
 }
 if(consequence==="none"&&score>=threshold&&action==="partner"){
  const business=await pool.query<{id:string;name:string}>("SELECT id,name FROM city_businesses WHERE owner_player_id=$1 ORDER BY valuation DESC LIMIT 1",[e.player_id]);
  if(business.rows[0]){
   const amount=BigInt(e.wealth)>BigInt(1000+e.influence*50)?BigInt(1000+e.influence*50):BigInt(e.wealth);
   if(amount>0n){await pool.query("INSERT INTO npc_business_investments(npc_id,business_id,amount,terms) VALUES($1,$2,$3,'Investissement obtenu par relation PNJ') ON CONFLICT(npc_id,business_id) DO UPDATE SET amount=npc_business_investments.amount+EXCLUDED.amount,status='active'",[e.npc_id,business.rows[0].id,amount.toString()]);await pool.query("UPDATE city_businesses SET treasury=treasury+$1 WHERE id=$2",[amount.toString(),business.rows[0].id]);await pool.query("UPDATE npc_characters SET wealth=GREATEST(0,wealth-$1) WHERE id=$2",[amount.toString(),e.npc_id]);extra+="\n\n🏢 Investissement de "+Number(amount).toLocaleString("fr-FR")+" ₡ dans "+esc(business.rows[0].name)+".";}
  }else{outcome="Partenariat reporté";delta=0;extra+="\n\nTu dois posséder une entreprise pour conclure un partenariat financier.";}
 }
 if(rememberedText.length)extra+="\n\n🧠 <i>Le personnage se souvient : "+rememberedText.map(esc).join(" · ")+"</i>";
 await pool.query("UPDATE npc_conversations SET status='closed',action=$2,outcome=$3,closed_at=NOW() WHERE id=$1 AND status='open'",[encounterId,action,outcome]);
 await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,$2,$3,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1",[encounterId,"conversation_"+action,outcome+": "+extra]);
 const trustDelta=consequence!=="none"?-10:action==="threaten"?(score>=threshold?-3:-6):score>=threshold+20?4:score>=threshold?1:-3;
 const respectDelta=consequence!=="none"?-8:action==="threaten"?(score>=threshold?3:-4):score>=threshold+20?3:score>=threshold?1:-2;
 const fearDelta=consequence!=="none"?12:action==="threaten"&&score>=threshold?8:action==="threaten"?4:-1;
 const memoryLine=action+" : "+outcome;
 await pool.query("INSERT INTO npc_memory_events(npc_id,player_id,event_type,memory_text,importance) VALUES($1,$2,$3,$4,$5)",
  [e.npc_id,e.player_id,"player_"+action,outcome+" — "+extra,consequence!=="none"?5:score>=threshold+20?4:2]);
 await pool.query("INSERT INTO npc_player_relationships(npc_id,player_id,trust,respect,fear,familiarity,favors_owed,last_interaction_at,memory_summary) VALUES($1,$2,$3,$4,$5,1,$6,NOW(),$7) ON CONFLICT(npc_id,player_id) DO UPDATE SET trust=LEAST(100,GREATEST(-100,npc_player_relationships.trust+EXCLUDED.trust)),respect=LEAST(100,GREATEST(-100,npc_player_relationships.respect+EXCLUDED.respect)),fear=LEAST(100,GREATEST(0,npc_player_relationships.fear+EXCLUDED.fear)),familiarity=LEAST(100,npc_player_relationships.familiarity+1),favors_owed=npc_player_relationships.favors_owed+EXCLUDED.favors_owed,last_interaction_at=NOW(),memory_summary=LEFT(CONCAT_WS(' | ',NULLIF(npc_player_relationships.memory_summary,''),EXCLUDED.memory_summary),500),updated_at=NOW()",
 [e.npc_id,e.player_id,trustDelta,respectDelta,fearDelta,action==="favor"&&score>=threshold?1:0,memoryLine]);

 if(consequence==="none"){
  await pool.query("UPDATE players SET reputation=GREATEST(0,LEAST(100,reputation+$2)),charisma=LEAST(100,charisma+CASE WHEN $3='talk' AND $2>0 THEN 1 ELSE 0 END),intelligence=LEAST(100,intelligence+CASE WHEN $3='negotiate' AND $2>0 THEN 1 ELSE 0 END),negotiation=LEAST(100,negotiation+CASE WHEN $3='negotiate' AND $2>0 THEN 1 ELSE 0 END),leadership=LEAST(100,leadership+CASE WHEN $3='recruit' AND $2>0 THEN 1 ELSE 0 END) WHERE id=$1",[e.player_id,delta,action]);
 }else{
  const cash=BigInt(e.wealth);const bank=BigInt(e.bank_balance);
  const cashLoss=consequence==="robbed"?cash*55n/100n:consequence==="tortured"?cash*25n/100n:cash*45n/100n;
  const bankLoss=consequence==="robbed"?bank*30n/100n:consequence==="tortured"?bank*10n/100n:bank*20n/100n;
  const statLoss=consequence==="tortured"?4:consequence==="killed"?2:0;
  const enduranceLoss=consequence==="tortured"?8:consequence==="killed"?3:0;
  const recoveryHours=consequence==="tortured"?18:consequence==="killed"?24:6;
  await pool.query(`UPDATE players SET cash=GREATEST(0,cash-$2),bank_balance=GREATEST(0,bank_balance-$3),
   reputation=GREATEST(0,reputation+$4),
   strength=GREATEST(0,strength-$5),endurance=GREATEST(0,endurance-$6),
   discipline=GREATEST(0,discipline-$5),charisma=GREATEST(0,charisma-CASE WHEN $7='tortured' THEN 2 ELSE 0 END),
   perception=GREATEST(0,perception-CASE WHEN $7='tortured' THEN 3 WHEN $7='killed' THEN 1 ELSE 0 END),
   dexterity=GREATEST(0,dexterity-CASE WHEN $7='tortured' THEN 2 WHEN $7='killed' THEN 1 ELSE 0 END),
   death_count=death_count+CASE WHEN $7='killed' THEN 1 ELSE 0 END,
   last_death_at=CASE WHEN $7='killed' THEN NOW() ELSE last_death_at END,
   recovery_until=GREATEST(COALESCE(recovery_until,NOW()),NOW()+($8::text||' hours')::interval)
   WHERE id=$1`,[e.player_id,cashLoss.toString(),bankLoss.toString(),delta,statLoss,enduranceLoss,consequence,recoveryHours]);
  await pool.query("INSERT INTO npc_incidents(player_id,npc_id,incident_type,cash_lost,bank_lost,details,recovery_until) VALUES($1,$2,$3,$4,$5,$6,NOW()+($7::text||' hours')::interval)",
   [e.player_id,e.npc_id,consequence,cashLoss.toString(),bankLoss.toString(),outcome+": "+extra,recoveryHours]);
 }
 await pool.query("UPDATE npc_characters SET reputation=GREATEST(0,LEAST(100,reputation+CASE WHEN $2>0 THEN 1 ELSE -1 END)) WHERE id=$1",[e.npc_id,delta]);
 await ctx.answerCbQuery("Réponse enregistrée.");
 const actionLabels:Record<EncounterAction,string>={talk:"DISCUSSION",recruit:"DEMANDE DE RECRUTEMENT",negotiate:"NÉGOCIATION",intel:"DEMANDE DE RENSEIGNEMENTS",favor:"DEMANDE DE FAVEUR",partner:"PROPOSITION DE PARTENARIAT",threaten:"INTIMIDATION"};
 const label=actionLabels[action];
 const consequenceText=consequence==="none"?"":consequence==="robbed"?"\n\n💸 <b>Perte financière :</b> une partie de tes espèces et de ton compte bancaire a été saisie.":consequence==="tortured"?"\n\n🩹 <b>État :</b> aptitudes diminuées et convalescence de 18 heures.":"\n\n☠️ <b>Tu as été tué.</b> Retour en ville après 24 heures, avec des pertes financières et physiques.";
 await ctx.editMessageText(`<b>🤖 ${label} — ${esc(e.display_name.toUpperCase())}</b>\n\n${extra}\n\n<b>Résultat :</b> ${esc(outcome)}\n<b>Réputation :</b> ${delta>0?"+":""}${delta}${consequenceText}\n\n<i>Le personnage mémorise tes actes. Confiance, respect, peur et familiarité influencent les prochaines rencontres. Score : ${score} · Seuil : ${threshold}.</i>`,{parse_mode:"HTML"});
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
 await pool.query("INSERT INTO npc_memory_events(npc_id,player_id,event_type,memory_text,importance) VALUES($1,$2,'player_quick_reply',$3,1)",[c.npc_id,c.player_id,selected.player+" — "+selected.npc]);
 await pool.query("UPDATE players SET reputation=GREATEST(0,LEAST(100,reputation+$2)) WHERE id=$1",[c.player_id,selected.delta]);
 await pool.query(
  "INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) SELECT npc_id,player_id,'npc_quick_reply',$2,n.district_slug FROM npc_conversations c JOIN npc_characters n ON n.id=c.npc_id WHERE c.id=$1",
  [encounterId,selected.player+" "+selected.npc]);
 await ctx.answerCbQuery("Réponse envoyée.");
 await ctx.editMessageText(`<b>🤖 SUITE DE LA CONVERSATION — ${esc(c.display_name.toUpperCase())}</b>\n\n<b>Toi :</b> « ${esc(selected.player)} »\n\n<b>${esc(c.display_name)} :</b> ${esc(selected.npc)}\n\n<b>Réputation :</b> ${selected.delta>0?"+":""}${selected.delta}\n\n<i>La conversation est enregistrée dans ton historique.</i>`,{parse_mode:"HTML"});
}

export async function npcRecoveryGate(ctx:any,next:()=>Promise<void>){
 if(!ctx.from)return next();
 const r=await pool.query<{recovery_until:Date|null}>("SELECT recovery_until FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const until=r.rows[0]?.recovery_until;
 if(!until||new Date(until).getTime()<=Date.now())return next();
 const command=ctx.message&&"text" in ctx.message?(String(ctx.message.text).trim().match(/^\/([a-z_]+)/i)?.[1]??"").toLowerCase():"";
 if(["start","help","menu","profile","stats","police","jail","history"].includes(command))return next();
 if(ctx.callbackQuery&&ctx.callbackQuery.data&&["menu:profile","menu:help"].includes(ctx.callbackQuery.data))return next();
 const remaining=Math.max(1,Math.ceil((new Date(until).getTime()-Date.now())/3600000));
 if(ctx.callbackQuery){await ctx.answerCbQuery(`Convalescence en cours : encore environ ${remaining} h.`,{show_alert:true});return;}
 await ctx.reply(`🩹 <b>CONVALESCENCE</b>\n\nTu ne peux pas reprendre tes activités après cette rencontre. Il te reste environ <b>${remaining} h</b> de récupération.\n\n/stats — consulter l'état de ton personnage`,{parse_mode:"HTML"});
}

export async function playerStatsCommand(ctx:Context){
 if(!ctx.from)return;
 const r=await pool.query<{display_name:string;level:number;reputation:number;strength:number;intelligence:number;charisma:number;discipline:number;street_smarts:number;endurance:number;perception:number;negotiation:number;leadership:number;dexterity:number;death_count:number;recovery_until:Date|null}>(
  "SELECT display_name,level,reputation,strength,intelligence,charisma,discipline,street_smarts,endurance,perception,negotiation,leadership,dexterity,death_count,recovery_until FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const p=r.rows[0];if(!p){await ctx.reply("Commence par /start.");return;}
 const stats:[string,number][]=[["💪 Force",p.strength],["🧠 Intelligence",p.intelligence],["🗣️ Charisme",p.charisma],["🎯 Discipline",p.discipline],["🌃 Instinct de la rue",p.street_smarts],["🫀 Endurance",p.endurance],["👁️ Perception",p.perception],["🤝 Négociation",p.negotiation],["👑 Leadership",p.leadership],["⚡ Dextérité",p.dexterity]];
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
  `☠️ Décès récupérables : ${p.death_count}`,
  p.recovery_until&&new Date(p.recovery_until).getTime()>Date.now()? `🩹 Convalescence jusqu'au ${new Date(p.recovery_until).toLocaleString("fr-FR")}` : "🟢 État : apte à reprendre tes activités",
  "<i>Tes aptitudes évoluent avec tes choix et tes actions dans la ville.</i>"
 ].join("\n");
 await ctx.reply(message,{parse_mode:"HTML"});
}
