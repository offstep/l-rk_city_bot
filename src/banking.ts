import type { Context } from "telegraf";
import { pool } from "./db.js";
import { buildInstallmentPlan, calculateCreditLimit, calculateLatePenalty, calculateTotalDue, resolveCreditTerms } from "./credit_logic.js";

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


export async function bankCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 await refreshLoanPenalties(p.id);
 const [op,a,b]=args(ctx);
 if(op==="deposit"||op==="withdraw"){
  const n=a&&/^\d{1,15}$/.test(a)?BigInt(a):0n;if(n<=0n){await ctx.reply("Usage : /bank deposit 500 ou /bank withdraw 500");return;}
  const result=await withTx(async c=>{const r=await c.query<{cash:string;bank_balance:string}>("SELECT cash::text,bank_balance::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);const x=r.rows[0];if(!x)return "missing";if(op==="deposit"){if(BigInt(x.cash)<n)return "funds";await c.query("UPDATE players SET cash=cash-$1,bank_balance=bank_balance+$1 WHERE id=$2",[n.toString(),p.id]);}else{if(BigInt(x.bank_balance)<n)return "funds";await c.query("UPDATE players SET bank_balance=bank_balance-$1,cash=cash+$1 WHERE id=$2",[n.toString(),p.id]);}await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,$2,$3)",[p.id,"bank_"+op,JSON.stringify({amount:n.toString()})]);return "ok";});
  await ctx.reply(result==="ok"?"✓ "+(op==="deposit"?"Dépôt":"Retrait")+" confirmé : "+money(n):result==="funds"?"Solde insuffisant.":"Compte introuvable.");return;
 }
 if(op==="loan"){
  const n=a&&/^\\d{1,12}$/.test(a)?BigInt(a):0n;
  const days=b?Number(b):7;
  const terms=resolveCreditTerms(days);
  if(n<=0n||!terms){
   const limit=calculateCreditLimit(p.level,p.reputation);
   await ctx.reply("<b>💳 OFFRES DE CRÉDIT</b>\\nLimite actuelle estimée : "+money(limit)+"\\n\\n7 jours : 6 % · 1 échéance\\n14 jours : 10 % · 2 échéances hebdomadaires\\n30 jours : 16 % · 4 échéances\\n\\nConditions : niveau 3 minimum, un seul crédit en cours.\\nRetard : 1 % par jour sur chaque échéance impayée, plafonné à 25 % de cette échéance. Défaut après 30 jours de retard.\\n\\nUsage : /bank loan montant [7|14|30]",{parse_mode:"HTML"});return;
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
  else if(typeof result==="object"&&result.kind==="limit")await ctx.reply("Montant supérieur à ta limite actuelle : "+money(result.limit)+". Consulte /bank loan pour les offres.");
  else if(typeof result==="object")await ctx.reply("💳 <b>Crédit accordé #"+result.id+"</b>\\nMontant reçu : "+money(n)+"\\nIntérêts : "+result.rate+" %\\nTotal à rembourser : <b>"+money(result.total)+"</b>\\n\\n"+result.plan.map((x)=>"Échéance "+x.installmentNo+" : "+money(x.amountDue)+" · "+x.dueAt.toLocaleDateString("fr-FR")).join("\\n")+"\\n\\nUtilise /bank repay "+result.id+" montant pour rembourser.",{parse_mode:"HTML"});
  return;
 }
 if(op==="repay"){
  const id=a,raw=b;const requested=raw&&/^\\d{1,15}$/.test(raw)?BigInt(raw):0n;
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
  else await ctx.reply("✓ <b>Remboursement enregistré</b>\\nPayé : "+money(result.amount)+"\\nPénalités réglées : "+money(result.penaltyPaid)+"\\nÉchéances réglées : "+money(result.installmentPaid)+"\\nReste des échéances : "+money(result.remaining)+"\\nPénalités restantes : "+money(result.penaltyBalance)+"\\nStatut : "+(result.status==="repaid"?"Soldé":result.status==="defaulted"?"En défaut":"En cours"),{parse_mode:"HTML"});
  return;
 }
 const loans=await pool.query<{id:string;principal:string;remaining:string;penalty_balance:string;interest_rate:number;term_days:number;due_at:Date;status:string;next_due:Date|null;next_amount:string|null}>(
  "SELECT l.id,l.principal::text,l.remaining::text,l.penalty_balance::text,l.interest_rate,l.term_days,l.due_at,l.status,(SELECT i.due_at FROM city_player_loan_installments i WHERE i.loan_id=l.id AND i.amount_paid<i.amount_due ORDER BY i.installment_no LIMIT 1) AS next_due,(SELECT (i.amount_due-i.amount_paid)::text FROM city_player_loan_installments i WHERE i.loan_id=l.id AND i.amount_paid<i.amount_due ORDER BY i.installment_no LIMIT 1) AS next_amount FROM city_player_loans l WHERE l.player_id=$1 AND l.status IN ('active','defaulted') ORDER BY l.due_at",[p.id]);
 await ctx.reply("<b>🏦 TON COMPTE BANCAIRE</b>\\nEspèces : "+money(p.cash)+"\\nCompte courant : "+money(p.bank_balance)+"\\n\\n<b>Crédits</b>\\n"+(loans.rows.map(x=>"#"+x.id+" · "+(x.status==="defaulted"?"⚠️ EN DÉFAUT":"EN COURS")+"\\nCapital initial : "+money(x.principal)+" · Intérêt : "+x.interest_rate+" % · Durée : "+x.term_days+" jours\\nProchaine échéance : "+(x.next_due?new Date(x.next_due).toLocaleDateString("fr-FR")+" · "+money(x.next_amount??"0"):"aucune")+"\\nReste à payer : "+money(x.remaining)+" · Pénalités : "+money(x.penalty_balance)).join("\\n\\n")||"Aucun crédit en cours.")+"\\n\\n<b>Offres disponibles</b>\\n7 jours : 6 % · 14 jours : 10 % · 30 jours : 16 %\\nLimite estimée : "+money(calculateCreditLimit(p.level,p.reputation))+"\\n\\n/bank deposit montant\\n/bank withdraw montant\\n/bank transfer @pseudo montant\\n/bank loan montant [7|14|30]\\n/bank repay ID montant\\n/bank — consulter le compte",{parse_mode:"HTML"});
}
