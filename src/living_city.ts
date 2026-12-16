import type { Context } from "telegraf";
import { pool } from "./db.js";

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(v:string|number|bigint)=>new Intl.NumberFormat("fr-FR").format(Number(v))+" ₡";
const raw=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim();
const args=(ctx:Context)=>raw(ctx).split(/\s+/).slice(1);
async function getPlayer(ctx:Context){
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;username:string|null;display_name:string;cash:string;social_class:string}>(
  "SELECT id,username,display_name,cash::text,social_class FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}
async function tx<T>(fn:(c:import("pg").PoolClient)=>Promise<T>){
 const c=await pool.connect();try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v;}
 catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}

export async function socialClassCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [sub,value]=args(ctx);
 if(sub==="choose"){
  const map:Record<string,{social_class:string;social_path:string;label:string}>={
   citizen:{social_class:"citizen",social_path:"corporate",label:"Société civile"},
   executive:{social_class:"executive",social_path:"high_society",label:"Dirigeants et haute société"},
   underworld:{social_class:"underworld",social_path:"underworld",label:"Pègre / Underworld"}
  };
  const selected=map[value??""];
  if(!selected){await ctx.reply("Choisis : /social choose citizen, /social choose executive ou /social choose underworld.");return;}
  await pool.query("UPDATE players SET social_class=$1,social_path=$2 WHERE id=$3",[selected.social_class,selected.social_path,p.id]);
  await ctx.reply("🏙️ Ton milieu social est maintenant : "+selected.label+". Tes accès, relations et opportunités dépendront de tes actes et de ta réputation.");
  return;
 }
 await ctx.reply("<b>LES TROIS MILIEUX DE LÜRK CITY</b>\n\n👥 <b>Société civile</b> — citoyens, salariés, indépendants et petits commerces.\n🏢 <b>Dirigeants</b> — PDG, investisseurs, actionnaires et institutions.\n🌑 <b>Pègre</b> — gangs, mafias, cartels et réseaux clandestins.\n\nMilieu actuel : <b>"+esc(p.social_class)+"</b>\n\n/social choose citizen\n/social choose executive\n/social choose underworld",{parse_mode:"HTML"});
}

export async function hireFriendCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const text=raw(ctx).replace(/^\/hireoffer\s+/i,"");
 const [businessRaw,usernameRaw,roleRaw,salaryRaw]=text.split("|").map(x=>x.trim());
 const businessId=Number(businessRaw),username=(usernameRaw??"").replace(/^@/,"").toLowerCase(),role=roleRaw??"";
 const salary=/^\d{1,15}$/.test(salaryRaw??"")?BigInt(salaryRaw??"0"):0n;
 if(!Number.isSafeInteger(businessId)||businessId<1||!username||!role||role.length>80||salary<=0n){
  await ctx.reply("Format : /hireoffer ID_ENTREPRISE | @pseudo | Poste | Salaire_mensuel");return;
 }
 const result=await tx(async c=>{
  const b=await c.query<{name:string}>( "SELECT name FROM city_businesses WHERE id=$1 AND owner_player_id=$2 FOR UPDATE",[businessId,p.id]);
  if(!b.rows[0])return "owner";
  const target=await c.query<{id:string;display_name:string}>("SELECT id,display_name FROM players WHERE LOWER(username)=LOWER($1)",[username]);
  if(!target.rows[0])return "target";
  if(target.rows[0].id===p.id)return "self";
  const duplicate=await c.query("SELECT 1 FROM player_hire_offers WHERE business_id=$1 AND employee_player_id=$2 AND status='pending' AND expires_at>NOW()",[businessId,target.rows[0].id]);
  if(duplicate.rowCount)return "duplicate";
  const offer=await c.query<{id:string}>("INSERT INTO player_hire_offers(business_id,employer_player_id,employee_player_id,role_title,salary) VALUES($1,$2,$3,$4,$5) RETURNING id",[businessId,p.id,target.rows[0].id,role,salary.toString()]);
  return {id:offer.rows[0]?.id,name:b.rows[0].name,employee:target.rows[0].display_name};
 });
 if(result==="owner")await ctx.reply("Tu dois être propriétaire de l'entreprise.");
 else if(result==="target")await ctx.reply("Joueur introuvable. Il doit avoir déjà utilisé le bot et posséder un pseudo Telegram enregistré.");
 else if(result==="self")await ctx.reply("Tu ne peux pas t'embaucher toi-même.");
 else if(result==="duplicate")await ctx.reply("Une offre est déjà en attente pour ce joueur.");
 else await ctx.reply("📨 Offre d'embauche #"+(result as {id:string}).id+" envoyée à "+esc((result as {employee:string}).employee)+" pour "+esc((result as {name:string}).name)+".\nPoste : "+esc(role)+" · Salaire : "+money(salary)+"/mois.\nLe joueur doit répondre : /hireaccept "+(result as {id:string}).id,{parse_mode:"HTML"});
}

