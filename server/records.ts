import {randomUUID,randomBytes} from 'node:crypto';
import type {Query} from './db';
import {entryKindLabel,isBankPaymentMethod,type Account,type Category,type Entry,type EntryInput,type Ledger,type Method,type TransactionRow,kinds,maxPaise,today,validDate} from '../shared/ledger';

export class RequestError extends Error {
  constructor(public status:number,message:string){super(message);}
}
export function check(condition:unknown, message:string, status=400):asserts condition {
  if(!condition) throw new RequestError(status,message);
}
export function id(value:unknown):asserts value is string {
  check(typeof value==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value),'Invalid record identifier.');
}
export function text(value:unknown,max:number,min=0) {
  check(typeof value==='string' && value.trim().length>=min && value.length<=max,'Check the length of your entry.');
  return value.trim();
}
const accountFields = 'id,name,suffix,opening::float8,opened::text,archived,version';
const entryFields = `id,reference,version,kind,amount::float8,date::text,created::text,
  account_id AS "accountId",destination_id AS "destinationId",category_id AS "categoryId",method_id AS "methodId",
  merchant,note,refund_id AS "refundId"`;
/**
 * Whether migration 004 (account display order) has been applied. Checked up front rather than by
 * catching a failed query, because a failed query aborts the surrounding Postgres transaction.
 */
