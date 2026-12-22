import {randomUUID,randomBytes} from 'node:crypto';
import {accountBalance,cardActivity,colors,filterEntries,isCreditCardMethod,maxPaise,summarize,transactionRows,validDate,today,type EntryInput,type Filters} from '../shared/ledger';
import type {Database,Query} from './db';
import {askLedger,draftEntry,type AiConfig} from './ai';
import {digest,session,throttle,verifyPassword,hashPassword,createPrivateUser,extractApiKey,authenticateApiKey} from './security';
import {check,csv,entryInput,hasAccountOrdering,id,loadLedger,receipt,RequestError,text,writeAccount,writeEntry} from './records';
import {changeSiriKey,logSiriExpense,siriKey} from './siri';

const headers={'Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
const bodyFor=async(req:Request,limit=16000)=>{
  const raw=await req.text();
  check(raw.length<=limit,'Request too large.',413);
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
export function handler(db:Database,{demo=false,ai={}}:{demo?:boolean;ai?:AiConfig}={}) {
  return async(req:Request):Promise<Response>=>{
    const url=new URL(req.url);
    const path=url.searchParams.get('p') ?? url.pathname.replace(/^\/v1\/?/,'');
    const [resource,action]=path.split('/');
    const method=req.method;
    try {
      if(resource==='health' && method==='GET') {
        await db.query('SELECT 1');
        // Report the latest applied migration, like Daymark's health endpoint.
        // A database that has not run migrations yet reports no migration.
        let migration:string|null=null;
        try {
          const {rows}=await db.query<{name:string}>('SELECT name FROM migrations ORDER BY applied DESC, name DESC LIMIT 1');
          migration=rows[0]?.name??null;
        } catch { migration=null; }
        return json({status:'ok',demo,migration});
      }
      if(method==='POST'&&(path==='siri/expense'||path==='siri/expense-text')) {
        const plain=path==='siri/expense-text';
        const input=plain?{spoken:await req.text()}:await bodyFor(req);
        const message=await logSiriExpense(db,req.headers.get('authorization'),input,plain);
        return new Response(message,{headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
      }
      const body=method==='GET'?{}:await bodyFor(req,resource==='ai'?6_000_000:16000); // photos for AI need more room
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
      // An API key authenticates the ledger, reports, entries and export reads
      // and the entries, accounts and preferences writes below. It cannot use
      // the session-only routes (Siri key, password / recovery codes,
      // sign-out, AI draft/ask), which check `viaApiKey`.
      const apiKey=extractApiKey(req);
      let owner:string;
      let sessionId:string|null=null;
      let sessionUsername:string|null=null;
      let viaApiKey=false;
      if(apiKey) {
        const keyAuth=await authenticateApiKey(db,req);
        if(!keyAuth) {
          check(!await throttle(db,'api-key:'+requestIp(req),40),'Too many attempts. Try again in 15 minutes.',429);
          check(false,'This API key is invalid or revoked.',401);
        }
        owner=keyAuth.owner; viaApiKey=true;
      } else {
        const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
        check(token,'Sign in to continue.',401);
        const {rows:[auth]}=await db.query(`SELECT s.owner,s.id,u.username FROM sessions s JOIN users u ON u.id=s.owner
          WHERE s.access_hash=$1 AND s.access_until>now() AND u.active`,[digest(token)]);
        check(auth,'Your session has expired.',401);
        owner=auth.owner as string; sessionId=auth.id as string; sessionUsername=auth.username as string;
      }
      if(path==='siri/key') {
        check(!viaApiKey,'Sign in to continue.',401);
        if(sessionUsername && !sessionUsername.startsWith('preview-')) {
          if(method==='GET')return json(await siriKey(db,owner));
          if(method==='POST'){
            check(typeof body.enabled==='boolean','Choose whether to enable the Shortcut.');
            check(!await throttle(db,'verify-password:'+owner,10),'Too many attempts. Try again in 15 minutes.',429);
            return json(await db.transaction(async tx=>{
              const {rows:[user]}=await tx.query('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE',[owner]);
              const current=typeof body.current==='string'&&body.current.length<=128?body.current:'';
              check(await verifyPassword(current,user?.password_hash),'Current password is incorrect.',403);
              return changeSiriKey(tx,owner,body.enabled===true);
            }));
          }
        }
      }
      if(resource==='auth' && method==='POST') {
        check(!viaApiKey,'Sign in to continue.',401);
        if(action==='sign-out'){await db.query('DELETE FROM sessions WHERE owner=$1 AND id=$2',[owner,sessionId]);return json({ok:true});}
        const limited=await throttle(db,'verify-password:'+owner,10);
        check(!limited,'Too many attempts. Try again in 15 minutes.',429);
        return json(await db.transaction(async tx=>{
          const {rows:[user]}=await tx.query('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE',[owner]);
          check(await verifyPassword(typeof body.current==='string'&&body.current.length<=128?body.current:'',user?.password_hash),'Current password is incorrect.',403);
          if(action==='password') {
            await tx.query('UPDATE users SET password_hash=$2 WHERE id=$1',[owner,await hashPassword(password(body.password))]);
            await tx.query('DELETE FROM sessions WHERE owner=$1 AND id<>$2',[owner,sessionId]);
            return {ok:true};
          }
          check(action==='codes','Unknown action.',404);
          await tx.query('DELETE FROM recovery_codes WHERE owner=$1',[owner]);
          const codes=Array.from({length:8},()=>randomBytes(9).toString('hex').toUpperCase().match(/.{6}/g)!.join('-'));
          for(const code of codes) await tx.query('INSERT INTO recovery_codes(owner,hash) VALUES($1,$2)',[owner,digest(code)]);
          return {codes};
        }));
      }
      if(resource==='ai' && action==='draft' && method==='POST') {
        // API keys cannot use the AI endpoints, which spend the Gemini key.
        check(!viaApiKey,'Sign in to continue.',401);
        // Up to 60 AI drafts per 15 minutes per account keeps the Gemini key from being overused.
        check(!await throttle(db,'ai:'+owner,60),'Too many AI requests. Try again in a few minutes.',429);
        return json(await draftEntry(ai,await loadLedger(db,owner),body));
      }
      if(resource==='ai' && action==='ask' && method==='POST') {
        // API keys cannot use the AI endpoints, which spend the Gemini key.
        check(!viaApiKey,'Sign in to continue.',401);
        check(!await throttle(db,'ai:'+owner,60),'Too many AI requests. Try again in a few minutes.',429);
        return json(await askLedger(ai,await loadLedger(db,owner),body));
      }
      if(method==='GET') {
        if(resource==='entries' && action){id(action);return json(await receipt(db,owner,action));}
        const ledger=await loadLedger(db,owner);
        if(resource==='ledger') return json(ledger);
        const filters=queryFilters(url);
        if(resource==='reports') return json({...summarize(filterEntries(ledger,filters)),accounts:ledger.accounts.map(account=>({...account,...accountBalance(account,ledger.entries)}))});
        const rows=transactionRows(ledger,filters);
        if(resource==='entries') {
          const offset=Math.max(0,parseInt(url.searchParams.get('offset')??'0',10)||0);
          return json({rows:rows.slice(offset,offset+50),total:rows.length,summary:summarize(rows),next:offset+50<rows.length?offset+50:null});
        }
        if(resource==='export') return new Response(csv(ledger,rows),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ledgerbook.csv"'}});
      }
      return json(await db.transaction(async tx=>{
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[owner]);
        if(resource==='entry-notes'&&action&&method==='PATCH') {
          id(action);
          const previous=await receipt(tx,owner,action);
          check(previous.version===body.version,'This entry changed on another device. Reload it to continue.',409);
          const note=text(body.note,500);
          await tx.query('UPDATE entries SET note=$3,version=version+1,updated=now() WHERE owner=$1 AND id=$2',[owner,action,note]);
          return receipt(tx,owner,action);
        }
        if(resource==='accounts') {
          if(method==='POST'&&!action) return writeAccount(tx,owner,body);
          if(method==='PATCH'&&action){id(action);return writeAccount(tx,owner,body,action);}
        }
        if(resource==='preferences' && method==='POST') {
          if(action==='order') {
            const {list,kind,neighborId,direction}=body;
            id(body.id);
            id(neighborId);
            check(list==='categories'||list==='methods'||list==='accounts','Choose a valid preference list.');
            check(list!=='categories'||kind==='debit'||kind==='credit','Choose a category type.');
            check(direction===-1||direction===1,'Choose a move direction.');
            check(list!=='accounts'||await hasAccountOrdering(tx),'Reordering banks needs the latest database update. Run the database migration and try again.',503);
            const {rows}=await tx.query<{id:string}>(list==='categories'
              ?`SELECT id FROM categories WHERE owner=$1 AND NOT archived AND kind=$2 ORDER BY ordering,name,id`
              :`SELECT id FROM ${list} WHERE owner=$1 AND NOT archived ORDER BY ordering,name,id`,list==='categories'?[owner,kind]:[owner]);
            const ordered=rows.map(row=>row.id);
            const from=ordered.indexOf(body.id), to=ordered.indexOf(neighborId);
            check(from>=0&&to>=0&&to-from===direction,'The list has changed. Reload it and try again.',409);
            [ordered[from],ordered[to]]=[ordered[to],ordered[from]];
            await tx.query(`UPDATE ${list} AS target SET ordering=new_order.sequence::int
              FROM unnest($2::uuid[]) WITH ORDINALITY AS new_order(id,sequence)
              WHERE target.owner=$1 AND target.id=new_order.id`,[owner,ordered]);
            return {ok:true};
          }
          if(action==='card') {
            id(body.id);
            const {limit,consumed,billingDay,version}=body;
            check(typeof limit==='number'&&Number.isSafeInteger(limit)&&limit>0&&limit<=maxPaise,'Enter a credit limit greater than zero.');
            check(typeof consumed==='number'&&Number.isSafeInteger(consumed)&&consumed>=0&&consumed<=maxPaise,'Enter a valid consumed amount.');
            check(billingDay===null||(typeof billingDay==='number'&&Number.isInteger(billingDay)&&billingDay>=1&&billingDay<=31),'Choose a billing day from 1 to 31.');
            check(typeof version==='number'&&Number.isSafeInteger(version)&&version>=0,'Invalid credit card version.');
            const ledger=await loadLedger(tx,owner);
            const method=ledger.methods.find(item=>item.id===body.id);
            check(method&&!method.archived&&isCreditCardMethod(method)&&(method.card?.version??0)===version,
              'The card is unavailable or has changed. Reopen it and try again.',409);
            const activityAtSave=cardActivity(ledger.entries,method.id);
            check(body.activitySnapshot===undefined||body.activitySnapshot===activityAtSave,
              'New card activity was logged. Reopen the card before saving.',409);
            const card={limit,consumed,billingDay,version:version+1,activityAtSave};
            await tx.query('UPDATE methods SET card=$3::jsonb WHERE owner=$1 AND id=$2',[owner,method.id,JSON.stringify(card)]);
            return {ok:true};
          }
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
              await tx.query(`INSERT INTO categories(owner,id,name,kind,color,ordering)
                VALUES($1,$2,$3,$4,$5,(SELECT COALESCE(MAX(ordering),0)+1 FROM categories WHERE owner=$1 AND kind=$4))`,[...values,colors[Math.floor(Math.random()*colors.length)]]);
            } else {
              check(kind==='bank'||kind==='card'||kind==='cash','Choose a payment type.');
              // A new credit card can carry its limit, amount already used and billing day in the same step.
              let card:string|null=null;
              if(body.card!==undefined&&body.card!==null) {
                check(typeof body.card==='object','Enter the card details.');
                const {limit,consumed,billingDay}=body.card as {limit?:unknown;consumed?:unknown;billingDay?:unknown};
                check(kind==='card'&&isCreditCardMethod({id:'',name,kind,archived:false}),'Card details apply to credit cards only.');
                check(typeof limit==='number'&&Number.isSafeInteger(limit)&&limit>0&&limit<=maxPaise,'Enter a credit limit greater than zero.');
                check(typeof consumed==='number'&&Number.isSafeInteger(consumed)&&consumed>=0&&consumed<=maxPaise,'Enter a valid amount already used.');
                check(billingDay===null||(typeof billingDay==='number'&&Number.isInteger(billingDay)&&billingDay>=1&&billingDay<=31),'Choose a billing day from 1 to 31.');
                card=JSON.stringify({limit,consumed,billingDay,version:1,activityAtSave:0});
              }
              await tx.query(`INSERT INTO methods(owner,id,name,kind,ordering,card)
                VALUES($1,$2,$3,$4,(SELECT COALESCE(MAX(ordering),0)+1 FROM methods WHERE owner=$1),$5::jsonb)`,[...values,card]);
            }
            return {ok:true,id:values[1]};
          }
          return {ok:true};
        }
        if(resource==='entries') {
          if(method==='POST'&&!action) {
            id(body.requestId);
            const hash=digest(JSON.stringify(Object.keys(body).filter(key=>key!=='requestId').sort().map(key=>[key,body[key]])));
            const {rows:[saved]}=await tx.query('SELECT payload_hash,result FROM requests WHERE owner=$1 AND id=$2',[owner,body.requestId]);
            if(saved){check(saved.payload_hash===hash,'A different entry already used this request ID.',409);return saved.result;}
            const entry=await writeEntry(tx,owner,entryInput(body,await loadLedger(tx,owner)),undefined,body.reference,body.time);
            await tx.query('INSERT INTO requests(owner,id,payload_hash,result) VALUES($1,$2,$3,$4)',[owner,body.requestId,hash,JSON.stringify(entry)]);
            return entry;
          }
          if(action && (method==='PATCH'||method==='DELETE')) {
            id(action);
            const previous=await receipt(tx,owner,action);
            check(previous.version===body.version,'This entry changed on another device. Reload it to continue.',409);
            if(method==='PATCH') return writeEntry(tx,owner,entryInput(body,await loadLedger(tx,owner),previous),previous,body.reference,body.time);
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
