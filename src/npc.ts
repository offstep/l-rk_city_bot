import type { Context } from "telegraf";
import { pool } from "./db.js";

type Npc = {
 id:string; display_name:string; role:string; district_slug:string; temperament:string;
 biography:string; public_goal:string; secret:string; active_hours:string; activity_days:string; influence:number;
};
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const districtName=(slug:string)=>slug.split("-").map(x=>x[0]?.toUpperCase()+x.slice(1)).join(" ");
const aliases:Record<string,string>={nyx:"nyx",rook:"rook",miravoid:"miravoid",mira:"miravoid","zero-day":"zeroday",zeroday:"zeroday",casscrown:"casscrown",moth:"moth",vincenzo:"vincenzo"};
const scenes:Record<string,string[]> = {
 nyx:["Nyx t'envoie une ligne de données incomplète. « Le reste se mérite. Ne pose pas de questions au mauvais contact. »","Un terminal inconnu affiche une coordonnée et s'éteint. Signature : N."],
 rook:["Rook te barre brièvement la route. « J'ai un contrat. Tu as l'air de connaître des gens. On peut peut-être s'entendre. »","Rook te jauge : « Une cible a disparu du port. Si tu entends quelque chose, je paie pour du concret. »"],
 miravoid:["MiraVoid t'adresse un sourire. « J'ai quelque chose que le marché officiel ne verra jamais. Tu sais où me trouver. »","Une invitation chiffrée arrive : une vente privée se prépare à Neon Heights."],
 zeroday:["ZeroDay t'envoie une alerte : « Une entreprise collecte des données qu'elle ne devrait pas avoir. Je cherche des preuves. »","Un message nerveux apparaît : « Si les systèmes tombent cette nuit, ne crois pas la première explication. »"],
 casscrown:["CassCrown te fait transmettre une proposition confidentielle. « Les opportunités sérieuses ne restent pas longtemps sur la table. »","Un rendez-vous est proposé dans le Financial District. Aucun ordre du jour n'est communiqué."],
 moth:["Moth dépose un petit paquet à proximité. À l'intérieur : un message sans signature et une heure de rendez-vous.","Tu aperçois Moth au coin de la rue. Elle te reconnaît, incline la tête et disparaît dans la foule."],
 vincenzo:["Un inconnu te remet une carte sans nom. Au dos : « Les équilibres changent. Choisis soigneusement tes prochains alliés. »","Un message passe par trois intermédiaires : Vincenzo sait que tu es actif. Il n'a pas encore décidé pourquoi cela l'intéresse."]
};
export async function npcCommand(ctx:Context){
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1).join(" ").toLowerCase();
 const r=await pool.query<Npc>("SELECT id,display_name,role,district_slug,temperament,biography,public_goal,secret,active_hours,activity_days,influence FROM npc_characters WHERE status='active' ORDER BY influence DESC");
 if(!raw || raw==="liste"){
  const lines=r.rows.map(n=>`🤖 <b>${esc(n.display_name)}</b> · ${esc(n.role)}\n📍 ${esc(districtName(n.district_slug))} · Influence ${n.influence}/100\n<i>${esc(n.temperament)}</i>`);
  await ctx.reply("<b>🤖 LES PRÉSENCES ARTIFICIELLES</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\nCes personnages jouent, gagnent, perdent et font bouger la ville.\n\n"+lines.join("\n\n")+"\n\n<code>/npc nom</code> — ouvrir un dossier\n<code>/npc agenda</code> — présences annoncées",{parse_mode:"HTML"});return;
 }
 if(raw==="agenda"){
  const lines=r.rows.map(n=>`<b>${esc(n.display_name)}</b> · ${esc(districtName(n.district_slug))}\n🕒 ${esc(n.active_hours)} · ${esc(n.activity_days)}`);
  await ctx.reply("<b>🗓️ AGENDA DES PRÉSENCES</b>\n\n"+lines.join("\n\n")+"\n\n<i>Les horaires annoncent des fenêtres possibles, pas une garantie de rencontre.</i>",{parse_mode:"HTML"});return;
 }
 const key=aliases[raw]??raw.replace(/\s+/g,"");
 const n=r.rows.find(x=>x.id===key||x.display_name.toLowerCase()===raw);
 if(!n){await ctx.reply("Dossier introuvable. Utilise /npc pour voir les présences connues.");return;}
 const recent=await pool.query<{interaction_type:string;outcome:string;created_at:Date}>("SELECT interaction_type,outcome,created_at FROM npc_interactions WHERE npc_id=$1 ORDER BY created_at DESC LIMIT 3",[n.id]);
 const history=recent.rows.length?recent.rows.map(x=>`• ${esc(x.outcome)} <i>(${new Date(x.created_at).toLocaleDateString("fr-FR")})</i>`).join("\n"):"Aucune interaction enregistrée avec toi.";
 await ctx.reply(`<b>🗂️ DOSSIER — ${esc(n.display_name.toUpperCase())}</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n<b>${esc(n.role)}</b>\n📍 ${esc(districtName(n.district_slug))}\n🧠 ${esc(n.temperament)}\n⭐ Influence : ${n.influence}/100\n\n<b>Biographie</b>\n${esc(n.biography)}\n\n<b>Objectif connu</b>\n${esc(n.public_goal)}\n\n<b>Présence habituelle</b>\n${esc(n.active_hours)} · ${esc(n.activity_days)}\n\n<b>Dernières traces</b>\n${history}\n\n<i>Certains éléments de ce dossier peuvent être incomplets ou volontairement trompeurs.</i>`,{parse_mode:"HTML"});
}

