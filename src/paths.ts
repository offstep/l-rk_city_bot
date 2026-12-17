import type { Context } from "telegraf";
import { pool } from "./db.js";
export async function pathCommand(ctx:Context){
 if(!ctx.from)return;
 const r=await pool.query<{world_class:string|null;home_world:string|null}>(
  "SELECT p.world_class,d.name home_world FROM players p LEFT JOIN districts d ON d.id=p.home_world_id WHERE p.telegram_id=$1",[ctx.from.id]);
 const p=r.rows[0];if(!p){await ctx.reply("Fais /start d'abord.");return;}
 const labels:Record<string,string>={underworld:"Monde criminel",high_society:"Haute société",corporate:"Monde corporate",citizen:"Citoyens lambda"};
 await ctx.reply("<b>🌍 TON UNIVERS</b>\n"+(p.world_class?labels[p.world_class]:"Aucun univers choisi")+"\nVille de départ : "+(p.home_world??"À choisir")+"\n\nTon univers est permanent et ne peut pas être changé volontairement. Les villes accessibles sont les districts de cet univers.\n\n/profession — choisir un métier",{parse_mode:"HTML"});
}
