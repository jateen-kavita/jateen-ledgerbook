import {neonDatabase} from '../../server/db';
import {handler} from '../../server/handler';

let dispatch: ReturnType<typeof handler>|undefined;
export default async function ledger(request:Request, context:{ip?:string}) {
  const databaseUrl=process.env.DATABASE_URL;
  if(!databaseUrl)return Response.json({error:'Ledgerbook is temporarily unavailable.'},{status:503,headers:{'Cache-Control':'no-store'}});
  dispatch??=handler(neonDatabase(databaseUrl),{ai:{key:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL,fallbackModel:process.env.GEMINI_FALLBACK_MODEL}});
  const headers=new Headers(request.headers);
  headers.set('x-local-ip',context.ip??'unknown');
  return dispatch(new Request(request,{headers}));
}
export const config={path:'/v1/*'};
