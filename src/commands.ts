import type { Context } from "telegraf";
import { Markup } from "telegraf";
import type { PoolClient } from "pg";
import { pool } from "./db.js";
import { formatInteger, uiHeader, UI_RULE } from "./format.js";
import { refreshTitles } from "./titles.js";
import { worldSelectionKeyboard } from "./world_destinations.js";

const bar = UI_RULE;
const money = (v: string | number | bigint) => `${formatInteger(v)} ₡`;
const safe = (s: string) => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const head = (emoji: string, name: string) => uiHeader(emoji,name);
const pause = (ms:number) => new Promise(resolve=>setTimeout(resolve,ms));
async function animatedReveal(ctx:Context,frames:string[],finalText:string,extra:any={}){
 const sent=await ctx.reply(frames[0]??"⏳ Chargement…",{parse_mode:"HTML"});
 for(const frame of frames.slice(1)){
  await pause(260);
  try{await ctx.telegram.editMessageText(sent.chat.id,sent.message_id,undefined,frame,{parse_mode:"HTML"});}catch{/* ignore transient edit errors */}
 }
 await pause(260);
 try{await ctx.telegram.editMessageText(sent.chat.id,sent.message_id,undefined,finalText,{parse_mode:"HTML",...extra});}
 catch{await ctx.reply(finalText,{parse_mode:"HTML",...extra});}
}
const args = (ctx: Context) => ((ctx.message as {text?:string}|undefined)?.text ?? "").trim().split(/\s+/).slice(1);
const keyboard = () => Markup.inlineKeyboard([
 [Markup.button.callback("👤 Mon profil","menu:profile"),Markup.button.callback("🧭 Ma carrière","menu:career")],
 [Markup.button.callback("⚒️ Travailler","menu:work"),Markup.button.callback("🎁 Prime quotidienne","menu:daily")],
 [Markup.button.callback("🗺️ Explorer la ville","menu:city"),Markup.button.callback("📰 Actualités","menu:news")],
 [Markup.button.callback("🏢 Entreprises","menu:businesses"),Markup.button.callback("🏴 Organisations","menu:organizations")],
 [Markup.button.callback("🏦 Banque","menu:bank"),Markup.button.callback("🕶️ Banque clandestine","menu:crimebank")],
 [Markup.button.callback("🌑 Marché noir","menu:blackmarket")],
 [Markup.button.callback("🏛️ Institutions","menu:institutions"),Markup.button.callback("👥 Population","menu:population")],
 [Markup.button.callback("🗳️ Élections","menu:elections"),Markup.button.callback("⚖️ Gouvernement","menu:government")],
 [Markup.button.callback("🕶️ Réseaux criminels","menu:gangs"),Markup.button.callback("🎯 Missions","menu:missions")],
 [Markup.button.callback("🕵️ Renseignements","menu:intel"),Markup.button.callback("🤝 Contrats","menu:contracts")],
 [Markup.button.callback("🎭 Braquages & cyber","menu:crimes")],
 [Markup.button.callback("🚔 Police","menu:police"),Markup.button.callback("🔒 Prison","menu:jail")],
 [Markup.button.callback("⚖️ Tribunal & casier","menu:court")],
 [Markup.button.callback("🏅 Titres","menu:titles")],
 [Markup.button.callback("📖 Toutes les commandes","menu:help")]
]);
type Player = {id:string;display_name:string;cash:string;bank_balance:string;level:number;experience:string;reputation:number;energy:number;district_name:string|null};
async function player(ctx:Context):Promise<Player|null>{
 if(!ctx.from)return null;
 const r=await pool.query<Player>(`SELECT p.id,p.display_name,p.cash::text,p.bank_balance::text,p.level,p.experience::text,p.reputation,p.energy,d.name district_name
 FROM players p LEFT JOIN districts d ON d.id=p.district_id WHERE p.telegram_id=$1`,[ctx.from.id]);
 return r.rows[0]??null;
}
async function requirePlayer(ctx:Context){const p=await player(ctx);if(!p)await ctx.reply("Ton personnage n'existe pas encore. Utilise /start.");return p;}
async function tx<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{
 const c=await pool.connect();try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v;}
 catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
