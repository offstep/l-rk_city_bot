import type { Context } from "telegraf";
import { pool } from "./db.js";

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const args=(ctx:Context)=>((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/).slice(1);
const money=(n:string|number)=>Number(n).toLocaleString("fr-FR")+" ₡";
type Player={id:string;district_id:string|null;district_name:string|null;world_class:string|null};
async function player(ctx:Context):Promise<Player|null>{
 if(!ctx.from)return null;
 const r=await pool.query<Player>(`SELECT p.id::text,p.district_id::text,p.world_class,d.name district_name FROM players p LEFT JOIN districts d ON d.id=p.district_id WHERE p.telegram_id=$1`,[ctx.from.id]);
 return r.rows[0]??null;
}
async function tickDemography(){
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const rows=await c.query<{district_id:string;population:string;births:string;deaths:string;migration:string}>(
   `SELECT p.district_id::text,p.resident_count::text,
     GREATEST(0,ROUND(p.resident_count::numeric*16/1000/8760))::bigint::text births,
     GREATEST(0,ROUND(p.resident_count::numeric*7/1000/8760))::bigint::text deaths,
     ROUND(p.resident_count::numeric*((d.economic_activity-60)*0.0000008+(d.security_level-60)*0.0000004))::bigint::text migration
    FROM city_population_pools p JOIN districts d ON d.id=p.district_id
    WHERE p.last_demographic_tick IS NULL OR p.last_demographic_tick<=NOW()-INTERVAL '1 hour'
    FOR UPDATE OF p`);
  for(const x of rows.rows){
   const births=BigInt(x.births),deaths=BigInt(x.deaths),migration=BigInt(x.migration);
   const net=births-deaths+migration;
   await c.query(`UPDATE city_population_pools SET resident_count=GREATEST(0,resident_count+$1),
      births_total=births_total+$2,deaths_total=deaths_total+$3,net_migration=net_migration+$4,last_demographic_tick=NOW(),updated_at=NOW()
      WHERE district_id=$5`,[net.toString(),births.toString(),deaths.toString(),migration.toString(),x.district_id]);
   if(births>0n)await c.query("INSERT INTO city_demographic_events(district_id,event_type,amount) VALUES($1,'births',$2)",[x.district_id,births.toString()]);
   if(deaths>0n)await c.query("INSERT INTO city_demographic_events(district_id,event_type,amount) VALUES($1,'deaths',$2)",[x.district_id,deaths.toString()]);
   if(migration>0n)await c.query("INSERT INTO city_demographic_events(district_id,event_type,amount,details) VALUES($1,'migration_in',$2,'{}')",[x.district_id,migration.toString()]);
   if(migration<0n)await c.query("INSERT INTO city_demographic_events(district_id,event_type,amount,details) VALUES($1,'migration_out',$2,'{}')",[x.district_id,(-migration).toString()]);
  }
  await c.query("COMMIT");
  return rows.rowCount??0;
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
async function tickCityMetrics(){
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const r=await c.query<{id:string;slug:string;security_level:number;crime_level:number;economic_activity:number;development_level:number}>(`SELECT id::text,slug,security_level,crime_level,economic_activity,development_level FROM districts WHERE last_economic_tick IS NULL OR last_economic_tick<=NOW()-INTERVAL '1 hour' FOR UPDATE`);
  for(const d of r.rows){
   const businesses=await c.query<{count:number;revenue:string}>(`SELECT COUNT(*)::int count,COALESCE(SUM(monthly_revenue),0)::text revenue FROM city_businesses WHERE district_id=$1 AND (simulation_status='active' OR simulation_status IS NULL)`,[d.id]);
   const jobs=Number(businesses.rows[0]?.count??0);
   const economyDelta=Math.max(-2,Math.min(2,Math.round((jobs-3)/4)+(d.development_level>65?1:0)-(d.crime_level>80?1:0)));
   const crimeDelta=d.crime_level>65?(d.security_level>65?-1:1):(d.security_level<30&&Math.random()<0.2?1:0);
   const securityDelta=d.crime_level>70? -1 : d.crime_level<30?1:0;
   const developmentDelta=d.economic_activity>70&&jobs>4?1:(d.economic_activity<20?-1:0);
   const nextCrime=Math.max(0,Math.min(100,d.crime_level+crimeDelta));
   const nextSecurity=Math.max(0,Math.min(100,d.security_level+securityDelta));
   const nextEconomy=Math.max(0,Math.min(100,d.economic_activity+economyDelta));
   const nextDevelopment=Math.max(0,Math.min(100,d.development_level+developmentDelta));
   const growth=Number((nextEconomy-d.economic_activity+nextDevelopment-d.development_level).toFixed(3));
   await c.query(`UPDATE districts SET security_level=$1,crime_level=$2,economic_activity=$3,development_level=$4,city_growth_rate=$5,last_economic_tick=NOW() WHERE id=$6`,[nextSecurity,nextCrime,nextEconomy,nextDevelopment,growth,d.id]);
   if(securityDelta||crimeDelta||economyDelta||developmentDelta)await c.query(`INSERT INTO city_economic_events(district_id,event_type,security_delta,crime_delta,economy_delta,development_delta,details) VALUES($1,'hourly_simulation',$2,$3,$4,$5,$6::jsonb)`,[d.id,securityDelta,crimeDelta,economyDelta,developmentDelta,JSON.stringify({active_businesses:jobs,revenue:businesses.rows[0]?.revenue??"0"})]);
  }
  await c.query("COMMIT");return r.rowCount??0;
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
async function advanceElections(){
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  await c.query(`UPDATE city_elections SET status='voting' WHERE status='registration' AND registration_ends_at<=NOW()`);
  const due=await c.query<{id:string;office_type:string;district_id:string|null;world_class:string|null}>(`SELECT id::text,office_type,district_id::text,world_class FROM city_elections WHERE status='voting' AND voting_ends_at<=NOW() FOR UPDATE`);
  for(const e of due.rows){
   const candidates=await c.query<{id:string;player_id:string}>(`SELECT id::text,player_id::text FROM city_election_candidates WHERE election_id=$1 ORDER BY votes DESC,registered_at ASC,id ASC`,[e.id]);
   const winners=e.office_type==="legislative"?candidates.rows.slice(0,12):candidates.rows.slice(0,1);
   if(winners.length){
    const officeType=e.office_type;
    if(officeType==="president")await c.query("UPDATE city_government_offices SET active=FALSE WHERE active AND office_type='president'");
    if(officeType==="district_chief"||officeType==="mayor")await c.query("UPDATE city_government_offices SET active=FALSE WHERE active AND office_type=$1 AND district_id=$2",[officeType,e.district_id]);
    if(officeType==="prime_minister")await c.query("UPDATE city_government_offices SET active=FALSE WHERE active AND office_type='prime_minister' AND world_class=$1",[e.world_class]);
    if(officeType==="legislative")await c.query("UPDATE city_government_offices SET active=FALSE WHERE active AND office_type='legislative'");
    for(let i=0;i<winners.length;i++){
     await c.query(`INSERT INTO city_government_offices(office_type,district_id,world_class,seat_number,player_id,election_id,term_ends_at)
      VALUES($1,$2,$3,$4,$5,$6,NOW()+INTERVAL '90 days') ON CONFLICT DO NOTHING`,
      [officeType,e.district_id,e.world_class,officeType==="legislative"?i+1:null,winners[i]!.player_id,e.id]);
    }
   }
   await c.query("UPDATE city_elections SET status='completed',completed_at=NOW() WHERE id=$1",[e.id]);
  }
  await c.query("UPDATE city_government_offices SET active=FALSE WHERE active AND term_ends_at<=NOW()");
  await c.query("COMMIT");
  return due.rowCount??0;
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
const officeLabel=(t:string)=>t==="president"?"Président":t==="prime_minister"?"Premier ministre":t==="mayor"?"Maire":t==="legislative"?"Député":"Chef de district";
const officeRules=(t:string)=>t==="president"
 ?"Pouvoirs : publier des décrets exécutifs et fixer les grandes orientations. Limites : ne peut pas voter une loi à la place du Parlement ni gérer directement tous les districts."
 :t==="legislative"
 ?"Pouvoirs : déposer des propositions de loi et participer au contrôle législatif. Limites : pas de décret présidentiel ni de gestion locale d'un district."
 :"Pouvoirs : proposer un plan local pour son district et remonter les besoins des habitants. Limites : compétence limitée à son district, sans pouvoir national ni législatif.";
export async function demographyCommand(ctx:Context){
 const ticked=await tickDemography();
 const [p,n]=await Promise.all([
  pool.query<{total:string;districts:number;births:string;deaths:string;migration:string}>(`SELECT COALESCE(SUM(resident_count),0)::text total,COUNT(*)::int districts,COALESCE(SUM(births_total),0)::text births,COALESCE(SUM(deaths_total),0)::text deaths,COALESCE(SUM(net_migration),0)::text migration FROM city_population_pools`),
  pool.query<{total:string;active:string}>(`SELECT COUNT(*)::text total,COUNT(*) FILTER(WHERE status='active')::text active FROM npc_characters`)
 ]);
 const x=p.rows[0],total=BigInt(x?.total??"0");
 await ctx.reply(`<b>🌍 DÉMOGRAPHIE DE LÜRK CITY</b>
Population : <b>${total.toLocaleString("fr-FR")}</b>
Territoires : ${x?.districts??0}
Naissances cumulées : +${BigInt(x?.births??"0").toLocaleString("fr-FR")}
Décès cumulés : −${BigInt(x?.deaths??"0").toLocaleString("fr-FR")}
Migration nette cumulée : ${BigInt(x?.migration??"0").toLocaleString("fr-FR")}
PNJ individualisés : ${n.rows[0]?.total??0} · actifs : ${n.rows[0]?.active??0}
Cycle démographique actualisé sur ${ticked} territoire(s).
<i>Les habitants restent agrégés par district : les naissances, décès et migrations font varier les stocks sans créer des milliards de lignes.</i>`,{parse_mode:"HTML"});
}
export async function electionsCommand(ctx:Context){
 const [op,kind,idRaw,extra]=args(ctx);
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start pour créer ton citoyen.");return;}
 if(op==="open"){
  if(!["president","legislative","district_chief","mayor","prime_minister"].includes(kind??"")){await ctx.reply("Usage : /elections open mayor|prime_minister|president|legislative");return;}
  const c=await pool.connect();try{
   await c.query("BEGIN");
   if(kind==="district_chief"||kind==="mayor"){
    const d=await c.query<{id:string;name:string}>(`SELECT id::text,name FROM districts ORDER BY name`);
    for(const district of d.rows)await c.query(`INSERT INTO city_elections(office_type,district_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,[kind,district.id]);
   }else if(kind==="prime_minister"){
    const worlds=await c.query<{world_class:string}>(`SELECT DISTINCT world_class FROM districts ORDER BY world_class`);
    for(const w of worlds.rows)await c.query(`INSERT INTO city_elections(office_type,world_class) VALUES('prime_minister',$1) ON CONFLICT DO NOTHING`,[w.world_class]);
   }else await c.query("INSERT INTO city_elections(office_type) VALUES($1) ON CONFLICT DO NOTHING",[kind]);
   await c.query("COMMIT");
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
  await ctx.reply("Les scrutins ont été ouverts. Les candidatures sont ouvertes pendant 24 heures, puis le vote dure 24 heures.");return;
 }
 if(op==="candidate"){
  const electionId=Number(kind);
  const platform=args(ctx).slice(2).join(" ").trim().slice(0,500)||"Programme à présenter";
  if(!Number.isSafeInteger(electionId)||electionId<1){await ctx.reply("Usage : /elections candidate ID_ELECTION ton programme");return;}
  const r=await pool.query(`INSERT INTO city_election_candidates(election_id,player_id,platform)
    SELECT e.id,$2,$3 FROM city_elections e WHERE e.id=$1 AND e.status='registration' AND e.registration_ends_at>NOW()
      AND ((e.office_type NOT IN ('district_chief','mayor') OR e.district_id=$4) AND (e.office_type<>'prime_minister' OR e.world_class=$5))
    ON CONFLICT(election_id,player_id) DO UPDATE SET platform=EXCLUDED.platform RETURNING id`,[electionId,p.id,platform,p.district_id,p.world_class]);
  await ctx.reply(r.rowCount?"Ta candidature est enregistrée.":"Candidature impossible : scrutin fermé ou identifiant incorrect.");return;
 }
 if(op==="vote"){
  const electionId=Number(kind),candidateId=Number(idRaw);
  if(!Number.isSafeInteger(electionId)||!Number.isSafeInteger(candidateId)){await ctx.reply("Usage : /elections vote ID_ELECTION ID_CANDIDAT");return;}
  const c=await pool.connect();try{
   await c.query("BEGIN");
   const vote=await c.query(`INSERT INTO city_election_votes(election_id,voter_player_id,candidate_id)
    SELECT e.id,$2,c.id FROM city_elections e JOIN city_election_candidates c ON c.election_id=e.id
    WHERE e.id=$1 AND e.status='voting' AND e.voting_ends_at>NOW() AND c.id=$3 AND ((e.office_type NOT IN ('mayor','district_chief') OR e.district_id=(SELECT district_id FROM players WHERE id=$2)) AND (e.office_type<>'prime_minister' OR e.world_class=(SELECT world_class FROM players WHERE id=$2)))
    ON CONFLICT(election_id,voter_player_id) DO NOTHING RETURNING candidate_id`,[electionId,p.id,candidateId]);
   if(vote.rowCount)await c.query("UPDATE city_election_candidates SET votes=votes+1 WHERE id=$1",[candidateId]);
   await c.query("COMMIT");
   await ctx.reply(vote.rowCount?"Ton vote a été enregistré.":"Vote impossible : scrutin fermé, candidat invalide ou tu as déjà voté.");
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
  return;
 }
 if(op==="results"){
  const electionId=Number(kind);
  const r=await pool.query<{status:string;office_type:string;district:string|null;world_class:string|null;candidate_id:string|null;candidate:string;platform:string;votes:string}>(`SELECT e.status,e.office_type,d.name district,e.world_class,c.id::text candidate_id,p.display_name candidate,c.platform,c.votes::text
   FROM city_elections e LEFT JOIN districts d ON d.id=e.district_id LEFT JOIN city_election_candidates c ON c.election_id=e.id
   LEFT JOIN players p ON p.id=c.player_id WHERE e.id=$1 ORDER BY c.votes DESC,c.registered_at`,[electionId]);
  if(!r.rowCount){await ctx.reply("Scrutin introuvable.");return;}
  const first=r.rows[0]!;
  await ctx.reply(`<b>🗳️ SCRUTIN #${electionId} · ${officeLabel(first.office_type)}</b>
Statut : ${first.status} · ${first.district?esc(first.district):first.world_class?esc(first.world_class):"National"}
${r.rows.map(x=>`\n<b>${esc(x.candidate??"Candidat")}</b> · ID ${x.candidate_id??"—"} — ${x.votes??"0"} voix\n<i>${esc(x.platform??"")}</i>`).join("")}`,{parse_mode:"HTML"});return;
 }
 const r=await pool.query<{id:string;office_type:string;district:string|null;world_class:string|null;status:string;registration_ends_at:Date;voting_ends_at:Date}>(`SELECT e.id::text,e.office_type,d.name district,e.world_class,e.status,e.registration_ends_at,e.voting_ends_at FROM city_elections e LEFT JOIN districts d ON d.id=e.district_id WHERE e.status IN ('registration','voting') ORDER BY e.created_at DESC LIMIT 30`);
 const rows=r.rows.map(x=>`#${x.id} · ${officeLabel(x.office_type)} ${x.district?"— "+esc(x.district):x.world_class?"— "+esc(x.world_class):"national"} · ${x.status}\nFin candidatures : ${x.registration_ends_at.toLocaleString("fr-FR")} · fin vote : ${x.voting_ends_at.toLocaleString("fr-FR")}`);
 await ctx.reply("<b>🗳️ ÉLECTIONS DE LÜRK CITY</b>\n\n"+(rows.join("\n\n")||"Aucun scrutin ouvert.")+"\n\n<code>/elections open mayor</code> — élections municipales dans chaque ville\n<code>/elections open prime_minister</code> — un premier ministre par univers\n<code>/elections open president</code> — président national\n<code>/elections open legislative</code> — Parlement\n<code>/elections candidate ID programme...</code>\n<code>/elections vote ID_ELECTION ID_CANDIDAT</code>\n<code>/elections results ID</code>",{parse_mode:"HTML"});
}
export async function governmentCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start pour créer ton citoyen.");return;}
 const [op,...rest]=args(ctx);
 if(op==="decree"||op==="law"||op==="district"||op==="program"){
  const content=rest.join(" ").trim().slice(0,800);
  if(content.length<8){await ctx.reply("Ajoute un texte d'au moins 8 caractères.");return;}
  const required=op==="decree"?"president":op==="law"?"legislative":op==="program"?"prime_minister":"mayor";
  const r=await pool.query<{id:string;office_type:string;district_id:string|null;world_class:string|null}>(`SELECT id::text,office_type,district_id::text,world_class FROM city_government_offices WHERE player_id=$1 AND active AND term_ends_at>NOW() AND office_type=$2 ORDER BY term_started_at DESC LIMIT 1`,[p.id,required]);
  const office=r.rows[0];if(!office||(required==="prime_minister"&&office.world_class!==p.world_class)){await ctx.reply("Tu ne disposes pas de la fonction nécessaire pour cette action dans cet univers.");return;}
  if(required==="mayor"&&office.district_id!==p.district_id){await ctx.reply("Tu dois être présent dans ton district pour déposer un plan local.");return;}
  const action=required==="president"?"presidential_decree":required==="legislative"?"legislative_bill":required==="prime_minister"?"government_program":"district_plan";
  await pool.query("INSERT INTO city_government_actions(office_id,player_id,action_type,content) VALUES($1,$2,$3,$4)",[office.id,p.id,action,content]);
  await ctx.reply(required==="president"?"Décret transmis au registre exécutif.":required==="legislative"?"Proposition de loi déposée au Parlement.":required==="prime_minister"?"Programme gouvernemental transmis pour ton univers.":"Plan municipal transmis au registre de ta ville.");
  return;
 }
 const r=await pool.query<{office_type:string;district:string|null;world_class:string|null;term_ends_at:Date}>(`SELECT o.office_type,d.name district,o.world_class,o.term_ends_at FROM city_government_offices o LEFT JOIN districts d ON d.id=o.district_id WHERE o.player_id=$1 AND o.active AND o.term_ends_at>NOW() ORDER BY o.office_type`,[p.id]);
 const offices=r.rows.map(x=>`<b>${officeLabel(x.office_type)}</b>${x.district?" · "+esc(x.district):x.world_class?" · "+esc(x.world_class):""} — mandat jusqu'au ${x.term_ends_at.toLocaleDateString("fr-FR")}\n${officeRules(x.office_type)}`);
 await ctx.reply("<b>🏛️ INSTITUTIONS & MANDATS</b>\n\n"+(offices.join("\n\n")||"Tu n'occupes aucun mandat.")+"\n\n<code>/government decree TEXTE</code> — président\n<code>/government law TEXTE</code> — député\n<code>/government district TEXTE</code> — chef de district\n\n<code>/government program TEXTE</code> — premier ministre\n<code>/government district TEXTE</code> — maire\n\nLes mandats durent 90 jours. Les pouvoirs sont limités au territoire de chaque fonction.",{parse_mode:"HTML"});
}

// Called once for each incoming Telegram update. The hourly guard keeps the world tick idempotent.
export async function runPoliticsTick(){
 await tickDemography();
 await tickCityMetrics();
 await advanceElections();
}
