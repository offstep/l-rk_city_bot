import type { Context } from "telegraf";
import { pool } from "./db.js";

const money=(v:string|number|bigint)=>new Intl.NumberFormat("fr-FR").format(Number(v))+" ₡";
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const args=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1);
async function getPlayer(ctx:Context){
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;cash:string;bank_balance:string;level:number;reputation:number;social_path:string}>("SELECT id,cash::text,bank_balance::text,level,reputation,social_path FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}
async function withTx<T>(fn:(c:import("pg").PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v;}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}}

export async function bankCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [op,a,b]=args(ctx);
 if(op==="deposit"||op==="withdraw"){
  const n=a&&/^\d{1,15}$/.test(a)?BigInt(a):0n;if(n<=0n){await ctx.reply("Usage : /bank deposit 500 ou /bank withdraw 500");return;}
  const result=await withTx(async c=>{const r=await c.query<{cash:string;bank_balance:string}>("SELECT cash::text,bank_balance::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);const x=r.rows[0];if(!x)return "missing";if(op==="deposit"){if(BigInt(x.cash)<n)return "funds";await c.query("UPDATE players SET cash=cash-$1,bank_balance=bank_balance+$1 WHERE id=$2",[n.toString(),p.id]);}else{if(BigInt(x.bank_balance)<n)return "funds";await c.query("UPDATE players SET bank_balance=bank_balance-$1,cash=cash+$1 WHERE id=$2",[n.toString(),p.id]);}await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,$2,$3)",[p.id,"bank_"+op,JSON.stringify({amount:n.toString()})]);return "ok";});
  await ctx.reply(result==="ok"?"✓ "+(op==="deposit"?"Dépôt":"Retrait")+" confirmé : "+money(n):result==="funds"?"Solde insuffisant.":"Compte introuvable.");return;
 }
 if(op==="transfer"){
  const target=(a??"").replace(/^@/,""),n=b&&/^\d{1,15}$/.test(b)?BigInt(b):0n;
  if(!target||n<=0n){await ctx.reply("Usage : /bank transfer @pseudo 500");return;}
  const result=await withTx(async c=>{const to=await c.query<{id:string;display_name:string}>("SELECT id,display_name FROM players WHERE LOWER(username)=LOWER($1) FOR UPDATE",[target]);if(!to.rows[0])return "target";const from=await c.query<{bank_balance:string}>("SELECT bank_balance::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);if(!from.rows[0]||BigInt(from.rows[0].bank_balance)<n)return "funds";await c.query("UPDATE players SET bank_balance=bank_balance-$1 WHERE id=$2",[n.toString(),p.id]);await c.query("UPDATE players SET bank_balance=bank_balance+$1 WHERE id=$2",[n.toString(),to.rows[0].id]);await c.query("INSERT INTO city_transactions(sender_player_id,recipient_player_id,amount,transaction_type,memo) VALUES($1,$2,$3,'bank_transfer','Virement bancaire')",[p.id,to.rows[0].id,n.toString()]);await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'bank_transfer',$2)",[p.id,JSON.stringify({recipient_id:to.rows[0].id,amount:n.toString()})]);return to.rows[0].display_name;});
  await ctx.reply(result==="target"?"Joueur introuvable.":result==="funds"?"Solde bancaire insuffisant.":"Virement effectué vers "+esc(result as string)+" : "+money(n),{parse_mode:"HTML"});return;
 }
 if(op==="loan"){
  const n=a&&/^\d{1,12}$/.test(a)?BigInt(a):0n;
  if(n<1000n||n>100000n){await ctx.reply("Usage : /bank loan 10000 (entre 1 000 et 100 000 ₡).");return;}
  const result=await withTx(async c=>{const r=await c.query<{level:number;cash:string}>("SELECT level,cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);if(!r.rows[0]||r.rows[0].level<3)return "level";const active=await c.query("SELECT 1 FROM city_player_loans WHERE player_id=$1 AND status='active' LIMIT 1",[p.id]);if(active.rowCount)return "active";const rate=12;const total=n+ n*BigInt(rate)/100n;const due=await c.query<{id:string}>("INSERT INTO city_player_loans(player_id,principal,interest_rate,total_due,remaining,due_at) VALUES($1,$2,$3,$4,$4,NOW()+INTERVAL '7 days') RETURNING id",[p.id,n.toString(),rate,total.toString()]);await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[n.toString(),p.id]);await c.query("INSERT INTO city_transactions(sender_player_id,recipient_player_id,amount,transaction_type,memo) VALUES(NULL,$1,$2,'loan_disbursement','Prêt bancaire #' || $3::text)",[p.id,n.toString(),due.rows[0]?.id]);return {id:due.rows[0]?.id,total};});
  if(result==="level")await ctx.reply("Niveau 3 requis pour demander un prêt.");else if(result==="active")await ctx.reply("Tu as déjà un prêt actif. Rembourse-le avant d'en demander un autre.");else await ctx.reply("Prêt accordé #"+(result as {id:string}).id+" : "+money(n)+" versés. Total à rembourser : "+money((result as {total:bigint}).total)+" (intérêt fixe de 12 %, échéance 7 jours).");return;
 }
 if(op==="repay"){
  const id=a,raw=b;const n=raw&&/^\d{1,15}$/.test(raw)?BigInt(raw):0n;if(!id||n<=0n){await ctx.reply("Usage : /bank repay ID montant");return;}
  const result=await withTx(async c=>{const loan=await c.query<{remaining:string}>("SELECT remaining::text FROM city_player_loans WHERE id=$1 AND player_id=$2 AND status='active' FOR UPDATE",[id,p.id]);if(!loan.rows[0])return "loan";const r=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);if(!r.rows[0]||BigInt(r.rows[0].cash)<n)return "funds";const paid=n>BigInt(loan.rows[0].remaining)?BigInt(loan.rows[0].remaining):n;const left=BigInt(loan.rows[0].remaining)-paid;await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[paid.toString(),p.id]);await c.query("UPDATE city_player_loans SET remaining=$1,status=CASE WHEN $1=0 THEN 'repaid' ELSE 'active' END,updated_at=NOW() WHERE id=$2",[left.toString(),id]);await c.query("INSERT INTO city_transactions(sender_player_id,amount,transaction_type,memo) VALUES($1,$2,'loan_repayment','Remboursement prêt #' || $3::text)",[p.id,paid.toString(),id]);return {paid,left};});
  if(result==="loan")await ctx.reply("Prêt actif introuvable.");else if(result==="funds")await ctx.reply("Espèces insuffisantes.");else await ctx.reply("Remboursement : "+money((result as {paid:bigint}).paid)+". Reste dû : "+money((result as {left:bigint}).left)+".");return;
 }
 const loans=await pool.query<{id:string;remaining:string;interest_rate:number;due_at:Date}>("SELECT id,remaining::text,interest_rate,due_at FROM city_player_loans WHERE player_id=$1 AND status='active' ORDER BY due_at",[p.id]);
 await ctx.reply("<b>🏦 TON COMPTE BANCAIRE</b>\nEspèces : "+money(p.cash)+"\nCompte courant : "+money(p.bank_balance)+"\n\n<b>Prêts actifs</b>\n"+(loans.rows.map(x=>"#"+x.id+" · reste "+money(x.remaining)+" · "+x.interest_rate+" % · échéance "+new Date(x.due_at).toLocaleDateString("fr-FR")).join("\n")||"Aucun prêt actif.")+"\n\n/bank deposit montant\n/bank withdraw montant\n/bank transfer @pseudo montant\n/bank loan montant (niveau 3+)\n/bank repay ID montant\n/bank — consulter les prêts",{parse_mode:"HTML"});
}

