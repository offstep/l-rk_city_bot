import type { Context } from "telegraf";
import { formatInteger } from "./format.js";
import { pool } from "./db.js";

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(n:string|number|bigint)=>formatInteger(n)+" ₡";
async function getPlayer(ctx:Context){
 if(!ctx.from)return null;
 const r=await pool.query<{id:string;display_name:string;level:number;reputation:number}>(
  "SELECT id,display_name,level,reputation FROM players WHERE telegram_id=$1",[ctx.from.id]);
 return r.rows[0]??null;
}

export async function maybeCareerOffer(ctx:Context){
 if(!ctx.from)return;
 try{
  const p=await getPlayer(ctx);if(!p)return;
  const employed=await pool.query("SELECT 1 FROM business_employees WHERE player_id=$1 AND status='active' LIMIT 1",[p.id]);
  if(employed.rowCount)return;
  const progress=await pool.query<{shifts:string}>("SELECT COUNT(*)::text shifts FROM player_actions WHERE player_id=$1 AND action_type='work'",[p.id]);
  const shifts=Number(progress.rows[0]?.shifts??0);
  const openings=await pool.query<{id:string;business_id:string;business_name:string;role_title:string;salary:string;recruiter_id:string;recruiter_name:string;district_slug:string|null}>(
   `SELECT o.id,o.business_id,b.name business_name,o.role_title,o.salary::text,
    n.id recruiter_id,n.display_name recruiter_name,d.slug district_slug
    FROM business_openings o JOIN city_businesses b ON b.id=o.business_id
    LEFT JOIN districts d ON d.id=b.district_id
    JOIN LATERAL (
      SELECT id,display_name FROM npc_characters
      WHERE status='active' AND category IN ('business','corporate')
      ORDER BY CASE WHEN district_slug=d.slug THEN 0 ELSE 1 END,influence DESC
      LIMIT 1
    ) n ON TRUE
    WHERE o.status='open' AND o.filled_slots<o.slots
      AND $1>=o.min_level AND $2>=o.min_reputation AND $3>=o.min_shifts
      AND NOT EXISTS(SELECT 1 FROM business_job_offers x WHERE x.opening_id=o.id AND x.player_id=$4 AND x.status IN ('pending','accepted') AND x.expires_at>NOW())
    ORDER BY b.reputation DESC,b.business_level DESC,o.salary DESC LIMIT 5`,
   [p.level,p.reputation,shifts,p.id]);
  if(!openings.rows.length)return;
  const chosen=openings.rows[0];if(!chosen)return;
  const r=await pool.query<{id:string}>(
   "INSERT INTO business_job_offers(opening_id,player_id,recruiter_npc_id) VALUES($1,$2,$3) ON CONFLICT(opening_id,player_id) DO UPDATE SET status='pending',created_at=NOW(),expires_at=NOW()+INTERVAL '7 days' WHERE business_job_offers.status IN ('declined','expired') OR (business_job_offers.status='pending' AND business_job_offers.expires_at<=NOW()) RETURNING id",
   [chosen.id,p.id,chosen.recruiter_id]);
  if(!r.rows[0])return;
  await pool.query("INSERT INTO npc_discoveries(player_id,npc_id,discovery_reason) VALUES($1,$2,'career_recruitment') ON CONFLICT(player_id,npc_id) DO NOTHING",[p.id,chosen.recruiter_id]);
  await pool.query("INSERT INTO npc_interactions(npc_id,player_id,interaction_type,outcome,district_slug) VALUES($1,$2,'career_offer',$3,$4)",[chosen.recruiter_id,p.id,"A proposé une opportunité chez "+chosen.business_name,chosen.district_slug]);
  await ctx.reply("<b>📩 UNE OPPORTUNITÉ PROFESSIONNELLE</b>\n<code>────────────────────</code>\n\n"+esc(chosen.recruiter_name)+" a remarqué ton sérieux.\n\n<b>"+esc(chosen.business_name)+"</b> recherche : "+esc(chosen.role_title)+"\n💵 Salaire mensuel : <b>"+money(chosen.salary)+"</b>\n\nCette proposition vient d'une entreprise fondée par un joueur. Tu peux l'accepter ou la refuser.\n\n<code>/career</code> pour consulter ton parcours · <code>/jobaccept "+r.rows[0].id+"</code> pour accepter.",{parse_mode:"HTML"});
 }catch(e){console.error("[career] recruitment offer failed",e);}
}

