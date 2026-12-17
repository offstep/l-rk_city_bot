import type { Context } from "telegraf";
import { pool } from "./db.js";

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(v:string|number|bigint)=>Number(v).toLocaleString("fr-FR")+" ₡";
const args=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1);
type Player={id:string;cash:string};
async function getPlayer(ctx:Context):Promise<Player|null>{
 if(!ctx.from)return null;
 const r=await pool.query<Player>("SELECT id,cash::text FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}
async function tickCityEconomy(){
 const r=await pool.query<{updated:number}>(`
 WITH due AS (
  SELECT b.id,
   GREATEST(100,ROUND(b.monthly_revenue::numeric/720*(0.72+d.economic_activity/250.0+p.consumption_index/500.0))::bigint) revenue,
   GREATEST(50,ROUND(b.monthly_expenses::numeric/720)::bigint) expenses,
   GREATEST(1,ROUND((b.monthly_revenue::numeric/720)/100)::bigint) restock_cost
  FROM city_businesses b
  LEFT JOIN districts d ON d.id=b.district_id
  LEFT JOIN city_population_pools p ON p.district_id=b.district_id
  WHERE b.business_type='npc' AND b.simulation_status<>'closed'
   AND (b.last_simulated_at IS NULL OR b.last_simulated_at<=NOW()-INTERVAL '1 hour')
 )
 UPDATE city_businesses b SET
  treasury=GREATEST(0,b.treasury+due.revenue-due.expenses-CASE WHEN b.inventory_units<100 THEN due.restock_cost ELSE 0 END),
  inventory_units=CASE WHEN b.inventory_units<100 AND b.treasury>due.restock_cost
    THEN b.inventory_units+500 ELSE GREATEST(0,b.inventory_units-1-(due.revenue/50000)::integer) END,
  loss_streak=CASE WHEN due.revenue<due.expenses THEN b.loss_streak+1 ELSE 0 END,
  simulation_status=CASE
   WHEN due.revenue<due.expenses AND b.loss_streak>=23 AND b.treasury=0 THEN 'closed'
   WHEN due.revenue<due.expenses AND b.loss_streak>=2 THEN 'distressed'
   WHEN due.revenue>=due.expenses THEN 'active'
   ELSE b.simulation_status END,
  valuation=GREATEST(0,b.valuation+due.revenue-due.expenses),
  reputation=GREATEST(0,LEAST(100,b.reputation+CASE WHEN due.revenue>due.expenses THEN 1 WHEN due.revenue<due.expenses THEN -1 ELSE 0 END)),
  last_simulated_at=NOW()
 FROM due WHERE b.id=due.id
 RETURNING b.id
 `);
 return r.rowCount??0;
}
async function requirePlayer(ctx:Context){const p=await getPlayer(ctx);if(!p)await ctx.reply("Utilise /start pour créer ton citoyen.");return p;}

export async function populationCommand(ctx:Context){
 const [pop,npcs,players]=await Promise.all([
  pool.query<{total:string;districts:number;employment:string}>(`SELECT total_residents::text,represented_districts,employment_rate::text FROM city_population_summary`),
  pool.query<{total:string;active:string}>(`SELECT COUNT(*)::text total,COUNT(*) FILTER(WHERE status='active')::text active FROM npc_characters`),
  pool.query<{total:string;online:string}>(`SELECT COUNT(*)::text total,COUNT(*) FILTER(WHERE last_seen_at>NOW()-INTERVAL '24 hours')::text online FROM players`)
 ]);
 const p=pop.rows[0];
 await ctx.reply(`<b>🌍 POPULATION MONDIALE DE LÜRK CITY</b>
<code>━━━━━━━━━━━━━━━━━━━━</code>
<b>Population simulée</b> : <b>7 000 000 000 habitants</b>
Territoires représentés : ${p?.districts??0}
Taux d'emploi agrégé : ${p?.employment??"—"} %

<b>👤 Personnages individualisés</b>
PNJ enregistrés : ${npcs.rows[0]?.total??0}
PNJ actifs : ${npcs.rows[0]?.active??0}
Citoyens joueurs : ${players.rows[0]?.total??0}
Joueurs actifs (24 h) : ${players.rows[0]?.online??0}

<i>Les 7 milliards sont simulés en populations agrégées par territoire. Les PNJ nommés restent les agents individuels qui dirigent les entreprises, possèdent des biens et interagissent avec les joueurs.</i>`,{parse_mode:"HTML"});
}

export async function economyCommand(ctx:Context){
 const updated=await tickCityEconomy();
 const [b,p,leases,pop]=await Promise.all([
  pool.query<{companies:string;active:string;revenue:string;expenses:string;treasury:string}>(`SELECT COUNT(*)::text companies,COUNT(*) FILTER(WHERE simulation_status='active')::text active,COALESCE(SUM(monthly_revenue),0)::text revenue,COALESCE(SUM(monthly_expenses),0)::text expenses,COALESCE(SUM(treasury),0)::text treasury FROM city_businesses WHERE business_type='npc'`),
  pool.query<{total:string;listed:string;value:string}>(`SELECT COUNT(*)::text total,COUNT(*) FILTER(WHERE is_listed)::text listed,COALESCE(SUM(asking_price),0)::text value FROM city_properties`),
  pool.query<{active:string}>(`SELECT COUNT(*)::text active FROM city_property_leases WHERE status='active'`),
  pool.query<{total:string}>(`SELECT total_residents::text total FROM city_population_summary`)
 ]);
 const x=b.rows[0],y=p.rows[0];
 await ctx.reply(`<b>📊 TABLEAU ÉCONOMIQUE MONDIAL</b>
<code>━━━━━━━━━━━━━━━━━━━━</code>
Habitants simulés : <b>7 000 000 000</b>
Entreprises PNJ : ${x?.companies??0} · en activité : ${x?.active??0}
Chiffre d'affaires mensuel théorique : ${money(x?.revenue??0)}
Charges mensuelles : ${money(x?.expenses??0)}
Trésorerie cumulée : ${money(x?.treasury??0)}
Biens immobiliers : ${y?.total??0} · en vente : ${y?.listed??0}
Valeur affichée du parc : ${money(y?.value??0)}
Locations actives : ${leases.rows[0]?.active??0}

<i>${updated} entreprise(s) PNJ ont reçu leur cycle économique horaire. Les données démographiques restent agrégées pour éviter de créer des milliards de lignes.</i>`,{parse_mode:"HTML"});
}

export async function npcCompaniesCommand(ctx:Context){
 await tickCityEconomy();
 const r=await pool.query<{id:string;name:string;sector:string;district:string|null;owner:string;treasury:string;valuation:string;employees:number;reputation:number;status:string}>(`
 SELECT b.id::text,b.name,b.sector,d.name district,n.display_name owner,b.treasury::text,b.valuation::text,
 b.employee_count employees,b.reputation,b.simulation_status status
 FROM city_businesses b JOIN npc_characters n ON n.id=b.owner_npc_id
 LEFT JOIN districts d ON d.id=b.district_id
 WHERE b.business_type='npc' ORDER BY b.valuation DESC LIMIT 25`);
 const body=r.rows.map(x=>`<b>#${x.id} · ${esc(x.name)}</b>
${esc(x.sector)} · ${esc(x.district??"Territoire")}
Dirigeant : ${esc(x.owner)} · ${x.status==="active"?"🟢 Active":x.status==="distressed"?"🟠 En difficulté":"🔴 Fermée"}
Capital : ${money(x.treasury)} · Valeur : ${money(x.valuation)}
Effectif : ${x.employees} · Réputation : ${x.reputation}/100`);
 await ctx.reply("<b>🏢 ENTREPRISES DIRIGÉES PAR LES PNJ</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n\n"+(body.join("\n\n")||"Aucune entreprise PNJ enregistrée.")+"\n\n<i>Les dirigeants PNJ peuvent développer leur société, accumuler du capital, perdre de la réputation ou faire faillite selon leur activité.</i>",{parse_mode:"HTML"});
}

export async function propertiesCommand(ctx:Context){
 const r=await pool.query<{id:string;name:string;kind:string;district:string;price:string;rent:string;area:number;owner:string|null}>(`
 SELECT p.id::text,p.name,p.property_type kind,d.name district,p.asking_price::text price,p.monthly_rent::text rent,p.area_sqm area,
 COALESCE(pl.display_name,n.display_name) owner
 FROM city_properties p JOIN districts d ON d.id=p.district_id
 LEFT JOIN players pl ON pl.id=p.owner_player_id LEFT JOIN npc_characters n ON n.id=p.owner_npc_id
 WHERE p.is_listed ORDER BY p.asking_price LIMIT 20`);
 const body=r.rows.map(x=>`<b>#${x.id} · ${esc(x.name)}</b>
${esc(x.kind)} · ${esc(x.district)} · ${x.area} m²
Prix : ${money(x.price)} · Loyer : ${money(x.rent)}/mois
Propriétaire : ${esc(x.owner??"Marché")}`);
 await ctx.reply("<b>🏘️ MARCHÉ IMMOBILIER</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n\n"+(body.join("\n\n")||"Aucun bien disponible.")+"\n\n<code>/property buy ID</code> — acheter\n<code>/property rent ID</code> — louer\n<code>/property portfolio</code> — mon patrimoine\n<code>/property sell ID PRIX</code> — mettre en vente un bien à toi",{parse_mode:"HTML"});
}

export async function propertyCommand(ctx:Context){
 const p=await requirePlayer(ctx);if(!p)return;
 const [op,idRaw,valueRaw]=args(ctx);const id=Number(idRaw);
 if(op==="portfolio"){
  const [owned,leases]=await Promise.all([
   pool.query<{id:string;name:string;district:string;price:string;listed:boolean}>(`SELECT p.id::text,p.name,d.name district,p.asking_price::text price,p.is_listed listed FROM city_properties p JOIN districts d ON d.id=p.district_id WHERE p.owner_player_id=$1 ORDER BY p.id`,[p.id]),
   pool.query<{id:string;name:string;district:string;rent:string;due:string;next:string}>(`SELECT l.id::text,p.name,d.name district,l.monthly_rent::text rent,l.rent_due::text due,l.next_due_at::date::text next FROM city_property_leases l JOIN city_properties p ON p.id=l.property_id JOIN districts d ON d.id=p.district_id WHERE l.tenant_player_id=$1 AND l.status='active' ORDER BY l.next_due_at`,[p.id])
  ]);
  await ctx.reply("<b>🏠 MON PATRIMOINE</b>\n\n<b>Propriétés possédées</b>\n"+(owned.rows.map(x=>`#${x.id} · ${esc(x.name)} — ${esc(x.district)} · ${money(x.price)} · ${x.listed?"En vente":"Non listé"}`).join("\n")||"Aucun bien possédé.")+"\n\n<b>Locations en cours</b>\n"+(leases.rows.map(x=>`Bail #${x.id} · ${esc(x.name)} — ${esc(x.district)} · ${money(x.rent)}/mois · dû : ${money(x.due)} · échéance : ${x.next}`).join("\n")||"Aucun bail actif.")+"\n\n<code>/property pay ID_BAIL</code> — régler le loyer",{parse_mode:"HTML"});return;
 }
 if(op==="buy"){
  if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /property buy ID");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const q=await c.query<{name:string;price:string;owner_player_id:string|null;owner_npc_id:string|null;is_listed:boolean}>(`SELECT name,asking_price::text price,owner_player_id,owner_npc_id,is_listed FROM city_properties WHERE id=$1 FOR UPDATE`,[id]);
   const x=q.rows[0];if(!x||!x.is_listed){await c.query("ROLLBACK");await ctx.reply("Ce bien n'est pas en vente.");return;}
   if(x.owner_player_id===p.id){await c.query("ROLLBACK");await ctx.reply("Tu possèdes déjà ce bien.");return;}
   const activeLease=await c.query("SELECT 1 FROM city_property_leases WHERE property_id=$1 AND status='active'",[id]);
   if(activeLease.rowCount){await c.query("ROLLBACK");await ctx.reply("Ce bien est actuellement loué et ne peut pas être vendu.");return;}
   const f=await c.query<{cash:string}>(`SELECT cash::text FROM players WHERE id=$1 FOR UPDATE`,[p.id]);
   if(!f.rows[0]||BigInt(f.rows[0].cash)<BigInt(x.price)){await c.query("ROLLBACK");await ctx.reply("Fonds insuffisants. Prix : "+money(x.price));return;}
   await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[x.price,p.id]);
   if(x.owner_player_id)await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[x.price,x.owner_player_id]);
   if(x.owner_npc_id)await c.query("UPDATE npc_characters SET wealth=COALESCE(wealth,0)+$1 WHERE id=$2",[x.price,x.owner_npc_id]);
   await c.query("UPDATE city_properties SET owner_player_id=$1,owner_npc_id=NULL,is_listed=FALSE,updated_at=NOW() WHERE id=$2",[p.id,id]);
   await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'property_purchase',$2)",[p.id,JSON.stringify({property_id:id,price:x.price})]);
   await c.query("COMMIT");await ctx.reply(`🏡 <b>ACHAT IMMOBILIER CONFIRMÉ</b>\n${esc(x.name)}\nPrix payé : ${money(x.price)}\nLe bien est désormais à ton nom.`,{parse_mode:"HTML"});
  }catch(e){await c.query("ROLLBACK");console.error("[property] buy",e);await ctx.reply("Achat impossible pour le moment.");}finally{c.release();}return;
 }
 if(op==="rent"){
  if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /property rent ID");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const q=await c.query<{name:string;rent:string;owner_player_id:string|null;owner_npc_id:string|null}>(`SELECT p.name,p.monthly_rent::text rent,p.owner_player_id,p.owner_npc_id FROM city_properties p WHERE p.id=$1 AND p.owner_player_id IS DISTINCT FROM $2 FOR UPDATE`,[id,p.id]);
   const x=q.rows[0];if(!x){await c.query("ROLLBACK");await ctx.reply("Bien introuvable ou tu en es propriétaire.");return;}
   const active=await c.query("SELECT 1 FROM city_property_leases WHERE property_id=$1 AND status='active'",[id]);
   if(active.rowCount){await c.query("ROLLBACK");await ctx.reply("Ce bien est déjà loué.");return;}
   const funds=await c.query<{cash:string}>(`SELECT cash::text FROM players WHERE id=$1 FOR UPDATE`,[p.id]);
   if(!funds.rows[0]||BigInt(funds.rows[0].cash)<BigInt(x.rent)){await c.query("ROLLBACK");await ctx.reply("Il faut au moins un mois de loyer : "+money(x.rent));return;}
   await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[x.rent,p.id]);
   if(x.owner_player_id)await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[x.rent,x.owner_player_id]);
   if(x.owner_npc_id)await c.query("UPDATE npc_characters SET wealth=COALESCE(wealth,0)+$1 WHERE id=$2",[x.rent,x.owner_npc_id]);
   await c.query("INSERT INTO city_property_leases(property_id,tenant_player_id,monthly_rent,last_paid_at) VALUES($1,$2,$3,NOW())",[id,p.id,x.rent]);
   await c.query("UPDATE city_properties SET updated_at=NOW() WHERE id=$1",[id]);
   await c.query("COMMIT");await ctx.reply(`🔑 <b>BAIL SIGNÉ</b>\n${esc(x.name)}\nPremier loyer payé : ${money(x.rent)}\nProchaine échéance dans 30 jours.`,{parse_mode:"HTML"});
  }catch(e){await c.query("ROLLBACK");console.error("[property] rent",e);await ctx.reply("Impossible de signer ce bail.");}finally{c.release();}return;
 }
 if(op==="pay"){
  if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /property pay ID_BAIL");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const q=await c.query<{property_id:string;name:string;rent:string;due:string;owner_player_id:string|null;owner_npc_id:string|null}>(`SELECT l.property_id::text,p.name,l.monthly_rent::text rent,l.rent_due::text due,p.owner_player_id,p.owner_npc_id FROM city_property_leases l JOIN city_properties p ON p.id=l.property_id WHERE l.id=$1 AND l.tenant_player_id=$2 AND l.status='active' FOR UPDATE OF l,p`,[id,p.id]);
   const x=q.rows[0];if(!x){await c.query("ROLLBACK");await ctx.reply("Bail actif introuvable.");return;}
   const total=BigInt(x.rent)+BigInt(x.due);
   const funds=await c.query<{cash:string}>(`SELECT cash::text FROM players WHERE id=$1 FOR UPDATE`,[p.id]);
   if(!funds.rows[0]||BigInt(funds.rows[0].cash)<total){await c.query("ROLLBACK");await ctx.reply("Paiement refusé. Montant dû : "+money(total));return;}
   await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2",[total.toString(),p.id]);
   if(x.owner_player_id)await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[total.toString(),x.owner_player_id]);
   if(x.owner_npc_id)await c.query("UPDATE npc_characters SET wealth=COALESCE(wealth,0)+$1 WHERE id=$2",[total.toString(),x.owner_npc_id]);
   await c.query("UPDATE city_property_leases SET rent_due=0,last_paid_at=NOW(),next_due_at=NOW()+INTERVAL '30 days' WHERE id=$1",[id]);
   await c.query("COMMIT");await ctx.reply("💳 Loyer réglé pour "+esc(x.name)+" : "+money(total)+". Prochaine échéance dans 30 jours.");
  }catch(e){await c.query("ROLLBACK");console.error("[property] pay",e);await ctx.reply("Paiement impossible.");}finally{c.release();}return;
 }
 if(op==="sell"){
  const price=/^\d+$/.test(valueRaw??"")?BigInt(valueRaw??"0"):0n;
  if(!Number.isSafeInteger(id)||id<1||price<=0n){await ctx.reply("Usage : /property sell ID PRIX");return;}
  const r=await pool.query(`UPDATE city_properties SET asking_price=$1,is_listed=TRUE,updated_at=NOW() WHERE id=$2 AND owner_player_id=$3 AND NOT EXISTS(SELECT 1 FROM city_property_leases l WHERE l.property_id=$2 AND l.status='active') RETURNING name`,[price.toString(),id,p.id]);
  if(!r.rowCount){await ctx.reply("Bien introuvable, non détenu par toi ou actuellement loué.");return;}
  await ctx.reply("📣 "+esc(r.rows[0].name)+" est maintenant en vente au prix de "+money(price)+".");return;
 }
 await ctx.reply("<b>🏘️ IMMOBILIER</b>\n/properties — consulter les annonces\n/property buy ID — acheter\n/property rent ID — louer\n/property portfolio — patrimoine et baux\n/property pay ID_BAIL — payer le loyer\n/property sell ID PRIX — mettre en vente un bien possédé",{parse_mode:"HTML"});
}
