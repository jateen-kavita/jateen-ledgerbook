import {inr,isBankPaymentMethod,parsePaise,today,type Ledger} from '../shared/ledger';
import {check,entryInput,loadLedger,RequestError,writeEntry} from './records';
import {digest,throttle} from './security';
import type {Database,Query} from './db';
import {randomBytes,randomUUID} from 'node:crypto';

// A Shortcut has a write-only credential. Its marker cannot match the SHA-256 hash
// used by normal refresh tokens. Keeping it in sessions also revokes it on password reset.
const marker=(owner:string)=>`siri:${owner}`;
export async function siriKey(db:Query,owner:string) {
  return {enabled:(await db.query('SELECT 1 FROM sessions WHERE refresh_hash=$1',[marker(owner)])).rows.length>0};
}
export async function changeSiriKey(tx:Query,owner:string,enable:boolean) {
  if(!enable){
    await tx.query('DELETE FROM sessions WHERE refresh_hash=$1',[marker(owner)]);
    return {enabled:false};
  }
  const key='lbs_'+randomBytes(32).toString('base64url');
  await tx.query(`INSERT INTO sessions(id,owner,access_hash,refresh_hash,access_until,refresh_until)
    VALUES($1,$2,$3,$4,'infinity','-infinity')
    ON CONFLICT(refresh_hash) DO UPDATE SET access_hash=excluded.access_hash`,[randomUUID(),owner,digest(key),marker(owner)]);
  return {enabled:true,key};
}

const numberWords='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tensWords='twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function spokenRupees(value:string):string|null {
  const hundred=value.match(/^([a-z]+) hundred(?: (?:and )?(.+))?$/);
  const head=hundred?numberWords.indexOf(hundred[1]):0;
  if(hundred&&(head<1||head>9))return null;
  const rest=hundred?hundred[2]??'':value;
  if(!rest)return String(head*100);
  const ones=numberWords.indexOf(rest);
  if(ones>=0)return String(head*100+ones);
  const [tens,unit,...extra]=rest.split(/[ -]+/);
  const tensIndex=tensWords.indexOf(tens);
  const digit=unit?numberWords.indexOf(unit):0;
  return tensIndex>=0&&!extra.length&&(!unit||digit>=1&&digit<=9)?String(head*100+(tensIndex+2)*10+digit):null;
}
const paymentName=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').replace(/creditcard$/,'cc');
const name=(value:string)=>value.toLowerCase().trim();
function expenseFromSpeech(phrase:string,ledger:Ledger) {
  const command=phrase.normalize('NFKC').replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'');
  const parts=command.match(/^(?:(?:add|log|spent|(?:i )?paid)\s+)?(.+?)\s+for\s+(.+?)(?:[,;]\s*|\s+)(?:(?:paid\s+(?:by|with|using))|using|via|on)\s+(.+)$/i);
  check(parts,'Nothing saved. Say 80 rupees for chai, paid by HDFC CC.');
  const [,spokenAmount,merchant,spokenMethod]=parts;
  check(merchant.length<=100,'Nothing saved. Keep the expense description under 100 characters.');
  const value=spokenAmount.toLowerCase().trim().replace(/^(?:₹|inr\b|rs\.?\s+)/,'').replace(/\s*(?:rupees?|rs\.?|inr)$/,'').trim();
  const numeric=/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(value);
  const digits=numeric?value.replaceAll(',',''):spokenRupees(value);
  const amount=digits===null?null:parsePaise(digits);
  check(amount&&amount>0,'Nothing saved. Say a valid amount in rupees.');
  const methods=ledger.methods.filter(method=>!method.archived&&paymentName(method.name)===paymentName(spokenMethod));
  check(methods.length===1,'Nothing saved. Say the full payment method name from Ledgerbook.');
  const [method]=methods;
  const categories=ledger.categories.filter(category=>!category.archived&&category.kind==='debit');
  const previous=ledger.entries.find(entry=>entry.kind==='debit'&&name(entry.merchant)===name(merchant)&&categories.some(category=>category.id===entry.categoryId));
  const preferred=/^(?:chai|tea|coffee)$/i.test(merchant)?'food':'other';
  const category=categories.find(item=>item.id===previous?.categoryId)??categories.find(item=>name(item.name)===preferred)??categories.find(item=>name(item.name)==='other');
  check(category,'Nothing saved. Add an Other spending category in Ledgerbook.');
  const accounts=ledger.accounts.filter(account=>!account.archived);
  const account=accounts.find(item=>item.id===ledger.defaultId)??(accounts.length===1?accounts[0]:undefined);
  check(!isBankPaymentMethod(method)||account,'Nothing saved. Set a default bank in Ledgerbook for this payment method.');
  const input=entryInput({kind:'debit',amount,date:today(),merchant,categoryId:category.id,methodId:method.id,accountId:account?.id},ledger);
  return {input,method:method.name,category:category.name};
}

