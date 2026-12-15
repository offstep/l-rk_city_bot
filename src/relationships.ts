import type { Context } from "telegraf";
import { pool } from "./db.js";

const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const labels:Record<string,string>={ally:"alliés",friend:"amis",family:"famille",mentor:"mentor",partner:"partenaires",rival:"rivaux",enemy:"ennemis",debtor:"débiteur / créancier",business:"associés",romance:"relation sentimentale",informant:"informateur",protector:"protecteur"};
const statusLabel:Record<string,string>={active:"stable",strained:"tendue",broken:"rompue",secret:"confidentielle"};

export async function npcRelationsCommand(ctx:Context){
 if(!ctx.from){await ctx.reply("Profil joueur introuvable.");return;}
 const p=await pool.query<{id:string}>("SELECT id FROM players WHERE telegram_id=$1",[ctx.from.id]);
 const player=p.rows[0];if(!player){await ctx.reply("Commence par /start.");return;}
 const r=await pool.query<{a:string;b:string;type:string;intensity:number;status:string;description:string}>(`
  SELECT a.display_name a,b.display_name b,r.relation_type type,r.intensity,r.status,r.description
  FROM npc_relationships r JOIN npc_characters a ON a.id=r.npc_a_id JOIN npc_characters b ON b.id=r.npc_b_id
  WHERE (a.is_core=TRUE OR EXISTS(SELECT 1 FROM npc_discoveries d WHERE d.npc_id=a.id AND d.player_id=$1))
    AND (b.is_core=TRUE OR EXISTS(SELECT 1 FROM npc_discoveries d WHERE d.npc_id=b.id AND d.player_id=$1))
  ORDER BY r.intensity DESC LIMIT 50`,[player.id]);
 const rows=r.rows.map(x=>`<b>${esc(x.a)} ↔ ${esc(x.b)}</b>\n${labels[x.type]??esc(x.type)} · ${statusLabel[x.status]??esc(x.status)} · ${x.intensity}/100\n${x.status==="secret"?"<i>Un lien confidentiel dont les détails restent inconnus.</i>":esc(x.description)}`);
 await ctx.reply("<b>🕸️ RÉSEAU RELATIONNEL DE LÜRK CITY</b>\n<code>────────────────────</code>\nLes personnages ne vivent pas isolés : ils s'aident, se trahissent, se doivent de l'argent et se disputent des territoires. Leurs liens évoluent au fil des rencontres.\n\n"+(rows.join("\n\n")||"Les relations seront révélées au fil de tes découvertes.")+"\n\n<code>/npc Raymond</code> · <code>/npc Dembe</code>",{parse_mode:"HTML"});
}

export async function updateNpcRelationships(npcId:string,delta:number){
 await pool.query(`UPDATE npc_relationships
  SET intensity=LEAST(100,GREATEST(0,intensity+$2)),
      status=CASE WHEN status='broken' THEN status WHEN intensity+$2<25 THEN 'strained' WHEN intensity+$2>75 AND status<>'secret' THEN 'active' ELSE status END,
      updated_at=NOW()
  WHERE npc_a_id=$1 OR npc_b_id=$1`,[npcId,delta]);
}
