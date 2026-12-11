import {accountBalance,cardActivity,cardConsumed,dateLabel,inr,isCreditCardMethod,summarize,today,transactionRows,validDate,type Ledger,type TransactionRow} from './ledger';

/**
 * "Ask your ledger": Gemini only turns a question into this structured form. Every number in the
 * answer is calculated here from the ledger, so totals are exact and never invented.
 */
export const askMetrics=['spent','received','net','count','biggest','top_categories','top_merchants','balance','card_used','unsupported'] as const;
export type AskMetric=typeof askMetrics[number];
export type AskQuery={metric:AskMetric;start:string|null;end:string|null;category:string|null;merchant:string|null;
  payment_method:string|null;bank:string|null;reason?:string|null};
export type AskItem={id:string;title:string;amount:string;date:string;tone:'in'|'out'|'move'};
export type AskAnswer={answer:string;detail?:string;period?:string;items:AskItem[];understood:boolean};

const suggestions='Try “How much did I spend in December?”, “How much went on Swiggy this month?”, “What was my biggest expense last week?” or “How much is used on my HDFC card?”.';
export const unsupportedAnswer=(why?:string|null):AskAnswer=>({understood:false,items:[],
  answer:why?.trim()?why.trim():'I can only answer questions about your own spending, income, balances and cards.',
  detail:suggestions});

const lower=(value:string|null|undefined)=>value?.trim().toLowerCase()??'';
// Words that don't tell names apart ("HDFC card" should still find "HDFC CC").
const generic=new Set(['card','cc','credit','debit','dc','bank','account','a/c','ac','savings','saving','the','my']);
const words=(value:string)=>value.toLowerCase().split(/[^a-z0-9]+/).filter(word=>word&&!generic.has(word));
const find=<T extends {name:string;archived:boolean}>(rows:T[],name:string|null)=>{
  const wanted=lower(name);
  if(!wanted)return undefined;
  const exact=rows.find(x=>x.name.toLowerCase()===wanted)??rows.find(x=>x.name.toLowerCase().includes(wanted)||wanted.includes(x.name.toLowerCase()));
  if(exact)return exact;
  // Otherwise the name sharing the most distinctive words, if any.
  const asked=new Set(words(wanted));
  const scored=rows.map(x=>({x,score:words(x.name).filter(word=>asked.has(word)).length})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score);
  return scored.length&&(scored.length===1||scored[0].score>scored[1].score)?scored[0].x:undefined;
};

/** "in December 2026", "this month (1–11 Dec)", "on 5 Dec 2026" or "between 1 Dec and 7 Dec 2026". */
export function periodLabel(start:string,end:string,now=today()) {
  const monthStart=start.slice(8)==='01';
  const lastDay=new Date(Date.UTC(Number(end.slice(0,4)),Number(end.slice(5,7)),0)).getUTCDate();
  const month=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(start+'T00:00:00Z'));
  if(start===end)return `on ${dateLabel(start,true)}`;
  if(monthStart&&start.slice(0,7)===end.slice(0,7)){
    if(Number(end.slice(8))===lastDay)return `in ${month}`;
    if(end===now)return `this month (${dateLabel(start)} – ${dateLabel(end)})`;
  }
  if(start.slice(0,4)===end.slice(0,4)&&start.endsWith('-01-01')&&end===now)return `this year (since ${dateLabel(start,true)})`;
  return `between ${dateLabel(start)} and ${dateLabel(end,true)}`;
}

function describe(row:TransactionRow,ledger:Ledger):AskItem {
  const category=ledger.categories.find(x=>x.id===row.categoryId)?.name;
  const title=row.repaymentSide?'CC Repay':row.merchant||category||(row.kind==='transfer'?'Transfer':'Entry');
  const tone=row.kind==='credit'||row.kind==='refund'?'in':row.kind==='transfer'?'move':'out';
  return {id:row.id,title,amount:(tone==='in'?'+':tone==='out'?'−':'')+inr(row.amount),date:dateLabel(row.date),tone};
}

