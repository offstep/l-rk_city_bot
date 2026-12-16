import type { Context } from "telegraf";
import { formatInteger } from "./format.js";
import { pool } from "./db.js";
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(n:string|number|bigint)=>formatInteger(n)+" ₡";
async function player(ctx:Context){if(!ctx.from)return null;const r=await pool.query<{id:string;social_path:string}>("SELECT id,social_path FROM players WHERE telegram_id=$1",[ctx.from.id]);return r.rows[0]??null;}
export async function criminalContractCommand(ctx:Context){
 const p=await player(ctx);if(!p){await ctx.reply("Utilise /start.");return;}
 const text=((ctx.message as {text?:string}|undefined)?.text??"").trim();
 const [op,...rest]=text.split(/\s+/);
 if(op==="/contracthit"&&rest[0]==="create"){
  if(!["corporate","high_society"].includes(p.social_path)){await ctx.reply("Seuls les profils Corporate et Haute Société peuvent déposer une demande de contrat.");return;}
  const raw=rest.slice(1).join(" ").split("|").map(x=>x.trim()),type=raw[0],target=raw[1],brief=raw[2],budget=/^\d+$/.test(raw[3]??"")?BigInt(raw[3]??"0"):0n;
  if(!["surveillance","sabotage","theft","extraction","intimidation","elimination"].includes(type??"")||!target||!brief||budget<=0n){await ctx.reply("Format : /contracthit create surveillance | Cible fictive | Brief narratif | Budget");return;}
  const r=await pool.query("INSERT INTO criminal_contracts(client_player_id,target_description,contract_type,brief,budget) VALUES($1,$2,$3,$4,$5) RETURNING id",[p.id,target,type,brief,budget.toString()]);
  await ctx.reply("📨 <b>DEMANDE PUBLIÉE</b>\nContrat #"+r.rows[0]?.id+" · "+type+"\nCible : "+esc(target)+"\nBudget annoncé : "+money(budget)+"\n\nLes organisations admissibles peuvent négocier. Aucune mission ne démarre sans accord explicite.",{parse_mode:"HTML"});return;
 }
 if(op==="/contracthit"&&rest[0]==="offer"){
  if(p.social_path!=="underworld"){await ctx.reply("Cette action est réservée aux membres de l'Underworld.");return;}
  const id=Number(rest[1]),price=/^\d+$/.test(rest[2]??"")?BigInt(rest[2]??"0"):0n,proposal=rest.slice(3).join(" ");
  if(!Number.isSafeInteger(id)||id<1||price<=0n||!proposal){await ctx.reply("Format : /contracthit offer ID prix proposition");return;}
  const org=await pool.query<{id:string;name:string}>("SELECT o.id,o.name FROM player_organizations o JOIN organization_members m ON m.organization_id=o.id WHERE m.player_id=$1 AND o.organization_type IN ('gang','cartel','mafia') ORDER BY CASE o.organization_type WHEN 'cartel' THEN 1 WHEN 'mafia' THEN 2 ELSE 3 END LIMIT 1",[p.id]);
  if(!org.rows[0]){await ctx.reply("Tu dois appartenir à un gang, une mafia ou un cartel pour répondre.");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const contract=await c.query<{status:string;budget:string}>("SELECT status,budget::text FROM criminal_contracts WHERE id=$1 FOR UPDATE",[id]);
   if(!contract.rows[0]||!["open","negotiating"].includes(contract.rows[0].status)){await c.query("ROLLBACK");await ctx.reply("Contrat indisponible.");return;}
   const r=await c.query("INSERT INTO criminal_contract_offers(contract_id,organization_id,offered_price,proposal) VALUES($1,$2,$3,$4) RETURNING id",[id,org.rows[0].id,price.toString(),proposal]);
   await c.query("UPDATE criminal_contracts SET status='negotiating' WHERE id=$1",[id]);await c.query("COMMIT");
   await ctx.reply("💬 Offre #"+r.rows[0]?.id+" envoyée au client par "+esc(org.rows[0].name)+". Tarif proposé : "+money(price)+". Le client peut accepter ou poursuivre la négociation.");
  }catch(e){await c.query("ROLLBACK");console.error("[contract] offer",e);await ctx.reply("Impossible d'envoyer l'offre.");}finally{c.release();}return;
 }
 if(op==="/contracthit"&&rest[0]==="accept"){
  if(!["corporate","high_society"].includes(p.social_path)){await ctx.reply("Seul le client peut accepter une offre.");return;}
  const offerId=Number(rest[1]);if(!Number.isSafeInteger(offerId)||offerId<1){await ctx.reply("Format : /contracthit accept ID_OFFRE");return;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const q=await c.query<{offer_id:string;contract_id:string;offered_price:string;organization_id:string;client_player_id:string;target_description:string;brief:string;contract_type:string}>("SELECT o.id offer_id,o.contract_id,o.offered_price::text,o.organization_id,c.client_player_id,c.target_description,c.brief,c.contract_type FROM criminal_contract_offers o JOIN criminal_contracts c ON c.id=o.contract_id WHERE o.id=$1 AND c.client_player_id=$2 AND c.status IN ('open','negotiating') FOR UPDATE OF o,c",[offerId,p.id]);
   const x=q.rows[0];if(!x){await c.query("ROLLBACK");await ctx.reply("Offre introuvable ou tu n'es pas le client.");return;}
   await c.query("UPDATE criminal_contract_offers SET status=CASE WHEN id=$1 THEN 'accepted' ELSE 'rejected' END WHERE contract_id=$2",[offerId,x.contract_id]);
   await c.query("UPDATE criminal_contracts SET status='accepted',accepted_provider_org_id=$1 WHERE id=$2",[x.organization_id,x.contract_id]);
   const mission=await c.query<{id:string}>("INSERT INTO criminal_missions(contract_id,organization_id) VALUES($1,$2) RETURNING id",[x.contract_id,x.organization_id]);
   const stages=[["Briefing","Le commanditaire transmet le dossier fictionnel et les enjeux.","Demander des précisions","Accepter le dossier",1],["Préparation","L'équipe prépare une approche narrative et répartit les rôles.","Approche discrète","Approche audacieuse",2],["Infiltration","Un imprévu menace la couverture de l'équipe.","Préserver la couverture","Changer de plan",3],["Opération","Le scénario atteint son point de tension. Une décision collective est requise.","Option prudente","Option risquée",4],["Extraction","L'équipe doit gérer les conséquences et protéger ses intérêts.","Sortie négociée","Repli improvisé",3],["Débrief","Le commanditaire évalue le résultat et règle les termes convenus.","Clore le dossier","Ouvrir une suite",1]];
   for(let i=0;i<stages.length;i++){const s=stages[i]!;await c.query("INSERT INTO criminal_mission_steps(mission_id,stage,title,narrative,choice_a,choice_b,risk) VALUES($1,$2,$3,$4,$5,$6,$7)",[mission.rows[0]?.id,i+1,s[0],s[1],s[2],s[3],s[4]]);}
   await c.query("COMMIT");
   await ctx.reply("🤝 <b>ACCORD CONCLU</b>\nMission #"+mission.rows[0]?.id+" créée.\nMontant négocié : "+money(x.offered_price)+"\n\nLa mission commence par le briefing. Les étapes et choix seront joués séparément ; rien n'est exécuté automatiquement.",{parse_mode:"HTML"});
  }catch(e){await c.query("ROLLBACK");console.error("[contract] accept",e);await ctx.reply("Impossible de valider l'accord.");}finally{c.release();}return;
 }
 if(op==="/contracthit"&&rest[0]==="list"){
  const r=await pool.query<{id:string;contract_type:string;target_description:string;brief:string;budget:string;status:string}>("SELECT id,contract_type,target_description,brief,budget::text,status FROM criminal_contracts WHERE status IN ('open','negotiating') ORDER BY created_at DESC LIMIT 12");
  await ctx.reply("<b>BLACKLIST — CONTRATS OUVERTS</b>\n"+(r.rows.map(x=>"#"+x.id+" · "+x.contract_type+" · "+x.status+"\nCible : "+esc(x.target_description)+"\n"+esc(x.brief)+"\nBudget : "+money(x.budget)).join("\n\n")||"Aucun contrat ouvert."),{parse_mode:"HTML"});return;
 }
 await ctx.reply("<b>CONTRATS PRIVÉS</b>\n/contracthit create type | Cible fictive | Brief | Budget\n/contracthit list\n/contracthit offer ID prix proposition (Underworld)\n/contracthit accept ID_OFFRE (client)",{parse_mode:"HTML"});
}