export async function hireOfferResponseCommand(ctx:Context,accept:boolean){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const id=args(ctx)[0];if(!id||!/^\d+$/.test(id)){await ctx.reply("Usage : /hireaccept ID ou /hiredecline ID");return;}
 const result=await tx(async c=>{
  const q=await c.query<{id:string;business_id:string;employer_player_id:string;role_title:string;salary:string;display_name:string;name:string}>(
   "SELECT o.id,o.business_id,o.employer_player_id,o.role_title,o.salary::text,p.display_name,b.name FROM player_hire_offers o JOIN players p ON p.id=o.employee_player_id JOIN city_businesses b ON b.id=o.business_id WHERE o.id=$1 AND o.employee_player_id=$2 AND o.status='pending' AND o.expires_at>NOW() FOR UPDATE OF o,b",[id,p.id]);
  const x=q.rows[0];if(!x)return "missing";
  if(!accept){await c.query("UPDATE player_hire_offers SET status='declined' WHERE id=$1",[id]);return "declined";}
  await c.query("INSERT INTO business_employees(business_id,player_id,employee_name,job_title,salary) VALUES($1,$2,$3,$4,$5)",[x.business_id,p.id,x.display_name,x.role_title,x.salary]);
  await c.query("UPDATE city_businesses SET employee_count=employee_count+1,monthly_expenses=monthly_expenses+$1 WHERE id=$2",[x.salary,x.business_id]);
  await c.query("UPDATE player_hire_offers SET status='accepted' WHERE id=$1",[id]);
  return {business:x.name,role:x.role_title,salary:x.salary};
 });
 if(result==="missing")await ctx.reply("Offre introuvable, expirée ou destinée à un autre joueur.");
 else if(result==="declined")await ctx.reply("Offre refusée.");
 else await ctx.reply("🤝 Embauche confirmée chez "+esc((result as {business:string}).business)+" !\nPoste : "+esc((result as {role:string}).role)+" · "+money((result as {salary:string}).salary)+"/mois.",{parse_mode:"HTML"});
}

