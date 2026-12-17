import { pool } from "./db.js";
import { bot } from "./bot.js";
import { resolveNpcRoutine } from "./npc_routines.js";

const money=(n:string|number|bigint)=>new Intl.NumberFormat("fr-FR").format(Number(n))+" ₡";
const escapeHtml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");

export async function runNpcWorldTick(){
 const claimed=await pool.query<{tick_hour:Date}>("INSERT INTO world_tick_runs(tick_hour) VALUES(date_trunc('hour',NOW())) ON CONFLICT DO NOTHING RETURNING tick_hour");
 if(!claimed.rows[0])return {skipped:true,npcs:0,outreach:0,banking:0,investments:0};
 const tickHour=claimed.rows[0].tick_hour;
 let npcActions=0,outreach=0,banking=0,investments=0,securityBills=0;
 const residents=await pool.query<{id:string;display_name:string;category:string;wealth:string;influence:number;district_slug:string;public_goal:string}>(
  "SELECT id,display_name,category,wealth::text,influence,district_slug,public_goal FROM npc_characters WHERE status='active' ORDER BY id");
 const routineHour=tickHour.getUTCHours();
 const routineDay=tickHour.getUTCDay();
 for(const n of residents.rows){
  const state=await pool.query<{home_district_slug:string;work_district_slug:string;current_district_slug:string;current_activity:string;energy:number}>(
   "SELECT home_district_slug,work_district_slug,current_district_slug,current_activity,energy FROM npc_routine_states WHERE npc_id=$1",[n.id]);
  const previous=state.rows[0];
  const home=previous?.home_district_slug||n.district_slug||"central";
  const work=previous?.work_district_slug||(n.category==="business"||n.category==="corporate"?"financial-district":n.category==="authority"?"downtown":n.category==="underworld"?"black-alley":n.category==="cyber"?"industrial-zone":home);
  const plan=resolveNpcRoutine({id:n.id,category:n.category,homeDistrict:home,workDistrict:work,hourUtc:routineHour,dayOfWeekUtc:routineDay});
  await pool.query(
   "INSERT INTO npc_routine_states(npc_id,home_district_slug,work_district_slug,current_district_slug,current_activity,mood,energy,last_tick_hour,updated_at) VALUES($1,$2,$3,$4,$5,$6,GREATEST(0,LEAST(100,80+$7)),$8,NOW()) ON CONFLICT(npc_id) DO UPDATE SET current_district_slug=EXCLUDED.current_district_slug,current_activity=EXCLUDED.current_activity,mood=EXCLUDED.mood,energy=GREATEST(0,LEAST(100,npc_routine_states.energy+$7)),last_tick_hour=EXCLUDED.last_tick_hour,updated_at=NOW()",
   [n.id,home,work,plan.district,plan.activity,plan.mood,plan.energyDelta,tickHour]);
  const moved=!previous||previous.current_district_slug!==plan.district||previous.current_activity!==plan.activity;
  if(moved){
   await pool.query("INSERT INTO npc_world_actions(npc_id,action_type,summary,impact,district_slug) VALUES($1,$2,$3,$4,$5)",
    [n.id,plan.activity,n.display_name+" "+plan.description,Math.max(1,Math.floor(n.influence/25)),plan.district]);
   npcActions++;
  }
  const income=BigInt(plan.income>0?plan.income+Math.floor(n.influence/10):0);
  if(income>0n)await pool.query("UPDATE npc_characters SET wealth=wealth+$1,last_action_at=NOW() WHERE id=$2",[income.toString(),n.id]);
 }
 // NPCs sharing a district and compatible activities gradually build social ties.
 const encounters=await pool.query<{npc_a_id:string;npc_b_id:string}>(
  "INSERT INTO npc_routine_encounters(tick_hour,npc_a_id,npc_b_id,district_slug,activity) SELECT $1,a.npc_id,b.npc_id,a.current_district_slug,a.current_activity FROM npc_routine_states a JOIN npc_routine_states b ON b.current_district_slug=a.current_district_slug AND b.npc_id>a.npc_id AND b.current_activity IN ('networking','leisure','social','market','patrol','work','investigation') WHERE a.last_tick_hour=$1 AND b.last_tick_hour=$1 AND a.current_activity IN ('networking','leisure','social','market','patrol','work','investigation') ON CONFLICT DO NOTHING RETURNING npc_a_id,npc_b_id",
  [tickHour]);
 for(const pair of encounters.rows){
  await pool.query("UPDATE npc_relationships SET intensity=LEAST(100,intensity+1),status=CASE WHEN status='broken' THEN status WHEN intensity+1>=25 AND status='strained' THEN 'active' ELSE status END,updated_at=NOW() WHERE (npc_a_id=$1 AND npc_b_id=$2) OR (npc_a_id=$2 AND npc_b_id=$1)",[pair.npc_a_id,pair.npc_b_id]);
 }
 // NPCs become customers of the first operating bank once one exists.
 const bank=await pool.query<{id:string;name:string}>("SELECT id,name FROM city_institutions WHERE institution_type='bank' AND status='active' ORDER BY created_at,id LIMIT 1");
 if(bank.rows[0]){
  const depositors=await pool.query<{id:string;wealth:string}>(
   "SELECT n.id,n.wealth::text FROM npc_characters n WHERE n.status='active' AND n.wealth>=2000 AND NOT EXISTS(SELECT 1 FROM npc_economic_activity a WHERE a.npc_id=n.id AND a.institution_id=$1 AND a.activity_type='bank_deposit' AND a.created_at>NOW()-INTERVAL '24 hours') ORDER BY n.influence DESC,n.id LIMIT 40",[bank.rows[0].id]);
  for(const n of depositors.rows){
   const amount=BigInt(n.wealth)/20n;if(amount<=0n)continue;
   await pool.query("UPDATE npc_characters SET wealth=wealth-$1 WHERE id=$2",[amount.toString(),n.id]);
   await pool.query("INSERT INTO npc_bank_accounts(npc_id,institution_id,balance) VALUES($1,$2,$3) ON CONFLICT(npc_id,institution_id) DO UPDATE SET balance=npc_bank_accounts.balance+EXCLUDED.balance,updated_at=NOW()",[n.id,bank.rows[0].id,amount.toString()]);
   await pool.query("INSERT INTO npc_economic_activity(npc_id,activity_type,institution_id,amount,details) VALUES($1,'bank_deposit',$2,$3,$4)",[n.id,bank.rows[0].id,amount.toString(),JSON.stringify({bank:bank.rows[0].name,source:"hourly_world_tick"})]);
   banking++;
  }
 }
 // Investors make decisions from their wealth and the published companies' actual share prices.
 const publicCompany=await pool.query<{id:string;name:string;share_price:string;total_shares:string}>("SELECT id,name,share_price::text,total_shares::text FROM city_businesses WHERE is_public=TRUE ORDER BY reputation DESC,valuation DESC,id LIMIT 1");
 if(publicCompany.rows[0]){
  const investors=await pool.query<{id:string;wealth:string}>(
   "SELECT n.id,n.wealth::text FROM npc_characters n WHERE n.status='active' AND n.wealth>=20000 AND NOT EXISTS(SELECT 1 FROM npc_economic_activity a WHERE a.npc_id=n.id AND a.business_id=$1 AND a.activity_type='share_purchase' AND a.created_at>NOW()-INTERVAL '7 days') ORDER BY n.influence DESC,n.id LIMIT 20",[publicCompany.rows[0].id]);
  for(const n of investors.rows){
   const price=BigInt(publicCompany.rows[0].share_price),budget=BigInt(n.wealth)/20n,qty=budget/price;if(qty<=0n)continue;
   const held=await pool.query<{n:string}>("SELECT (SELECT COALESCE(SUM(shares),0) FROM player_stock_holdings WHERE business_id=$1)+(SELECT COALESCE(SUM(shares),0) FROM npc_stock_holdings WHERE business_id=$1) n",[publicCompany.rows[0].id]);
   const available=BigInt(publicCompany.rows[0].total_shares)-BigInt(held.rows[0]?.n??"0"),shares=qty<available?qty:available;if(shares<=0n)continue;
   const cost=shares*price;
   await pool.query("UPDATE npc_characters SET wealth=wealth-$1 WHERE id=$2",[cost.toString(),n.id]);
   await pool.query("INSERT INTO npc_stock_holdings(npc_id,business_id,shares,average_cost) VALUES($1,$2,$3,$4) ON CONFLICT(npc_id,business_id) DO UPDATE SET shares=npc_stock_holdings.shares+EXCLUDED.shares,average_cost=((npc_stock_holdings.average_cost*npc_stock_holdings.shares)+(EXCLUDED.average_cost*EXCLUDED.shares))/(npc_stock_holdings.shares+EXCLUDED.shares),updated_at=NOW()",[n.id,publicCompany.rows[0].id,shares.toString(),price.toString()]);
   await pool.query("INSERT INTO npc_economic_activity(npc_id,activity_type,business_id,amount,details) VALUES($1,'share_purchase',$2,$3,$4)",[n.id,publicCompany.rows[0].id,cost.toString(),JSON.stringify({shares:shares.toString(),price:price.toString()})]);
   investments++;
  }
 }
 // Monthly ATLAS contracts are billed from the protected site's treasury/capital. Unpaid sites lose coverage.
 const contracts=await pool.query<{id:string;site_kind:string;site_id:string;monthly_fee:string;site_name:string}>("SELECT id,site_kind,site_id,monthly_fee::text,site_name FROM atlas_security_contracts WHERE status='active' AND last_billed_at<=NOW()-INTERVAL '30 days' ORDER BY id");
 for(const c of contracts.rows){
  const table=c.site_kind==="business"?"city_businesses":"city_institutions",balanceColumn=c.site_kind==="business"?"treasury":"capital";
  const debit=await pool.query<{balance:string}>(`UPDATE ${table} SET ${balanceColumn}=${balanceColumn}-$1 WHERE id=$2 AND ${balanceColumn}>=$1 RETURNING ${balanceColumn}::text balance`,[c.monthly_fee,c.site_id]);
  if(debit.rows[0]){
   await pool.query("UPDATE atlas_security_contracts SET last_billed_at=NOW() WHERE id=$1",[c.id]);
   await pool.query("UPDATE city_businesses SET treasury=treasury+$1 WHERE name='ATLAS Protection'",[c.monthly_fee]);
   securityBills++;
  }else{
   await pool.query("UPDATE atlas_security_contracts SET status='paused' WHERE id=$1",[c.id]);
   await pool.query("UPDATE atlas_security_posts SET status='suspended' WHERE contract_id=$1",[c.id]);
  }
 }
 const personalContracts=await pool.query<{id:string;player_id:string;monthly_fee:string}>("SELECT id,player_id,monthly_fee::text FROM atlas_personal_protection_contracts WHERE status='active' AND last_billed_at<=NOW()-INTERVAL '30 days' ORDER BY id");
 let personalBills=0;
 for(const contract of personalContracts.rows){
  const paid=await pool.query("UPDATE players SET bank_balance=bank_balance-$1 WHERE id=$2 AND bank_balance>=$1 RETURNING id",[contract.monthly_fee,contract.player_id]);
  if(paid.rowCount){
   await pool.query("UPDATE atlas_personal_protection_contracts SET last_billed_at=NOW() WHERE id=$1",[contract.id]);
   await pool.query("UPDATE city_businesses SET treasury=treasury+$1 WHERE name='ATLAS Protection'",[contract.monthly_fee]);
   personalBills++;
  }else{
   await pool.query("UPDATE atlas_personal_protection_contracts SET status='paused' WHERE id=$1",[contract.id]);
  }
 }
 // One context-aware outreach per active player per day. The NPC chosen depends on the player's social path and recent actions.
 const activePlayers=await pool.query<{id:string;telegram_id:string;display_name:string;social_path:string;username:string|null}>(
  "SELECT p.id,p.telegram_id::text,p.display_name,p.social_path,p.username FROM players p WHERE p.last_seen_at>NOW()-INTERVAL '48 hours' AND EXISTS(SELECT 1 FROM player_actions a WHERE a.player_id=p.id AND a.created_at>NOW()-INTERVAL '24 hours') AND NOT EXISTS(SELECT 1 FROM npc_player_outreach o WHERE o.player_id=p.id AND o.sent_day=CURRENT_DATE) ORDER BY p.last_seen_at DESC,p.id LIMIT 20");
 for(const p of activePlayers.rows){
  const action=await pool.query<{action_type:string}>("SELECT action_type FROM player_actions WHERE player_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1",[p.id]);
  const recentAction=action.rows[0]?.action_type??"city_activity";
  const npc=await pool.query<{id:string;display_name:string;role:string;temperament:string;public_goal:string}>(
   "SELECT id,display_name,role,temperament,public_goal FROM npc_characters WHERE status='active' ORDER BY CASE WHEN $1='underworld' AND category='underworld' THEN 0 WHEN $1='high_society' AND category IN ('business','corporate') THEN 0 WHEN $1='corporate' AND category IN ('business','corporate','resident') THEN 0 WHEN category='key_character' THEN 1 ELSE 2 END,influence DESC,id LIMIT 1",[p.social_path]);
  const n=npc.rows[0];if(!n)continue;
  const message=n.id==="raymondreddington"?"Je suis vos activités depuis quelque temps. Votre dernière initiative (« "+recentAction+" ») pourrait nous intéresser. Nous devrions parler.":n.id==="dembe"?"J'ai entendu parler de vos dernières actions. Avant de vous engager davantage, prenez le temps de réfléchir à leurs conséquences.":"J'ai remarqué votre activité récente (« "+recentAction+" »). J'aimerais vous parler d'une opportunité liée à mes intérêts : "+n.public_goal;
  const conversation=await pool.query<{id:string}>("INSERT INTO npc_conversations(player_id,npc_id,encounter_text,status) VALUES($1,$2,$3,'open') RETURNING id",[p.id,n.id,message]);
  const conversationId=conversation.rows[0]?.id;if(!conversationId)continue;
  await pool.query("INSERT INTO npc_player_outreach(npc_id,player_id,conversation_id,message) VALUES($1,$2,$3,$4)",[n.id,p.id,conversationId,message]);
  await pool.query("INSERT INTO npc_discoveries(player_id,npc_id,discovery_reason) VALUES($1,$2,'npc_outreach') ON CONFLICT(player_id,npc_id) DO NOTHING",[p.id,n.id]);
  await pool.query("INSERT INTO npc_player_relationships(npc_id,player_id,familiarity,last_interaction_at) VALUES($1,$2,1,NOW()) ON CONFLICT(npc_id,player_id) DO UPDATE SET familiarity=LEAST(100,npc_player_relationships.familiarity+1),last_interaction_at=NOW(),updated_at=NOW()",[n.id,p.id]);
  try{
   await bot.telegram.sendMessage(Number(p.telegram_id),"🤖 <b>"+escapeHtml(n.display_name)+" — "+escapeHtml(n.role)+"</b>\n\n"+escapeHtml(message)+"\n\n<b>Comment répondre ?</b>",{parse_mode:"HTML",reply_markup:{inline_keyboard:[
    [{text:"💬 Discuter",callback_data:"npc:talk:"+conversationId},{text:"🕵️ Renseignements",callback_data:"npc:intel:"+conversationId}],
    [{text:"💰 Négocier",callback_data:"npc:negotiate:"+conversationId},{text:"🫱 Faveur",callback_data:"npc:favor:"+conversationId}],
    [{text:"🏢 Partenariat",callback_data:"npc:partner:"+conversationId},{text:"🤝 Recrutement",callback_data:"npc:recruit:"+conversationId}]
   ]}});
   outreach++;
  }catch(error){console.warn("[world-tick] NPC outreach could not be delivered",error instanceof Error?error.message:"unknown");}
 }
 const summary={npcs:npcActions,outreach,banking,investments,securityBills,personalBills};
 await pool.query("UPDATE world_tick_runs SET completed_at=NOW(),summary=$1 WHERE tick_hour=$2",[JSON.stringify(summary),tickHour]);
 return {skipped:false,...summary};
}
