import type { Context } from "telegraf";
import { pool } from "./db.js";

type Fighter={id:string;telegram_id:string;username:string|null;display_name:string;level:number;strength:number;endurance:number;discipline:number;street_smarts:number;perception:number;dexterity:number;energy:number};
const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const score=(p:Fighter)=>Math.round(p.strength*2.2+p.endurance*1.8+p.dexterity*1.6+p.perception*1.3+p.discipline*1.2+p.street_smarts+p.level*2+p.energy*0.15);
async function getFighter(telegramId:number|string){const r=await pool.query<Fighter>("SELECT id,telegram_id::text,username,display_name,level,strength,endurance,discipline,street_smarts,perception,dexterity,energy FROM players WHERE telegram_id=$1",[telegramId]);return r.rows[0]??null;}

export async function duelCommand(ctx:Context){
 if(!ctx.from)return;
 const parts=((ctx.message as {text?:string}|undefined)?.text??"").trim().split(/\s+/);
 const sub=(parts[1]??"").toLowerCase();
 const me=await getFighter(ctx.from.id);if(!me){await ctx.reply("Utilise /start.");return;}
 if(sub==="accept"||sub==="decline"){
  const id=Number(parts[2]);if(!Number.isSafeInteger(id)||id<1){await ctx.reply("Usage : /duel accept ID ou /duel decline ID");return;}
  const c=await pool.connect();
  try{
   await c.query("BEGIN");
   const found=await c.query<{id:string;challenger_player_id:string;opponent_player_id:string;status:string;expires_at:Date}>(
    "SELECT id,challenger_player_id,opponent_player_id,status,expires_at FROM player_duels WHERE id=$1 AND opponent_player_id=$2 FOR UPDATE",[id,me.id]);
   const duel=found.rows[0];if(!duel||duel.status!=="pending"||new Date(duel.expires_at).getTime()<Date.now()){await c.query("ROLLBACK");await ctx.reply("Défi introuvable, expiré ou déjà traité.");return;}
   if(sub==="decline"){await c.query("UPDATE player_duels SET status='declined',completed_at=NOW() WHERE id=$1",[id]);await c.query("COMMIT");await ctx.reply("Défi refusé.");return;}
   const players=await c.query<Fighter>("SELECT id,telegram_id::text,username,display_name,level,strength,endurance,discipline,street_smarts,perception,dexterity,energy FROM players WHERE id=ANY($1::bigint[]) ORDER BY id FOR UPDATE",[[duel.challenger_player_id,duel.opponent_player_id]]);
   const challenger=players.rows.find(x=>x.id===duel.challenger_player_id),opponent=players.rows.find(x=>x.id===duel.opponent_player_id);
   if(!challenger||!opponent){await c.query("ROLLBACK");await ctx.reply("Un combattant est introuvable.");return;}
   const a=score(challenger),b=score(opponent),winner=a===b?null:a>b?challenger:opponent;
   const result=a===b?"Égalité parfaite":winner?.id===challenger.id?challenger.display_name+" remporte le duel":opponent.display_name+" remporte le duel";
   await c.query("UPDATE player_duels SET status='completed',challenger_score=$1,opponent_score=$2,winner_player_id=$3,result=$4,completed_at=NOW() WHERE id=$5",[a,b,winner?.id??null,result,id]);
   await c.query("UPDATE players SET energy=GREATEST(0,energy-15),experience=experience+10 WHERE id IN ($1,$2)",[challenger.id,opponent.id]);
   if(winner){
    await c.query("UPDATE players SET experience=experience+30,reputation=LEAST(100,reputation+2) WHERE id=$1",[winner.id]);
    const loser=winner.id===challenger.id?opponent:challenger;
    const loss=Math.max(1,Math.min(3,Math.floor(Math.abs(a-b)/30)+1));
    await c.query("UPDATE players SET endurance=GREATEST(0,endurance-$1),strength=GREATEST(0,strength-CASE WHEN $1>=3 THEN 1 ELSE 0 END) WHERE id=$2",[loss,loser.id]);
    await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'duel_won',$2),($3,'duel_lost',$4)",[winner.id,JSON.stringify({duel_id:id,score:winner.id===challenger.id?a:b}),loser.id,JSON.stringify({duel_id:id,score:loser.id===challenger.id?a:b,attribute_loss:loss})]);
   }else{
    await c.query("INSERT INTO player_actions(player_id,action_type,payload) VALUES($1,'duel_draw',$2),($3,'duel_draw',$4)",[challenger.id,JSON.stringify({duel_id:id,score:a}),opponent.id,JSON.stringify({duel_id:id,score:b})]);
   }
   await c.query("COMMIT");
   await ctx.reply("<b>🥊 DUEL TERMINÉ</b>\n\n"+esc(challenger.display_name)+" : <b>"+a+"</b> points\n"+esc(opponent.display_name)+" : <b>"+b+"</b> points\n\n<b>"+esc(result)+"</b>\n\n<i>Calcul déterministe : force, endurance, dextérité, perception, discipline, instinct de rue, niveau et énergie. Aucun jet de chance.</i>",{parse_mode:"HTML"});
   try{await ctx.telegram.sendMessage(Number(challenger.telegram_id),"🥊 Duel #"+id+" terminé. "+result+". Scores : "+a+" — "+b+".");}catch{/* player may have blocked the bot */}
  }catch(e){await c.query("ROLLBACK");console.error("[duel] resolution failed",e);await ctx.reply("Le duel n'a pas pu être finalisé.");}finally{c.release();}
  return;
 }
 if(sub==="list"){
  const r=await pool.query<{id:string;display_name:string;created_at:Date}>("SELECT d.id,p.display_name,d.created_at FROM player_duels d JOIN players p ON p.id=d.challenger_player_id WHERE d.opponent_player_id=$1 AND d.status='pending' AND d.expires_at>NOW() ORDER BY d.created_at DESC LIMIT 10",[me.id]);
  await ctx.reply("<b>🥊 DÉFIS REÇUS</b>\n\n"+(r.rows.map(x=>"#"+x.id+" · "+esc(x.display_name)+"\n/duel accept "+x.id+" · /duel decline "+x.id).join("\n\n")||"Aucun défi en attente."),{parse_mode:"HTML"});return;
 }
 const username=(parts[1]??"").replace(/^@/,"").toLowerCase();
 if(!username){await ctx.reply("Usage : /duel @pseudo\n/duel list\n/duel accept ID\n/duel decline ID");return;}
 const target=await pool.query<Fighter>("SELECT id,telegram_id::text,username,display_name,level,strength,endurance,discipline,street_smarts,perception,dexterity,energy FROM players WHERE LOWER(username)=LOWER($1)",[username]);
 const rival=target.rows[0];if(!rival){await ctx.reply("Joueur introuvable. Il doit avoir utilisé /start et un pseudo Telegram.");return;}
 if(rival.id===me.id){await ctx.reply("Tu ne peux pas te défier toi-même.");return;}
 const pending=await pool.query<{id:string}>("INSERT INTO player_duels(challenger_player_id,opponent_player_id) VALUES($1,$2) RETURNING id",[me.id,rival.id]);
 const id=pending.rows[0]?.id;if(!id){await ctx.reply("Impossible d'envoyer le défi.");return;}
 try{
  await ctx.telegram.sendMessage(Number(rival.telegram_id),"🥊 "+me.display_name+" te défie dans LÜRK CITY.\n\nAccepter : /duel accept "+id+"\nRefuser : /duel decline "+id);
  await ctx.reply("Défi #"+id+" envoyé à "+esc(rival.display_name)+". Le duel commencera uniquement s'il accepte.",{parse_mode:"HTML"});
 }catch(e){await pool.query("UPDATE player_duels SET status='expired' WHERE id=$1",[id]);await ctx.reply("Je n'ai pas pu envoyer l'invitation. Le joueur doit d'abord ouvrir le bot avec /start.");}
}
