import {randomUUID,randomBytes} from 'node:crypto';
import {accountBalance,colors,filterEntries,summarize,validDate,today,type EntryInput,type Filters} from '../shared/ledger';
import type {Database,Query} from './db';
import {digest,session,throttle,verifyPassword,hashPassword,createPrivateUser} from './security';
import {check,csv,entryInput,id,loadLedger,receipt,RequestError,text,writeAccount,writeEntry} from './records';

const headers={'Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
const bodyFor=async(req:Request)=>{
  const raw=await req.text();
  check(raw.length<=16000,'Request too large.',413);
  try {
    const body=JSON.parse(raw);
    check(body && typeof body==='object' && !Array.isArray(body),'Invalid request body.');
    return body as Record<string,unknown>;
  } catch {throw new RequestError(400,'Invalid request body.');}
};
const password=(value:unknown)=>{check(typeof value==='string' && value.length>=12 && value.length<=128,'Use a password between 12 and 128 characters.');return value;};
const usernameFor=(value:unknown)=>text(value,254,1).toLowerCase();
const requestIp=(req:Request)=>req.headers.get('x-local-ip')||'unknown';
function queryFilters(url:URL):Filters {
  const values:Filters = {};
  for(const field of ['start','end','accountId','categoryId','methodId','kind','search'] as const) {
    const value=url.searchParams.get(field);
    if(value) values[field]=text(value,120);
  }
  check((!values.start||validDate(values.start))&&(!values.end||validDate(values.end))&&
    (!values.start||!values.end||values.start<=values.end),'Choose a valid date range.');
  return values;
}
export function handler(db:Database,{demo=false}:{demo?:boolean}={}) {
  return async(req:Request):Promise<Response>=>{
    const url=new URL(req.url);
    const path=url.searchParams.get('p') ?? url.pathname.replace(/^\/v1\/?/,'');
    const [resource,action]=path.split('/');
    const method=req.method;
    try {
      if(resource==='health' && method==='GET') {await db.query('SELECT 1');return json({status:'ok',demo});}
      const body=method==='GET'?{}:await bodyFor(req);
      if(resource==='auth' && method==='POST') {
        if(action==='demo' && demo) {
          check(!await throttle(db,'demo-ip:'+requestIp(req),35),'Too many preview sessions. Try again in 15 minutes.',429);
          return json(await db.transaction(async tx=>{
            const user=await createPrivateUser(tx,'preview-'+randomUUID(),randomBytes(32).toString('hex'));
            await seed(tx,user);
            return session(tx,user);
          }));
        }
        if(action==='sign-in' || action==='recover') {
          const username=usernameFor(body.username);
          const [ipLimited,userLimited]=await Promise.all([
            throttle(db,action+'-ip:'+requestIp(req),40),throttle(db,action+'-user:'+username,10)
          ]);
          check(!ipLimited&&!userLimited,'Too many attempts. Try again in 15 minutes.',429);
          const {rows:[user]}=await db.query('SELECT id,password_hash FROM users WHERE username=$1 AND active',[username]);
          if(action==='sign-in') {
            const supplied=typeof body.password==='string'&&body.password.length<=128?body.password:'';
            check(await verifyPassword(supplied,user?.password_hash)&&user,'Check your username and password.',401);
            return json(await session(db,user.id));
          }
          const next=password(body.password);
          const code=digest(text(body.code,80,1).toUpperCase());
          check(user,'The recovery details did not match.',401);
          await db.transaction(async tx=>{
            await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[user.id]);
            const claim=await tx.query('UPDATE recovery_codes SET used=now() WHERE owner=$1 AND hash=$2 AND used IS NULL RETURNING hash',[user.id,code]);
            check(claim.rows.length,'The recovery details did not match.',401);
            await tx.query('UPDATE users SET password_hash=$2 WHERE id=$1',[user.id,await hashPassword(next)]);
            await tx.query('DELETE FROM sessions WHERE owner=$1',[user.id]);
          });
          return json({ok:true});
        }
        if(action==='refresh') {
          const hash=digest(text(body.refresh,128,1));
          return json(await db.transaction(async tx=>{
            const {rows:[row]}=await tx.query(`SELECT s.id,s.owner FROM sessions s JOIN users u ON u.id=s.owner
              WHERE refresh_hash=$1 AND refresh_until>now() AND u.active FOR UPDATE OF s`,[hash]);
            check(row,'Your session has expired. Sign in again.',401);
            return session(tx,row.owner,row.id);
          }));
        }
      }
      const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
      check(token,'Sign in to continue.',401);
      const {rows:[auth]}=await db.query(`SELECT s.owner,s.id,u.username FROM sessions s JOIN users u ON u.id=s.owner
        WHERE s.access_hash=$1 AND s.access_until>now() AND u.active`,[digest(token)]);
      check(auth,'Your session has expired.',401);
      const owner=auth.owner as string;
      if(resource==='auth' && method==='POST') {
        if(action==='sign-out'){await db.query('DELETE FROM sessions WHERE owner=$1 AND id=$2',[owner,auth.id]);return json({ok:true});}
        const limited=await throttle(db,'verify-password:'+owner,10);
        check(!limited,'Too many attempts. Try again in 15 minutes.',429);
        return json(await db.transaction(async tx=>{
          const {rows:[user]}=await tx.query('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE',[owner]);
          check(await verifyPassword(typeof body.current==='string'&&body.current.length<=128?body.current:'',user?.password_hash),'Current password is incorrect.',403);
          if(action==='password') {
            await tx.query('UPDATE users SET password_hash=$2 WHERE id=$1',[owner,await hashPassword(password(body.password))]);
            await tx.query('DELETE FROM sessions WHERE owner=$1 AND id<>$2',[owner,auth.id]);
            return {ok:true};
          }
          check(action==='codes','Unknown action.',404);
          await tx.query('DELETE FROM recovery_codes WHERE owner=$1',[owner]);
          const codes=Array.from({length:8},()=>randomBytes(9).toString('hex').toUpperCase().match(/.{6}/g)!.join('-'));
          for(const code of codes) await tx.query('INSERT INTO recovery_codes(owner,hash) VALUES($1,$2)',[owner,digest(code)]);
          return {codes};
        }));
      }
      if(method==='GET') {
        if(resource==='entries' && action){id(action);return json(await receipt(db,owner,action));}
        const ledger=await loadLedger(db,owner);
        if(resource==='ledger') return json(ledger);
        const rows=filterEntries(ledger,queryFilters(url));
        if(resource==='reports') return json({...summarize(rows),accounts:ledger.accounts.map(account=>({...account,...accountBalance(account,ledger.entries)}))});
        if(resource==='entries') {
          const offset=Math.max(0,parseInt(url.searchParams.get('offset')??'0',10)||0);
          return json({rows:rows.slice(offset,offset+50),total:rows.length,summary:summarize(rows),next:offset+50<rows.length?offset+50:null});
        }
        if(resource==='export') return new Response(csv(ledger,rows),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ledgerbook.csv"'}});
      }
      return json(await db.transaction(async tx=>{
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[owner]);
        if(resource==='accounts') {
          if(method==='POST'&&!action) return writeAccount(tx,owner,body);
          if(method==='PATCH'&&action){id(action);return writeAccount(tx,owner,body,action);}
        }
        if(resource==='preferences' && method==='POST') {
          if(action==='default') {
            id(body.id);
            check((await tx.query('SELECT id FROM accounts WHERE owner=$1 AND id=$2 AND NOT archived',[owner,body.id])).rows.length,'Choose an active bank.');
            await tx.query('UPDATE users SET default_id=$2 WHERE id=$1',[owner,body.id]);
            return {ok:true};
          }
          check(action==='categories'||action==='methods','Unknown preference.',404);
          const table=action;
          if(body.id) {
            id(body.id);
            const name=text(body.name,36,1);
            check((await tx.query(`UPDATE ${table} SET name=$3,archived=$4 WHERE owner=$1 AND id=$2 RETURNING id`,
              [owner,body.id,name,body.archived===true])).rows.length,'This item no longer exists.',404);
          } else {
            const name=text(body.name,36,1);
            const kind=body.kind;
            const records=await tx.query(`SELECT id FROM ${table} WHERE owner=$1 AND lower(name)=lower($2) AND kind=$3`,[owner,name,kind]);
            check(!records.rows.length,'An item with that name already exists.',409);
            const values=[owner,randomUUID(),name,kind];
            if(table==='categories') {
              check(kind==='debit'||kind==='credit','Choose a category type.');
              await tx.query('INSERT INTO categories(owner,id,name,kind,color,ordering) VALUES($1,$2,$3,$4,$5,99)',[...values,colors[Math.floor(Math.random()*colors.length)]]);
            } else {
              check(kind==='bank'||kind==='card'||kind==='cash','Choose a payment type.');
              await tx.query('INSERT INTO methods(owner,id,name,kind,ordering) VALUES($1,$2,$3,$4,99)',values);
            }
          }
          return {ok:true};
        }
        if(resource==='entries') {
          if(method==='POST'&&!action) {
            id(body.requestId);
            const hash=digest(JSON.stringify(Object.keys(body).filter(key=>key!=='requestId').sort().map(key=>[key,body[key]])));
            const {rows:[saved]}=await tx.query('SELECT payload_hash,result FROM requests WHERE owner=$1 AND id=$2',[owner,body.requestId]);
            if(saved){check(saved.payload_hash===hash,'A different entry already used this request ID.',409);return saved.result;}
            const entry=await writeEntry(tx,owner,entryInput(body,await loadLedger(tx,owner)));
            await tx.query('INSERT INTO requests(owner,id,payload_hash,result) VALUES($1,$2,$3,$4)',[owner,body.requestId,hash,JSON.stringify(entry)]);
            return entry;
          }
          if(action && (method==='PATCH'||method==='DELETE')) {
            id(action);
            const previous=await receipt(tx,owner,action);
            check(previous.version===body.version,'This entry changed on another device. Reload it to continue.',409);
            if(method==='PATCH') return writeEntry(tx,owner,entryInput(body,await loadLedger(tx,owner),previous),previous);
            check(!(await tx.query('SELECT id FROM entries WHERE owner=$1 AND refund_id=$2 AND deleted IS NULL',[owner,action])).rows.length,'Remove linked refunds before deleting this purchase.',409);
            await tx.query('UPDATE entries SET deleted=now(),version=version+1 WHERE owner=$1 AND id=$2',[owner,action]);
            return {ok:true};
          }
        }
        throw new RequestError(404,'This action could not be found.');
      }));
    } catch(error) {
      if(error instanceof RequestError)return json({error:error.message},error.status);
      const code=(error as {code?:string}|null)?.code;
      if(code==='23505')return json({error:'This name already exists.'},409);
      return json({error:'Ledgerbook could not complete the request. Try again.'},500);
    }
  };
}
async function seed(tx:Query,owner:string) {
  const date=today();
  const opened=date.slice(0,7)+'-01';
  await writeAccount(tx,owner,{name:'HDFC Savings',suffix:'4321',opening:10843650,opened});
  await writeAccount(tx,owner,{name:'ICICI Coral',suffix:'8765',opening:3466350,opened});
  const ledger=await loadLedger(tx,owner);
  const accountId=ledger.defaultId;
  const method=(name:string)=>ledger.methods.find(item=>item.name===name)!.id;
  const category=(name:string)=>ledger.categories.find(item=>item.name===name)!.id;
  const examples=[
    {kind:'credit',amount:4500000,accountId,categoryId:category('Salary'),methodId:method('UPI'),merchant:'Monthly salary'},
    {kind:'debit',amount:84900,accountId,categoryId:category('Food'),methodId:method('UPI'),merchant:'Swiggy'},
    {kind:'debit',amount:64000,accountId:null,categoryId:category('Groceries'),methodId:method('OneCard'),merchant:'Zepto'},
    {kind:'debit',amount:160000,accountId,categoryId:category('Petrol'),methodId:method('UPI'),merchant:'HP Petrol Pump'},
  ];
  for(const example of examples) {
    await writeEntry(tx,owner,entryInput({...example,date,destinationId:null,refundId:null,note:''},ledger));
  }
}
