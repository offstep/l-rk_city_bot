import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { pool } from "./db.js";

const money=(v:string|number|bigint)=>new Intl.NumberFormat("fr-FR").format(Number(v))+" ₡";
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const args=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1);
async function player(ctx:Context){if(!ctx.from)return null;const r=await pool.query<{id:string;cash:string;bank_balance:string;username:string|null}>("SELECT id,cash::text,bank_balance::text,username FROM players WHERE telegram_id=$1",[ctx.from.id]);return r.rows[0]??null;}

export async function sendCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start avant d'effectuer un transfert.");return;}
 const [target,modeOrAmount,amountOrAsset,quantityOrSource]=args(ctx);
 const username=(target??"").replace(/^@/,"").trim();
 if(!username){await ctx.reply("Utilisation : /transfer @pseudo montant [cash|bank]\nOu crypto : /transfer @pseudo crypto BTC quantité");return;}
 const cryptoMode=(modeOrAmount??"").toLowerCase()==="crypto";
 const amount=cryptoMode?0n:(modeOrAmount&&/^\\d{1,15}$/.test(modeOrAmount)?BigInt(modeOrAmount):0n);
 const source=(quantityOrSource??"bank").toLowerCase();
 if(!cryptoMode&&(amount<=0n||amount>BigInt(Number.MAX_SAFE_INTEGER)||!["cash","bank"].includes(source))){
  await ctx.reply("Utilisation : /transfer @pseudo montant cash\n/transfer @pseudo montant bank\nExemple crypto : /transfer @pseudo crypto BTC 2");return;
 }
 if(cryptoMode){
  const symbol=(amountOrAsset??"").toUpperCase();
  const quantityRaw=quantityOrSource;
  const quantity=quantityRaw&&/^\\d{1,18}$/.test(quantityRaw)?BigInt(quantityRaw):0n;
  if(!/^[A-Z0-9]{2,12}$/.test(symbol)||quantity<=0n){await ctx.reply("Utilisation : /transfer @pseudo crypto BTC quantité (quantité entière).");return;}
  const c=await pool.connect();try{
   await c.query("BEGIN");
   const locked=await c.query<{id:string;display_name:string;username:string|null}>( "SELECT id,display_name,username FROM players WHERE id=$1 OR LOWER(username)=LOWER($2) ORDER BY id FOR UPDATE",[p.id,username]);
   const sender=locked.rows.find(x=>x.id===p.id);
   const recipient=locked.rows.find(x=>x.id!==p.id&&x.username?.toLowerCase()===username.toLowerCase());
   if(!recipient){await c.query("ROLLBACK");await ctx.reply("Destinataire introuvable. Il doit avoir lancé /start et posséder un pseudo Telegram.");return;}
   if(!sender){await c.query("ROLLBACK");await ctx.reply("Compte expéditeur introuvable.");return;}
   const asset=await c.query<{symbol:string;name:string}>( "SELECT symbol,name FROM crypto_assets WHERE symbol=$1",[symbol]);
   if(!asset.rows[0]){await c.query("ROLLBACK");await ctx.reply("Crypto inconnue. Vérifie le symbole dans le marché crypto.");return;}
   const holding=await c.query<{quantity:string}>( "SELECT quantity::text FROM player_crypto_holdings WHERE player_id=$1 AND asset_symbol=$2 FOR UPDATE",[p.id,symbol]);
   if(!holding.rows[0]||BigInt(holding.rows[0].quantity)<quantity){await c.query("ROLLBACK");await ctx.reply("Solde crypto insuffisant. Aucun actif n'a été débité.");return;}
   await c.query("UPDATE player_crypto_holdings SET quantity=quantity-$1 WHERE player_id=$2 AND asset_symbol=$3",[quantity.toString(),p.id,symbol]);
   await c.query("INSERT INTO player_crypto_holdings(player_id,asset_symbol,quantity) VALUES($1,$2,$3) ON CONFLICT(player_id,asset_symbol) DO UPDATE SET quantity=player_crypto_holdings.quantity+EXCLUDED.quantity",[recipient.id,symbol,quantity.toString()]);
   await c.query("INSERT INTO city_transactions(sender_player_id,recipient_player_id,amount,transaction_type,memo) VALUES($1,$2,$3,'crypto_transfer',$4)",[p.id,recipient.id,quantity.toString(),symbol]);
   await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'crypto_transfer',$2)",[p.id,JSON.stringify({recipient_id:recipient.id,symbol,quantity:quantity.toString()})]);
   await c.query("COMMIT");
   await ctx.reply("<b>✓ TRANSFERT CRYPTO EFFECTUÉ</b>\\nDestinataire : "+esc(recipient.display_name)+"\\nActif : <b>"+esc(symbol)+"</b>\\nQuantité : <b>"+quantity.toString()+"</b>",{parse_mode:"HTML"});
  }catch(e){await c.query("ROLLBACK");console.error("[money] crypto transfer failed",e);await ctx.reply("Le transfert crypto n'a pas abouti. Aucun débit n'a été conservé.");}finally{c.release();}
  return;
 }
 const c=await pool.connect();try{
  await c.query("BEGIN");
  const locked=await c.query<{id:string;display_name:string;cash:string;bank_balance:string;username:string|null}>("SELECT id,display_name,cash::text,bank_balance::text,username FROM players WHERE id=$1 OR LOWER(username)=LOWER($2) ORDER BY id FOR UPDATE",[p.id,username]);
  const sender=locked.rows.find(x=>x.id===p.id);
  const recipient=locked.rows.find(x=>x.id!==p.id&&x.username?.toLowerCase()===username.toLowerCase());
  if(!recipient){await c.query("ROLLBACK");await ctx.reply("Destinataire introuvable. Il doit avoir lancé /start et posséder un pseudo Telegram.");return;}
  const balance=sender?(source==="cash"?BigInt(sender.cash):BigInt(sender.bank_balance)):0n;
  if(!sender||balance<amount){await c.query("ROLLBACK");await ctx.reply(source==="cash"?"Solde en espèces insuffisant. Aucun débit n'a été conservé.":"Solde bancaire insuffisant. Aucun débit n'a été conservé.");return;}
  const column=source==="cash"?"cash":"bank_balance";
  await c.query("UPDATE players SET "+column+"="+column+"-$1 WHERE id=$2",[amount.toString(),p.id]);
  await c.query("UPDATE players SET "+column+"="+column+"+$1 WHERE id=$2",[amount.toString(),recipient.id]);
  await c.query("INSERT INTO city_transactions(sender_player_id,recipient_player_id,amount,transaction_type,memo) VALUES($1,$2,$3,$4,$5)",[p.id,recipient.id,amount.toString(),source==="cash"?"cash_transfer":"bank_transfer",source==="cash"?"Transfert espèces":"Virement bancaire"]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'money_transfer',$2)",[p.id,JSON.stringify({recipient_id:recipient.id,amount:amount.toString(),source})]);
  await c.query("COMMIT");
  const newBalance=balance-amount;
  await ctx.reply("<b>✓ TRANSFERT EFFECTUÉ</b>\\nDestinataire : "+esc(recipient.display_name)+"\\nOrigine : "+(source==="cash"?"Espèces":"Compte bancaire")+"\\nMontant : <b>"+money(amount)+"</b>\\nNouveau solde : <b>"+money(newBalance)+"</b>",{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[money] transfer failed",e);await ctx.reply("Le virement n'a pas abouti. Aucun débit n'a été conservé.");}finally{c.release();}
}

export async function payCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start avant d'effectuer un paiement.");return;}
 const [kind,target,raw,...memoParts]=args(ctx);const amount=raw&&/^\d{1,15}$/.test(raw)?BigInt(raw):0n;
 if(!["npc","business"].includes(kind??"")||!target||amount<=0n){await ctx.reply("Utilisation : /pay npc nyx 300 [motif]\n/pay business 2 1000 [motif]");return;}
 const memo=memoParts.join(" ").slice(0,180);
 const c=await pool.connect();try{
  await c.query("BEGIN");
  const sender=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  if(!sender.rows[0]||BigInt(sender.rows[0].cash)<amount){await c.query("ROLLBACK");await ctx.reply("Solde en espèces insuffisant.");return;}
  let recipientName="";
  if(kind==="npc"){
   const r=await c.query<{id:string;display_name:string}>("SELECT id,display_name FROM npc_characters WHERE id=LOWER($1) OR LOWER(display_name)=LOWER($1) OR LOWER(alias)=LOWER($1) LIMIT 1 FOR UPDATE",[target]);
   if(!r.rows[0]){await c.query("ROLLBACK");await ctx.reply("PNJ introuvable. Consulte /npc.");return;}
   recipientName=r.rows[0].display_name;
   await c.query("UPDATE npc_characters SET wealth=wealth+$1 WHERE id=$2",[amount.toString(),r.rows[0].id]);
   await c.query("INSERT INTO city_transactions(sender_player_id,recipient_npc_id,amount,transaction_type,memo) VALUES($1,$2,$3,'npc_payment',$4)",[p.id,r.rows[0].id,amount.toString(),memo]);
  }else{
   if(!/^\d+$/.test(target)){await c.query("ROLLBACK");await ctx.reply("Indique l'identifiant numérique de l'entreprise. Consulte /businesses.");return;}
   const r=await c.query<{id:string;name:string}>("SELECT id,name FROM city_businesses WHERE id=$1 FOR UPDATE",[target]);
   if(!r.rows[0]){await c.query("ROLLBACK");await ctx.reply("Entreprise introuvable. Consulte /businesses.");return;}
   recipientName=r.rows[0].name;
   await c.query("UPDATE city_businesses SET treasury=treasury+$1 WHERE id=$2",[amount.toString(),r.rows[0].id]);
   await c.query("INSERT INTO city_transactions(sender_player_id,recipient_business_id,amount,transaction_type,memo) VALUES($1,$2,$3,'business_payment',$4)",[p.id,r.rows[0].id,amount.toString(),memo]);
  }
  await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[amount.toString(),p.id]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'money_payment',$2)",[p.id,JSON.stringify({kind,target,amount:amount.toString()})]);
  await c.query("COMMIT");
  await ctx.reply(`<b>✓ PAIEMENT ENREGISTRÉ</b>\nBénéficiaire : ${esc(recipientName)}\nMontant : <b>${money(amount)}</b>${memo?"\nMotif : "+esc(memo):""}`,{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[money] recipient payment failed",e);await ctx.reply("Le paiement a échoué. Aucun débit n'a été conservé.");}finally{c.release();}
}

export async function contractsCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start avant de consulter les contrats.");return;}
 const c=await pool.connect();try{
  await c.query("BEGIN");
  await c.query(`INSERT INTO player_contracts(player_id,contract_code,title,description,action_type,target_count,reward,assigned_on)
   SELECT $1,x.code,x.title,x.description,x.action_type,x.target_count,x.reward,CURRENT_DATE
   FROM (VALUES
    ('shift','Service de la ville','Effectue 2 missions de travail.','work',2,450::bigint),
    ('explore','Repérage urbain','Déplace-toi dans la ville 2 fois.','travel',2,350::bigint),
    ('founder','Esprit d’entreprise','Crée une entreprise dans la ville.','business_created',1,500::bigint),
    ('network','Vie sociale','Effectue 1 transfert ou paiement.','money_transfer',1,300::bigint),
    ('fieldwork','Terrain & contacts','Réalise 2 actions quotidiennes ou rencontres.','daily',2,400::bigint)
   ) AS x(code,title,description,action_type,target_count,reward)
   ON CONFLICT(player_id,contract_code,assigned_on) DO NOTHING`,[p.id]);
  await c.query("COMMIT");
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 const rows=await pool.query<{contract_code:string;title:string;description:string;action_type:string;target_count:number;reward:string;claimed_at:Date|null;progress:string}>(`
 SELECT pc.contract_code,pc.title,pc.description,pc.action_type,pc.target_count,pc.reward::text,pc.claimed_at,
 (SELECT COUNT(*)::text FROM player_actions a WHERE a.player_id=pc.player_id AND a.action_type=ANY(CASE WHEN pc.action_type='business_created' THEN ARRAY['business_created'] WHEN pc.action_type='money_transfer' THEN ARRAY['money_transfer','money_payment'] WHEN pc.action_type='daily' THEN ARRAY['daily_reward','npc_intervention'] ELSE ARRAY[pc.action_type] END) AND a.created_at>=pc.assigned_on::timestamptz AND a.created_at<pc.assigned_on::timestamptz+INTERVAL '1 day') progress
 FROM player_contracts pc WHERE pc.player_id=$1 AND pc.assigned_on=CURRENT_DATE ORDER BY pc.id`,[p.id]);
 const lines=rows.rows.map(x=>{const done=Number(x.progress)>=x.target_count;return `<b>${done?"✅":"◈"} ${esc(x.title)}</b>\n${esc(x.description)}\nProgression : ${Math.min(Number(x.progress),x.target_count)}/${x.target_count} · Récompense : <b>${money(x.reward)}</b>\n${x.claimed_at?"<i>Récompense déjà récupérée</i>":done?"<b>Récompense disponible — utilise le bouton ci-dessous.</b>":"<i>Continue tes activités pour avancer.</i>"}`;});
 const claimButtons=rows.rows.filter(x=>Number(x.progress)>=x.target_count&&!x.claimed_at).map(x=>[Markup.button.callback("🎁 Réclamer · "+x.title,"contract:claim:"+x.contract_code)]);
 await ctx.reply("<b>📋 CONTRATS DU JOUR</b>\n<code>────────────────────</code>\nLes contrats sont renouvelés chaque jour. Ils progressent avec tes actions réelles.\n\n"+lines.join("\n\n"),{parse_mode:"HTML",...Markup.inlineKeyboard([...claimButtons,[Markup.button.callback("🏙️ Menu principal","quick:menu")]])});
}

export async function claimContractCommand(ctx:Context,codeOverride?:string){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const code=codeOverride??args(ctx)[1];if(!code){await ctx.reply("Utilisation : /contract claim shift");return;}
 const c=await pool.connect();try{
  await c.query("BEGIN");
  const r=await c.query<{id:string;reward:string;title:string;action_type:string;target_count:number;assigned_on:Date;claimed_at:Date|null}>( "SELECT id,reward::text,title,action_type,target_count,assigned_on,claimed_at FROM player_contracts WHERE player_id=$1 AND contract_code=$2 AND assigned_on=CURRENT_DATE FOR UPDATE",[p.id,code]);
  const x=r.rows[0];if(!x){await c.query("ROLLBACK");await ctx.reply("Contrat introuvable. Consulte /contracts.");return;}
  if(x.claimed_at){await c.query("ROLLBACK");await ctx.reply("Cette récompense a déjà été récupérée.");return;}
  const types=x.action_type==="business_created"?["business_created"]:x.action_type==="money_transfer"?["money_transfer","money_payment"]:x.action_type==="daily"?["daily_reward","npc_intervention"]:[x.action_type];
  const count=await c.query<{n:string}>( "SELECT COUNT(*)::text n FROM player_actions WHERE player_id=$1 AND action_type=ANY($2::text[]) AND created_at>=CURRENT_DATE AND created_at<CURRENT_DATE+INTERVAL '1 day'",[p.id,types]);
  if(Number(count.rows[0]?.n??0)<x.target_count){await c.query("ROLLBACK");await ctx.reply("Objectif pas encore atteint. Consulte /contracts pour voir ta progression.");return;}
  await c.query("UPDATE players SET cash=cash+$1,experience=experience+20 WHERE id=$2",[x.reward,p.id]);
  await c.query("UPDATE player_contracts SET claimed_at=NOW() WHERE id=$1",[x.id]);
  await c.query("INSERT INTO city_transactions(sender_player_id,recipient_player_id,amount,transaction_type,memo) VALUES(NULL,$1,$2,'contract_reward',$3)",[p.id,x.reward,"Récompense : "+x.title]);
  await c.query("COMMIT");
  await ctx.reply(`<b>🏆 CONTRAT TERMINÉ</b>\n${esc(x.title)}\nRécompense : <b>+${money(x.reward)}</b>\nExpérience : <b>+20 XP</b>`,{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[contracts] claim failed",e);await ctx.reply("Impossible de valider la récompense pour le moment.");}finally{c.release();}
}

export async function historyCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const r=await pool.query<{amount:string;transaction_type:string;memo:string;created_at:Date;other:string|null}>(`
 SELECT t.amount::text,t.transaction_type,t.memo,t.created_at,
 COALESCE(pr.display_name,n.display_name,b.name,'Récompense système') other
 FROM city_transactions t LEFT JOIN players pr ON pr.id=CASE WHEN t.sender_player_id=$1 THEN t.recipient_player_id ELSE t.sender_player_id END
 LEFT JOIN npc_characters n ON n.id=t.recipient_npc_id LEFT JOIN city_businesses b ON b.id=t.recipient_business_id
 WHERE t.sender_player_id=$1 OR t.recipient_player_id=$1 ORDER BY t.created_at DESC LIMIT 10`,[p.id]);
 const lines=r.rows.map(x=>`• ${esc(x.transaction_type)} — ${money(x.amount)}\n${esc(x.other??"Compte ville")}${x.memo?" · "+esc(x.memo):""}\n<code>${new Date(x.created_at).toLocaleString("fr-FR")}</code>`);
 await ctx.reply("<b>🧾 DERNIERS MOUVEMENTS</b>\n\n"+(lines.join("\n\n")||"Aucune transaction enregistrée."),{parse_mode:"HTML"});
}
