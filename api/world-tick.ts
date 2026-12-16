import { timingSafeEqual } from "node:crypto";
import { runNpcWorldTick } from "../src/world_tick.js";

type VercelRequest={method?:string;headers?:Record<string,string|string[]|undefined>};
type VercelResponse={statusCode:number;setHeader(name:string,value:string):void;end(body?:string):void};

function respond(res:VercelResponse,status:number,body:string){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.end(body);}
function valid(received:string|undefined,expected:string){
 if(!received)return false;const a=Buffer.from(received),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export default async function handler(req:VercelRequest,res:VercelResponse):Promise<void>{
 if(req.method!=="GET"&&req.method!=="POST"){res.setHeader("Allow","GET, POST");respond(res,405,JSON.stringify({error:"Method not allowed"}));return;}
 const secret=process.env.CRON_SECRET;
 const authHeader=req.headers?.authorization;
 const authorization=Array.isArray(authHeader)?authHeader[0]:authHeader;
 if(!secret||secret.length<32||!valid(authorization?.replace(/^Bearer\s+/i,""),secret)){respond(res,401,JSON.stringify({error:"Unauthorized"}));return;}
 try{const result=await runNpcWorldTick();respond(res,200,JSON.stringify({ok:true,...result}));}
 catch(error){console.error("[world-tick] failed",error instanceof Error?error.message:"unknown error");respond(res,500,JSON.stringify({error:"World tick failed"}));}
}