export async function criminalBankCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const banks=await pool.query<{id:number;name:string;description:string;min_level:number;min_reputation:number;fee_rate:number}>("SELECT id,name,description,min_level,min_reputation,fee_rate FROM city_criminal_banks WHERE active=TRUE ORDER BY id");
 const lines=banks.rows.map(x=>{const eligible=p.level>=x.min_level&&p.reputation>=x.min_reputation&&(x.id!==2||p.social_path==="underworld");return (eligible?"🟢":"🔒")+" <b>#"+x.id+" · "+esc(x.name)+"</b>\n"+esc(x.description)+"\nAccès : niveau "+x.min_level+", réputation "+x.min_reputation+(x.id===2?", parcours Underworld":"")+" · Frais : "+x.fee_rate+" %";});
 const [sub,idRaw,amountRaw]=args(ctx);
 if(sub==="deposit"||sub==="withdraw"){
  const id=Number(idRaw),n=amountRaw&&/^\d{1,15}$/.test(amountRaw)?BigInt(amountRaw):0n;
  if(!Number.isSafeInteger(id)||n<=0n){await ctx.reply("Usage : /crimebank deposit ID montant ou /crimebank withdraw ID montant");return;}
  const result=await withTx(async c=>{const bank=await c.query<{name:string;min_level:number;min_reputation:number;fee_rate:number}>("SELECT name,min_level,min_reputation,fee_rate FROM city_criminal_banks WHERE id=$1 AND active=TRUE FOR UPDATE",[id]);if(!bank.rows[0])return "bank";if(p.level<bank.rows[0].min_level||p.reputation<bank.rows[0].min_reputation||(id===2&&p.social_path!=="underworld"))return "access";const account=await c.query<{balance:string}>("SELECT balance::text FROM city_criminal_accounts WHERE player_id=$1 AND bank_id=$2 FOR UPDATE",[p.id,id]);const fee=n*BigInt(bank.rows[0].fee_rate)/100n;if(sub==="deposit"){const cash=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);if(!cash.rows[0]||BigInt(cash.rows[0].cash)<n)return "funds";await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[n.toString(),p.id]);await c.query("INSERT INTO city_criminal_accounts(player_id,bank_id,balance) VALUES($1,$2,$3) ON CONFLICT(player_id,bank_id) DO UPDATE SET balance=city_criminal_accounts.balance+EXCLUDED.balance",[p.id,id,(n-fee).toString()]);}else{if(!account.rows[0]||BigInt(account.rows[0].balance)<n)return "funds";await c.query("UPDATE city_criminal_accounts SET balance=balance-$1 WHERE player_id=$2 AND bank_id=$3",[n.toString(),p.id,id]);await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[n.toString(),p.id]);}await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'criminal_bank_transaction',$2)",[p.id,JSON.stringify({bank_id:id,operation:sub,amount:n.toString(),fee:fee.toString()})]);return bank.rows[0].name;});
  await ctx.reply(result==="bank"?"Banque introuvable.":result==="access"?"Tes conditions d'accès ne sont pas remplies.":result==="funds"?"Solde insuffisant.":"Opération réalisée auprès de "+esc(result as string)+".",{parse_mode:"HTML"});return;
 }
 const accounts=await pool.query<{name:string;balance:string}>("SELECT b.name,a.balance::text FROM city_criminal_accounts a JOIN city_criminal_banks b ON b.id=a.bank_id WHERE a.player_id=$1 ORDER BY b.id",[p.id]);
 await ctx.reply("<b>🕶️ RÉSEAU BANCAIRE CLANDESTIN</b>\n\n"+lines.join("\n\n")+"\n\n<b>Tes comptes</b>\n"+(accounts.rows.map(x=>esc(x.name)+" : "+money(x.balance)).join("\n")||"Aucun compte clandestin.")+"\n\n/crimebank deposit ID montant\n/crimebank withdraw ID montant",{parse_mode:"HTML"});
}