export async function stocksCommand(ctx:Context){
 const rows=await pool.query<{id:string;name:string;share_price:string;valuation:string;total_shares:string;available:string}>(
  "SELECT b.id,b.name,b.share_price::text,b.valuation::text,b.total_shares::text,GREATEST(0,b.total_shares-COALESCE((SELECT SUM(h.shares) FROM player_stock_holdings h WHERE h.business_id=b.id),0)-COALESCE((SELECT SUM(h.shares) FROM npc_stock_holdings h WHERE h.business_id=b.id),0))::text available FROM city_businesses b WHERE b.is_public=TRUE ORDER BY b.valuation DESC,b.name");
 const lines=rows.rows.map(x=>"#"+x.id+" · <b>"+esc(x.name)+"</b>\nCours : "+money(x.share_price)+" · Valorisation : "+money(x.valuation)+"\nActions disponibles : "+Number(x.available).toLocaleString("fr-FR"));
 await ctx.reply("<b>📈 BOURSE DE LÜRK CITY</b>\n\n"+(lines.join("\n\n")||"Aucune entreprise cotée pour le moment. Les propriétaires peuvent ouvrir leur capital depuis leur gestion d'entreprise.")+"\n\n/stock buy ID NOMBRE\n/stock sell ID NOMBRE\n/portfolio",{parse_mode:"HTML"});
}
export async function stockTradeCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [op,idRaw,qtyRaw]=args(ctx),id=Number(idRaw),qty=/^\d{1,12}$/.test(qtyRaw??"")?BigInt(qtyRaw??"0"):0n;
 if(!["buy","sell"].includes(op??"")||!Number.isSafeInteger(id)||id<1||qty<=0n){await ctx.reply("Usage : /stock buy ID NOMBRE ou /stock sell ID NOMBRE");return;}
 const result=await tx(async c=>{
  const b=await c.query<{name:string;share_price:string;total_shares:string;treasury:string}>( "SELECT name,share_price::text,total_shares::text,treasury::text FROM city_businesses WHERE id=$1 AND is_public=TRUE FOR UPDATE",[id]);
  if(!b.rows[0])return "company";
  const price=BigInt(b.rows[0].share_price),total=price*qty;
  const cash=await c.query<{cash:string}>("SELECT cash::text FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  if(!cash.rows[0])return "player";
  if(op==="buy"){
   const available=await c.query<{n:string}>("SELECT ($1::bigint-COALESCE((SELECT SUM(shares) FROM player_stock_holdings WHERE business_id=$2),0)-COALESCE((SELECT SUM(shares) FROM npc_stock_holdings WHERE business_id=$2),0))::text n",[b.rows[0].total_shares,id]);
   if(BigInt(available.rows[0]?.n??"0")<qty)return "shares";
   if(BigInt(cash.rows[0].cash)<total)return "funds";
   const holding=await c.query<{shares:string;average_cost:string}>("SELECT shares::text,average_cost::text FROM player_stock_holdings WHERE player_id=$1 AND business_id=$2 FOR UPDATE",[p.id,id]);
   if(holding.rows[0]){
    const old=BigInt(holding.rows[0].shares),next=old+qty,avg=(BigInt(holding.rows[0].average_cost)*old+price*qty)/next;
    await c.query("UPDATE player_stock_holdings SET shares=$1,average_cost=$2,updated_at=NOW() WHERE player_id=$3 AND business_id=$4",[next.toString(),avg.toString(),p.id,id]);
   }else await c.query("INSERT INTO player_stock_holdings(player_id,business_id,shares,average_cost) VALUES($1,$2,$3,$4)",[p.id,id,qty.toString(),price.toString()]);
   await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[total.toString(),p.id]);
   await c.query("UPDATE city_businesses SET treasury=treasury+$1 WHERE id=$2",[total.toString(),id]);
  }else{
   const holding=await c.query<{shares:string}>("SELECT shares::text FROM player_stock_holdings WHERE player_id=$1 AND business_id=$2 FOR UPDATE",[p.id,id]);
   if(!holding.rows[0]||BigInt(holding.rows[0].shares)<qty)return "holding";
   const left=BigInt(holding.rows[0].shares)-qty;
   if(BigInt(b.rows[0].treasury)<total)return "liquidity";
   if(left===0n)await c.query("DELETE FROM player_stock_holdings WHERE player_id=$1 AND business_id=$2",[p.id,id]);
   else await c.query("UPDATE player_stock_holdings SET shares=$1,updated_at=NOW() WHERE player_id=$2 AND business_id=$3",[left.toString(),p.id,id]);
   await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[total.toString(),p.id]);
   await c.query("UPDATE city_businesses SET treasury=treasury-$1 WHERE id=$2",[total.toString(),id]);
  }
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'stock_trade',$2)",[p.id,JSON.stringify({business_id:id,side:op,shares:qty.toString(),total:total.toString()})]);
  return {name:b.rows[0].name,total};
 });
 const messages:Record<string,string>={company:"Entreprise non cotée ou introuvable.",player:"Joueur introuvable.",shares:"Il n'y a pas assez d'actions disponibles.",funds:"Fonds insuffisants.",holding:"Tu ne possèdes pas autant d'actions.",liquidity:"La trésorerie de l'entreprise ne permet pas ce rachat."};
 if(typeof result==="string")await ctx.reply(messages[result]??"Opération impossible.");
 else await ctx.reply((op==="buy"?"📈 Achat":"📉 Vente")+" de "+qty+" actions de "+esc(result.name)+" enregistré(e). Montant : "+money(result.total)+".",{parse_mode:"HTML"});
}
export async function portfolioCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const r=await pool.query<{name:string;shares:string;average_cost:string;share_price:string}>("SELECT b.name,h.shares::text,h.average_cost::text,b.share_price::text FROM player_stock_holdings h JOIN city_businesses b ON b.id=h.business_id WHERE h.player_id=$1 ORDER BY b.name",[p.id]);
 await ctx.reply("<b>💼 PORTEFEUILLE</b>\n\n"+(r.rows.map(x=>esc(x.name)+"\n"+Number(x.shares).toLocaleString("fr-FR")+" actions · Achat moyen "+money(x.average_cost)+" · Cours "+money(x.share_price)).join("\n\n")||"Tu ne possèdes aucune action."),{parse_mode:"HTML"});
}

