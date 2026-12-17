import type { Context } from "telegraf";
import { pool } from "./db.js";
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const money=(n:string|number|bigint)=>Number(n).toLocaleString("fr-FR")+" ₡";
const args=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1);
async function player(ctx:Context){if(!ctx.from)return null;const r=await pool.query<{id:string;cash:string}>("SELECT id,cash::text FROM players WHERE telegram_id=$1",[ctx.from.id]);return r.rows[0]??null;}
export async function businessManageCommand(ctx:Context,override?:{op:string;args:string[]}){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [op,...a]=override?[override.op,...override.args]:args(ctx);
 if(op==="dashboard"){
  const companies=await pool.query<{id:string;name:string;sector:string;treasury:string;employee_count:number;reputation:number}>("SELECT id,name,sector,treasury::text,employee_count,reputation FROM city_businesses WHERE owner_player_id=$1 ORDER BY id",[p.id]);
  if(!companies.rows.length){await ctx.reply("<b>🏢 ESPACE ENTREPRENEUR</b>\nTu ne possèdes pas encore d'entreprise.\n\nConditions : niveau 10 et réputation 50.\nCommande : <code>/business create Nom | Secteur | Description</code>",{parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"➕ Préparer une création",callback_data:"biz:create"}]]}});return;}
  const lines=companies.rows.map(x=>"<b>#"+x.id+" · "+esc(x.name)+"</b>\n"+esc(x.sector)+" · Réputation "+x.reputation+"/100\nTrésorerie : "+money(x.treasury)+" · Équipe : "+x.employee_count);
  const buttons=companies.rows.flatMap(x=>[
   [{text:"👥 Équipe · "+x.name.slice(0,18),callback_data:"biz:staff:"+x.id},{text:"💶 Paie",callback_data:"biz:payroll:"+x.id}],
   [{text:"📈 +1 000 ₡",callback_data:"biz:invest:"+x.id+":1000"},{text:"📈 +5 000 ₡",callback_data:"biz:invest:"+x.id+":5000"}],
   [{text:"📢 Offre d'emploi",callback_data:"biz:opening:"+x.id},{text:"🚀 Projet",callback_data:"biz:project:"+x.id}],
   [{text:"🤝 Partenariat",callback_data:"biz:partner:"+x.id},{text:"➕ Recruter",callback_data:"biz:hire:"+x.id}]
  ]);
  await ctx.reply("<b>🏢 CENTRE DE GESTION DES ENTREPRISES</b>\n\n"+lines.join("\n\n")+"\n\n<i>Choisis une action rapide. Les opérations avec paramètres te donnent une commande préremplie.</i>",{parse_mode:"HTML",reply_markup:{inline_keyboard:[...buttons,[{text:"➕ Créer une entreprise",callback_data:"biz:create"}],[{text:"🏙️ Menu principal",callback_data:"quick:menu"}]]}});return;
 }
 if(op==="payroll"){
  const id=Number(a[0]);if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /biz payroll ID");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const business=await c.query<{name:string;treasury:string;owner_player_id:string|null}>("SELECT name,treasury::text,owner_player_id FROM city_businesses WHERE id=$1 FOR UPDATE",[id]);
   const company=business.rows[0];if(!company||company.owner_player_id!==p.id){await c.query("ROLLBACK");await ctx.reply("Entreprise introuvable ou tu n'en es pas propriétaire.");return;}
   const month=await c.query<{period:string}>("SELECT date_trunc('month',CURRENT_DATE)::date::text period");
   const period=month.rows[0]?.period;if(!period){await c.query("ROLLBACK");await ctx.reply("Période de paie introuvable.");return;}
   const prior=await c.query("SELECT 1 FROM business_payroll_runs WHERE business_id=$1 AND payroll_month=$2",[id,period]);
   if(prior.rowCount){await c.query("ROLLBACK");await ctx.reply("La paie de ce mois a déjà été réglée.");return;}
   const staff=await c.query<{player_id:string;employee_name:string;salary:string}>("SELECT player_id,employee_name,salary::text FROM business_employees WHERE business_id=$1 AND status='active' AND player_id IS NOT NULL FOR UPDATE",[id]);
   const total=staff.rows.reduce((sum,e)=>sum+BigInt(e.salary),0n);
   if(total<=0n){await c.query("ROLLBACK");await ctx.reply("Aucun salarié-joueur à rémunérer pour le moment.");return;}
   if(BigInt(company.treasury)<total){await c.query("ROLLBACK");await ctx.reply("Trésorerie insuffisante. Il faut "+money(total)+" pour régler toute l'équipe; trésorerie disponible : "+money(company.treasury)+". Aucun salaire n'a été versé.");return;}
   for(const employee of staff.rows)await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[employee.salary,employee.player_id]);
   await c.query("UPDATE city_businesses SET treasury=treasury-$1 WHERE id=$2",[total.toString(),id]);
   await c.query("INSERT INTO business_payroll_runs(business_id,payroll_month,total_paid,paid_by_player_id) VALUES($1,$2,$3,$4)",[id,period,total.toString(),p.id]);
   await c.query("COMMIT");await ctx.reply("💶 PAIE MENSUELLE RÉGLÉE\n"+esc(company.name)+"\nSalariés payés : "+staff.rows.length+"\nTotal versé : "+money(total)+"\nPériode : "+period);
  }catch(e){await c.query("ROLLBACK");console.error("[biz] payroll",e);await ctx.reply("Impossible de régler la paie.");}finally{c.release();}return;
 }
 if(op==="opening"){
  const raw=((ctx.message as {text?:string}|undefined)?.text??"").replace(/^\/biz\s+opening\s+/i,"");
  const v=raw.split("|").map(x=>x.trim());
  const id=Number(v[0]),role=v[1]??"",salary=/^\d+$/.test(v[2]??"")?BigInt(v[2]??"0"):0n;
  const slots=Number(v[3]??"1"),minLevel=Number(v[4]??"1"),minRep=Number(v[5]??"0"),minShifts=Number(v[6]??"0");
  if(!Number.isSafeInteger(id)||id<1||!role||role.length>80||salary<=0n||!Number.isInteger(slots)||slots<1||slots>100||![minLevel,minRep,minShifts].every(Number.isInteger)||minLevel<1||minRep<0||minShifts<0){await ctx.reply("Usage : /biz opening ID | Poste | Salaire_mensuel | Places | Niveau_min | Réputation_min | Services_min");return;}
  const own=await pool.query("SELECT id FROM city_businesses WHERE id=$1 AND owner_player_id=$2",[id,p.id]);if(!own.rowCount){await ctx.reply("Seul le propriétaire peut publier une offre.");return;}
  const r=await pool.query("INSERT INTO business_openings(business_id,role_title,salary,slots,min_level,min_reputation,min_shifts) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",[id,role,salary.toString(),slots,minLevel,minRep,minShifts]);
  await ctx.reply("📢 Poste publié (#"+r.rows[0]?.id+") : "+esc(role)+"\nPlaces : "+slots+" · Salaire : "+money(salary)+"/mois\nConditions : niveau "+minLevel+", réputation "+minRep+", "+minShifts+" services.\n\nLes recruteurs PNJ pourront proposer ce poste aux citoyens éligibles.");
  return;
 }
 if(op==="staff"){
  const id=Number(a[0]);if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /biz staff ID");return;}
  const own=await pool.query("SELECT 1 FROM city_businesses WHERE id=$1 AND owner_player_id=$2",[id,p.id]);if(!own.rowCount){await ctx.reply("Entreprise introuvable ou tu n'en es pas propriétaire.");return;}
  const r=await pool.query<{id:string;employee_name:string;job_title:string;career_rank:string;salary:string;completed_shifts:number}>("SELECT id,employee_name,job_title,career_rank,salary::text,completed_shifts FROM business_employees WHERE business_id=$1 AND status='active' ORDER BY hired_at",[id]);
  await ctx.reply("<b>👥 ÉQUIPE DE L'ENTREPRISE</b>\n"+(r.rows.length?r.rows.map(e=>"#"+e.id+" · "+esc(e.employee_name)+"\n"+esc(e.job_title)+" · "+esc(e.career_rank)+" · "+money(e.salary)+"/mois · "+e.completed_shifts+" services").join("\n\n"):"Aucun salarié actif.")+"\n\n<code>/biz promote ID_SALARIE</code> pour accorder une promotion.",{parse_mode:"HTML"});return;
 }
 if(op==="promote"){
  const employeeId=Number(a[0]);if(!Number.isSafeInteger(employeeId)||employeeId<1){await ctx.reply("Usage : /biz promote ID_SALARIE");return;}
  const ranks=["trainee","junior","employee","supervisor","manager","director"];
  const thresholds=[0,5,12,25,50,100];
  const labels=["Stagiaire","Junior","Employé","Superviseur","Manager","Directeur"];
  const c=await pool.connect();try{await c.query("BEGIN");
   const q=await c.query<{id:string;business_id:string;career_rank:string;completed_shifts:number;salary:string;owner_player_id:string|null;employee_name:string}>("SELECT e.id,e.business_id,e.career_rank,e.completed_shifts,e.salary::text,b.owner_player_id,e.employee_name FROM business_employees e JOIN city_businesses b ON b.id=e.business_id WHERE e.id=$1 AND e.status='active' FOR UPDATE OF e,b",[employeeId]);
   const e=q.rows[0];if(!e||e.owner_player_id!==p.id){await c.query("ROLLBACK");await ctx.reply("Salarié introuvable ou tu n'es pas son employeur.");return;}
   const current=ranks.indexOf(e.career_rank),next=current+1;if(current<0||next>=ranks.length){await c.query("ROLLBACK");await ctx.reply("Ce salarié a déjà atteint le grade maximal de Directeur.");return;}
   if(e.completed_shifts<thresholds[next]!){await c.query("ROLLBACK");await ctx.reply("Promotion refusée : "+labels[next]+" exige "+thresholds[next]+" services accomplis. Progression actuelle : "+e.completed_shifts+".");return;}
   const newSalary=(BigInt(e.salary)*115n)/100n,diff=newSalary-BigInt(e.salary);
   await c.query("UPDATE business_employees SET career_rank=$1,salary=$2 WHERE id=$3",[ranks[next],newSalary.toString(),employeeId]);
   await c.query("UPDATE city_businesses SET monthly_expenses=monthly_expenses+$1 WHERE id=$2",[diff.toString(),e.business_id]);
   await c.query("INSERT INTO player_actions(player_id,action_type,payload) SELECT player_id,'career_promotion',$2 FROM business_employees WHERE id=$1 AND player_id IS NOT NULL",[employeeId,JSON.stringify({employee_id:employeeId,rank:ranks[next]})]);
   await c.query("COMMIT");await ctx.reply("🎖️ PROMOTION ACCORDÉE\n"+esc(e.employee_name)+" devient <b>"+labels[next]+"</b>.\nNouveau salaire mensuel : "+money(newSalary),{parse_mode:"HTML"});
  }catch(e){await c.query("ROLLBACK");console.error("[biz] promotion",e);await ctx.reply("Impossible d'effectuer cette promotion.");}finally{c.release();}return;
 }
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
 await ctx.reply("<b>SIMULATION D'ENTREPRISE</b>\n/biz opening ID | Poste | Salaire | Places | Niveau | Réputation | Services\n/biz payroll ID\n/biz staff ID\n/biz promote ID_SALARIE\n/biz invest ID montant\n/biz hire ID Nom_du_salarié Poste Salaire\n/biz project ID Titre Description Capital_requis\n/biz partner ID_TON_ENTREPRISE ID_PARTENAIRE Conditions",{parse_mode:"HTML"});
}

