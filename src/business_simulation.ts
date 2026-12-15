import type { Context } from "telegraf";
import { pool } from "./db.js";
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const money=(n:string|number|bigint)=>Number(n).toLocaleString("fr-FR")+" ₡";
const args=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1);
async function player(ctx:Context){if(!ctx.from)return null;const r=await pool.query<{id:string;cash:string}>("SELECT id,cash::text FROM players WHERE telegram_id=$1",[ctx.from.id]);return r.rows[0]??null;}
export async function businessManageCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [op,...a]=args(ctx);
 if(op==="invest"){
  const id=Number(a[0]),amount=/^\d+$/.test(a[1]??"")?BigInt(a[1]??"0"):0n;
  if(!Number.isSafeInteger(id)||id<1||amount<=0n){await ctx.reply("Usage : /biz invest ID montant");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const b=await c.query<{name:string;treasury:string}>("SELECT name,treasury::text FROM city_businesses WHERE id=$1 FOR UPDATE",[id]);
   if(!b.rows[0]){await c.query("ROLLBACK");await ctx.reply("Entreprise introuvable.");return;}
   const f=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
   if(!f.rows[0]||BigInt(f.rows[0].cash)<amount){await c.query("ROLLBACK");await ctx.reply("Fonds insuffisants.");return;}
   await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[amount.toString(),p.id]);
   await c.query("UPDATE city_businesses SET treasury=treasury+$1,valuation=GREATEST(valuation,treasury+$1) WHERE id=$2",[amount.toString(),id]);
   await c.query("INSERT INTO business_investments(business_id,investor_player_id,amount) VALUES($1,$2,$3)",[id,p.id,amount.toString()]);
   await c.query("INSERT INTO city_transactions(sender_player_id,recipient_business_id,amount,transaction_type,memo) VALUES($1,$2,$3,'business_payment','Investissement en capital')",[p.id,id,amount.toString()]);
   await c.query("COMMIT");await ctx.reply("📈 INVESTISSEMENT ENREGISTRÉ\n"+esc(b.rows[0].name)+"\nCapital : "+money(amount)+"\nTrésorerie : "+money(BigInt(b.rows[0].treasury)+amount));
  }catch(e){await c.query("ROLLBACK");console.error("[biz] invest",e);await ctx.reply("Investissement impossible.");}finally{c.release();}return;
 }
 if(op==="hire"){
  const id=Number(a[0]),salary=/^\d+$/.test(a[a.length-1]??"")?BigInt(a[a.length-1]??"0"):0n,name=a[1],job=a.slice(2,-1).join(" ");
  if(!Number.isSafeInteger(id)||id<1||!name||!job||salary<=0n){await ctx.reply("Usage : /biz hire ID Nom_du_salarié Poste Salaire");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const b=await c.query<{name:string;owner_player_id:string|null}>("SELECT name,owner_player_id FROM city_businesses WHERE id=$1 FOR UPDATE",[id]);
   if(!b.rows[0]||b.rows[0].owner_player_id!==p.id){await c.query("ROLLBACK");await ctx.reply("Seul le propriétaire peut recruter.");return;}
   await c.query("INSERT INTO business_employees(business_id,employee_name,job_title,salary) VALUES($1,$2,$3,$4)",[id,name,job,salary.toString()]);
   await c.query("UPDATE city_businesses SET employee_count=employee_count+1,monthly_expenses=monthly_expenses+$1 WHERE id=$2",[salary.toString(),id]);
   await c.query("COMMIT");await ctx.reply("👔 RECRUTEMENT CONFIRMÉ\n"+esc(name)+" rejoint "+esc(b.rows[0].name)+"\nPoste : "+esc(job)+"\nSalaire mensuel : "+money(salary));
  }catch(e){await c.query("ROLLBACK");console.error("[biz] hire",e);await ctx.reply("Recrutement impossible.");}finally{c.release();}return;
 }
 if(op==="project"){
  const id=Number(a[0]),amount=/^\d+$/.test(a[a.length-1]??"")?BigInt(a[a.length-1]??"0"):0n,title=a[1],description=a.slice(2,-1).join(" ");
  if(!Number.isSafeInteger(id)||id<1||!title||!description||amount<=0n){await ctx.reply("Usage : /biz project ID Titre Description Capital_requis");return;}
  const own=await pool.query("SELECT id FROM city_businesses WHERE id=$1 AND owner_player_id=$2",[id,p.id]);if(!own.rowCount){await ctx.reply("Tu dois posséder cette entreprise.");return;}
  const r=await pool.query("INSERT INTO business_projects(business_id,title,description,required_capital) VALUES($1,$2,$3,$4) RETURNING id",[id,title,description,amount.toString()]);
  await ctx.reply("🚀 Projet #"+r.rows[0]?.id+" créé. Capital recherché : "+money(amount));return;
 }
 if(op==="partner"){
  const first=Number(a[0]),second=Number(a[1]),terms=a.slice(2).join(" ");
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(second)||first===second||!terms){await ctx.reply("Usage : /biz partner ID_TON_ENTREPRISE ID_PARTENAIRE Conditions");return;}
  const own=await pool.query("SELECT id FROM city_businesses WHERE id=$1 AND owner_player_id=$2",[first,p.id]);if(!own.rowCount){await ctx.reply("Tu dois posséder la première entreprise.");return;}
  const target=await pool.query("SELECT id FROM city_businesses WHERE id=$1",[second]);if(!target.rowCount){await ctx.reply("Entreprise partenaire introuvable.");return;}
  const r=await pool.query("INSERT INTO business_partnerships(business_a_id,business_b_id,terms,proposed_by_player_id) VALUES($1,$2,$3,$4) RETURNING id",[first,second,terms,p.id]);
  await ctx.reply("🤝 Proposition de partenariat #"+r.rows[0]?.id+" envoyée. L'autre propriétaire doit l'accepter.");return;
 }
 await ctx.reply("<b>SIMULATION D'ENTREPRISE</b>\n/biz invest ID montant\n/biz hire ID Nom_du_salarié Poste Salaire\n/biz project ID Titre Description Capital_requis\n/biz partner ID_TON_ENTREPRISE ID_PARTENAIRE Conditions",{parse_mode:"HTML"});
}