/** Called after bank/institution activity. NPCs react to institutions and public companies already present in the city. */
export async function npcEconomicPulse(){
 try{
  const bank=await pool.query<{id:string;name:string}>("SELECT id,name FROM city_institutions WHERE institution_type='bank' AND status='active' ORDER BY created_at LIMIT 1");
  if(bank.rows[0]){
   const people=await pool.query<{id:string;wealth:string}>(
    "SELECT n.id,n.wealth::text FROM npc_characters n WHERE n.status='active' AND n.wealth>=1000 AND NOT EXISTS(SELECT 1 FROM npc_economic_activity a WHERE a.npc_id=n.id AND a.activity_type IN ('bank_deposit','bank_withdrawal') AND a.created_at>NOW()-INTERVAL '12 hours') ORDER BY random() LIMIT 4");
   for(const npc of people.rows){
    if(Math.random()>0.58)continue;
    const wealth=BigInt(npc.wealth),amount=wealth/10n;
    if(amount<=0n)continue;
    await tx(async c=>{
     const locked=await c.query<{wealth:string}>("SELECT wealth::text FROM npc_characters WHERE id=$1 FOR UPDATE",[npc.id]);
     if(!locked.rows[0]||BigInt(locked.rows[0].wealth)<amount)return;
     await c.query("UPDATE npc_characters SET wealth=wealth-$1,last_action_at=NOW() WHERE id=$2",[amount.toString(),npc.id]);
     await c.query("INSERT INTO npc_bank_accounts(npc_id,institution_id,balance) VALUES($1,$2,$3) ON CONFLICT(npc_id,institution_id) DO UPDATE SET balance=npc_bank_accounts.balance+EXCLUDED.balance,updated_at=NOW()",[npc.id,bank.rows[0]!.id,amount.toString()]);
     await c.query("INSERT INTO npc_economic_activity(npc_id,activity_type,institution_id,amount,details) VALUES($1,'bank_deposit',$2,$3,$4)",[npc.id,bank.rows[0]!.id,amount.toString(),JSON.stringify({bank:bank.rows[0]!.name})]);
    });
   }
  }
  const listed=await pool.query<{id:string;share_price:string;total_shares:string}>("SELECT id,share_price::text,total_shares::text FROM city_businesses WHERE is_public=TRUE ORDER BY random() LIMIT 3");
  for(const company of listed.rows){
   const buyers=await pool.query<{id:string;wealth:string}>("SELECT n.id,n.wealth::text FROM npc_characters n WHERE n.status='active' AND n.wealth>=10000 AND NOT EXISTS(SELECT 1 FROM npc_economic_activity a WHERE a.npc_id=n.id AND a.business_id=$1 AND a.activity_type='share_purchase' AND a.created_at>NOW()-INTERVAL '24 hours') ORDER BY random() LIMIT 2",[company.id]);
   for(const npc of buyers.rows){
    if(Math.random()>0.35)continue;
    const wealth=BigInt(npc.wealth),price=BigInt(company.share_price),qty=wealth/price/20n;
    if(qty<=0n)continue;
    await tx(async c=>{
     const held=await c.query<{n:string}>("SELECT (SELECT COALESCE(SUM(shares),0) FROM player_stock_holdings WHERE business_id=$1)+(SELECT COALESCE(SUM(shares),0) FROM npc_stock_holdings WHERE business_id=$1) n",[company.id]);
     const available=BigInt(company.total_shares)-BigInt(held.rows[0]?.n??"0");const buy=qty<available?qty:available;if(buy<=0n)return;
     const cost=buy*price;
     const current=await c.query<{wealth:string}>("SELECT wealth::text FROM npc_characters WHERE id=$1 FOR UPDATE",[npc.id]);
     if(!current.rows[0]||BigInt(current.rows[0].wealth)<cost)return;
     const h=await c.query<{shares:string;average_cost:string}>("SELECT shares::text,average_cost::text FROM npc_stock_holdings WHERE npc_id=$1 AND business_id=$2 FOR UPDATE",[npc.id,company.id]);
     if(h.rows[0]){const old=BigInt(h.rows[0].shares),next=old+buy,avg=(BigInt(h.rows[0].average_cost)*old+cost)/next;await c.query("UPDATE npc_stock_holdings SET shares=$1,average_cost=$2,updated_at=NOW() WHERE npc_id=$3 AND business_id=$4",[next.toString(),avg.toString(),npc.id,company.id]);}
     else await c.query("INSERT INTO npc_stock_holdings(npc_id,business_id,shares,average_cost) VALUES($1,$2,$3,$4)",[npc.id,company.id,buy.toString(),price.toString()]);
     await c.query("UPDATE npc_characters SET wealth=wealth-$1,last_action_at=NOW() WHERE id=$2",[cost.toString(),npc.id]);
     await c.query("INSERT INTO npc_economic_activity(npc_id,activity_type,business_id,amount,details) VALUES($1,'share_purchase',$2,$3,$4)",[npc.id,company.id,cost.toString(),JSON.stringify({shares:buy.toString(),price:price.toString()})]);
    });
   }
   if(Math.random()<0.35){const change=1+(Math.floor(Math.random()*5));await pool.query("UPDATE city_businesses SET share_price=GREATEST(1,share_price+CASE WHEN random()<0.5 THEN $2 ELSE -$2 END) WHERE id=$1",[company.id,change]);}
  }
 }catch(e){console.error("[npc-economy] pulse failed",e instanceof Error?e.message:e);}
}