export async function blackMarketCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [sub,idRaw,qtyRaw]=args(ctx);
 if(sub==="buy"){
  const id=Number(idRaw),qty=qtyRaw&&/^\d{1,3}$/.test(qtyRaw)?Number(qtyRaw):1;
  if(!Number.isSafeInteger(id)||id<1||qty<1||qty>20){await ctx.reply("Usage : /blackmarket buy ID [quantité]");return;}
  const result=await withTx(async c=>{const item=await c.query<{name:string;price:string;min_level:number;min_reputation:number;underworld_only:boolean;stock:number}>("SELECT name,price::text,min_level,min_reputation,underworld_only,stock FROM city_black_market_items WHERE id=$1 AND active=TRUE FOR UPDATE",[id]);if(!item.rows[0])return "item";const x=item.rows[0];if(p.level<x.min_level||p.reputation<x.min_reputation||(x.underworld_only&&p.social_path!=="underworld"))return "access";if(x.stock<qty)return "stock";const total=BigInt(x.price)*BigInt(qty);const cash=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);if(!cash.rows[0]||BigInt(cash.rows[0].cash)<total)return "funds";await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[total.toString(),p.id]);await c.query("UPDATE city_black_market_items SET stock=stock-$1 WHERE id=$2",[qty,id]);await c.query("INSERT INTO city_black_market_purchases(player_id,item_id,quantity,total_paid) VALUES($1,$2,$3,$4)",[p.id,id,qty,total.toString()]);await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'black_market_purchase',$2)",[p.id,JSON.stringify({item_id:id,quantity:qty,total:total.toString()})]);return {name:x.name,total};});
  if(result==="item")await ctx.reply("Article introuvable.");else if(result==="access")await ctx.reply("Tu ne remplis pas les conditions d'accès.");else if(result==="stock")await ctx.reply("Stock insuffisant.");else if(result==="funds")await ctx.reply("Espèces insuffisantes.");else await ctx.reply("Achat fictif enregistré : "+esc((result as {name:string}).name)+" · "+money((result as {total:bigint}).total),{parse_mode:"HTML"});return;
 }
 const items=await pool.query<{id:number;name:string;category:string;description:string;price:string;min_level:number;min_reputation:number;underworld_only:boolean;stock:number}>("SELECT id,name,category,description,price::text,min_level,min_reputation,underworld_only,stock FROM city_black_market_items WHERE active=TRUE ORDER BY category,id");
 await ctx.reply("<b>🌑 MARCHÉ NOIR DE LÜRK CITY</b>\nLes articles et échanges sont entièrement fictifs et propres à l'univers du jeu.\n\n"+(items.rows.map(x=>"<b>#"+x.id+" · "+esc(x.name)+"</b> — "+money(x.price)+"\n"+esc(x.category)+" · Stock "+x.stock+"\n"+esc(x.description)+"\nAccès : niveau "+x.min_level+", réputation "+x.min_reputation+(x.underworld_only?", Underworld":"") ).join("\n\n")||"Aucun vendeur disponible.")+"\n\n/blackmarket buy ID [quantité]",{parse_mode:"HTML"});
}