async function action(c:PoolClient,id:string,type:string,data:Record<string,unknown>={}){await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,$2,$3)",[id,type,JSON.stringify(data)]);}
async function long(ctx:Context,heading:string,items:string[]){
 let msg=heading;for(const item of items){if((msg+"\n\n"+item).length>3500&&msg){await ctx.reply(msg,{parse_mode:"HTML"});msg=item;}else msg+="\n\n"+item;}
 if(msg)await ctx.reply(msg,{parse_mode:"HTML"});
}
export async function startCommand(ctx:Context){
 const u=ctx.from;if(!u)return;const name=[u.first_name,u.last_name].filter(Boolean).join(" ").slice(0,160);
 await pool.query(`INSERT INTO players(telegram_id,username,first_name,last_name,display_name) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(telegram_id) DO UPDATE SET username=EXCLUDED.username,first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,display_name=EXCLUDED.display_name,last_seen_at=NOW()`,
 [u.id,u.username??null,u.first_name.slice(0,128),u.last_name?.slice(0,128)??null,name]);
 try {
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const webhookUrl = "https://lurk-city.vercel.app/api/telegram";
  if (webhookSecret && webhookSecret.length >= 32) {
   const webhook = await ctx.telegram.getWebhookInfo();
   if (webhook.url !== webhookUrl || (webhook.allowed_updates?.length && !webhook.allowed_updates.includes("callback_query"))) {
    await ctx.telegram.setWebhook(webhookUrl, {
     secret_token: webhookSecret,
     allowed_updates: ["message", "callback_query"],
     drop_pending_updates: false
    });
    console.info("[telegram] Webhook synchronized for messages and inline buttons.");
   }
  }
  await ctx.telegram.setMyCommands([
   {command:"start",description:"Créer ou retrouver ton citoyen"},
   {command:"menu",description:"Ouvrir le centre de contrôle"},
   {command:"help",description:"Afficher toutes les commandes"},
   {command:"profile",description:"Consulter ton dossier citoyen"},
   {command:"path",description:"Choisir ou consulter ton parcours"},
   {command:"daily",description:"Récupérer ta prime quotidienne"},
   {command:"work",description:"Effectuer un service rémunéré"},
   {command:"career",description:"Consulter ton parcours professionnel"},
   {command:"jobaccept",description:"Accepter une offre d'emploi"},
   {command:"transfer",description:"Faire un virement à un joueur"},
   {command:"bank",description:"Compte bancaire, crédits et échéances"},
   {command:"crimebank",description:"Accéder aux banques clandestines"},
   {command:"blackmarket",description:"Consulter le marché noir"},
   {command:"pay",description:"Effectuer un paiement"},
   {command:"history",description:"Consulter tes transactions"},
   {command:"contracts",description:"Consulter tes contrats quotidiens"},
   {command:"contract",description:"Réclamer une récompense de contrat"},
   {command:"city",description:"Explorer les quartiers"},
   {command:"travel",description:"Te déplacer dans la ville"},
   {command:"top",description:"Voir le classement des citoyens"},
   {command:"businesses",description:"Découvrir les entreprises des joueurs"},
   {command:"business",description:"Fonder une entreprise après progression"},
   {command:"biz",description:"Gérer ton entreprise"},
   {command:"org",description:"Fonder une organisation de joueurs"},
   {command:"orgs",description:"Lister les organisations de joueurs"},
   {command:"found",description:"Fonder une institution privée"},
   {command:"institutions",description:"Lister les institutions privées"},
   {command:"gangs",description:"Découvrir les réseaux criminels"},
   {command:"street",description:"Effectuer une mission de rue"},
   {command:"gangoffers",description:"Voir les propositions de recrutement"},
   {command:"gangjoin",description:"Accepter une proposition de gang"},
   {command:"contracthit",description:"Contrats privés et négociations"},
   {command:"crime",description:"Braquages, cyber-défis et crimes fictifs"},
   {command:"police",description:"Consulter ton dossier de police"},
   {command:"jail",description:"Consulter ta détention ou payer la caution"},
   {command:"court",description:"Audience, avocat et casier judiciaire"},
   {command:"scene",description:"Générer une scène de vie en ville"},
   {command:"lawyer",description:"Parler à un avocat fictif"},
   {command:"dialogue",description:"Rencontrer un habitant ou interlocuteur"},
   {command:"npc",description:"Rencontrer les personnages non-joueurs"},
   {command:"relations",description:"Consulter les relations entre PNJ"},
   {command:"population",description:"Démographie, naissances, décès et migrations"},
   {command:"elections",description:"Élections présidentielles, législatives et locales"},
   {command:"government",description:"Mandats, pouvoirs et restrictions des élus"},
   {command:"titles",description:"Voir les titres et distinctions"},
   {command:"missions",description:"Voir les missions et opportunités"},
   {command:"intel",description:"Consulter les renseignements"},
   {command:"news",description:"Lire les actualités"}
  ]);
 } catch (error) {
  console.warn("[telegram] Unable to sync command menu", error instanceof Error ? error.message : "unknown error");
 }
 const selectedWorld=await pool.query<{name:string|null}>(`SELECT d.name FROM players p LEFT JOIN districts d ON d.id=p.home_world_id WHERE p.telegram_id=$1`,[u.id]);
 if(!selectedWorld.rows[0]?.name){
  await ctx.reply(`<b>🌍 CHOISIS TON MONDE</b>\\n\\nTu dois choisir ton territoire avant de commencer. Ce choix est définitif : aucun changement volontaire de monde ne sera possible.\\n\\nSélectionne ton monde :`,{parse_mode:"HTML",...worldSelectionKeyboard()});
  return;
 }
 const welcome=`<b>🏙️ BIENVENUE À LÜRK CITY</b>\n<code>${bar}</code>\n\nSalut <b>${safe(u.first_name)}</b>.\n\nUne ville vivante. Des fortunes à bâtir. Des alliances à négocier. Des secrets à découvrir.\n\n<i>La ville n’attend personne. À toi d’y laisser ta trace.</i>\n\n<code>ACCÈS AUTORISÉ • CITOYEN ENREGISTRÉ</code>`;
 await animatedReveal(ctx,["<b>🏙️ LÜRK CITY</b>\n<code>Connexion au réseau urbain ░░░░░░</code>","<b>🌃 LÜRK CITY</b>\n<code>Synchronisation du dossier citoyen ▰▰▰░░░</code>","<b>🔓 ACCÈS AUTORISÉ</b>\n<code>Citoyen identifié • Session ouverte</code>"],welcome,keyboard());
}
export async function menuCommand(ctx:Context){await ctx.reply(`${head("🏙️","LÜRK CITY • Centre de contrôle")}Choisis une section pour agir dans la ville.`,{parse_mode:"HTML",...keyboard()});}
export async function profileCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;
 const achievements=await refreshTitles(p.id);
 const titleNames=achievements.all.filter(([code])=>achievements.unlocked.includes(code)).map(([,emoji,name])=>emoji+" "+name);
 const totals=await pool.query<{wealth:string;crime_count:string;gang:string|null;company:string|null;followers:number;wanted:number;karma:number}>(`SELECT (p.cash+p.bank_balance)::text wealth,p.crimes_committed::text crime_count,
 (SELECT gang_name FROM player_gang_memberships WHERE player_id=p.id) gang,
 (SELECT name FROM city_businesses WHERE owner_player_id=p.id ORDER BY id LIMIT 1) company,p.follower_count followers
 FROM players p WHERE p.id=$1`,[p.id]);
 const s=totals.rows[0];
 await ctx.reply(`${head("🌑","Dossier personnel")}<b>💫 ${safe(p.display_name)}</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n\n${titleNames.length?"🏅 "+titleNames.join(" · "):"Aucun titre débloqué"}\n\n🌑 ${safe(p.district_name??"Central")} · ⚖️ Neutre\n⭐ Niveau ${p.level} · Rang réputation #—\n\n💰 Fortune : <b>${money(s?.wealth??p.cash)}</b>\n🚨 Wanted : ${"🔴".repeat(Math.min(5,Number(s?.wanted??0)))}${"⚫".repeat(5-Math.min(5,Number(s?.wanted??0)))}\n📋 Casier : ${s?.crime_count??"0"} crime(s)\n☯️ Karma : ${Number(s?.karma??0)>=0?"😐 +":"😈 "}${s?.karma??0}\n\n🔫 Gang : ${s?.gang?"Affilié":"Aucun"}\n🏢 Entreprise : ${s?.company?"PDG":"Aucune"}\n🎖️ Badges : 0 · 🏅 Titres : ${achievements.unlocked.length}\n🏆 Followers : ${s?.followers??0}\n\n📊 Réputation : ${p.reputation} pts\n\n<code>/titles pour voir les 29 titres</code>`,{parse_mode:"HTML"});
}
export async function bankCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;const [op,raw]=args(ctx);
 if(op==="deposit"||op==="withdraw"){
  const n=raw&&/^\d{1,15}$/.test(raw)?BigInt(raw):0n;if(n<=0n){await ctx.reply("Utilisation : /bank deposit 500 ou /bank withdraw 500");return;}
  const r=await tx(async c=>{const q=await c.query<{cash:string;bank_balance:string}>("SELECT cash::text,bank_balance::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);const row=q.rows[0];if(!row)return "missing";
   if(op==="deposit"){if(BigInt(row.cash)<n)return "funds";await c.query("UPDATE players SET cash=cash-$1,bank_balance=bank_balance+$1 WHERE id=$2",[n.toString(),p.id]);}
   else{if(BigInt(row.bank_balance)<n)return "funds";await c.query("UPDATE players SET cash=cash+$1,bank_balance=bank_balance-$1 WHERE id=$2",[n.toString(),p.id]);}
   await action(c,p.id,op,{amount:n.toString()});return "ok";});
  await ctx.reply(r==="ok"?`<b>🏦 Opération confirmée</b>\n${op==="deposit"?"Dépôt":"Retrait"} de <b>${money(n)}</b> effectué.`:r==="funds"?"Solde insuffisant.":"Profil introuvable.",{parse_mode:"HTML"});return;
 }
 await ctx.reply(`${head("🏦","Banque centrale")}💵 Espèces : <b>${money(p.cash)}</b>\n🏦 Épargne : <b>${money(p.bank_balance)}</b>\n\n<code>/bank deposit 500</code> — déposer\n<code>/bank withdraw 500</code> — retirer`,{parse_mode:"HTML"});
}
export async function dailyCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;
 const r=await tx(async c=>{const q=await c.query<{last_daily_at:Date|null}>("SELECT last_daily_at FROM players WHERE id=$1 FOR UPDATE",[p.id]);const last=q.rows[0]?.last_daily_at;
  if(last&&Date.now()-new Date(last).getTime()<86400000)return {ok:false as const,wait:86400000-(Date.now()-new Date(last).getTime())};
  await c.query("UPDATE players SET cash=cash+500,experience=experience+25,energy=100,last_daily_at=NOW() WHERE id=$1",[p.id]);await action(c,p.id,"daily_reward",{cash:500});return {ok:true as const};});
 if(!r.ok){const h=Math.floor(r.wait/3600000),m=Math.ceil(r.wait%3600000/60000);await ctx.reply(`⏳ Prime déjà récupérée. Reviens dans ${h} h ${m} min.`);return;}
 const reward=`${head("🎁","Prime quotidienne")}<b>+500 ₡</b> en espèces\n<b>+25 XP</b>\n⚡ Énergie restaurée à 100 %\n\n<i>À demain, citoyen.</i>`;
 await animatedReveal(ctx,["🎁 <b>Prime validée</b>\n<code>Calcul de ta récompense ░░░░░░</code>","🎁 <b>Récompense en cours</b>\n<code>Crédit du compte ▰▰▰░░░</code>"],reward);
}
export async function workCommand(ctx:Context):Promise<boolean>{
 const p=await requirePlayer(ctx);if(!p)return false;
 const r=await tx(async c=>{const q=await c.query<{last_work_at:Date|null;energy:number}>("SELECT last_work_at,energy FROM players WHERE id=$1 FOR UPDATE",[p.id]);const row=q.rows[0];if(!row)return {kind:"missing" as const};
  const elapsed=row.last_work_at?Date.now()-new Date(row.last_work_at).getTime():14400000;if(elapsed<14400000)return {kind:"wait" as const,wait:14400000-elapsed};if(row.energy<20)return {kind:"energy" as const};
  const reward=120+Math.floor(Math.random()*141);await c.query("UPDATE players SET cash=cash+$1,experience=experience+15,energy=energy-20,last_work_at=NOW() WHERE id=$2",[reward,p.id]);await action(c,p.id,"work",{reward});await c.query("UPDATE business_employees SET completed_shifts=completed_shifts+1 WHERE player_id=$1 AND status='active'",[p.id]);return {kind:"ok" as const,reward,energy:row.energy-20};});
 if(r.kind==="wait"){await ctx.reply(`🕒 Prochain service dans ${Math.floor(r.wait/3600000)} h ${Math.ceil(r.wait%3600000/60000)} min.`);return false;}
 if(r.kind==="energy"){await ctx.reply("⚡ Tu es épuisé. Récupère ta prime quotidienne pour restaurer ton énergie.");return false;}
 if(r.kind!=="ok")return false;
 const report=`${head("⚒️","Fin de service")}Mission accomplie.\n\n💵 Salaire : <b>+${money(r.reward)}</b>\n✨ Expérience : <b>+15 XP</b>\n⚡ Énergie restante : <b>${r.energy}/100</b>\n\n<i>Prochain service dans 4 heures.</i>`;
 await animatedReveal(ctx,["⚒️ <b>Service terminé</b>\n<code>Validation des résultats ░░░░░░</code>","💵 <b>Salaire en traitement</b>\n<code>Mise à jour du dossier ▰▰▰░░░</code>"],report);
 return true;
}
export async function cityCommand(ctx:Context){
 const r=await pool.query<{name:string;description:string;security_level:number;crime_level:number;economic_activity:number}>("SELECT name,description,security_level,crime_level,economic_activity FROM districts ORDER BY economic_activity DESC");
 const items=r.rows.map(d=>`<b>📍 ${safe(d.name)}</b>\n${safe(d.description)}\n🛡️ Sécurité ${d.security_level}/100 · ⚠️ Criminalité ${d.crime_level}/100\n📊 Activité économique ${d.economic_activity}/100`);
 await long(ctx,head("🗺️","Carte de LÜRK CITY"),items.length?items:["La ville est en cours de construction."]);
}
export async function travelCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;const slug=args(ctx)[0]?.toLowerCase();if(!slug){await ctx.reply("Usage : /travel central\ncentral · harbor · oldtown · industrial · underground");return;}
 const r=await tx(async c=>{const d=await c.query<{id:string;name:string}>("SELECT id,name FROM districts WHERE slug=$1 OR LOWER(name)=LOWER($1) LIMIT 1",[slug]);if(!d.rows[0])return "district";
  const q=await c.query<{cash:string;district_id:string|null}>("SELECT cash::text,district_id FROM players WHERE id=$1 FOR UPDATE",[p.id]);const row=q.rows[0];if(row?.district_id===d.rows[0].id)return "here";if(!row||BigInt(row.cash)<50n)return "funds";
  await c.query("UPDATE players SET cash=cash-50,district_id=$1 WHERE id=$2",[d.rows[0].id,p.id]);await action(c,p.id,"travel",{district:d.rows[0].name,cost:50});return d.rows[0].name;});
 if(r==="district")await ctx.reply("Quartier introuvable. Consulte /city.");else if(r==="here")await ctx.reply("Tu es déjà dans ce quartier.");else if(r==="funds")await ctx.reply("Il te faut 50 ₡ pour te déplacer.");else await ctx.reply(`🚕 Tu arrives à <b>${safe(r)}</b>. Frais : 50 ₡.`,{parse_mode:"HTML"});
}
export async function leaderboardCommand(ctx:Context){
 const r=await pool.query<{display_name:string;level:number;reputation:number;cash:string}>("SELECT display_name,level,reputation,cash::text FROM players ORDER BY reputation DESC,level DESC,cash DESC LIMIT 10");
 await long(ctx,head("🏆","Classement des citoyens"),r.rows.map((p,i)=>`${i+1}. <b>${safe(p.display_name)}</b> — niv. ${p.level}\n🏅 ${p.reputation} réputation · 💵 ${money(p.cash)}`).length?r.rows.map((p,i)=>`${i+1}. <b>${safe(p.display_name)}</b> — niv. ${p.level}\n🏅 ${p.reputation} réputation · 💵 ${money(p.cash)}`):["Aucun citoyen classé."]);
}
export async function businessesCommand(ctx:Context){
 const r=await pool.query<{id:number;name:string;sector:string;district:string|null;reputation:number;description:string;owner:string|null}>("SELECT b.id,b.name,b.sector,d.name district,b.reputation,b.description,p.display_name owner FROM city_businesses b LEFT JOIN districts d ON d.id=b.district_id LEFT JOIN players p ON p.id=b.owner_player_id ORDER BY b.reputation DESC");
 const items=r.rows.map(b=>`<b>#${b.id} · ${safe(b.name)}</b>\n${safe(b.sector)} · ${safe(b.district??"Ville")}\nPropriétaire : ${safe(b.owner??"Indépendante")} · Réputation : ${b.reputation}/100\n${safe(b.description)}`);
 await long(ctx,head("🏢","Tissu économique"),[...(items.length?items:["Aucune entreprise enregistrée."]),"<i>/business create Nom | Secteur | Description — fonder une entreprise</i>"]);
}
export async function investCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;const [a,b]=args(ctx),id=Number(a),qty=Number(b);if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(qty)||qty<1||qty>100000){await ctx.reply("Usage : /invest ID NOMBRE_ACTIONS — voir /businesses");return;}
 const r=await tx(async c=>{const q=await c.query<{name:string;share_price:string;total_shares:number}>("SELECT name,share_price::text,total_shares FROM city_businesses WHERE id=$1 FOR UPDATE",[id]);if(!q.rows[0])return "business";const cost=BigInt(q.rows[0].share_price)*BigInt(qty);
  const cash=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);if(!cash.rows[0]||BigInt(cash.rows[0].cash)<cost)return "funds";
  const h=await c.query<{quantity:number}>("SELECT quantity FROM player_business_shares WHERE player_id=$1 AND business_id=$2 FOR UPDATE",[p.id,id]);if((h.rows[0]?.quantity??0)+qty>q.rows[0].total_shares)return "limit";
  await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[cost.toString(),p.id]);await c.query("INSERT INTO player_business_shares(player_id,business_id,quantity) VALUES($1,$2,$3) ON CONFLICT(player_id,business_id) DO UPDATE SET quantity=player_business_shares.quantity+EXCLUDED.quantity",[p.id,id,qty]);await action(c,p.id,"business_investment",{business_id:id,quantity:qty,cost:cost.toString()});return {name:q.rows[0].name,cost};});
 if(typeof r==="string"){await ctx.reply(r==="business"?"Entreprise introuvable.":r==="funds"?"Liquidités insuffisantes.":"Actions disponibles dépassées.");return;}
 await ctx.reply(`<b>📈 Investissement confirmé</b>\n${qty} action(s) de <b>${safe(r.name)}</b> acquise(s) pour <b>${money(r.cost)}</b>.`,{parse_mode:"HTML"});
}
export async function marketCommand(ctx:Context){
 const r=await pool.query<{symbol:string;name:string;price:string;change_24h:string;district:string|null}>("SELECT c.symbol,c.name,c.price::text,c.change_24h::text,d.name district FROM crypto_assets c LEFT JOIN districts d ON d.id=c.district_id ORDER BY c.symbol");
 const items=r.rows.map(a=>`<b>${a.symbol}</b> · ${safe(a.name)}\nPrix : <b>${money(a.price)}</b> · 24 h : ${Number(a.change_24h)>=0?"🟢":"🔴"} ${a.change_24h}%\nOrigine : ${safe(a.district??"LÜRK CITY")}`);
 await long(ctx,head("📈","LÜRK EXCHANGE"),[...items,"<i>/buy BTC 2 · acheter 2 unités\n/sell BTC 1 · vendre 1 unité\n/portfolio · consulter tes actifs</i>"]);
}
export async function tradeCommand(ctx:Context,side:"buy"|"sell"){
 const p=await requirePlayer(ctx);if(!p)return;const [s,q]=args(ctx),symbol=s?.toUpperCase(),qty=Number(q);if(!symbol||!Number.isSafeInteger(qty)||qty<1||qty>100000){await ctx.reply(`Usage : /${side} SYMBOLE QUANTITÉ`);return;}
 const r=await tx(async c=>{const a=await c.query<{name:string;price:string}>("SELECT name,price::text FROM crypto_assets WHERE symbol=$1 FOR UPDATE",[symbol]);if(!a.rows[0])return "asset";const total=BigInt(a.rows[0].price)*BigInt(qty);
  if(side==="buy"){const cash=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);if(!cash.rows[0]||BigInt(cash.rows[0].cash)<total)return "funds";await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[total.toString(),p.id]);await c.query("INSERT INTO player_crypto_holdings(player_id,asset_symbol,quantity) VALUES($1,$2,$3) ON CONFLICT(player_id,asset_symbol) DO UPDATE SET quantity=player_crypto_holdings.quantity+EXCLUDED.quantity",[p.id,symbol,qty]);}
  else{const h=await c.query<{quantity:string}>("SELECT quantity::text FROM player_crypto_holdings WHERE player_id=$1 AND asset_symbol=$2 FOR UPDATE",[p.id,symbol]);if(!h.rows[0]||BigInt(h.rows[0].quantity)<BigInt(qty))return "holding";await c.query("UPDATE player_crypto_holdings SET quantity=quantity-$1 WHERE player_id=$2 AND asset_symbol=$3",[qty,p.id,symbol]);await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[total.toString(),p.id]);}
  await action(c,p.id,`crypto_${side}`,{symbol,quantity:qty,total:total.toString()});return {name:a.rows[0].name,total};});
 if(typeof r==="string"){await ctx.reply(r==="asset"?"Actif introuvable. Consulte /market.":r==="funds"?"Liquidités insuffisantes.":"Tu ne possèdes pas assez d'unités.");return;}
 await ctx.reply(`<b>${side==="buy"?"🟢 Achat":"🔴 Vente"} exécuté(e)</b>\n${qty} unité(s) de <b>${safe(symbol)}</b> · ${safe(r.name)}\nMontant : <b>${money(r.total)}</b>`,{parse_mode:"HTML"});
}
export async function portfolioCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;
 const [a,b]=await Promise.all([
 pool.query<{symbol:string;name:string;quantity:string;price:string}>("SELECT h.asset_symbol symbol,c.name,h.quantity::text,c.price::text FROM player_crypto_holdings h JOIN crypto_assets c ON c.symbol=h.asset_symbol WHERE h.player_id=$1 AND h.quantity>0 ORDER BY h.asset_symbol",[p.id]),
 pool.query<{name:string;quantity:number;price:string}>("SELECT b.name,s.quantity,b.share_price::text price FROM player_business_shares s JOIN city_businesses b ON b.id=s.business_id WHERE s.player_id=$1 AND s.quantity>0 ORDER BY b.name",[p.id])]);
 const items=[...a.rows.map(x=>`🪙 <b>${x.symbol}</b> · ${safe(x.name)} — ${x.quantity} unité(s)\nValeur : ${money(BigInt(x.quantity)*BigInt(x.price))}`),...b.rows.map(x=>`🏢 <b>${safe(x.name)}</b> — ${x.quantity} action(s)\nValeur : ${money(BigInt(x.quantity)*BigInt(x.price))}`)];
 await long(ctx,head("💼","Portefeuille"),items.length?items:["Ton portefeuille est vide."]);
}
export async function missionsCommand(ctx:Context){
 const r=await pool.query<{title:string;description:string;severity:number;district:string|null}>("SELECT e.title,e.description,e.severity,d.name district FROM world_events e LEFT JOIN districts d ON d.id=e.district_id WHERE e.status='active' AND (e.expires_at IS NULL OR e.expires_at>NOW()) ORDER BY e.severity DESC,e.created_at DESC LIMIT 8");
 await long(ctx,head("🎯","Opportunités & missions"),r.rows.map(e=>`<b>◈ ${safe(e.title)}</b> · danger ${e.severity}/5\n${safe(e.description)}\n📍 ${safe(e.district??"Toute la ville")}`).length?r.rows.map(e=>`<b>◈ ${safe(e.title)}</b> · danger ${e.severity}/5\n${safe(e.description)}\n📍 ${safe(e.district??"Toute la ville")}`):["Aucune mission urgente. Reste attentif aux mouvements de la ville."]);
}
export async function intelCommand(ctx:Context){
 const r=await pool.query<{title:string;description:string;source_type:string;created_at:Date}>("SELECT title,description,source_type,created_at FROM world_events WHERE status='active' AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY created_at DESC LIMIT 6");
 const items=r.rows.map(e=>`<b>◈ ${safe(e.title)}</b>\n${safe(e.description)}\n<code>SOURCE : ${safe(e.source_type.toUpperCase())} · ${new Date(e.created_at).toLocaleString("fr-FR")}</code>`);
 await long(ctx,head("🕵️","LÜRK INTELLIGENCE"),items.length?items:["Aucun signal exploitable pour le moment."]);
}
export async function newsCommand(ctx:Context){
 const r=await pool.query<{title:string;description:string;severity:number}>("SELECT title,description,severity FROM world_events WHERE status='active' AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY created_at DESC LIMIT 5");
 await long(ctx,head("📰","LÜRK NEWS"),r.rows.map(e=>`<b>• ${safe(e.title)}</b> · intensité ${e.severity}/5\n${safe(e.description)}`).length?r.rows.map(e=>`<b>• ${safe(e.title)}</b> · intensité ${e.severity}/5\n${safe(e.description)}`):["La ville est calme… pour l'instant."]);
}

