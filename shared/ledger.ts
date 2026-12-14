export const timezone = 'Asia/Kolkata';
export type Kind = 'debit' | 'credit' | 'transfer' | 'refund' | 'settlement';
export type Account = { id:string; name:string; suffix:string; opening:number; opened:string; archived:boolean; version:number };
export type Category = { id:string; name:string; kind:'debit'|'credit'; color:string; archived:boolean };
export type CardTracking = { limit:number; consumed:number; billingDay:number|null; version:number; activityAtSave?:number };
export type Method = { id:string; name:string; kind:'bank'|'card'|'cash'; archived:boolean; card?:CardTracking|null };
export type EntryInput = { kind:Kind; amount:number; date:string; accountId:string|null; destinationId:string|null; categoryId:string|null; methodId:string|null; merchant:string; note:string; refundId:string|null };
export type Entry = EntryInput & { id:string; reference:string; version:number; created:string };
export type TransactionRow = Entry & { repaymentSide?:'bank'|'card' };
export type Ledger = { accounts:Account[]; categories:Category[]; methods:Method[]; entries:Entry[]; defaultId:string|null };
export type Filters = { start?:string; end?:string; accountId?:string; categoryId?:string; methodId?:string; kind?:string; search?:string };
export const kinds: Record<Kind,string> = {debit:'Debit',credit:'Credit',transfer:'Transfer',refund:'Refund',settlement:'CC Repay'};
export const colors = ['#E89D78','#75CEBD','#E4BB73','#AD9FDF','#E68F9E','#89AFD4','#A5BE7D','#9A9BA7'];
export const maxPaise = 99999999999;
export const isDebitCardName = (name:string) => /\bdebit(?:[\s-]*card)?\b|\bDC$/i.test(name.trim());
export const isCreditCardMethod = (method:Method) => method.kind==='card'&&!isDebitCardName(method.name);
export const isBankPaymentMethod = (method?:Method) => !!method&&
  (method.kind==='bank'||isDebitCardName(method.name)||/\bUPI\b/i.test(method.name));
export const entryKindLabel = (kind:Kind,method?:Method) =>
  kind==='settlement'&&(!method||!isCreditCardMethod(method))?'Bank settlement':kinds[kind];
export const inr = (paise:number, fixed = false) => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',minimumFractionDigits:fixed || paise % 100 !== 0 ? 2 : 0,maximumFractionDigits:2}).format(paise / 100);
export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export const dateLabel = (date:string, year = false) => new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:year?'numeric':undefined,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
/** Greeting for the current time in India: morning 5 am–noon, afternoon until 5 pm, evening until 10 pm, then night. */
export function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',hourCycle:'h23'}).format(now));
  return hour >= 22 || hour < 5 ? 'Good Night' : hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
}
export function validDate(value:unknown): value is string {
  if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0,4) < '1900') return false;
  const date = new Date(value+'T00:00:00Z');
  return !Number.isNaN(+date) && date.toISOString().slice(0,10) === value;
}
export function parsePaise(value:string, signed = false) {
  if(!/^-?\d{1,9}(\.\d{0,2})?$/.test(value) || (!signed && value.startsWith('-'))) return null;
  const [whole, decimals = ''] = value.replace(/^-/, '').split('.');
  return (Number(whole)*100 + Number(decimals.padEnd(2,'0'))) * (value.startsWith('-') ? -1 : 1);
}
export function groupAmountInput(value:string) {
  const [whole,fraction]=value.split('.');
  const grouped=whole.replace(/\B(?=(?:\d{2})*\d{3}$)/g,',');
  return fraction===undefined?grouped:grouped+'.'+fraction;
}
const smallNumbers=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
const indianScales=[[10000000,'crore'],[100000,'lakh'],[1000,'thousand'],[100,'hundred']] as const;

function integerWords(value:number):string {
  for(const [size,name] of indianScales) {
    if(value<size)continue;
    const remainder=value%size;
    const prefix=integerWords(Math.floor(value/size))+' '+name;
    if(!remainder)return prefix;
    return prefix+(size===100?' and ':' ')+integerWords(remainder);
  }
  if(value<20)return smallNumbers[value];
  const ones=value%10;
  return tens[Math.floor(value/10)]+(ones?' '+smallNumbers[ones]:'');
}

