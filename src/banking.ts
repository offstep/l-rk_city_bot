import type { Context } from "telegraf";
import { Markup } from "telegraf";
import { pool } from "./db.js";
import { buildInstallmentPlan, calculateCreditLimit, calculateLatePenalty, calculateTotalDue, resolveCreditTerms } from "./credit_logic.js";
import { calculateMarketPrice, calculateMarketResale, marketDiscountLabel } from "./market_logic.js";

const money=(v:string|number|bigint)=>new Intl.NumberFormat("fr-FR").format(Number(v))+" ₡";
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const args=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1);
async function getPlayer(ctx:Context){
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;cash:string;bank_balance:string;level:number;reputation:number;social_path:string}>("SELECT id,cash::text,bank_balance::text,level,reputation,social_path FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}
async function withTx<T>(fn:(c:import("pg").PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v;}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}}
async function refreshLoanPenalties(playerId:string){
 await withTx(async client=>{
  const loans=await client.query<{id:string}>("SELECT id FROM city_player_loans WHERE player_id=$1 AND status IN ('active','defaulted') FOR UPDATE",[playerId]);
  for(const loan of loans.rows){
   const installments=await client.query<{installment_no:number;amount_due:string;amount_paid:string;due_at:Date;penalty_accrued:string;penalty_paid:string;penalty_days_charged:number}>(
    "SELECT installment_no,amount_due::text,amount_paid::text,due_at,penalty_accrued::text,penalty_paid::text,penalty_days_charged FROM city_player_loan_installments WHERE loan_id=$1 AND status='pending' ORDER BY installment_no FOR UPDATE",[loan.id]);
   for(const item of installments.rows){
    const overdueDays=Math.max(0,Math.floor((Date.now()-new Date(item.due_at).getTime())/86_400_000));
    const added=calculateLatePenalty(BigInt(item.amount_due)-BigInt(item.amount_paid),overdueDays,item.penalty_days_charged,BigInt(item.penalty_accrued),BigInt(item.amount_due));
    if(added>0n||overdueDays>item.penalty_days_charged){
     await client.query("UPDATE city_player_loan_installments SET penalty_accrued=penalty_accrued+$1,penalty_days_charged=GREATEST(penalty_days_charged,$2) WHERE loan_id=$3 AND installment_no=$4",
      [added.toString(),overdueDays,loan.id,item.installment_no]);
    }
   }
   const totals=await client.query<{remaining:string;penalty_balance:string;is_defaulted:boolean}>(
    "SELECT COALESCE(SUM(amount_due-amount_paid),0)::text AS remaining,COALESCE(SUM(penalty_accrued-penalty_paid),0)::text AS penalty_balance,COALESCE(BOOL_OR(amount_paid<amount_due AND due_at<=NOW()-INTERVAL '30 days'),FALSE) AS is_defaulted FROM city_player_loan_installments WHERE loan_id=$1",[loan.id]);
   const t=totals.rows[0]!;
   const fullyPaid=BigInt(t.remaining)===0n&&BigInt(t.penalty_balance)===0n;
   await client.query("UPDATE city_player_loans SET remaining=$1,penalty_balance=$2,status=CASE WHEN $3 THEN 'repaid' WHEN $4 THEN 'defaulted' ELSE status END,defaulted_at=CASE WHEN $4 THEN COALESCE(defaulted_at,NOW()) ELSE defaulted_at END,updated_at=NOW() WHERE id=$5",
    [t.remaining,t.penalty_balance,fullyPaid,t.is_defaulted,loan.id]);
  }
 });
}