export async function careerCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const action=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[1]?.toLowerCase();
 if(action==="quit"){
  const client=await pool.connect();
  try{
   await client.query("BEGIN");
   const q=await client.query<{business_id:string;business_name:string;salary:string}>("SELECT e.business_id,b.name business_name,e.salary::text FROM business_employees e JOIN city_businesses b ON b.id=e.business_id WHERE e.player_id=$1 AND e.status='active' ORDER BY e.hired_at DESC LIMIT 1 FOR UPDATE OF e,b",[p.id]);
   if(!q.rows[0]){await client.query("ROLLBACK");await ctx.reply("Tu n'occupes actuellement aucun poste.");return;}
   const job=q.rows[0];
   await client.query("UPDATE business_employees SET status='resigned' WHERE player_id=$1 AND business_id=$2 AND status='active'",[p.id,job.business_id]);
   await client.query("UPDATE city_businesses SET employee_count=GREATEST(0,employee_count-1),monthly_expenses=GREATEST(0,monthly_expenses-$1) WHERE id=$2",[job.salary,job.business_id]);
   await client.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'career_resigned',$2)",[p.id,JSON.stringify({business_id:job.business_id})]);
   await client.query("COMMIT");
   await ctx.reply("Tu as quitté ton poste chez "+esc(job.business_name)+". Tu peux désormais chercher une nouvelle opportunité.");
  }catch(e){await client.query("ROLLBACK");console.error("[career] resignation",e);await ctx.reply("Impossible de finaliser ta démission.");}finally{client.release();}
  return;
 }
 const [employee,offers,work]=await Promise.all([
  pool.query<{business_name:string;job_title:string;career_rank:string;salary:string;completed_shifts:number;owner_name:string}>(
   `SELECT b.name business_name,e.job_title,e.career_rank,e.salary::text,e.completed_shifts,p.display_name owner_name
    FROM business_employees e JOIN city_businesses b ON b.id=e.business_id
    LEFT JOIN players p ON p.id=b.owner_player_id WHERE e.player_id=$1 AND e.status='active' ORDER BY e.hired_at DESC LIMIT 1`,[p.id]),
  pool.query<{id:string;business_name:string;role_title:string;salary:string;recruiter:string;expires_at:Date}>(
   `SELECT o.id,b.name business_name,x.role_title,x.salary::text,n.display_name recruiter,o.expires_at
    FROM business_job_offers o JOIN business_openings x ON x.id=o.opening_id
    JOIN city_businesses b ON b.id=x.business_id JOIN npc_characters n ON n.id=o.recruiter_npc_id
    WHERE o.player_id=$1 AND o.status='pending' AND o.expires_at>NOW() ORDER BY o.created_at DESC`,[p.id]),
  pool.query<{count:string}>("SELECT COUNT(*)::text count FROM player_actions WHERE player_id=$1 AND action_type='work'",[p.id])
 ]);
 const e=employee.rows[0];
 const rank=e?({trainee:"Stagiaire",junior:"Junior",employee:"Employé",supervisor:"Superviseur",manager:"Manager",director:"Directeur"} as Record<string,string>)[e.career_rank]??e.career_rank:"Sans emploi";
 const offerText=offers.rows.length?offers.rows.map(o=>"<b>#"+o.id+" · "+esc(o.business_name)+"</b>\n"+esc(o.role_title)+" · "+money(o.salary)+"/mois\nRecruteur : "+esc(o.recruiter)+"\n<code>/jobaccept "+o.id+"</code> pour accepter").join("\n\n"):"Aucune proposition pour le moment. Continue à travailler et à te faire remarquer.";
 const ladder=["Stagiaire · entrée dans une entreprise","Junior · 5 services accomplis","Employé · 12 services","Superviseur · 25 services","Manager · 50 services","Directeur · 100 services"];
 await ctx.reply("<b>💼 PARCOURS PROFESSIONNEL</b>\n<code>────────────────────</code>\n\n👤 "+esc(p.display_name)+" · Niveau "+p.level+" · Réputation "+p.reputation+"\n🛠️ Services effectués : "+(work.rows[0]?.count??"0")+"\n\n<b>Situation actuelle</b>\n"+(e?"🏢 "+esc(e.business_name)+"\nPoste : "+esc(e.job_title)+"\nGrade : <b>"+esc(rank)+"</b>\nSalaire : "+money(e.salary)+"/mois\nAncienneté : "+e.completed_shifts+" services":"Tu n'as pas encore rejoint d'entreprise.")+"\n\n<b>Échelle de carrière</b>\n"+ladder.map(x=>"• "+x).join("\n")+"\n\n<b>Opportunités reçues</b>\n"+offerText+"\n\n<i>Les promotions sont décidées par le propriétaire de l'entreprise et exigent de l'expérience. La direction n'est pas un rôle de départ.</i>",{parse_mode:"HTML"});
}