let accountOrdering=false;
export async function hasAccountOrdering(db:Query) {
  if(accountOrdering)return true;
  const {rows}=await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name='accounts' AND column_name='ordering'`);
  accountOrdering=rows.length>0;
  return accountOrdering;
}
/** Accounts in Jateen's chosen order (name order until migration 004 has been applied). */
async function orderedAccounts(db:Query,owner:string) {
  const order=await hasAccountOrdering(db)?'ordering,name,id':'name,id';
  return db.query<Account>('SELECT '+accountFields+' FROM accounts WHERE owner=$1 ORDER BY '+order,[owner]);
}
export async function loadLedger(db:Query,owner:string):Promise<Ledger> {
  const [a,c,m,e,u] = await Promise.all([
    orderedAccounts(db,owner),
    db.query<Category>('SELECT id,name,kind,color,archived FROM categories WHERE owner=$1 ORDER BY kind DESC,ordering,name,id',[owner]),
    db.query<Method>('SELECT id,name,kind,archived,card FROM methods WHERE owner=$1 ORDER BY ordering,name,id',[owner]),
    db.query<Entry>('SELECT '+entryFields+' FROM entries WHERE owner=$1 AND deleted IS NULL ORDER BY date DESC,created DESC,id',[owner]),
    db.query('SELECT default_id FROM users WHERE id=$1',[owner]),
  ]);
  return {accounts:a.rows,categories:c.rows,methods:m.rows,entries:e.rows,defaultId:u.rows[0]?.default_id??null};
}
export async function receipt(db:Query,owner:string,entryId:string) {
  const {rows:[row]} = await db.query<Entry>('SELECT '+entryFields+' FROM entries WHERE owner=$1 AND id=$2 AND deleted IS NULL',[owner,entryId]);
  check(row,'This transaction is no longer available.',404);
  return row;
}
export async function writeAccount(tx:Query,owner:string,body:Record<string,unknown>,accountId?:string) {
  const name=text(body.name,70,1), suffix=text(body.suffix??'',4);
  const {opening,opened,archived,version} = body;
  check(!suffix || /^\d{4}$/.test(suffix),'Enter four digits for the account suffix.');
  check(typeof opening==='number' && Number.isSafeInteger(opening) && Math.abs(opening)<=maxPaise,'Enter a valid opening balance.');
  check(validDate(opened) && opened<=today(),'Choose a valid opening date.');
  const newId=accountId??randomUUID();
  if(accountId) {
    const result = await tx.query(`UPDATE accounts SET name=$3,suffix=$4,opening=$5,opened=$6,archived=$7,version=version+1
      WHERE owner=$1 AND id=$2 AND version=$8 RETURNING id`,[owner,newId,name,suffix,opening,opened,archived===true,version]);
    check(result.rows.length,'The account changed. Reload it and try again.',409);
  } else {
    await tx.query('INSERT INTO accounts(owner,id,name,suffix,opening,opened) VALUES($1,$2,$3,$4,$5,$6)',[owner,newId,name,suffix,opening,opened]);
    // New banks go to the end of the list.
    if(await hasAccountOrdering(tx))await tx.query('UPDATE accounts SET ordering=(SELECT COALESCE(MAX(ordering),0)+1 FROM accounts WHERE owner=$1) WHERE owner=$1 AND id=$2',[owner,newId]);
  }
  await tx.query(`UPDATE users SET default_id=(SELECT id FROM accounts WHERE owner=$1 AND NOT archived ORDER BY name,id LIMIT 1)
    WHERE id=$1 AND (default_id IS NULL OR NOT EXISTS(SELECT 1 FROM accounts WHERE owner=$1 AND id=default_id AND NOT archived))`,[owner]);
  return {id:newId};
}
function choice<T extends {id:string;archived:boolean}>(records:T[], value:unknown, previous:string|null|undefined, message:string, optional=false) {
  if(value==null && optional) return undefined;
  const record=records.find(record=>record.id===value && (!record.archived||value===previous));
  check(record,message);
  return record;
}
export function entryInput(body:Record<string,unknown>,ledger:Ledger,previous?:Entry):EntryInput {
  const {kind,amount,date} = body;
  check(typeof kind==='string' && Object.hasOwn(kinds,kind),'Choose a transaction type.');
  const type=kind as EntryInput['kind'];
  check(typeof amount==='number' && Number.isSafeInteger(amount) && amount>0 && amount<=maxPaise,'Enter an amount greater than zero with at most two decimals.');
  check(validDate(date) && date<=today(),'Choose a valid transaction date through today.');
  const method=type==='transfer'?undefined:choice(ledger.methods,body.methodId,previous?.methodId,'Choose a payment method.',type==='credit');
  const bankDebit=type==='debit'&&isBankPaymentMethod(method);
  const wasUntracked=bankDebit&&previous?.kind==='debit'&&previous.methodId===method?.id&&!previous.accountId;
  const needsBank=type==='transfer'||type==='credit'||type==='settlement'||(bankDebit&&!wasUntracked);
  const account=type==='debit'&&!bankDebit?undefined:choice(ledger.accounts,body.accountId,previous?.accountId,'Choose a funding or receiving bank.',!needsBank);
  const destination=type==='transfer'?choice(ledger.accounts,body.destinationId,previous?.destinationId,'Choose a receiving bank.'):undefined;
  check(!destination || account?.id!==destination.id,'Choose two different banks.');
  const eligible=type==='credit'?'credit':'debit';
  let original:Entry|undefined;
  if(type==='refund' && body.refundId) {
    original=ledger.entries.find(row=>row.id===body.refundId&&row.kind==='debit');
    check(original,'Choose an existing expense to link.');
    check(date>=original.date,'A refund cannot predate its original expense.');
    const refunded=ledger.entries.filter(row=>row.refundId===original!.id&&row.id!==previous?.id).reduce((sum,row)=>sum+row.amount,0);
    check(refunded+amount<=original.amount,'Linked refunds cannot exceed the original expense.');
  }
  if(previous?.kind==='debit') {
    const linked=ledger.entries.filter(row=>row.refundId===previous.id);
    check(!linked.length || (type==='debit' && linked.every(row=>date<=row.date) &&
      linked.reduce((sum,row)=>sum+row.amount,0)<=amount && previous.categoryId===body.categoryId),
      'Update the linked refunds before changing the expense type, date, amount, or category.');
  }
  const category=type==='transfer'||type==='settlement'?undefined:choice(ledger.categories.filter(row=>row.kind===eligible),
    original?.categoryId??body.categoryId,original?.categoryId??previous?.categoryId,'Choose a category.');
  return {kind:type,amount,date,accountId:account?.id??null,destinationId:destination?.id??null,
    categoryId:category?.id??null,methodId:method?.id??null,refundId:original?.id??null,
    merchant:text(body.merchant??'',100),note:text(body.note??'',500)};
}
export async function writeEntry(tx:Query, owner:string, input:EntryInput, previous?:Entry) {
  const values=[owner,previous?.id??randomUUID(),input.kind,input.amount,input.date,input.accountId,input.destinationId,
    input.categoryId,input.methodId,input.merchant,input.note,input.refundId];
  if(previous) {
    await tx.query(`UPDATE entries SET kind=$3,amount=$4,date=$5,account_id=$6,destination_id=$7,category_id=$8,method_id=$9,
      merchant=$10,note=$11,refund_id=$12,version=version+1,updated=now() WHERE owner=$1 AND id=$2`,values);
  } else {
    await tx.query(`INSERT INTO entries(owner,id,kind,amount,date,account_id,destination_id,category_id,method_id,merchant,note,refund_id,reference,created)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,clock_timestamp())`,[...values,'RL-'+randomBytes(6).toString('hex').toUpperCase()]);
  }
  return receipt(tx,owner,values[1] as string);
}
export function csv(ledger:Ledger, rows:TransactionRow[]) {
  const quote=(value:string|number)=>'"'+String(value).replace(/^[=+\-@\t\r\n]/,prefix=>typeof value==='string'?"'"+prefix:prefix).replaceAll('"','""')+'"';
  const lines:(string|number)[][]=[['Date','Reference','Type','Amount (INR)','Account','Destination','Category','Payment method','Merchant','Note']];
  for(const row of rows) {
    const method=ledger.methods.find(item=>item.id===row.methodId);
    const bank=ledger.accounts.find(item=>item.id===row.accountId);
    const type=row.repaymentSide?entryKindLabel(row.kind,method)+' · CC Repay':entryKindLabel(row.kind,method);
    lines.push([row.date,row.reference,type,row.amount/100,
      (row.repaymentSide==='card'?method?.name:bank?.name)??'',ledger.accounts.find(x=>x.id===row.destinationId)?.name??'',
      ledger.categories.find(x=>x.id===row.categoryId)?.name??'',method?.name??'',row.merchant,row.note]);
  }
  return lines.map(line=>line.map(quote).join(',')).join('\r\n');
}