export async function bankCommand(ctx:Context,override?:{op:string;a?:string;b?:string}){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 await refreshLoanPenalties(p.id);
 const parsed=args(ctx);const [op,a,b]=override?[override.op,override.a,override.b]:parsed;
 if(op==="deposit"||op==="withdraw"){
  const n=a&&/^\d{1,15}$/.test(a)?BigInt(a):0n;if(n<=0n){await ctx.reply("Usage : /bank deposit 500 ou /bank withdraw 500");return;}
  const result=await withTx(async c=>{const r=await c.query<{cash:string;bank_balance:string}>("SELECT cash::text,bank_balance::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);const x=r.rows[0];if(!x)return "missing";if(op==="deposit"){if(BigInt(x.cash)<n)return "funds";await c.query("UPDATE players SET cash=cash-$1,bank_balance=bank_balance+$1 WHERE id=$2",[n.toString(),p.id]);}else{if(BigInt(x.bank_balance)<n)return "funds";await c.query("UPDATE players SET bank_balance=bank_balance-$1,cash=cash+$1 WHERE id=$2",[n.toString(),p.id]);}await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,$2,$3)",[p.id,"bank_"+op,JSON.stringify({amount:n.toString()})]);return "ok";});
  await ctx.reply(result==="ok"?"✓ "+(op==="deposit"?"Dépôt":"Retrait")+" confirmé : "+money(n):result==="funds"?"Solde insuffisant.":"Compte introuvable.");return;
 }
 if(op==="loan"){
  const n=a&&/^\d{1,12}$/.test(a)?BigInt(a):0n;
  const days=b?Number(b):7;
  const terms=resolveCreditTerms(days);
  if(n<1000n||!terms){
   const limit=calculateCreditLimit(p.level,p.reputation);
   await ctx.reply("<b>💳 OFFRES DE CRÉDIT</b>\nLimite actuelle estimée : "+money(limit)+"\n\n7 jours : 6 % · 1 échéance\n14 jours : 10 % · 2 échéances hebdomadaires\n30 jours : 16 % · 4 échéances\n\nConditions : niveau 3 minimum, un seul crédit en cours.\nRetard : 1 % par jour sur chaque échéance impayée, plafonné à 25 % de cette échéance. Défaut après 30 jours de retard.\n\nUsage : /bank loan montant [7|14|30]",{parse_mode:"HTML"});return;
  }
  const result=await withTx(async client=>{
   const account=await client.query<{level:number;reputation:number}>("SELECT level,reputation FROM players WHERE id=$1 FOR UPDATE",[p.id]);
   const user=account.rows[0];if(!user||user.level<3)return "level";
   const limit=calculateCreditLimit(user.level,user.reputation);
   if(n>limit)return {kind:"limit",limit};
   const active=await client.query("SELECT 1 FROM city_player_loans WHERE player_id=$1 AND status IN ('active','defaulted') LIMIT 1",[p.id]);
   if(active.rowCount)return "active";
   const total=calculateTotalDue(n,terms.interestRate);
   const start=new Date();
   const plan=buildInstallmentPlan(total,terms,start);
   const finalDue=plan[plan.length-1]!.dueAt;
   const created=await client.query<{id:string}>(
    "INSERT INTO city_player_loans(player_id,principal,interest_rate,total_due,remaining,due_at,term_days,installment_count,penalty_balance) VALUES($1,$2,$3,$4,$4,$5,$6,$7,0) RETURNING id",
    [p.id,n.toString(),terms.interestRate,total.toString(),finalDue,terms.days,plan.length]);
   const loanId=created.rows[0]!.id;
   for(const item of plan){
    await client.query("INSERT INTO city_player_loan_installments(loan_id,installment_no,amount_due,due_at) VALUES($1,$2,$3,$4)",
     [loanId,item.installmentNo,item.amountDue.toString(),item.dueAt]);
   }
   await client.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[n.toString(),p.id]);
   await client.query("INSERT INTO city_transactions(sender_player_id,recipient_player_id,amount,transaction_type,memo) VALUES(NULL,$1,$2,'loan_disbursement','Crédit bancaire #' || $3::text)",[p.id,n.toString(),loanId]);
   await client.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'credit_issued',$2)",[p.id,JSON.stringify({loan_id:loanId,principal:n.toString(),interest_rate:terms.interestRate,term_days:terms.days,total_due:total.toString()})]);
   return {kind:"ok",id:loanId,total,rate:terms.interestRate,plan};
  });
  if(result==="level")await ctx.reply("Niveau 3 requis pour demander un crédit.");
  else if(result==="active")await ctx.reply("Tu as déjà un crédit en cours ou en défaut. Régularise-le avant une nouvelle demande.");
  else if(typeof result==="object"&&result!==null&&"limit" in result)await ctx.reply("Montant supérieur à ta limite actuelle : "+money(result.limit??0n)+". Consulte /bank loan pour les offres.");
  else if(typeof result==="object"&&result!==null&&"plan" in result)await ctx.reply("💳 <b>Crédit accordé #"+result.id+"</b>\nMontant reçu : "+money(n)+"\nIntérêts : "+result.rate+" %\nTotal à rembourser : <b>"+money(result.total)+"</b>\n\n"+result.plan.map((x)=>"Échéance "+x.installmentNo+" : "+money(x.amountDue)+" · "+x.dueAt.toLocaleDateString("fr-FR")).join("\n")+"\n\nUtilise /bank repay "+result.id+" montant pour rembourser.",{parse_mode:"HTML"});
  return;
 }
 if(op==="repay"){
  const id=a,raw=b;const requested=raw&&/^\d{1,15}$/.test(raw)?BigInt(raw):0n;
  if(!id||requested<=0n){await ctx.reply("Usage : /bank repay ID montant");return;}
  const result=await withTx(async client=>{
   const loan=await client.query<{remaining:string;penalty_balance:string;status:string}>(
    "SELECT remaining::text,penalty_balance::text,status FROM city_player_loans WHERE id=$1 AND player_id=$2 AND status IN ('active','defaulted') FOR UPDATE",[id,p.id]);
   if(!loan.rows[0])return "loan";
   const cash=await client.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
   if(!cash.rows[0])return "player";
   if(BigInt(cash.rows[0].cash)<=0n)return "funds";
   const totalOwed=BigInt(loan.rows[0].remaining)+BigInt(loan.rows[0].penalty_balance);
   if(totalOwed<=0n)return "paid";
   const amount=requested<totalOwed?requested:totalOwed;
   if(BigInt(cash.rows[0].cash)<amount)return "funds";
   let left=amount;
   let penaltyPaid=left<BigInt(loan.rows[0].penalty_balance)?left:BigInt(loan.rows[0].penalty_balance);
   let penaltyToAllocate=penaltyPaid;
   const installments=await client.query<{installment_no:number;penalty_accrued:string;penalty_paid:string}>(
    "SELECT installment_no,penalty_accrued::text,penalty_paid::text FROM city_player_loan_installments WHERE loan_id=$1 ORDER BY installment_no FOR UPDATE",[id]);
   for(const item of installments.rows){
    if(penaltyToAllocate<=0n)break;
    const outstanding=BigInt(item.penalty_accrued)-BigInt(item.penalty_paid);
    const applied=penaltyToAllocate<outstanding?penaltyToAllocate:outstanding;
    if(applied>0n){
     await client.query("UPDATE city_player_loan_installments SET penalty_paid=penalty_paid+$1 WHERE loan_id=$2 AND installment_no=$3",[applied.toString(),id,item.installment_no]);
     penaltyToAllocate-=applied;
    }
   }
   left-=penaltyPaid;
   let installmentPaid=left;
   const dueInstallments=await client.query<{installment_no:number;amount_due:string;amount_paid:string}>(
    "SELECT installment_no,amount_due::text,amount_paid::text FROM city_player_loan_installments WHERE loan_id=$1 AND amount_paid<amount_due ORDER BY installment_no FOR UPDATE",[id]);
   for(const item of dueInstallments.rows){
    if(left<=0n)break;
    const outstanding=BigInt(item.amount_due)-BigInt(item.amount_paid);
    const applied=left<outstanding?left:outstanding;
    await client.query("UPDATE city_player_loan_installments SET amount_paid=amount_paid+$1,status=CASE WHEN amount_paid+$1>=amount_due THEN 'paid' ELSE 'pending' END WHERE loan_id=$2 AND installment_no=$3",[applied.toString(),id,item.installment_no]);
    left-=applied;
   }
   const totals=await client.query<{remaining:string;penalty_balance:string}>(
    "SELECT COALESCE(SUM(amount_due-amount_paid),0)::text AS remaining,COALESCE(SUM(penalty_accrued-penalty_paid),0)::text AS penalty_balance FROM city_player_loan_installments WHERE loan_id=$1",[id]);
   const remaining=BigInt(totals.rows[0]!.remaining),penaltyBalance=BigInt(totals.rows[0]!.penalty_balance);
   const status=remaining===0n&&penaltyBalance===0n?"repaid":loan.rows[0].status;
   await client.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[amount.toString(),p.id]);
   await client.query("UPDATE city_player_loans SET remaining=$1,penalty_balance=$2,status=$3,updated_at=NOW() WHERE id=$4",[remaining.toString(),penaltyBalance.toString(),status,id]);
   await client.query("INSERT INTO city_player_loan_payments(loan_id,player_id,amount,penalty_paid,installment_paid) VALUES($1,$2,$3,$4,$5)",[id,p.id,amount.toString(),penaltyPaid.toString(),installmentPaid.toString()]);
   await client.query("INSERT INTO city_transactions(sender_player_id,amount,transaction_type,memo) VALUES($1,$2,'loan_repayment','Remboursement crédit #' || $3::text)",[p.id,amount.toString(),id]);
   await client.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'credit_repayment',$2)",[p.id,JSON.stringify({loan_id:id,amount:amount.toString(),penalty_paid:penaltyPaid.toString(),installment_paid:installmentPaid.toString()})]);
   return {amount,penaltyPaid,installmentPaid,remaining,penaltyBalance,status};
  });
  if(result==="loan")await ctx.reply("Crédit actif introuvable.");
  else if(result==="player")await ctx.reply("Compte citoyen introuvable.");
  else if(result==="funds")await ctx.reply("Espèces insuffisantes pour ce remboursement.");
  else if(result==="paid")await ctx.reply("Ce crédit est déjà intégralement réglé.");
  else await ctx.reply("✓ <b>Remboursement enregistré</b>\nPayé : "+money(result.amount)+"\nPénalités réglées : "+money(result.penaltyPaid)+"\nÉchéances réglées : "+money(result.installmentPaid)+"\nReste des échéances : "+money(result.remaining)+"\nPénalités restantes : "+money(result.penaltyBalance)+"\nStatut : "+(result.status==="repaid"?"Soldé":result.status==="defaulted"?"En défaut":"En cours"),{parse_mode:"HTML"});
  return;
 }
 const loans=await pool.query<{id:string;principal:string;remaining:string;penalty_balance:string;interest_rate:number;term_days:number;due_at:Date;status:string;next_due:Date|null;next_amount:string|null}>(
  "SELECT l.id,l.principal::text,l.remaining::text,l.penalty_balance::text,l.interest_rate,l.term_days,l.due_at,l.status,(SELECT i.due_at FROM city_player_loan_installments i WHERE i.loan_id=l.id AND i.amount_paid<i.amount_due ORDER BY i.installment_no LIMIT 1) AS next_due,(SELECT (i.amount_due-i.amount_paid)::text FROM city_player_loan_installments i WHERE i.loan_id=l.id AND i.amount_paid<i.amount_due ORDER BY i.installment_no LIMIT 1) AS next_amount FROM city_player_loans l WHERE l.player_id=$1 AND l.status IN ('active','defaulted') ORDER BY l.due_at",[p.id]);
 const bankKeyboard=Markup.inlineKeyboard([
  [Markup.button.callback("➕ Déposer 500","bank:deposit:500"),Markup.button.callback("➕ 2 000","bank:deposit:2000")],
  [Markup.button.callback("➖ Retirer 500","bank:withdraw:500"),Markup.button.callback("➖ 2 000","bank:withdraw:2000")],
  [Markup.button.callback("💳 Crédit 1 000 · 7 j","bank:loan:1000:7"),Markup.button.callback("💳 Crédit 5 000 · 14 j","bank:loan:5000:14")],
  [Markup.button.callback("↗️ Effectuer un virement","bank:transfer")],
  [Markup.button.callback("📋 Mes contrats","quick:contracts"),Markup.button.callback("🏙️ Menu","quick:menu")]
 ]);
 await ctx.reply("<b>🏦 TON COMPTE BANCAIRE</b>\n<code>━━━━━━━━━━━━━━━━</code>\n💵 Espèces : <b>"+money(p.cash)+"</b>\n🏦 Compte courant : <b>"+money(p.bank_balance)+"</b>\n\n<b>💳 CRÉDITS EN COURS</b>\n"+(loans.rows.map(x=>"#"+x.id+" · "+(x.status==="defaulted"?"⚠️ EN DÉFAUT":"EN COURS")+"\nCapital : "+money(x.principal)+" · "+x.interest_rate+" % · "+x.term_days+" j\nProchaine échéance : "+(x.next_due?new Date(x.next_due).toLocaleDateString("fr-FR")+" · "+money(x.next_amount??"0"):"aucune")+"\nReste : <b>"+money(BigInt(x.remaining)+BigInt(x.penalty_balance))+"</b>").join("\n\n")||"Aucun crédit en cours.")+"\n\n<b>OFFRES</b> · 7 j : 6 % · 14 j : 10 % · 30 j : 16 %\nLimite de crédit : <b>"+money(calculateCreditLimit(p.level,p.reputation))+"</b>\n\n<i>Choisis une opération rapide ci-dessous. Les commandes restent disponibles pour les autres montants et virements.</i>",{parse_mode:"HTML",...bankKeyboard});
}