export function amountInWords(paise:number) {
  const rupees=Math.floor(paise/100), remainingPaise=paise%100;
  const rupeeText=integerWords(rupees)+(rupees===1?' rupee':' rupees');
  const paiseText=integerWords(remainingPaise)+(remainingPaise===1?' paisa':' paise');
  const amount=remainingPaise===0?rupeeText:rupees===0?paiseText:rupeeText+' and '+paiseText;
  return (amount+' only').replace(/\b[a-z]/g,letter=>letter.toUpperCase());
}
export const periods = ['This Month','This Quarter','Last 6 Months','This Year','Custom'] as const;
export type Period = typeof periods[number];
export function rangeFor(period:Exclude<Period,'Custom'>, end = today()) {
  const [year,month] = end.split('-').map(Number);
  const startMonth = {'This Month':month,'This Quarter':Math.floor((month-1)/3)*3+1,'Last 6 Months':month-5,'This Year':1}[period];
  return {start:new Date(Date.UTC(year,startMonth-1,1)).toISOString().slice(0,10),end};
}
/** If the search looks like an amount (849, ₹849, 1,600, 1600.50), the amount as typed without ₹ or commas. */
export function amountQuery(search:string) {
  const plain = search.replace(/[₹,\s]/g,'').replace(/^rs\.?/i,'');
  return /^\d+(\.\d{0,2})?$/.test(plain) ? plain.replace(/\.$/,'') : null;
}
/** True when an amount in paise matches an amount query: whole rupees by prefix (84 → ₹849), decimals exactly. */
export function amountMatches(paise:number, query:string) {
  const rupees = paise / 100;
  if(query.includes('.')) return Math.round(Number(query)*100) === paise;
  return String(Math.trunc(rupees)).startsWith(query);
}
function matchingEntries<T extends TransactionRow>(ledger:Ledger,filters:Filters,rows:T[]) {
  const search = filters.search?.trim().toLowerCase();
  const amount = search ? amountQuery(search) : null;
  return rows.filter(row =>
    (!filters.start || row.date >= filters.start) && (!filters.end || row.date <= filters.end) &&
    (!filters.accountId || row.accountId === filters.accountId || row.destinationId === filters.accountId) &&
    (!filters.categoryId || row.categoryId === filters.categoryId) &&
    (!filters.methodId || row.methodId === filters.methodId) &&
    (!filters.kind || row.kind === filters.kind || (filters.kind==='settlement'&&row.repaymentSide)) &&
    (!search || (amount!==null && amountMatches(row.amount,amount)) || [row.merchant,row.note,row.reference,row.repaymentSide?'CC Repay':undefined,ledger.categories.find(x=>x.id===row.categoryId)?.name,
      ledger.methods.find(x=>x.id===row.methodId)?.name,...ledger.accounts.filter(x=>x.id===row.accountId||x.id===row.destinationId).map(x=>x.name)]
      .some(value=>value?.toLowerCase().includes(search))));
}
export function filterEntries(ledger:Ledger,filters:Filters) {
  return matchingEntries(ledger,filters,ledger.entries);
}
export function transactionRows(ledger:Ledger,filters:Filters={}) {
  const methods=new Map(ledger.methods.map(method=>[method.id,method]));
  const rows=ledger.entries.flatMap<TransactionRow>(entry=>{
    const method=entry.methodId?methods.get(entry.methodId):undefined;
    if(entry.kind!=='settlement'||!method||!isCreditCardMethod(method))return [entry];
    // Both postings share the saved repayment ID so edits, retries and deletes stay atomic.
    return [
      {...entry,kind:'debit',repaymentSide:'bank',methodId:null},
      {...entry,kind:'credit',repaymentSide:'card',accountId:null},
    ];
  });
  return matchingEntries(ledger,filters,rows);
}
export const transactionRowKey=(row:TransactionRow)=>row.repaymentSide?row.id+':'+row.repaymentSide:row.id;
export function summarize(entries:TransactionRow[]) {
  let income=0, gross=0, refunds=0;
  const categories:Record<string,number> = {};
  for(const row of entries) {
    if(row.repaymentSide)continue;
    if(row.kind==='credit') income+=row.amount;
    if(row.kind==='debit') gross+=row.amount;
    if(row.kind==='refund') refunds+=row.amount;
    if(row.categoryId && (row.kind==='debit' || row.kind==='refund')) {
      categories[row.categoryId] = (categories[row.categoryId] ?? 0) + (row.kind==='refund' ? -row.amount : row.amount);
    }
  }
  return {income,gross,refunds,spending:gross-refunds,net:income-gross+refunds,categories};
}
// Per-day header totals on the Transactions page. CC repayment postings are
// internal moves, so they are left out just like in summarize().
export function dayTotals(rows:TransactionRow[]) {
  const {income,gross}=summarize(rows);
  return {spent:gross,received:income,count:rows.length};
}
export function accountBalance(account:Account, entries:Entry[], end = today()) {
  let balance=account.opening;
  let review=0;
  for(const row of entries) {
    if(row.accountId !== account.id && row.destinationId !== account.id) continue;
    if(row.date < account.opened) {review++;continue;}
    if(row.date > end) continue;
    balance += row.destinationId === account.id || row.kind==='credit' || row.kind==='refund' ? row.amount : -row.amount;
  }
  return {balance,review};
}
export function cardActivity(entries:Entry[],methodId:string) {
  return entries.reduce((total,row)=>{
    if(row.methodId!==methodId)return total;
    if(row.kind==='debit')return total+row.amount;
    if(row.kind==='refund'||row.kind==='settlement')return total-row.amount;
    return total;
  },0);
}
export function cardConsumed(method:Method,activity:number) {
  return Math.max(0,(method.card?.consumed??0)+activity-(method.card?.activityAtSave??0));
}
export const signedAmount = (row:Entry) => (row.kind==='credit'||row.kind==='refund' ? '+' : row.kind==='transfer' ? '' : '−')+inr(row.amount);

