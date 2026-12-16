import type { Context } from "telegraf";
import { pool } from "./db.js";

const titles = [
 ["newcomer","🌱","Nouveau venu","Bienvenue dans LURK."],
 ["first_blood","🩸","Premier sang","Ton premier crime commis."],
 ["repeat_offender","⛓️","Récidiviste","10 crimes au casier."],
 ["black_streak","💀","Série noire","30 crimes au casier."],
 ["escapee","🏃","Évadé","Évasion réussie de prison."],
 ["untouchable","🛡️","Intouchable","Niveau 10+ sans jamais aller en prison."],
 ["godfather","🔫","Parrain","Fondateur ou membre d'un gang."],
 ["ceo","🏢","PDG","Propriétaire d'une entreprise."],
 ["empire","🌐","Empire","Gang + Entreprise simultanément."],
 ["millionaire","💰","Millionnaire","Fortune totale ≥ 1 000 000 ₡."],
 ["billionaire","💎","Milliardaire","Fortune totale ≥ 1 000 000 000 ₡."],
 ["high_roller","🎰","High Roller","Cumulé 50 000 ₡ de gains casino."],
 ["whale","🐋","Baleine","Cumulé 1 000 000 ₡ de gains casino."],
 ["benefactor","😇","Bienfaiteur","Karma ≥ +50."],
 ["demon","😈","Démon","Karma ≤ -50."],
 ["ghost","👻","Fantôme","Discrétion ≥ 50."],
 ["genius","🧠","Génie","Intelligence ≥ 50."],
 ["brute","💪","Brute","Force ≥ 50."],
 ["sharpshooter","🎯","Tireur d'élite","Précision ≥ 50."],
 ["lucky","🍀","Chanceux","Chance ≥ 50."],
 ["veteran","🔱","Vétéran","Niveau 20 atteint."],
 ["legend","🌟","Légende LURK","Niveau 50 atteint."],
 ["influencer","📡","Influenceur","50+ followers sur LURK Net."],
 ["columnist","📝","Chroniqueur","50 posts publiés."],
 ["desperado","🚨","Desperado","Niveau Wanted 5 atteint."],
 ["white_collar","💼","Col Blanc","Alignement Corporate niveau 5."],
 ["shadow","🌑","Ombre","Alignement Underworld niveau 5."],
 ["property_owner","🏠","Propriétaire","Posséder au moins une propriété."],
 ["collector","🎖️","Collectionneur","10 badges obtenus."]
] as const;

export async function refreshTitles(playerId:string) {
 const q=await pool.query(`SELECT p.*, (SELECT COUNT(*)::int FROM city_businesses b WHERE b.owner_player_id=p.id) AS owned_businesses,
 (SELECT COUNT(*)::int FROM player_gang_memberships g WHERE g.player_id=p.id) + (SELECT COUNT(*)::int FROM player_npc_gangs ng WHERE ng.player_id=p.id) + (SELECT COUNT(*)::int FROM organization_members om JOIN player_organizations o ON o.id=om.organization_id WHERE om.player_id=p.id AND o.organization_type IN ('gang','mafia','cartel')) AS gang_memberships,
 (SELECT COUNT(*)::int FROM player_properties h WHERE h.player_id=p.id) AS properties,
 (SELECT COUNT(*)::int FROM player_badges b WHERE b.player_id=p.id) AS badges,
 (SELECT COUNT(*)::int FROM player_posts n WHERE n.player_id=p.id) AS posts
 FROM players p WHERE p.id=$1`,[playerId]);
 const p=q.rows[0]; if(!p) return {unlocked:[] as string[],all:titles};
 const cash=BigInt(p.cash??0)+BigInt(p.bank_balance??0);
 const checks:Record<string,boolean>={
  newcomer:true,first_blood:Number(p.crimes_committed)>=1,repeat_offender:Number(p.crimes_committed)>=10,
  black_streak:Number(p.crimes_committed)>=30,escapee:Boolean(p.prison_escape),
  untouchable:Number(p.level)>=10&&!Boolean(p.ever_jailed),
  godfather:Number(p.gang_memberships)>0,ceo:Number(p.owned_businesses)>0,
  empire:Number(p.gang_memberships)>0&&Number(p.owned_businesses)>0,
  millionaire:cash>=1000000n,billionaire:cash>=1000000000n,
  high_roller:BigInt(p.casino_winnings??0)>=50000n,whale:BigInt(p.casino_winnings??0)>=1000000n,
  benefactor:Number(p.karma)>=50,demon:Number(p.karma)<=-50,ghost:Number(p.stealth)>=50,
  genius:Number(p.intelligence)>=50,brute:Number(p.strength)>=50,sharpshooter:Number(p.accuracy)>=50,
  lucky:Number(p.luck)>=50,veteran:Number(p.level)>=20,legend:Number(p.level)>=50,
  influencer:Number(p.follower_count)>=50,columnist:Number(p.posts)>=50,
  desperado:Number(p.wanted_level)>=5,white_collar:p.alignment==="corporate"&&Number(p.alignment_level)>=5,
  shadow:p.alignment==="underworld"&&Number(p.alignment_level)>=5,
  property_owner:Number(p.properties)>0,collector:Number(p.badges)>=10
 };
 const unlocked=titles.filter(([code])=>checks[code]);
 for(const [code] of unlocked) await pool.query("INSERT INTO player_titles(player_id,title_code) VALUES($1,$2) ON CONFLICT DO NOTHING",[playerId,code]);
 const saved=await pool.query<{title_code:string}>( "SELECT title_code FROM player_titles WHERE player_id=$1",[playerId]);
 return {unlocked:saved.rows.map(x=>x.title_code),all:titles};
}

export async function titlesCommand(ctx:Context) {
 if(!ctx.from){return;}
 const p=await pool.query<{id:string;display_name:string}>( "SELECT id,display_name FROM players WHERE telegram_id=$1",[ctx.from.id]);
 if(!p.rows[0]){await ctx.reply("Utilise /start pour créer ton dossier.");return;}
 const data=await refreshTitles(p.rows[0].id);
 const earned=new Set(data.unlocked);
 const lines=data.all.map(([code,emoji,name,desc])=>`${earned.has(code)?"✅":"🔒"} ${emoji} <b>${name}</b>\n   ${desc}`);
 const percent=Math.floor(earned.size/data.all.length*100);
 await ctx.reply(`<b>📜 TOUS LES TITRES LURK</b>\n<code>────────────────────</code>\n\n${lines.join("\n\n")}\n\n<code>────────────────────</code>\nDébloqués : ${earned.size}/${data.all.length}\n${"█".repeat(Math.floor(percent/8))}${"░".repeat(13-Math.floor(percent/8))} ${percent}%`,{parse_mode:"HTML"});
}