export async function bankCallback(ctx:Context){
 const data=ctx.callbackQuery&&"data" in ctx.callbackQuery?ctx.callbackQuery.data:"";
 await ctx.answerCbQuery();
 const parts=data.split(":");
 if(parts[1]==="deposit"||parts[1]==="withdraw"){const amount=parts[2]??"";if(!/^\d{1,15}$/.test(amount))return;return bankCommand(ctx,{op:parts[1]!,a:amount});}
 if(parts[1]==="loan"){const amount=parts[2]??"",days=parts[3]??"7";if(!/^\d{1,12}$/.test(amount)||!["7","14","30"].includes(days))return;return bankCommand(ctx,{op:"loan",a:amount,b:days});}
 return bankCommand(ctx);
}

export async function criminalBankCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [sub,idRaw,amountRaw]=args(ctx);
 const id=Number(idRaw);
 const access=(bank:{min_level:number;min_reputation:number;id:number})=>p.level>=bank.min_level&&p.reputation>=bank.min_reputation&&(bank.id!==2||p.social_path==="underworld");
 if(sub==="open"||sub==="talk"){
  if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /crimebank open ID ou /crimebank talk ID");return;}
  const bank=await pool.query<{id:number;name:string;description:string;min_level:number;min_reputation:number;fee_rate:number;contact_npc_id:string|null;contact_name:string|null;contact_role:string|null;contact_bio:string|null}>(
   "SELECT b.id,b.name,b.description,b.min_level,b.min_reputation,b.fee_rate,b.contact_npc_id,n.display_name AS contact_name,n.role AS contact_role,n.biography AS contact_bio FROM city_criminal_banks b LEFT JOIN npc_characters n ON n.id=b.contact_npc_id WHERE b.id=$1 AND b.active=TRUE",[id]);
  const b=bank.rows[0];if(!b){await ctx.reply("Banque clandestine introuvable.");return;}
  if(!access(b)){await ctx.reply("Accès refusé. Niveau requis : "+b.min_level+" · Réputation requise : "+b.min_reputation+(b.id===2?" · Parcours Underworld obligatoire.":""));return;}
  if(sub==="open"){
   await pool.query("INSERT INTO city_criminal_accounts(player_id,bank_id,balance) VALUES($1,$2,0) ON CONFLICT(player_id,bank_id) DO NOTHING",[p.id,id]);
   await ctx.reply("Compte ouvert auprès de <b>"+esc(b.name)+"</b>. Frais par opération : "+b.fee_rate+" %.\nDépose des fonds avec /crimebank deposit "+id+" montant.",{parse_mode:"HTML"});return;
  }
  if(b.contact_npc_id){
   await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) VALUES($1,$2,'criminal_bank_contact',$3,NULL)",[b.contact_npc_id,p.id,"Rencontre au guichet de "+b.name]);
  }
  await ctx.reply("<b>🕶️ CONTACT : "+esc(b.contact_name??"Intermédiaire inconnu")+"</b>\n"+esc(b.contact_role??"Intermédiaire bancaire")+"\n\n"+esc(b.contact_bio??"Le contact reste discret.")+"\n\n<i>Tu as été reçu au guichet de "+esc(b.name)+". La conversation ne modifie pas les conditions d'accès.</i>",{parse_mode:"HTML"});return;
 }
 if(sub==="deposit"||sub==="withdraw"){
  const n=amountRaw&&/^\d{1,15}$/.test(amountRaw)?BigInt(amountRaw):0n;
  if(!Number.isSafeInteger(id)||id<1||n<=0n){await ctx.reply("Usage : /crimebank deposit ID montant ou /crimebank withdraw ID montant");return;}
  const result=await withTx(async c=>{
   const bank=await c.query<{id:number;name:string;min_level:number;min_reputation:number;fee_rate:number}>("SELECT id,name,min_level,min_reputation,fee_rate FROM city_criminal_banks WHERE id=$1 AND active=TRUE FOR UPDATE",[id]);
   const b=bank.rows[0];if(!b)return {kind:"bank" as const};if(!access(b))return {kind:"access" as const,level:b.min_level,reputation:b.min_reputation};
   const account=await c.query<{balance:string}>("SELECT balance::text FROM city_criminal_accounts WHERE player_id=$1 AND bank_id=$2 FOR UPDATE",[p.id,id]);
   if(!account.rows[0])return {kind:"account" as const};
   const fee=n*BigInt(b.fee_rate)/100n;
   if(sub==="deposit"){
    const cash=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
    if(!cash.rows[0]||BigInt(cash.rows[0].cash)<n)return {kind:"funds" as const};
    const net=n-fee;if(net<=0n)return {kind:"small" as const};
    await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[n.toString(),p.id]);
    await c.query("UPDATE city_criminal_accounts SET balance=balance+$1 WHERE player_id=$2 AND bank_id=$3",[net.toString(),p.id,id]);
    await c.query("INSERT INTO city_criminal_bank_transactions(player_id,bank_id,operation,gross_amount,fee_amount,net_amount) VALUES($1,$2,'deposit',$3,$4,$5)",[p.id,id,n.toString(),fee.toString(),net.toString()]);
   }else{
    const debit=n+fee;if(BigInt(account.rows[0].balance)<debit)return {kind:"funds" as const};
    await c.query("UPDATE city_criminal_accounts SET balance=balance-$1 WHERE player_id=$2 AND bank_id=$3",[debit.toString(),p.id,id]);
    await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[n.toString(),p.id]);
    await c.query("INSERT INTO city_criminal_bank_transactions(player_id,bank_id,operation,gross_amount,fee_amount,net_amount) VALUES($1,$2,'withdraw',$3,$4,$5)",[p.id,id,n.toString(),fee.toString(),n.toString()]);
   }
   await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'criminal_bank_transaction',$2)",[p.id,JSON.stringify({bank_id:id,operation:sub,gross_amount:n.toString(),fee:fee.toString()})]);
   return {kind:"ok" as const,name:b.name,fee,amount:n};
  });
  if(result.kind==="bank")await ctx.reply("Banque introuvable.");
  else if(result.kind==="access")await ctx.reply("Accès refusé. Niveau requis : "+result.level+" · Réputation requise : "+result.reputation+".");
  else if(result.kind==="account")await ctx.reply("Tu n'as pas de compte dans cette banque. Ouvre-le avec /crimebank open "+id+".");
  else if(result.kind==="funds")await ctx.reply("Solde insuffisant (frais inclus pour un retrait).");
  else if(result.kind==="small")await ctx.reply("Montant trop faible après déduction des frais.");
  else await ctx.reply("✓ Opération enregistrée auprès de <b>"+esc(result.name)+"</b>.\nMontant : "+money(result.amount)+" · Frais : "+money(result.fee),{parse_mode:"HTML"});
  return;
 }
 const banks=await pool.query<{id:number;name:string;description:string;min_level:number;min_reputation:number;fee_rate:number;contact_name:string|null}>(
  "SELECT b.id,b.name,b.description,b.min_level,b.min_reputation,b.fee_rate,n.display_name AS contact_name FROM city_criminal_banks b LEFT JOIN npc_characters n ON n.id=b.contact_npc_id WHERE b.active=TRUE ORDER BY b.id");
 const lines=banks.rows.map(x=>{const eligible=access(x);return (eligible?"🟢":"🔒")+" <b>#"+x.id+" · "+esc(x.name)+"</b>\n"+esc(x.description)+"\nContact : "+esc(x.contact_name??"Non communiqué")+"\nAccès : niveau "+x.min_level+", réputation "+x.min_reputation+(x.id===2?", parcours Underworld":"")+" · Frais : "+x.fee_rate+" % par opération";});
 const accounts=await pool.query<{id:number;name:string;balance:string}>("SELECT b.id,b.name,a.balance::text FROM city_criminal_accounts a JOIN city_criminal_banks b ON b.id=a.bank_id WHERE a.player_id=$1 ORDER BY b.id",[p.id]);
 const history=await pool.query<{name:string;operation:string;gross_amount:string;fee_amount:string;created_at:Date}>("SELECT b.name,t.operation,t.gross_amount::text,t.fee_amount::text,t.created_at FROM city_criminal_bank_transactions t JOIN city_criminal_banks b ON b.id=t.bank_id WHERE t.player_id=$1 ORDER BY t.created_at DESC LIMIT 5",[p.id]);
 await ctx.reply("<b>🕶️ RÉSEAU BANCAIRE CLANDESTIN</b>\n\n"+(lines.join("\n\n")||"Aucune banque disponible.")+"\n\n<b>Tes comptes</b>\n"+(accounts.rows.map(x=>"#"+x.id+" · "+esc(x.name)+" : "+money(x.balance)).join("\n")||"Aucun compte clandestin.")+"\n\n<b>Dernières opérations</b>\n"+(history.rows.map(x=>esc(x.name)+" · "+(x.operation==="deposit"?"Dépôt":"Retrait")+" "+money(x.gross_amount)+" · frais "+money(x.fee_amount)+" · "+new Date(x.created_at).toLocaleDateString("fr-FR")).join("\n")||"Aucune opération.")+"\n\n/crimebank open ID\n/crimebank talk ID\n/crimebank deposit ID montant\n/crimebank withdraw ID montant",{parse_mode:"HTML"});
}