export async function createBusinessCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").replace(/^\/business\s+create\s+/i,"");
 const parts=raw.split("|").map(x=>x.trim());
 const name=parts[0]??"";const sector=parts[1]??"";const description=parts[2]??"";
 const progress=await pool.query<{level:number;reputation:number}>("SELECT level,reputation FROM players WHERE id=$1",[p.id]);
 if((progress.rows[0]?.level??1)<10||(progress.rows[0]?.reputation??0)<50){await ctx.reply("Tu dois d'abord faire tes preuves : niveau 10 et 50 points de réputation sont requis avant de pouvoir devenir propriétaire d'une entreprise. Commence par /work et les opportunités de la ville.");return;}
 if(parts.length!==3||!name||!sector||!description||name.length>80||sector.length>50||description.length>400){
  await ctx.reply("Utilisation : /business create Nom | Secteur | Description");return;
 }
 try{
  const r=await pool.query<{id:number}>(`INSERT INTO city_businesses(name,sector,description,district_id,share_price,total_shares,reputation,owner_player_id)
   SELECT $1,$2,$3,district_id,1,10000,50,id FROM players WHERE id=$4 RETURNING id`,[name,sector,description,p.id]);
  const created=r.rows[0];if(!created){await ctx.reply("Création impossible.");return;}
  await pool.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'business_created',$2)",[p.id,JSON.stringify({business_id:created.id,name})]);
  await ctx.reply(`🏢 <b>Entreprise fondée</b>\n${safe(name)} (#${created.id})\nSecteur : ${safe(sector)}\n\nTu es son propriétaire. La ville attend maintenant que tu la développes.`,{parse_mode:"HTML"});
 }catch(e){console.error("[business] creation failed",e);await ctx.reply("Impossible de créer cette entreprise. Vérifie que son nom n'est pas déjà utilisé.");}
}
export async function populationCommand(ctx:Context){
 const [npcs,players]=await Promise.all([
  pool.query<{total:string;active:string}>(`SELECT COUNT(*)::text total,COUNT(*) FILTER(WHERE status='active')::text active FROM npc_characters`),
  pool.query<{total:string;online:string}>(`SELECT COUNT(*)::text total,COUNT(*) FILTER(WHERE last_seen_at>NOW()-INTERVAL '24 hours')::text online FROM players`)
 ]);
 await ctx.reply(`<b>👥 POPULATION DE LÜRK CITY</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n\n<b>Habitants PNJ</b> : ${npcs.rows[0]?.total??0}\nActifs : ${npcs.rows[0]?.active??0}\n\n<b>Citoyens joueurs</b> : ${players.rows[0]?.total??0}\nActifs sur 24 h : ${players.rows[0]?.online??0}\n\n<i>Les habitants et les joueurs partagent la même ville, ses quartiers, ses relations et son économie.</i>`,{parse_mode:"HTML"});
}