export function answerQuestion(query:AskQuery,ledger:Ledger,now=today()):AskAnswer {
  if(!query||query.metric==='unsupported'||!askMetrics.includes(query.metric))return unsupportedAnswer(query?.reason);
  const monthStart=now.slice(0,8)+'01';
  let start=query.start&&validDate(query.start)?query.start:monthStart;
  let end=query.end&&validDate(query.end)?query.end:now;
  if(end>now)end=now;
  if(start>end)[start,end]=[end,start];
  const period=periodLabel(start,end,now);
  const banks=ledger.accounts, methods=ledger.methods;

  // Balances and card usage are "right now" questions.
  if(query.metric==='balance'){
    const bank=find(banks,query.bank);
    if(query.bank&&!bank)return {understood:false,items:[],answer:`I couldn’t find a bank called “${query.bank}”.`,detail:`Your banks are ${banks.filter(x=>!x.archived).map(x=>x.name).join(', ')||'not set up yet'}.`};
    const list=bank?[bank]:banks.filter(x=>!x.archived);
    if(!list.length)return {understood:true,items:[],answer:'You haven’t added any bank accounts yet.'};
    const balances=list.map(x=>({name:x.name,balance:accountBalance(x,ledger.entries).balance}));
    const total=balances.reduce((sum,x)=>sum+x.balance,0);
    return {understood:true,items:[],answer:bank?`${bank.name} balance is ${inr(total,true)}.`:`Your banks hold ${inr(total,true)} in total.`,
      detail:bank?undefined:balances.map(x=>`${x.name}: ${inr(x.balance,true)}`).join(' · '),period:`as of ${dateLabel(now,true)}`};
  }
  if(query.metric==='card_used'){
    const cards=methods.filter(x=>!x.archived&&isCreditCardMethod(x));
    const card=find(cards,query.payment_method);
    if(query.payment_method&&!card)return {understood:false,items:[],answer:`I couldn’t find a credit card called “${query.payment_method}”.`,detail:cards.length?`Your cards are ${cards.map(x=>x.name).join(', ')}.`:'Add a credit card in Settings → Payment methods & cards.'};
    const list=card?[card]:cards;
    if(!list.length)return {understood:true,items:[],answer:'You haven’t added any credit cards yet.',detail:'Add one in Settings → Payment methods & cards.'};
    const lines=list.map(x=>{const used=cardConsumed(x,cardActivity(ledger.entries,x.id));
      return {name:x.name,used,limit:x.card?.limit};});
    const one=lines[0];
    if(card)return {understood:true,items:[],period:`as of ${dateLabel(now,true)}`,
      answer:`${one.name}: ${inr(one.used,true)} used${one.limit?` of ${inr(one.limit)}`:''}.`,
      detail:one.limit?`${inr(Math.max(0,one.limit-one.used),true)} available · ${Math.round(one.used/one.limit*100)}% of the limit used.`:'Set a limit for this card in Settings to see what’s available.'};
    return {understood:true,items:[],period:`as of ${dateLabel(now,true)}`,answer:`${inr(lines.reduce((sum,x)=>sum+x.used,0),true)} used across your credit cards.`,
      detail:lines.map(x=>`${x.name}: ${inr(x.used)}${x.limit?` of ${inr(x.limit)}`:''}`).join(' · ')};
  }

  // Everything else looks at transactions in the period, narrowed by any names in the question.
  const category=find(ledger.categories,query.category);
  const method=find(methods,query.payment_method);
  const bank=find(banks,query.bank);
  const missing=[[query.category,category,'category'],[query.payment_method,method,'payment method'],[query.bank,bank,'bank']]
    .find(([asked,found])=>asked&&!found) as [string,unknown,string]|undefined;
  // An unknown "category" is often really a merchant (e.g. "Swiggy"), so search merchants for it instead.
  const merchant=lower(query.merchant)||(missing?.[2]==='category'?lower(query.category):'');
  if(missing&&missing[2]!=='category')return {understood:false,items:[],answer:`I couldn’t find a ${missing[2]} called “${missing[0]}”.`,
    detail:`Your ${missing[2]==='bank'?'banks are '+banks.filter(x=>!x.archived).map(x=>x.name).join(', '):'payment methods are '+methods.filter(x=>!x.archived).map(x=>x.name).join(', ')}.`};
  const rows=transactionRows(ledger,{start,end}).filter(row=>
    (!category||row.categoryId===category.id)&&
    (!method||row.methodId===method.id)&&
    (!bank||row.accountId===bank.id||row.destinationId===bank.id)&&
    (!merchant||lower(row.merchant).includes(merchant)||lower(row.note).includes(merchant)));
  const subject=[merchant?`on ${query.merchant?.trim()||query.category?.trim()}`:category?`on ${category.name}`:'',
    method?`with ${method.name}`:'',bank?`from ${bank.name}`:''].filter(Boolean).join(' ');
  const totals=summarize(rows);
  const spending=rows.filter(row=>!row.repaymentSide&&(row.kind==='debit'||row.kind==='refund'));
  const newest=(list:TransactionRow[])=>[...list].sort((a,b)=>b.date.localeCompare(a.date)||b.created.localeCompare(a.created));
  const none=(what:string)=>({understood:true,items:[],period,answer:`No ${what}${subject?' '+subject:''} ${period}.`});

  switch(query.metric) {
    case 'spent': {
      if(!spending.length)return none('spending');
      return {understood:true,period,items:newest(spending).slice(0,5).map(row=>describe(row,ledger)),
        answer:`You spent ${inr(totals.spending,true)}${subject?' '+subject:''} ${period}.`,
        detail:`${spending.filter(row=>row.kind==='debit').length} ${spending.length===1?'expense':'expenses'}${totals.refunds?` · ${inr(totals.refunds)} refunded`:''}.`};
    }
    case 'received': {
      const income=rows.filter(row=>row.kind==='credit'&&!row.repaymentSide);
      if(!income.length)return none('money received');
      return {understood:true,period,items:newest(income).slice(0,5).map(row=>describe(row,ledger)),
        answer:`You received ${inr(totals.income,true)}${subject?' '+subject:''} ${period}.`,detail:`${income.length} ${income.length===1?'credit':'credits'}.`};
    }
    case 'net':
      return {understood:true,period,items:[],answer:`Your net flow ${period} is ${(totals.net>0?'+':'')+inr(totals.net,true)}.`,
        detail:`Money in ${inr(totals.income)} · Money out ${inr(totals.gross)}${totals.refunds?` · Refunds ${inr(totals.refunds)}`:''}.`};
    case 'count': {
      const list=spending.filter(row=>row.kind==='debit');
      if(!list.length)return none('expenses');
      return {understood:true,period,items:newest(list).slice(0,5).map(row=>describe(row,ledger)),
        answer:`${list.length} ${list.length===1?'expense':'expenses'}${subject?' '+subject:''} ${period}.`,detail:`Total ${inr(list.reduce((sum,row)=>sum+row.amount,0))}.`};
    }
    case 'biggest': {
      const list=spending.filter(row=>row.kind==='debit').sort((a,b)=>b.amount-a.amount);
      if(!list.length)return none('expenses');
      const top=list[0];const item=describe(top,ledger);
      return {understood:true,period,items:list.slice(0,5).map(row=>describe(row,ledger)),
        answer:`Your biggest expense${subject?' '+subject:''} ${period} was ${inr(top.amount,true)} at ${item.title} on ${dateLabel(top.date,true)}.`};
    }
    case 'top_categories': {
      const ranked=Object.entries(totals.categories).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
      if(!ranked.length)return none('spending');
      const name=(id:string)=>ledger.categories.find(x=>x.id===id)?.name??'Other';
      return {understood:true,period,items:[],answer:`Your top spending ${period} was ${name(ranked[0][0])} at ${inr(ranked[0][1],true)}.`,
        detail:ranked.slice(0,5).map(([id,v])=>`${name(id)} ${inr(v)} (${Math.round(v/totals.spending*100)}%)`).join(' · ')};
    }
    case 'top_merchants': {
      const sums=new Map<string,number>();
      for(const row of spending){const key=row.merchant.trim()||'(no merchant)';sums.set(key,(sums.get(key)??0)+(row.kind==='refund'?-row.amount:row.amount));}
      const ranked=[...sums].filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
      if(!ranked.length)return none('spending');
      return {understood:true,period,items:[],answer:`You spent the most at ${ranked[0][0]}: ${inr(ranked[0][1],true)} ${period}.`,
        detail:ranked.slice(0,5).map(([name,v])=>`${name} ${inr(v)}`).join(' · ')};
    }
  }
  return unsupportedAnswer(query.reason);
}