export async function acceptJobCommand(ctx:Context){
 const p=await getPlayer(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const raw=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/)[1];
 const id=Number(raw);if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Utilisation : /jobaccept ID");return;}
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  // Serialize job acceptance per player so concurrent offers cannot create multiple active jobs.
  await c.query("SELECT id FROM players WHERE id=$1 FOR UPDATE",[p.id]);
  const q=await c.query<{opening_id:string;business_id:string;business_name:string;role_title:string;salary:string;filled_slots:number;slots:number;status:string}>(
   `SELECT o.opening_id,x.business_id,b.name business_name,x.role_title,x.salary::text,x.filled_slots,x.slots,x.status
    FROM business_job_offers o JOIN business_openings x ON x.id=o.opening_id JOIN city_businesses b ON b.id=x.business_id
    WHERE o.id=$1 AND o.player_id=$2 AND o.status='pending' AND o.expires_at>NOW() FOR UPDATE OF o,x`,[id,p.id]);
  const offer=q.rows[0];
  if(!offer){await c.query("ROLLBACK");await ctx.reply("Cette proposition n'est plus disponible.");return;}
  const existing=await c.query("SELECT 1 FROM business_employees WHERE player_id=$1 AND status='active'",[p.id]);
  if(existing.rowCount){await c.query("ROLLBACK");await ctx.reply("Tu travailles déjà pour une entreprise. Quitte ton poste avant d'en accepter un autre.");return;}
  if(offer.status!=="open"||offer.filled_slots>=offer.slots){await c.query("UPDATE business_job_offers SET status='expired' WHERE id=$1",[id]);await c.query("COMMIT");await ctx.reply("Ce poste vient d'être pourvu.");return;}
  await c.query("INSERT INTO business_employees(business_id,player_id,employee_name,job_title,salary,career_rank,completed_shifts) VALUES($1,$2,$3,$4,$5,'trainee',0)",[offer.business_id,p.id,p.display_name,offer.role_title,offer.salary]);
  await c.query("UPDATE business_openings SET filled_slots=filled_slots+1,status=CASE WHEN filled_slots+1>=slots THEN 'filled' ELSE status END WHERE id=$1",[offer.opening_id]);
  await c.query("UPDATE city_businesses SET employee_count=employee_count+1,monthly_expenses=monthly_expenses+$1 WHERE id=$2",[offer.salary,offer.business_id]);
  await c.query("UPDATE business_job_offers SET status='accepted' WHERE id=$1",[id]);
  await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'career_hired',$2)",[p.id,JSON.stringify({business_id:offer.business_id,opening_id:offer.opening_id,offer_id:id})]);
  await c.query("COMMIT");
  // Expire sibling offers after releasing the opening lock to avoid lock-order deadlocks.
  try{await pool.query("UPDATE business_job_offers SET status='expired' WHERE opening_id=$1 AND status='pending'",[offer.opening_id]);}
  catch(cleanupError){console.warn("[career] stale sibling offers cleanup failed",cleanupError instanceof Error?cleanupError.message:"unknown error");}
  await ctx.reply("<b>🤝 CONTRAT DE TRAVAIL ACCEPTÉ</b>\n\nTu rejoins <b>"+esc(offer.business_name)+"</b> comme "+esc(offer.role_title)+".\nRang initial : <b>Stagiaire</b>\nSalaire mensuel prévu : <b>"+money(offer.salary)+"</b>\n\nTes responsabilités augmenteront avec tes services et les promotions accordées par ton employeur.",{parse_mode:"HTML"});
 }catch(e){await c.query("ROLLBACK");console.error("[career] accept job failed",e);await ctx.reply("Impossible de finaliser ce recrutement.");}finally{c.release();}
}