export async function businessQuickMenu(ctx:Context){return businessManageCommand(ctx,{op:"dashboard",args:[]});}
export async function businessQuickAction(ctx:Context,op:string,id?:string,amount?:string){
 await ctx.answerCbQuery();
 if(op==="create"){
  await ctx.reply("<b>➕ CRÉER TON ENTREPRISE</b>\nConditions : niveau 10 et réputation 50.\n\nEnvoie : <code>/business create Nom | Secteur | Description</code>\nExemple : <code>/business create Nova Labs | Technologie | Solutions numériques</code>",{parse_mode:"HTML"});return;
 }
 if(!id||!/^\\d+$/.test(id)){await ctx.reply("Entreprise introuvable.");return;}
 if(op==="staff"||op==="payroll")return businessManageCommand(ctx,{op,args:[id]});
 if(op==="invest"&&amount)return businessManageCommand(ctx,{op,args:[id,amount]});
 const usage:Record<string,string>={
  opening:"/biz opening "+id+" | Poste | Salaire_mensuel | Places | Niveau_min | Réputation_min | Services_min",
  hire:"/biz hire "+id+" Nom_du_salarié Poste Salaire_mensuel",
  project:"/biz project "+id+" Titre Description Capital_requis",
  partner:"/biz partner "+id+" ID_PARTENAIRE Conditions_du_partenariat"
 };
 await ctx.reply("<b>⚙️ ACTION ENTREPRISE</b>\nComplète cette commande avec les informations demandées :\n<code>"+(usage[op]??"/biz "+op+" "+id)+"</code>",{parse_mode:"HTML"});
}