export async function logSiriExpense(db:Database,authorization:string|null,body:Record<string,unknown>,plain=false) {
  const key=authorization?.match(/^Bearer (lbs_[A-Za-z0-9_-]{43})$/i)?.[1];
  check(key,'Add your Ledgerbook Shortcut key to the Authorization header.',401);
  const keyHash=digest(key);
  const {rows:[auth]}=await db.query<{owner:string}>(`SELECT s.owner FROM sessions s JOIN users u ON u.id=s.owner
    WHERE s.access_hash=$1 AND s.refresh_hash='siri:'||s.owner::text AND u.active`,[keyHash]);
  check(auth,'Your Ledgerbook Shortcut key is invalid or revoked.',401);
  const {owner}=auth;
  if(await throttle(db,'siri-expense:'+owner,40))return 'Nothing saved. Too many Shortcut requests. Try again in 15 minutes.';
  try{
    const spoken=Array.isArray(body.spoken)&&body.spoken.length===1?body.spoken[0]:body.spoken;
    const phrase=typeof spoken==='string'?spoken.trim():'';
    check(phrase,plain
      ?'Nothing saved. No expense text received. Set the File field to the Text action containing Provided Input.'
      :'Nothing saved. No dictation received. Link the spoken field to your input, or use the plain-text Shortcut setup.');
    check(phrase.length<=500,'Nothing saved. Speak one short expense at a time.');
    const timestamp=typeof body.run==='string'?body.run.trim():'';
    const run=timestamp.length<=256?timestamp:'';
    const hash=digest(JSON.stringify(['siri-expense',run,phrase]));
    const requestId=run?`${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`:randomUUID();
    return await db.transaction(async tx=>{
      const user=await tx.query('SELECT id FROM users WHERE id=$1 AND active FOR UPDATE',[owner]);
      check(user.rows.length,'Your Ledgerbook Shortcut key is invalid or revoked.',401);
      const active=await tx.query('SELECT 1 FROM sessions WHERE refresh_hash=$1 AND access_hash=$2',[marker(owner),keyHash]);
      check(active.rows.length,'Your Ledgerbook Shortcut key is invalid or revoked.',401);
      // Use the run ID when available. Without one, suppress immediate retries of the same dictation.
      const {rows:[saved]}=await tx.query<{payload_hash:string;result:{confirmation:string}}>(run
        ?'SELECT payload_hash,result FROM requests WHERE owner=$1 AND id=$2'
        :"SELECT payload_hash,result FROM requests WHERE owner=$1 AND payload_hash=$2 AND created>=now()-interval '10 seconds' ORDER BY created DESC LIMIT 1",
        [owner,run?requestId:hash]);
      if(saved){check(saved.payload_hash===hash,'Nothing saved. Start a new Shortcut run.',409);return saved.result.confirmation;}
      const {input,method,category}=expenseFromSpeech(phrase,await loadLedger(tx,owner));
      const entry=await writeEntry(tx,owner,input);
      const confirmation=`Logged ${inr(entry.amount)} for ${entry.merchant} using ${method} under ${category}.`;
      await tx.query('INSERT INTO requests(owner,id,payload_hash,result) VALUES($1,$2,$3,$4)',[owner,requestId,hash,JSON.stringify({confirmation})]);
      return confirmation;
    });
  } catch(error){
    if(error instanceof RequestError&&error.status===400)return error.message.startsWith('Nothing saved.')?error.message:`Nothing saved. ${error.message}`;
    throw error;
  }
}
