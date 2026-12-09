export const timezone = 'Asia/Kolkata';
export type Kind = 'debit' | 'credit' | 'transfer' | 'refund' | 'settlement';
export type Account = { id:string; name:string; suffix:string; opening:number; opened:string; archived:boolean; version:number };
export type Category = { id:string; name:string; kind:'debit'|'credit'; color:string; archived:boolean };
export type CardTracking = { limit:number; consumed:number; billingDay:number|null; version:number; activityAtSave?:number };
export type Method = { id:string; name:string; kind:'bank'|'card'|'cash'; archived:boolean; card?:CardTracking|null };
export type EntryInput = { kind:Kind; amount:number; date:string; accountId:string|null; destinationId:string|null; categoryId:string|null; methodId:string|null; merchant:string; note:string; refundId:string|null };
export type Entry = EntryInput & { id:string; reference:string; version:number; created:string };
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
export const periods = ['This Month','This Quarter','Last 6 Months','This Year','Custom'] as const;
export type Period = typeof periods[number];
export function rangeFor(period:Exclude<Period,'Custom'>, end = today()) {
  const [year,month] = end.split('-').map(Number);
  const startMonth = {'This Month':month,'This Quarter':Math.floor((month-1)/3)*3+1,'Last 6 Months':month-5,'This Year':1}[period];
  return {start:new Date(Date.UTC(year,startMonth-1,1)).toISOString().slice(0,10),end};
}
export function filterEntries(ledger:Ledger, filters:Filters) {
  const search = filters.search?.trim().toLowerCase();
  return ledger.entries.filter(row =>
    (!filters.start || row.date >= filters.start) && (!filters.end || row.date <= filters.end) &&
    (!filters.accountId || row.accountId === filters.accountId || row.destinationId === filters.accountId) &&
    (!filters.categoryId || row.categoryId === filters.categoryId) &&
    (!filters.methodId || row.methodId === filters.methodId) && (!filters.kind || row.kind === filters.kind) &&
    (!search || [row.merchant,row.note,row.reference,ledger.categories.find(x=>x.id===row.categoryId)?.name,
      ledger.methods.find(x=>x.id===row.methodId)?.name,...ledger.accounts.filter(x=>x.id===row.accountId||x.id===row.destinationId).map(x=>x.name)]
      .some(value=>value?.toLowerCase().includes(search))));
}
export function summarize(entries:Entry[]) {
  let income=0, gross=0, refunds=0;
  const categories:Record<string,number> = {};
  for(const row of entries) {
    if(row.kind==='credit') income+=row.amount;
    if(row.kind==='debit') gross+=row.amount;
    if(row.kind==='refund') refunds+=row.amount;
    if(row.categoryId && (row.kind==='debit' || row.kind==='refund')) {
      categories[row.categoryId] = (categories[row.categoryId] ?? 0) + (row.kind==='refund' ? -row.amount : row.amount);
    }
  }
  return {income,gross,refunds,spending:gross-refunds,net:income-gross+refunds,categories};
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