export async function maybeNpcIntervention(ctx:Context,trigger:string){
 if(!ctx.from || Math.random()>0.22)return;
 try{
  const p=await pool.query<{id:string}>("SELECT id FROM players WHERE telegram_id=$1",[ctx.from.id]);
  if(!p.rows[0])return;
  const q=await pool.query<Npc>("SELECT id,display_name,role,district_slug,temperament,biography,public_goal,secret,active_hours,activity_days,influence FROM npc_characters WHERE status='active' ORDER BY random() LIMIT 1");
  const n=q.rows[0];if(!n)return;
  const recent=await pool.query("SELECT 1 FROM npc_interactions WHERE player_id=$1 AND npc_id=$2 AND created_at>NOW()-INTERVAL '6 hours' LIMIT 1",[p.rows[0].id,n.id]);
  if(recent.rowCount)return;
  const poolScenes=scenes[n.id]??["Une présence inconnue semble suivre tes activités. Un contact te fait parvenir un signe discret."];
  const scene=poolScenes[Math.floor(Math.random()*poolScenes.length)];
  await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) VALUES($1,$2,$3,$4,$5)",[n.id,p.rows[0].id,trigger,scene,n.district_slug]);
  await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'npc_intervention',$2)",[p.rows[0].id,JSON.stringify({npc_id:n.id,trigger})]);
  const result=Math.random()<0.52?1:-1;
  const wealthDelta=result*(50+Math.floor(Math.random()*451));
  const influenceDelta=result*(1+Math.floor(Math.random()*3));
  await pool.query("UPDATE npc_characters SET wealth=GREATEST(0,wealth+$2),influence=LEAST(100,GREATEST(0,influence+$3)),reputation=LEAST(100,GREATEST(0,reputation+$3)),last_action_at=NOW() WHERE id=$1",[n.id,wealthDelta,influenceDelta]);
  const districtMap:Record<string,string>={"black-alley":"underground","old-harbor":"harbor","neon-heights":"central","industrial-zone":"industrial","financial-district":"central","downtown":"central"};
  const district=await pool.query<{id:string}>("SELECT id FROM districts WHERE slug=$1",[districtMap[n.district_slug]??"central"]);
  if(district.rows[0]){
   await pool.query("UPDATE districts SET economic_activity=LEAST(100,GREATEST(0,economic_activity+$2)),crime_level=LEAST(100,GREATEST(0,crime_level+$3)) WHERE id=$1",[district.rows[0].id,result,n.id==="rook"||n.id==="miravoid"?result:0]);
   await pool.query("INSERT INTO world_events(event_type,title,description,district_id,severity,source_type,metadata) VALUES($1,$2,$3,$4,$5,$6,$7)",["npc_activity",n.display_name+" : mouvement détecté",scene,district.rows[0].id,Math.abs(influenceDelta)>=2?2:1,"npc",JSON.stringify({npc_id:n.id,trigger})]);
  }
  await ctx.reply(`🤖 <b>INTERVENTION — ${esc(n.display_name.toUpperCase())}</b>\n\n${esc(scene)}\n\n<code>/npc ${n.id}</code> · Ouvrir son dossier`,{parse_mode:"HTML"});
 }catch(error){console.error("[npc] intervention failed",error instanceof Error?error.message:"unknown error");}
}