export async function blackMarketCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [sub,idRaw,qtyRaw]=args(ctx);
 const qty=qtyRaw?( /^\\d{1,2}$/.test(qtyRaw)?Number(qtyRaw):0):1;
 const validId=Number.isSafeInteger(Number(idRaw))&&Number(idRaw)>0;
 const eligible=(seller:{min_level:number;min_reputation:number;required_path:string|null})=>
  p.level>=seller.min_level&&p.reputation>=seller.min_reputation&&(!seller.required_path||p.social_path===seller.required_path);

 if(sub==="buy"||sub==="sell"){
  const id=Number(idRaw);
  if(!validId||qty<1||qty>20){await ctx.reply("Usage : /market buy ID [quantité] ou /market sell ID [quantité]");return;}
  const result=await withTx(async c=>{
   const current=await c.query<{level:number;reputation:number;social_path:string;cash:string}>(
    "SELECT level,reputation,social_path,cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
   const user=current.rows[0];if(!user)return {kind:"player" as const};
   const itemResult=await c.query<{
    id:number;name:string;price:string;base_price:string;min_level:number;min_reputation:number;
    underworld_only:boolean;stock:number;seller_id:string;seller_name:string;
    seller_min_level:number;seller_min_reputation:number;required_path:string|null
   }>(`SELECT i.id,i.name,i.price::text,i.base_price::text,i.min_level,i.min_reputation,i.underworld_only,i.stock,
      s.id::text seller_id,s.name seller_name,s.min_level seller_min_level,s.min_reputation seller_min_reputation,s.required_path
     FROM city_black_market_items i JOIN city_black_market_sellers s ON s.id=i.seller_id
     WHERE i.id=$1 AND i.active=TRUE AND s.active=TRUE FOR UPDATE OF i,s`,[id]);
   const item=itemResult.rows[0];if(!item)return {kind:"item" as const};
   if(sub==="buy"){
    if(user.level<item.min_level||user.reputation<item.min_reputation||(item.underworld_only&&user.social_path!=="underworld")||
       user.level<item.seller_min_level||user.reputation<item.seller_min_reputation||(item.required_path&&user.social_path!==item.required_path))
      return {kind:"access" as const,seller:item.seller_name,level:Math.max(item.min_level,item.seller_min_level),reputation:Math.max(item.min_reputation,item.seller_min_reputation),path:item.required_path??(item.underworld_only?"underworld":null)};
    if(item.stock<qty)return {kind:"stock" as const,stock:item.stock};
    const standingRow=await c.query<{reputation:number}>("SELECT reputation FROM city_black_market_standing WHERE player_id=$1 AND seller_id=$2 FOR UPDATE",[p.id,item.seller_id]);
    const standing=standingRow.rows[0]?.reputation??0;
    const unitPrice=calculateMarketPrice(BigInt(item.base_price),item.id,Date.now(),item.stock,standing);
    const total=unitPrice*BigInt(qty);
    if(BigInt(user.cash)<total)return {kind:"funds" as const,total,cash:BigInt(user.cash)};
    await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[total.toString(),p.id]);
    await c.query("UPDATE city_black_market_items SET stock=stock-$1,price=$2 WHERE id=$3",[qty,unitPrice.toString(),id]);
    await c.query(`INSERT INTO city_black_market_inventory(player_id,item_id,quantity) VALUES($1,$2,$3)
      ON CONFLICT(player_id,item_id) DO UPDATE SET quantity=city_black_market_inventory.quantity+EXCLUDED.quantity,updated_at=NOW()`,[p.id,id,qty]);
    await c.query(`INSERT INTO city_black_market_standing(player_id,seller_id,reputation) VALUES($1,$2,1)
      ON CONFLICT(player_id,seller_id) DO UPDATE SET reputation=city_black_market_standing.reputation+1,updated_at=NOW()`,[p.id,item.seller_id]);
    await c.query("INSERT INTO city_black_market_trades(player_id,seller_id,item_id,operation,quantity,unit_price,total_amount) VALUES($1,$2,$3,'buy',$4,$5,$6)",[p.id,item.seller_id,id,qty,unitPrice.toString(),total.toString()]);
    await c.query("INSERT INTO city_black_market_purchases(player_id,item_id,quantity,total_paid) VALUES($1,$2,$3,$4)",[p.id,id,qty,total.toString()]);
    await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'black_market_purchase',$2)",[p.id,JSON.stringify({item_id:id,seller_id:item.seller_id,quantity:qty,unit_price:unitPrice.toString(),total:total.toString()})]);
    return {kind:"bought" as const,name:item.name,seller:item.seller_name,unitPrice,total,qty,standing:standing+1};
   }
   const inventory=await c.query<{quantity:number}>("SELECT quantity FROM city_black_market_inventory WHERE player_id=$1 AND item_id=$2 FOR UPDATE",[p.id,id]);
   if(!inventory.rows[0]||inventory.rows[0].quantity<qty)return {kind:"inventory" as const,owned:inventory.rows[0]?.quantity??0};
   const standingRow=await c.query<{reputation:number}>("SELECT reputation FROM city_black_market_standing WHERE player_id=$1 AND seller_id=$2 FOR UPDATE",[p.id,item.seller_id]);
   const standing=standingRow.rows[0]?.reputation??0;
   const marketPrice=calculateMarketPrice(BigInt(item.base_price),item.id,Date.now(),item.stock,standing);
   const unitPrice=calculateMarketResale(marketPrice);
   const total=unitPrice*BigInt(qty);
   await c.query("UPDATE city_black_market_inventory SET quantity=quantity-$1,updated_at=NOW() WHERE player_id=$2 AND item_id=$3",[qty,p.id,id]);
   await c.query("UPDATE city_black_market_items SET stock=stock+$1,price=$2 WHERE id=$3",[qty,marketPrice.toString(),id]);
   await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[total.toString(),p.id]);
   await c.query(`INSERT INTO city_black_market_standing(player_id,seller_id,reputation) VALUES($1,$2,1)
    ON CONFLICT(player_id,seller_id) DO UPDATE SET reputation=city_black_market_standing.reputation+1,updated_at=NOW()`,[p.id,item.seller_id]);
   await c.query("INSERT INTO city_black_market_trades(player_id,seller_id,item_id,operation,quantity,unit_price,total_amount) VALUES($1,$2,$3,'sell',$4,$5,$6)",[p.id,item.seller_id,id,qty,unitPrice.toString(),total.toString()]);
   await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'black_market_sale',$2)",[p.id,JSON.stringify({item_id:id,seller_id:item.seller_id,quantity:qty,unit_price:unitPrice.toString(),total:total.toString()})]);
   return {kind:"sold" as const,name:item.name,seller:item.seller_name,unitPrice,total,qty,standing:standing+1};
  });
  if(result.kind==="player")await ctx.reply("Compte citoyen introuvable.");
  else if(result.kind==="item")await ctx.reply("Article ou vendeur introuvable.");
  else if(result.kind==="access")await ctx.reply("Accès refusé chez "+esc(result.seller)+". Niveau requis : "+result.level+" · Réputation : "+result.reputation+(result.path?" · Parcours : "+result.path:"")+".");
  else if(result.kind==="stock")await ctx.reply("Stock insuffisant. Il reste "+result.stock+" exemplaire(s).");
  else if(result.kind==="funds")await ctx.reply("Espèces insuffisantes. Prix total : "+money(result.total)+" · Ton solde : "+money(result.cash)+".");
  else if(result.kind==="inventory")await ctx.reply("Tu ne possèdes pas assez d'exemplaires. Quantité disponible : "+result.owned+".");
  else if(result.kind==="bought")await ctx.reply("✓ <b>ACHAT CONFIRMÉ</b>\n"+esc(result.name)+" × "+result.qty+"\nVendeur : "+esc(result.seller)+"\nPrix unitaire : "+money(result.unitPrice)+"\nTotal : <b>"+money(result.total)+"</b>\nRéputation vendeur : "+result.standing,{parse_mode:"HTML"});
  else await ctx.reply("✓ <b>REVENTE CONFIRMÉE</b>\n"+esc(result.name)+" × "+result.qty+"\nVendeur : "+esc(result.seller)+"\nPrix de reprise : "+money(result.unitPrice)+"\nCrédit reçu : <b>+"+money(result.total)+"</b>\nRéputation vendeur : "+result.standing,{parse_mode:"HTML"});
  return;
 }

 const [sellers,items,inventory,history,standingRows]=await Promise.all([
  pool.query<{id:string;name:string;description:string;district_slug:string;min_level:number;min_reputation:number;required_path:string|null;contact_name:string|null}>(
   "SELECT s.id::text,s.name,s.description,s.district_slug,s.min_level,s.min_reputation,s.required_path,n.display_name contact_name FROM city_black_market_sellers s LEFT JOIN npc_characters n ON n.id=s.contact_npc_id WHERE s.active=TRUE ORDER BY s.min_level,s.id"),
  pool.query<{id:number;name:string;category:string;description:string;base_price:string;min_level:number;min_reputation:number;underworld_only:boolean;stock:number;seller_id:string;seller_name:string;seller_min_level:number;seller_min_reputation:number;required_path:string|null}>(
   "SELECT i.id,i.name,i.category,i.description,i.base_price::text,i.min_level,i.min_reputation,i.underworld_only,i.stock,s.id::text seller_id,s.name seller_name,s.min_level seller_min_level,s.min_reputation seller_min_reputation,s.required_path FROM city_black_market_items i JOIN city_black_market_sellers s ON s.id=i.seller_id WHERE i.active=TRUE AND s.active=TRUE ORDER BY s.id,i.category,i.id"),
  pool.query<{id:number;name:string;quantity:number;seller_name:string}>(
   "SELECT i.id,i.name,v.quantity,s.name seller_name FROM city_black_market_inventory v JOIN city_black_market_items i ON i.id=v.item_id JOIN city_black_market_sellers s ON s.id=i.seller_id WHERE v.player_id=$1 AND v.quantity>0 ORDER BY i.name",[p.id]),
  pool.query<{name:string;operation:string;quantity:number;unit_price:string;total_amount:string;created_at:Date}>(
   "SELECT i.name,t.operation,t.quantity,t.unit_price::text,t.total_amount::text,t.created_at FROM city_black_market_trades t JOIN city_black_market_items i ON i.id=t.item_id WHERE t.player_id=$1 ORDER BY t.created_at DESC LIMIT 5",[p.id]),
  pool.query<{seller_id:string;reputation:number}>("SELECT seller_id::text,reputation FROM city_black_market_standing WHERE player_id=$1",[p.id])
 ]);
 const standingMap=new Map(standingRows.rows.map(x=>[x.seller_id,x.reputation]));
 if(sub==="sellers"){
  const lines=sellers.rows.map(s=>{const ok=eligible(s);return (ok?"🟢":"🔒")+" <b>"+esc(s.name)+"</b> · "+esc(s.district_slug)+"\n"+esc(s.description)+"\nContact : "+esc(s.contact_name??"Inconnu")+"\nAccès : niveau "+s.min_level+", réputation "+s.min_reputation+(s.required_path?" · parcours "+s.required_path:"")+"\nTa réputation : "+(standingMap.get(s.id)??0);});
  await ctx.reply("<b>🕶️ LES VENDEURS</b>\n\n"+(lines.join("\n\n")||"Aucun vendeur actif."),{parse_mode:"HTML"});return;
 }
 const now=Date.now();
 const itemLines=items.rows.map(x=>{
  const sellerOk=p.level>=x.seller_min_level&&p.reputation>=x.seller_min_reputation&&(!x.required_path||p.social_path===x.required_path);
  const itemOk=p.level>=x.min_level&&p.reputation>=x.min_reputation&&(!x.underworld_only||p.social_path==="underworld");
  const standing=standingMap.get(x.seller_id)??0;
  const price=calculateMarketPrice(BigInt(x.base_price),x.id,now,x.stock,standing);
  return (sellerOk&&itemOk?"🟢":"🔒")+" <b>#"+x.id+" · "+esc(x.name)+"</b> — "+money(price)+"\n"+esc(x.seller_name)+" · "+esc(x.category)+" · Stock "+x.stock+"\n"+esc(x.description)+"\nAccès : niveau "+Math.max(x.min_level,x.seller_min_level)+", réputation "+Math.max(x.min_reputation,x.seller_min_reputation)+(x.required_path?" · "+x.required_path:x.underworld_only?" · Underworld":"")+" · Ta réputation vendeur : "+standing+" (remise "+marketDiscountLabel(standing)+")";
 });
 const inventoryLines=inventory.rows.map(x=>"#"+x.id+" · "+esc(x.name)+" × "+x.quantity+" · "+esc(x.seller_name));
 const historyLines=history.rows.map(x=>(x.operation==="buy"?"Achat":"Revente")+" · "+esc(x.name)+" × "+x.quantity+" · "+money(x.total_amount)+" · "+new Date(x.created_at).toLocaleString("fr-FR"));
 await ctx.reply("<b>🌑 MARCHÉ NOIR DE LÜRK CITY</b>\n<i>Marché fictif du jeu : les prix varient toutes les 4 heures selon la demande et les stocks.</i>\n\n"+(itemLines.join("\n\n")||"Aucun article disponible.")+"\n\n<b>🎒 TON INVENTAIRE</b>\n"+(inventoryLines.join("\n")||"Ton inventaire est vide.")+"\n\n<b>🧾 TES DERNIÈRES TRANSACTIONS</b>\n"+(historyLines.join("\n")||"Aucune transaction.")+"\n\n/market sellers — voir les vendeurs\n/market buy ID [quantité] — acheter\n/market sell ID [quantité] — revendre",{parse_mode:"HTML"});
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
