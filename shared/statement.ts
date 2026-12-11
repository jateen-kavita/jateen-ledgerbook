import {accountBalance,dateLabel,entryKindLabel,inr,summarize,transactionRows,type Ledger,type TransactionRow} from './ledger';

/** First and last day of a month given as YYYY-MM. */
export function monthRange(month:string) {
  const [year,m]=month.split('-').map(Number);
  const start=new Date(Date.UTC(year,m-1,1)).toISOString().slice(0,10);
  const end=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
  return {start,end};
}
export const monthName=(month:string)=>new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));

/** The last `count` months up to and including the month of `today`, newest first, as YYYY-MM. */
export function recentMonths(today:string,count=12) {
  const [year,month]=today.split('-').map(Number);
  return Array.from({length:count},(_,i)=>new Date(Date.UTC(year,month-1-i,1)).toISOString().slice(0,7));
}

const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]!);

function describe(row:TransactionRow,ledger:Ledger) {
  const account=ledger.accounts.find(x=>x.id===row.accountId);
  const destination=ledger.accounts.find(x=>x.id===row.destinationId);
  const category=ledger.categories.find(x=>x.id===row.categoryId);
  const method=ledger.methods.find(x=>x.id===row.methodId);
  const title=row.repaymentSide==='bank'?'CC Repay · Bank debit':row.repaymentSide==='card'?'CC Repay · Card credit'
    :row.merchant||(row.kind==='transfer'?`${account?.name??'Bank'} → ${destination?.name??'Bank'}`:category?.name??entryKindLabel(row.kind,method));
  const sign=row.kind==='credit'||row.kind==='refund'?'+':row.kind==='transfer'?'':'−';
  const tone=row.kind==='credit'||row.kind==='refund'?'in':row.kind==='transfer'?'move':'out';
  return {title,category:category?.name??'',method:method?.name??'',account:row.kind==='transfer'?`${account?.name??''} → ${destination?.name??''}`:account?.name??'',
    type:row.repaymentSide?'CC Repay':entryKindLabel(row.kind,method),amount:sign+inr(row.amount,true),tone,note:row.note};
}