export async function helpCommand(ctx:Context){
 const sections=[
  "<b>👤 PERSONNAGE & NAVIGATION</b>\n/start — créer ou retrouver ton citoyen\n/menu — ouvrir le centre de contrôle\n/profile — consulter ton dossier, tes finances et ton statut\n/stats — consulter tes 10 caractéristiques et ta réputation\n/path — afficher les parcours disponibles\n/path corporate — parcours citoyen et salarié\n/path high_society — parcours dirigeant (conditions requises)\n/path underworld — parcours clandestin (affiliation requise)\n/top — classement des citoyens\n/titles — consulter les titres et leurs conditions\n/population — 7 milliards d’habitants simulés et population active\n/economy — tableau de bord de l’économie mondiale\n/npccompanies — entreprises dirigées par les PNJ\n/properties — annonces immobilières\n/property — acheter, louer, vendre et gérer tes biens",
  "<b>🕶️ BANQUES CLANDESTINES</b>\n/crimebank — consulter les banques clandestines et leurs conditions\n/crimebank open ID — ouvrir un compte (accès requis)\n/crimebank talk ID — rencontrer le contact PNJ\n/crimebank deposit ID montant — déposer avec frais\n/crimebank withdraw ID montant — retirer avec frais",
  "<b>💵 ARGENT & ACTIVITÉ</b>\n/bank — consulter ton compte, tes crédits et échéances\n/bank loan montant [7|14|30] — demander un crédit\n/bank repay ID montant — rembourser un crédit\n/transfer @pseudo montant [motif] — faire un virement\n/daily — récupérer la prime quotidienne (+500 ₡, +25 XP, énergie)\n/work — effectuer un service rémunéré (délai de 4 h)\n/pay npc nom montant [motif] — payer un PNJ\n/pay business ID montant [motif] — payer une entreprise\n/history — consulter tes dernières transactions\n/contracts — afficher tes contrats quotidiens\n/contract claim CODE — réclamer une récompense terminée",
  "<b>🗺️ VILLE & INFORMATIONS</b>\n/city — consulter les quartiers\n/travel quartier — changer de quartier (50 ₡)\n/news — lire les actualités de la ville\n/missions — découvrir les événements et opportunités\n/intel — consulter les renseignements disponibles\n/businesses — explorer les entreprises fondées par les joueurs\n/npccompanies — explorer les sociétés gérées par les PNJ",
  "<b>💼 EMPLOI & ENTREPRISE</b>\n/career — consulter ton emploi, ton grade et tes offres\n/career quit — démissionner de ton poste actuel\n/jobaccept ID — accepter une offre d'emploi reçue\n/business create Nom | Secteur | Description — fonder une entreprise (niveau 10 et réputation 50)\n/biz opening ID | Poste | Salaire | Places | Niveau | Réputation | Services — publier un poste (propriétaire)\n/biz staff ID — consulter l'équipe (propriétaire)\n/biz promote ID_SALARIE — promouvoir un salarié (propriétaire)\n/biz payroll ID — régler la paie mensuelle (propriétaire)\n/biz invest ID montant — investir dans la trésorerie\n/biz hire ID Nom Poste Salaire — recruter un salarié directement\n/biz project ID Titre Description Capital — créer un projet\n/biz partner ID_ENTREPRISE ID_PARTENAIRE Conditions — proposer un partenariat\n/property buy ID — acheter un bien\n/property rent ID — louer un bien\n/property portfolio — voir ton patrimoine\n/property pay ID_BAIL — régler un loyer\n/property sell ID PRIX — mettre un bien en vente",
  "<b>🗳️ ÉLECTIONS & GOUVERNEMENT</b>\n/elections — consulter les scrutins ouverts\n/elections open president — ouvrir une présidentielle\n/elections open legislative — ouvrir les législatives (12 sièges)\n/elections open district_chief — ouvrir les élections des chefs de district\n/elections candidate ID programme — déposer ta candidature\n/elections vote ID_ELECTION ID_CANDIDAT — voter (un vote par scrutin)\n/elections results ID — consulter les résultats\n/government — consulter tes mandats, privilèges et restrictions\n/government decree TEXTE — décret présidentiel\n/government law TEXTE — proposition de loi d’un député\n/government district TEXTE — plan local d’un chef de district\nMandats de 90 jours. Les pouvoirs sont distincts et contrôlés selon la fonction.\n\n<b>🏴 ORGANISATIONS & INSTITUTIONS</b>\n/orgs — lister les organisations de joueurs\n/org create gang | Nom | Description — fonder un gang\n/org create cartel | Nom | Description — fonder un cartel\n/org create mafia | Nom | Description — fonder une mafia\n/org create corporation | Nom | Description — fonder une corporation\n/org create association | Nom | Description — fonder une association\nCoût d'une organisation : 500 000 ₡ (niveau 15 et réputation 100)\n/found bank | Nom | Description — fonder une banque privée\n/found exchange | Nom | Description — fonder une place d'échange\n/found media | Nom | Description — fonder un média\n/found security | Nom | Description — fonder une société de sécurité\n/found hospital | Nom | Description — fonder un hôpital\n/found university | Nom | Description — fonder une université\nCoût d'une institution : 25 000 ₡\n/institutions — lister les institutions privées",
  "<b>🌒 RÉSEAUX & RECRUTEMENT</b>\n/gangs — découvrir les réseaux criminels et leurs dirigeants\n/street — tenter une mission de rue (délai de 30 min)\n/gangoffers — consulter les propositions de recrutement\n/gangjoin ID — accepter une proposition de gang\nLes recruteurs te repèrent selon ta progression : aucune affiliation de haut rang n'est offerte au départ.",
  "<b>🎭 BRAQUAGES, CYBER & CRIMES PLANIFIÉS</b>\n/crime list — voir les scénarios fictifs disponibles\n/crime start robbery — braquage narratif (niveau 3, Underworld)\n/crime start cyber — mini-jeu cyber fictif (niveau 5, Underworld)\n/crime start heist | Lieu fictif — crime planifié en équipe (niveau 8 + organisation)\n/crime status — consulter ton opération\n/crime choose ID A|B — choisir la suite du scénario\n/crime abandon — abandonner une opération\nLes défis cyber sont abstraits : aucune vraie cible, intrusion ou technique informatique.\n\n<b>🕵️ PNJ, RELATIONS & CONTRATS PRIVÉS</b>\n/npc — consulter les personnages connus\n/npc Raymond — rechercher Raymond Reddington\n/npc Dembe — rechercher Dembe Zuma\n/relations — consulter les relations entre PNJ\n/contracthit list — afficher les demandes de contrat ouvertes\n/contracthit create TYPE | Cible fictive | Brief | Budget — déposer une demande (Corporate/Haute Société)\n/contracthit offer ID Prix Proposition — proposer un tarif (Underworld)\n/contracthit accept ID_OFFRE — accepter une offre reçue (client)",
  "<b>🚔 POLICE, ENQUÊTES & PRISON</b>\n/police — consulter ton niveau de recherche et les rapports\n/jail status — consulter ta détention et le temps restant\n/jail bail — payer ta caution si tu as les fonds\n/jail rules — lire les règles de détention\nLa police peut ouvrir une enquête ou t’interpeller lorsque ton niveau de recherche augmente. En détention, les activités de progression sont suspendues.\n\n",
  "<b>⚖️ JUSTICE & CASIER JUDICIAIRE</b>\n/court — consulter ton affaire et la prochaine audience\n/court lawyer — engager un avocat (1 500 ₡)\n/court plead contest — contester les accusations\n/court plead guilty — reconnaître les faits\n/court hearing — assister à l’audience après le délai prévu\n/court record — consulter ton casier judiciaire\nLes décisions sont simulées et dépendent notamment de la défense, de la réputation et de ton choix de plaider.\n\n",
  "<b>🎭 VIE QUOTIDIENNE & DIALOGUES</b>\n/scene — générer une scène vivante dans ton quartier\n/lawyer — consulter un avocat fictif pour une scène de jeu\n/dialogue — obtenir une réplique (police, presse, entreprise, rue)\nLes dialogues sont générés localement à partir d’une grande bibliothèque de fragments combinables, sans connexion IA.\n\n",
  "<b>🧭 AIDE & ASTUCES</b>\n/help — afficher ce guide complet\nLes commandes avec ID utilisent l'identifiant affiché par la ville. Les actions réservées aux propriétaires, clients ou membres d'une organisation vérifient automatiquement tes droits.\nUtilise /menu pour accéder rapidement aux sections principales."
 ];
 await long(ctx,head("📖","Guide complet des commandes"),sections);
}