/**
 * This month so far compared with the same days of last month (1st to today's date, capped at
 * last month's length), plus last month's full total, the top spending category and the
 * biggest single expense this month.
 */
export function monthSummary(ledger:Ledger, end = today()) {
  const [year,month,day] = end.split('-').map(Number);
  const iso = (y:number,m:number,d:number) => new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10);
  const start = iso(year,month,1);
  const lastStart = iso(year,month-1,1);
  const lastLength = new Date(Date.UTC(year,month-1,0)).getUTCDate();
  const lastSameDay = iso(year,month-1,Math.min(day,lastLength));
  const lastEnd = iso(year,month-1,lastLength);
  const current = filterEntries(ledger,{start,end});
  const now = summarize(current);
  const sameDays = summarize(filterEntries(ledger,{start:lastStart,end:lastSameDay})).spending;
  const lastTotal = summarize(filterEntries(ledger,{start:lastStart,end:lastEnd})).spending;
  const top = Object.entries(now.categories).filter(([,amount])=>amount>0).sort((a,b)=>b[1]-a[1])[0];
  const biggest = current.filter(row=>row.kind==='debit').sort((a,b)=>b.amount-a.amount||b.date.localeCompare(a.date))[0];
  return {
    start, end, spent:now.spending, income:now.income, sameDays, lastTotal,
    change: sameDays>0 ? Math.round((now.spending-sameDays)/sameDays*100) : null,
    topCategory: top ? {id:top[0],amount:top[1],share:now.spending>0?Math.round(top[1]/now.spending*100):0} : null,
    biggest: biggest ?? null,
  };
}

export type EntryDraft={kind:Kind;amount:number|null;date:string|null;merchant:string;
  categoryId:string|null;methodId:string|null;accountId:string|null;destinationId:string|null;note:string;heard?:string};
/**
 * Turns an AI draft into an entry ready to save, filling gaps the same way the Add screen does
 * (today's date, default bank, first payment method, first category). Returns what is missing
 * instead when it can't be saved safely, so the app can ask Jateen to finish it.
 */
export function entryFromDraft(draft:EntryDraft,ledger:Ledger,now=today()):{input:EntryInput}|{missing:string} {
  if(!draft.amount||draft.amount<=0||draft.amount>maxPaise)return {missing:'the amount'};
  const kind=draft.kind;
  const methods=ledger.methods.filter(x=>!x.archived);
  const banks=ledger.accounts.filter(x=>!x.archived);
  const cards=methods.filter(isCreditCardMethod);
  const method=kind==='transfer'?undefined
    :kind==='settlement'?cards.find(x=>x.id===draft.methodId)??(cards.length===1?cards[0]:undefined)
    :methods.find(x=>x.id===draft.methodId)??(kind==='credit'?undefined:methods[0]);
  if(kind==='settlement'&&!method)return {missing:'which credit card was paid'};
  if((kind==='debit'||kind==='refund')&&!method)return {missing:'a payment method'};
  const bankDebit=kind==='debit'&&isBankPaymentMethod(method);
  const needsBank=kind==='transfer'||kind==='credit'||kind==='settlement'||bankDebit;
  const defaultBank=banks.find(x=>x.id===ledger.defaultId)??banks[0];
  const chosen=banks.find(x=>x.id===draft.accountId);
  const account=kind==='debit'&&!bankDebit?undefined:chosen??(needsBank?defaultBank:undefined);
  if(needsBank&&!account)return {missing:'a bank'};
  const destination=kind==='transfer'?banks.find(x=>x.id===draft.destinationId&&x.id!==account?.id):undefined;
  if(kind==='transfer'&&!destination)return {missing:'the receiving bank'};
  const categories=ledger.categories.filter(x=>!x.archived&&x.kind===(kind==='credit'?'credit':'debit'));
  const noCategory=kind==='transfer'||kind==='settlement';
  const category=noCategory?undefined:categories.find(x=>x.id===draft.categoryId)??categories[0];
  if(!noCategory&&!category)return {missing:'a category'};
  const date=draft.date&&validDate(draft.date)&&draft.date<=now?draft.date:now;
  return {input:{kind,amount:draft.amount,date,accountId:account?.id??null,destinationId:destination?.id??null,
    categoryId:category?.id??null,methodId:method?.id??null,merchant:noCategory?'':draft.merchant.slice(0,100),note:draft.note.slice(0,500),refundId:null}};
}