export async function crimeTeamCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const [sub,idRaw,userRaw]=args(ctx),id=Number(idRaw);
 if(sub==="invite"){
  const username=(userRaw??"").replace(/^@/,"").toLowerCase();
  if(!Number.isSafeInteger(id)||id<1||!username){await ctx.reply("Usage : /crewcrime invite ID_OPERATION @pseudo");return;}
  const result=await tx(async c=>{
   const op=await c.query("SELECT id FROM player_crime_operations WHERE id=$1 AND player_id=$2 AND status='active' FOR UPDATE",[id,p.id]);
   if(!op.rowCount)return "operation";
   const target=await c.query<{id:string;display_name:string}>("SELECT id,display_name FROM players WHERE LOWER(username)=LOWER($1)",[username]);
   if(!target.rows[0])return "target";
   if(target.rows[0].id===p.id)return "self";
   const ins=await c.query("INSERT INTO player_crime_team_invites(operation_id,inviter_player_id,invitee_player_id) VALUES($1,$2,$3) ON CONFLICT(operation_id,invitee_player_id) DO UPDATE SET inviter_player_id=EXCLUDED.inviter_player_id,status='pending',created_at=NOW() WHERE player_crime_team_invites.status<>'accepted' RETURNING id",[id,p.id,target.rows[0].id]);
   if(!ins.rows[0])return "member";
   return {invite:ins.rows[0].id,name:target.rows[0].display_name};
  });
  if(result==="operation")await ctx.reply("Tu dois être le créateur de cette opération active.");
  else if(result==="target")await ctx.reply("Joueur introuvable. Il doit avoir déjà utilisé le bot.");
  else if(result==="self")await ctx.reply("Tu fais déjà partie de ton opération.");
  else if(result==="member")await ctx.reply("Ce joueur fait déjà partie de l'équipe.");
  else await ctx.reply("📨 Invitation envoyée à "+esc((result as {name:string}).name)+".\nIl peut accepter avec /crewcrime accept "+(result as {invite:string}).invite,{parse_mode:"HTML"});
  return;
 }
 if(sub==="accept"){
  if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /crewcrime accept ID_INVITATION");return;}
  const result=await tx(async c=>{
   const q=await c.query<{operation_id:string;crime_type:string;target_label:string;status:string}>(
    "SELECT i.operation_id,o.crime_type,o.target_label,o.status FROM player_crime_team_invites i JOIN player_crime_operations o ON o.id=i.operation_id WHERE i.id=$1 AND i.invitee_player_id=$2 AND i.status='pending' FOR UPDATE OF i,o",[id,p.id]);
   const invite=q.rows[0];if(!invite||invite.status!=="active")return "missing";
   await c.query("INSERT INTO player_crime_team_members(operation_id,player_id,role) VALUES($1,$2,'associate') ON CONFLICT DO NOTHING",[invite.operation_id,p.id]);
   await c.query("UPDATE player_crime_team_invites SET status='accepted' WHERE id=$1",[id]);
   return {operation:invite.operation_id,target:invite.target_label};
  });
  if(result==="missing")await ctx.reply("Invitation expirée ou opération terminée.");
  else await ctx.reply("🤝 Tu as rejoint l'opération #"+(result as {operation:string}).operation+" — "+esc((result as {target:string}).target)+". Les gains et risques seront partagés entre les membres présents au dénouement.",{parse_mode:"HTML"});
  return;
 }
 if(sub==="decline"){
  if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /crewcrime decline ID_INVITATION");return;}
  const r=await pool.query("UPDATE player_crime_team_invites SET status='declined' WHERE id=$1 AND invitee_player_id=$2 AND status='pending'",[id,p.id]);
  await ctx.reply(r.rowCount?"Invitation refusée.":"Invitation introuvable.");return;
 }
 const team=await pool.query<{operation_id:string;display_name:string;role:string}>("SELECT m.operation_id,p.display_name,m.role FROM player_crime_team_members m JOIN players p ON p.id=m.player_id JOIN player_crime_operations o ON o.id=m.operation_id WHERE (o.player_id=$1 OR m.player_id=$1) AND o.status='active' ORDER BY m.operation_id,m.joined_at",[p.id]);
 await ctx.reply("<b>🤝 ÉQUIPE CRIMINELLE — MODE COOPÉRATIF</b>\n\n"+(team.rows.map(x=>"Opération #"+x.operation_id+" · "+esc(x.display_name)+" ("+esc(x.role)+")").join("\n")||"Aucune équipe active.")+"\n\n/crewcrime invite ID_OPERATION @pseudo\n/crewcrime accept ID_INVITATION\n/crewcrime decline ID_INVITATION",{parse_mode:"HTML"});
}