/** A printable monthly statement as a self-contained HTML page (turned into a PDF on the phone). */
export function statementHtml(ledger:Ledger,month:string,generated:string) {
  const {start,end}=monthRange(month);
  const rows=transactionRows(ledger,{start,end}).sort((a,b)=>a.date.localeCompare(b.date)||a.created.localeCompare(b.created));
  const totals=summarize(rows);
  const categories=Object.entries(totals.categories).filter(([,amount])=>amount>0).sort((a,b)=>b[1]-a[1]);
  const asOf=end>generated?generated:end; // the current month shows balances as of today
  const balances=ledger.accounts.filter(account=>!account.archived||rows.some(row=>row.accountId===account.id||row.destinationId===account.id))
    .filter(account=>account.opened<=asOf).map(account=>({name:account.name,balance:accountBalance(account,ledger.entries,asOf).balance}));
  const box=(label:string,value:string,tone='')=>`<div class="box ${tone}"><div class="label">${label}</div><div class="value">${value}</div></div>`;
  const net=(totals.net>0?'+':'')+inr(totals.net,true);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Statement ${escape(monthName(month))}</title>
<style>
  @page{size:A4;margin:16mm 14mm}
  *{box-sizing:border-box}
  body{font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;color:#1f1b18;font-size:11px;margin:0}
  .top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #D9825B;padding-bottom:10px;margin-bottom:14px}
  .brand{font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#8F4224;font-weight:700}
  h1{font-size:24px;margin:4px 0 0}
  .meta{text-align:right;color:#6c655e;line-height:1.5}
  .boxes{display:flex;gap:8px;margin-bottom:16px}
  .box{flex:1;border:1px solid #e2dcd5;border-radius:8px;padding:9px 10px;background:#faf8f6}
  .box .label{color:#6c655e;font-size:10px;margin-bottom:3px}
  .box .value{font-size:15px;font-weight:700}
  .box.in .value{color:#006E69}.box.out .value{color:#9D352D}.box.net .value{color:#61429F}
  h2{font-size:13px;margin:16px 0 6px;color:#211C18}
  table{width:100%;border-collapse:collapse}
  th{text-align:left;font-size:9.5px;text-transform:uppercase;letter-spacing:.6px;color:#6c655e;border-bottom:1px solid #cfc7be;padding:5px 6px}
  td{padding:6px;border-bottom:1px solid #eee8e2;vertical-align:top}
  tr{page-break-inside:avoid}
  .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .in{color:#006E69}.out{color:#9D352D}.move{color:#615B55}
  .muted{color:#857e77}.note{color:#857e77;font-size:9.5px;margin-top:2px}
  .bar{height:6px;border-radius:3px;background:#DF9473}
  .two{display:flex;gap:18px}.two>div{flex:1}
  .empty{padding:18px;text-align:center;color:#857e77;border:1px dashed #cfc7be;border-radius:8px}
  .foot{margin-top:18px;color:#857e77;font-size:9.5px;border-top:1px solid #e2dcd5;padding-top:8px}
</style></head><body>
<div class="top">
  <div><div class="brand">Jateen’s Ledgerbook</div><h1>Statement · ${escape(monthName(month))}</h1></div>
  <div class="meta">${dateLabel(start,true)} – ${dateLabel(end,true)}<br>${rows.length} ${rows.length===1?'transaction':'transactions'}<br>Generated ${escape(dateLabel(generated,true))}</div>
</div>
<div class="boxes">${box('Money in',inr(totals.income,true),'in')}${box('Money out',inr(totals.gross,true),'out')}${box('Refunds',inr(totals.refunds,true),'in')}${box('Net flow',net,'net')}</div>
<div class="two">
  <div><h2>Spending by category</h2>${categories.length?`<table><tr><th>Category</th><th class="num">Amount</th><th class="num">Share</th><th style="width:28%"></th></tr>${
    categories.map(([id,amount])=>{const share=totals.spending>0?Math.round(amount/totals.spending*100):0;
      return `<tr><td>${escape(ledger.categories.find(x=>x.id===id)?.name??'Other')}</td><td class="num out">${inr(amount,true)}</td><td class="num">${share}%</td><td><div class="bar" style="width:${Math.max(3,share)}%"></div></td></tr>`;}).join('')
  }</table>`:'<div class="empty">No spending this month.</div>'}</div>
  <div><h2>Bank balances on ${dateLabel(asOf,true)}</h2>${balances.length?`<table><tr><th>Account</th><th class="num">Balance</th></tr>${
    balances.map(item=>`<tr><td>${escape(item.name)}</td><td class="num">${inr(item.balance,true)}</td></tr>`).join('')}</table>`:'<div class="empty">No bank accounts.</div>'}</div>
</div>
<h2>Transactions</h2>
${rows.length?`<table><tr><th>Date</th><th>Description</th><th>Category</th><th>Paid via</th><th>Account</th><th>Type</th><th class="num">Amount</th></tr>${
  rows.map(row=>{const d=describe(row,ledger);
    return `<tr><td class="muted">${dateLabel(row.date)}</td><td>${escape(d.title)}${d.note?`<div class="note">${escape(d.note)}</div>`:''}</td><td>${escape(d.category)}</td><td>${escape(d.method)}</td><td>${escape(d.account)}</td><td class="muted">${escape(d.type)}</td><td class="num ${d.tone}">${d.amount}</td></tr>`;}).join('')
}</table>`:'<div class="empty">No transactions this month.</div>'}
<div class="foot">Transfers move money between your own banks and are not counted as income or spending. Net flow = money in − money out + refunds.</div>
</body></html>`;
}