export async function cityMissionsCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 await withTx(async c=>{await c.query(`INSERT INTO city_player_missions(player_id,mission_code,title,description,action_type,target_count,reward,assigned_on)
 SELECT $1,x.code,x.title,x.description,x.action_type,x.target_count,x.reward,CURRENT_DATE FROM (VALUES
 ('work3','Rythme de la ville','Effectue trois services rémunérés.','work',3,700::bigint),
 ('travel2','Explorateur urbain','Visite deux quartiers différents.','travel',2,450::bigint),
 ('crime1','Risque calculé','Termine un scénario criminel fictif.','crime_operation_completed',1,900::bigint),
 ('bank1','Premier virement','Effectue un virement bancaire.','bank_transfer',1,350::bigint),
 ('street2','Présence dans la rue','Effectue deux missions de rue.','street_job',2,600::bigint)
 ) x(code,title,description,action_type,target_count,reward) ON CONFLICT(player_id,mission_code,assigned_on) DO NOTHING`,[p.id]);});
 const r=await pool.query<{id:string;mission_code:string;title:string;description:string;action_type:string;target_count:number;reward:string;claimed_at:Date|null;progress:string}>("SELECT m.id,m.mission_code,m.title,m.description,m.action_type,m.target_count,m.reward::text,m.claimed_at,(SELECT COUNT(*)::text FROM player_actions a WHERE a.player_id=m.player_id AND a.action_type=m.action_type AND a.created_at>=m.assigned_on::timestamptz AND a.created_at<m.assigned_on::timestamptz+INTERVAL '1 day') progress FROM city_player_missions m WHERE m.player_id=$1 AND m.assigned_on=CURRENT_DATE ORDER BY m.id",[p.id]);
 const lines=r.rows.map(x=>{const n=Math.min(Number(x.progress),x.target_count),done=n>=x.target_count;return (done?"✅":"◈")+" <b>#"+x.id+" · "+esc(x.title)+"</b>\n"+esc(x.description)+"\nProgression : "+n+"/"+x.target_count+" · Récompense : "+money(x.reward)+(x.claimed_at?" · Déjà réclamée":done?"\n/mission claim "+x.id:"");});
 await ctx.reply("<b>🎯 MISSIONS DE LÜRK CITY</b>\nMissions renouvelées chaque jour et validées à partir de tes actions.\n\n"+lines.join("\n\n")+"\n\n/mission claim ID",{parse_mode:"HTML"});
}
export async function claimCityMissionCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const id=args(ctx)[0];if(!id||!/^\d+$/.test(id)){await ctx.reply("Usage : /mission claim ID");return;}
 const result=await withTx(async c=>{const q=await c.query<{id:string;reward:string;action_type:string;target_count:number;claimed_at:Date|null}>("SELECT id,reward::text,action_type,target_count,claimed_at FROM city_player_missions WHERE id=$1 AND player_id=$2 AND assigned_on=CURRENT_DATE FOR UPDATE",[id,p.id]);const x=q.rows[0];if(!x)return "missing";if(x.claimed_at)return "claimed";const n=await c.query<{count:string}>("SELECT COUNT(*)::text count FROM player_actions WHERE player_id=$1 AND action_type=$2 AND created_at>=CURRENT_DATE AND created_at<CURRENT_DATE+INTERVAL '1 day'",[p.id,x.action_type]);if(Number(n.rows[0]?.count??0)<x.target_count)return "progress";await c.query("UPDATE players SET cash=cash+$1,experience=experience+25 WHERE id=$2",[x.reward,p.id]);await c.query("UPDATE city_player_missions SET claimed_at=NOW() WHERE id=$1",[id]);await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'city_mission_reward',$2)",[p.id,JSON.stringify({mission_id:id,reward:x.reward})]);return x.reward;});
 if(result==="missing")await ctx.reply("Mission introuvable.");else if(result==="claimed")await ctx.reply("Récompense déjà récupérée.");else if(result==="progress")await ctx.reply("Objectif non atteint. Consulte /missions.");else await ctx.reply("🏆 Mission terminée : +"+money(result as string)+" et +25 XP.");
}
