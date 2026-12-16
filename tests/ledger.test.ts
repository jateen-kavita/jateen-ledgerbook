import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {accountBalance,amountInWords,cardActivity,cardConsumed,amountQuery,dayTotals,entryFromDraft,filterEntries,greeting,monthSummary,groupAmountInput,isCreditCardMethod,parsePaise,rangeFor,summarize,today,transactionRows,validDate,type Entry,type EntryInput,type Ledger,type TransactionRow} from '../shared/ledger';
import {handler} from '../server/handler';
import {localDatabase} from '../server/local-db';
import {createPrivateUser} from '../server/security';

test('Rupee amounts and Kolkata date boundaries',()=>{
  assert.equal(parsePaise('142850.50'),14285050);
  assert.equal(parsePaise('0.01'),1);
  assert.equal(parsePaise('1.005'),null);
  assert.equal(parsePaise('-12.50',true),-1250);
  assert.equal(groupAmountInput('1000'),'1,000');
  assert.equal(groupAmountInput('107239.00'),'1,07,239.00');
  assert.equal(groupAmountInput('107239.'),'1,07,239.');
  assert.equal(groupAmountInput(''),'');
  assert.equal(validDate('2026-02-29'),false);
  assert.equal(today(new Date('2026-12-31T18:30:00Z')),'2027-01-01');
  assert.deepEqual(rangeFor('This Quarter','2027-01-01'),{start:'2027-01-01',end:'2027-01-01'});
  assert.deepEqual(rangeFor('Last 6 Months','2027-01-01'),{start:'2026-08-01',end:'2027-01-01'});
});
test('Amount words use title case, Indian place values and preserve paise',()=>{
  assert.equal(amountInWords(504200),'Five Thousand Forty Two Rupees Only');
  assert.equal(amountInWords(54200),'Five Hundred And Forty Two Rupees Only');
  assert.equal(amountInWords(10723900),'One Lakh Seven Thousand Two Hundred And Thirty Nine Rupees Only');
  assert.equal(amountInWords(1234567890),'One Crore Twenty Three Lakh Forty Five Thousand Six Hundred And Seventy Eight Rupees And Ninety Paise Only');
  assert.equal(amountInWords(101),'One Rupee And One Paisa Only');
  assert.equal(amountInWords(50),'Fifty Paise Only');
  assert.equal(amountInWords(0),'Zero Rupees Only');
});
test('Private API reconciles balances, guards edits and isolates sessions',async()=>{
  const db=await localDatabase();
  const send=handler(db);
  async function request<T>(path:string,method='GET',data?:object,token?:string,status=200):Promise<T> {
    const response=await send(new Request('http://localhost/v1/'+path,{method,body:data?JSON.stringify(data):undefined,headers:token?{Authorization:'Bearer '+token}:{}}));
    const result=response.headers.get('Content-Type')?.includes('json')?await response.json():await response.text();
    assert.equal(response.status,status, typeof result==='object'&&result?.error?result.error:path);
    return result as T;
  }
  const credentials={username:'ledger-tester-private-account@example.test',password:'local-test-only-password'};
  await db.transaction(tx=>createPrivateUser(tx,credentials.username,credentials.password));
  await db.transaction(tx=>createPrivateUser(tx,'different-user',credentials.password));
  const login=await request<{refresh:string;access:string}>('auth/sign-in','POST',credentials);
  const other=await request<{access:string}>('auth/sign-in','POST',{...credentials,username:'different-user'});
  const call=<T,>(path:string,method='GET',data?:object,status=200)=>request<T>(path,method,data,login.access,status);
  const date=today();
  const previousDay=new Date(new Date(date+'T00:00:00Z').getTime()-86400000).toISOString().slice(0,10);
  const a=await call<{id:string}>('accounts','POST',{name:'First bank',opening:100000,opened:date});
  const b=await call<{id:string}>('accounts','POST',{name:'Second bank',opening:30000,opened:date});
  const initial=await call<Ledger>('ledger');
  const category=initial.categories.find(c=>c.name==='Food')!.id;
  const bank=initial.methods.find(m=>m.name==='UPI')!.id;
  const card=initial.methods.find(m=>m.name==='OneCard')!.id;
  const groceries=initial.categories.find(c=>c.name==='Groceries')!.id;
  const categoryMove={list:'categories',kind:'debit',id:groceries,neighborId:category,direction:-1};
  await request('preferences/order','POST',categoryMove,other.access,409);
  await call('preferences/order','POST',categoryMove);
  await call('preferences/order','POST',categoryMove,409);
  await call('preferences/order','POST',{list:'methods',id:card,neighborId:bank,direction:-1});
  const reordered=await call<Ledger>('ledger');
  assert.deepEqual(reordered.categories.slice(0,2).map(item=>item.id),[groceries,category]);
  assert.deepEqual(reordered.methods.slice(0,2).map(item=>item.id),[card,bank]);
  assert.equal(isCreditCardMethod({id:card,name:'HDFC Debit Card',kind:'card',archived:false}),false);
  const tracking={id:card,limit:15000000,consumed:2845000,billingDay:12,version:0};
  await request('preferences/card','POST',tracking,other.access,409);
  await call('preferences/card','POST',{...tracking,id:bank},409);
  await call('preferences/card','POST',{...tracking,billingDay:32},400);
  await call('preferences/card','POST',tracking);
  await call('preferences/card','POST',tracking,409);
  assert.deepEqual((await call<Ledger>('ledger')).methods.find(m=>m.id===card)?.card,
    {limit:15000000,consumed:2845000,billingDay:12,version:1,activityAtSave:0});
  const input:EntryInput={kind:'debit',amount:34900,date,accountId:a.id,destinationId:null,categoryId:category,methodId:bank,merchant:'Swiggy',note:'Lunch',refundId:null};
  const add=(patch:Partial<EntryInput>,requestId=randomUUID())=>call<Entry>('entries','POST',{...input,...patch,requestId});
  const requestId=randomUUID();
  const [saved,duplicated]=await Promise.all([add({},requestId),add({},requestId)]);
  assert.equal(saved.id,duplicated.id);
  await call('entries','POST',{...input,amount:35000,requestId},409);
  const refund=await add({kind:'refund',amount:10000,refundId:saved.id});
  assert.equal(refund.categoryId,category);
  await call('entries','POST',{...input,kind:'refund',amount:24901,refundId:saved.id,requestId:randomUUID()},400);
  const cardPurchase=await add({kind:'debit',amount:64000,methodId:card,merchant:'Zepto'});
  await add({kind:'settlement',amount:64000,merchant:'Card payment'});
  await add({kind:'transfer',amount:10000,destinationId:b.id,merchant:''});
  await call('entries','POST',{...input,kind:'transfer',destinationId:a.id,requestId:randomUUID()},400);
  await add({date:previousDay,amount:2000,merchant:'Pre-opening expense'});
  const ledger=await call<Ledger>('ledger');
  const usage=(value:Ledger)=>cardConsumed(value.methods.find(item=>item.id===card)!,cardActivity(value.entries,card));
  assert.equal(usage(ledger),2909000);
  await call('preferences/card','POST',{...tracking,version:1,activitySnapshot:0},409);
  const cardRefund=await add({kind:'refund',amount:15000,methodId:card,accountId:null,refundId:cardPurchase.id});
  assert.equal(usage(await call<Ledger>('ledger')),2894000);
  await call('entries/'+cardRefund.id,'DELETE',{version:cardRefund.version});
  assert.equal(usage(await call<Ledger>('ledger')),2909000);
  await call('entries','POST',{...input,kind:'settlement',methodId:card,accountId:null,requestId:randomUUID()},400);
  const repay=await add({kind:'settlement',amount:24000,methodId:card,merchant:'Credit card bill'});
  const repaidLedger=await call<Ledger>('ledger');
  assert.equal(usage(repaidLedger),2885000);
  assert.equal(accountBalance(repaidLedger.accounts[0],repaidLedger.entries,date).balance,-22900);
  assert.deepEqual(summarize(repaidLedger.entries),summarize(ledger.entries));
  const postingRows=transactionRows(repaidLedger,{search:'CC Repay'});
  assert.deepEqual(postingRows.map(row=>[row.id,row.kind,row.repaymentSide,row.accountId,row.methodId]),
    [[repay.id,'debit','bank',a.id,null],[repay.id,'credit','card',null,card]]);
  assert.deepEqual(transactionRows(repaidLedger,{search:'CC Repay',kind:'debit',accountId:a.id}),[postingRows[0]]);
  assert.deepEqual(transactionRows(repaidLedger,{search:'CC Repay',kind:'credit',methodId:card}),[postingRows[1]]);
  assert.deepEqual(summarize(transactionRows(repaidLedger)),summarize(ledger.entries));
  const repaymentPage=await call<{rows:TransactionRow[];total:number}>('entries?search=CC+Repay');
  assert.deepEqual(repaymentPage.rows,postingRows);
  assert.equal(repaymentPage.total,2);
  const repaymentCsv=await call<string>('export?search=CC+Repay');
  assert.match(repaymentCsv,/"Debit · CC Repay","240","First bank"/);
  assert.match(repaymentCsv,/"Credit · CC Repay","240","OneCard"/);
  await call('entries/'+repay.id,'DELETE',{version:repay.version});
  assert.deepEqual(transactionRows(await call<Ledger>('ledger'),{search:'CC Repay'}),[]);
  await call('preferences/methods','POST',{name:'HDFC Debit Card',kind:'card'});
  const debitMethod=(await call<Ledger>('ledger')).methods.find(item=>item.name==='HDFC Debit Card')!;
  const debitCardSpend=await add({methodId:debitMethod.id,amount:500,accountId:a.id,merchant:'Debit card purchase'});
  assert.equal(debitCardSpend.accountId,a.id);
  await call('entries','POST',{...input,methodId:debitMethod.id,accountId:null,requestId:randomUUID()},400);
  await call('entries/'+debitCardSpend.id,'DELETE',{version:debitCardSpend.version});
  assert.equal(ledger.entries.length,6);
  assert.deepEqual(accountBalance(ledger.accounts[0],ledger.entries,date),{balance:1100,review:1});
  assert.deepEqual(accountBalance(ledger.accounts[1],ledger.entries,date),{balance:40000,review:0});
  const filtered=filterEntries(ledger,{start:date,end:date});
  assert.equal(summarize(filtered).spending,88900);
  assert.equal(summarize(filtered).gross,98900);
  const salary=initial.categories.find(c=>c.name==='Salary')!.id;
  const credit=await add({kind:'credit',amount:50000,categoryId:salary,methodId:null,merchant:'Test income'});
  assert.equal(credit.methodId,null);
  assert.equal(credit.accountId,a.id);
  assert.equal(summarize((await call<Ledger>('ledger')).entries).income,50000);
  await call('entries/'+credit.id,'DELETE',{version:credit.version});
  assert.equal(summarize(ledger.entries.filter(x=>x.kind==='refund')).spending,-10000);
  const page=await call<{total:number;summary:{spending:number}}>('entries?start='+date+'&end='+date+'&search=Swiggy');
  assert.equal(page.total,2);
  assert.equal(page.summary.spending,24900);
  const csv=await call<string>('export?start='+date+'&end='+date+'&search=Swiggy');
  assert.match(csv,/Swiggy/);
  assert.doesNotMatch(csv,/Zepto/);
  await request('entries/'+saved.id,'GET',undefined,other.access,404);
  await request('entries','POST',{...input,requestId:randomUUID()},other.access,400);
  const updated=await call<Entry>('entries/'+saved.id,'PATCH',{...input,version:saved.version,note:'Lunch with family'});
  assert.equal(updated.version,2);
  await request('entry-notes/'+saved.id,'PATCH',{version:updated.version,note:'Other account'},other.access,404);
  await call('entry-notes/'+saved.id,'PATCH',{version:saved.version,note:'Stale note'},409);
  await call('entry-notes/'+saved.id,'PATCH',{version:updated.version,note:'x'.repeat(501)},400);
  const noted=await call<Entry>('entry-notes/'+saved.id,'PATCH',{version:updated.version,note:'Lunch with family\nPaid online'});
  assert.deepEqual(noted,{...updated,note:'Lunch with family\nPaid online',version:3});
  await call('entries/'+saved.id,'PATCH',{...input,version:saved.version},409);
  await call('entries/'+saved.id,'DELETE',{version:noted.version},409);
  await call('entries/'+refund.id,'DELETE',{version:refund.version});
  await call('entries/'+saved.id,'DELETE',{version:noted.version});
  const next=await request<{refresh:string;access:string}>('auth/refresh','POST',{refresh:login.refresh});
  await request('auth/refresh','POST',{refresh:login.refresh},undefined,401);
  await call('ledger','GET',undefined,401);
  const {codes}=await request<{codes:string[]}>('auth/codes','POST',{current:credentials.password},next.access);
  const newPassword='a-different-private-password';
  await request('auth/recover','POST',{username:credentials.username,password:newPassword,code:codes[0]});
  await request('auth/recover','POST',{username:credentials.username,password:newPassword,code:codes[0]},undefined,401);
  await request('ledger','GET',undefined,next.access,401);
  const recovered=await request<{access:string}>('auth/sign-in','POST',{...credentials,password:newPassword});
  const restored=await request<Ledger>('ledger','GET',undefined,recovered.access);
  assert.equal(restored.entries.length,4);
  await request('auth/sign-out','POST',{},recovered.access);
  await request('ledger','GET',undefined,recovered.access,401);
});
test('Day totals show spending, hide empty credit and skip CC repayment postings',()=>{
  const base={amount:0,date:'2026-12-10',accountId:'a',destinationId:null,categoryId:null,methodId:null,merchant:'',note:'',refundId:null,reference:'',version:1,created:''};
  const row=(id:string,kind:TransactionRow['kind'],amount:number,extra:Partial<TransactionRow>={}):TransactionRow=>({...base,id,kind,amount,...extra});
  const spendOnly=[row('1','debit',25000),row('2','debit',1050),row('3','transfer',90000)];
  assert.deepEqual(dayTotals(spendOnly),{spent:26050,received:0,count:3});
  const mixed=[...spendOnly,row('4','credit',500000),row('5','debit',300000,{repaymentSide:'bank'}),row('5','credit',300000,{repaymentSide:'card'})];
  assert.deepEqual(dayTotals(mixed),{spent:26050,received:500000,count:6});
});
test('Greeting follows the time of day in India',()=>{
  assert.equal(greeting(new Date('2026-12-11T00:30:00Z')),'Good Morning');   // 6:00 am IST
  assert.equal(greeting(new Date('2026-12-11T06:29:00Z')),'Good Morning');   // 11:59 am IST
  assert.equal(greeting(new Date('2026-12-11T06:30:00Z')),'Good Afternoon'); // 12:00 pm IST
  assert.equal(greeting(new Date('2026-12-11T11:29:00Z')),'Good Afternoon'); // 4:59 pm IST
  assert.equal(greeting(new Date('2026-12-11T11:30:00Z')),'Good Evening');   // 5:00 pm IST
  assert.equal(greeting(new Date('2026-12-11T16:29:00Z')),'Good Evening');   // 9:59 pm IST
  assert.equal(greeting(new Date('2026-12-11T16:30:00Z')),'Good Night');     // 10:00 pm IST
  assert.equal(greeting(new Date('2026-12-11T20:30:00Z')),'Good Night');     // 2:00 am IST
  assert.equal(greeting(new Date('2026-12-11T23:29:00Z')),'Good Night');     // 4:59 am IST
  assert.equal(greeting(new Date('2026-12-11T23:30:00Z')),'Good Morning');   // 5:00 am IST
});
test('Search finds entries by amount',()=>{
  const base={date:'2026-12-10',accountId:'a',destinationId:null,categoryId:null,methodId:null,merchant:'',note:'',refundId:null,reference:'',version:1,created:''};
  const entries=[{...base,id:'1',kind:'debit' as const,amount:84900,merchant:'Swiggy'},{...base,id:'2',kind:'debit' as const,amount:160000,merchant:'HP Petrol'},
    {...base,id:'3',kind:'debit' as const,amount:160050,merchant:'Shell'},{...base,id:'4',kind:'credit' as const,amount:4500000,merchant:'Salary'}];
  const ledger:Ledger={accounts:[],categories:[],methods:[],entries,defaultId:null};
  const find=(search:string)=>filterEntries(ledger,{search}).map(row=>row.merchant).sort();
  assert.deepEqual(find('849'),['Swiggy']);
  assert.deepEqual(find('₹849'),['Swiggy']);
  assert.deepEqual(find('1,600'),['HP Petrol','Shell']);
  assert.deepEqual(find('1600.50'),['Shell']);
  assert.deepEqual(find('45000'),['Salary']);
  assert.deepEqual(find('swig'),['Swiggy']);
  assert.equal(amountQuery('Swiggy'),null);
});
test('Monthly summary compares with the same days last month',()=>{
  const base={accountId:'a',destinationId:null,methodId:null,merchant:'',note:'',refundId:null,reference:'',version:1,created:''};
  const row=(id:string,date:string,kind:'debit'|'credit'|'refund',amount:number,categoryId:string|null,merchant='')=>({...base,id,date,kind,amount,categoryId,merchant});
  const ledger:Ledger={accounts:[],methods:[],defaultId:null,categories:[
    {id:'food',name:'Food',kind:'debit',color:'#fff',archived:false},{id:'fuel',name:'Petrol',kind:'debit',color:'#fff',archived:false}],entries:[
    row('1','2026-12-03','debit',60000,'food','Swiggy'),row('2','2026-12-10','debit',150000,'fuel','HP'),row('3','2026-12-11','refund',10000,'food'),
    row('4','2026-12-01','credit',4500000,null,'Salary'),row('5','2026-12-12','debit',999900,'food','Future'),
    row('6','2026-11-05','debit',100000,'food'),row('7','2026-11-25','debit',300000,'fuel')]};
  const summary=monthSummary(ledger,'2026-12-11');
  assert.equal(summary.spent,200000);        // 600 + 1,500 − 100 refund
  assert.equal(summary.sameDays,100000);     // 1–11 Nov
  assert.equal(summary.lastTotal,400000);    // all of Nov
  assert.equal(summary.change,100);
  assert.deepEqual(summary.topCategory,{id:'fuel',amount:150000,share:75});
  assert.equal(summary.biggest?.merchant,'HP');
  // 31 March is compared with 1–28 February.
  assert.equal(monthSummary({...ledger,entries:[]},'2027-03-31').sameDays,0);
  assert.equal(monthSummary({...ledger,entries:[]},'2027-03-31').change,null);
});
test('Monthly statement lists the month and escapes text',async()=>{
  const {statementHtml,monthRange,recentMonths}=await import('../shared/statement');
  assert.deepEqual(monthRange('2026-02'),{start:'2026-02-01',end:'2026-02-28'});
  assert.deepEqual(recentMonths('2026-01-15',3),['2026-01','2025-12','2025-11']);
  const base={accountId:'a',destinationId:null,methodId:null,categoryId:'food',note:'',refundId:null,reference:'R',version:1,created:''};
  const ledger:Ledger={methods:[],defaultId:'a',accounts:[{id:'a',name:'HDFC',suffix:'',opening:100000,opened:'2026-01-01',archived:false,version:1}],
    categories:[{id:'food',name:'Food',kind:'debit',color:'#fff',archived:false}],
    entries:[{...base,id:'1',date:'2026-12-05',kind:'debit',amount:84900,merchant:'<Swiggy & Co>'},{...base,id:'2',date:'2026-11-30',kind:'debit',amount:5000,merchant:'Old'}]};
  const html=statementHtml(ledger,'2026-12','2026-12-11');
  assert.match(html,/Statement · December 2026/);
  assert.match(html,/&lt;Swiggy &amp; Co&gt;/);
  assert.doesNotMatch(html,/<Swiggy/);
  assert.doesNotMatch(html,/>Old</);
  assert.match(html,/1 transaction</);
});
test('Banks can be reordered and a credit card can be added with its details',async()=>{
  const db=await localDatabase();
  const send=handler(db);
  const credentials={username:'order-tester@example.test',password:'local-test-only-password'};
  await db.transaction(tx=>createPrivateUser(tx,credentials.username,credentials.password));
  const login=await (await send(new Request('http://localhost/v1/auth/sign-in',{method:'POST',body:JSON.stringify(credentials)}))).json();
  async function call<T>(path:string,method='GET',data?:object,status=200):Promise<T> {
    const response=await send(new Request('http://localhost/v1/'+path,{method,body:data?JSON.stringify(data):undefined,headers:{Authorization:'Bearer '+login.access}}));
    const result=await response.json();
    assert.equal(response.status,status,result?.error??path);
    return result as T;
  }
  const date=today();
  for(const name of ['Zeta Bank','Alpha Bank','Mid Bank'])await call('accounts','POST',{name,opening:100000,opened:date});
  let ledger=await call<Ledger>('ledger');
  assert.deepEqual(ledger.accounts.map(a=>a.name),['Zeta Bank','Alpha Bank','Mid Bank']); // new banks are added at the end
  const [zeta,alpha]=ledger.accounts;
  await call('preferences/order','POST',{list:'accounts',id:alpha.id,neighborId:zeta.id,direction:-1});
  ledger=await call<Ledger>('ledger');
  assert.deepEqual(ledger.accounts.map(a=>a.name),['Alpha Bank','Zeta Bank','Mid Bank']);
  // A stale move is refused.
  await call('preferences/order','POST',{list:'accounts',id:alpha.id,neighborId:zeta.id,direction:-1},409);

  const added=await call<{id:string}>('preferences/methods','POST',{name:'SBI Cashback',kind:'card',card:{limit:15000000,consumed:250000,billingDay:18}});
  ledger=await call<Ledger>('ledger');
  const card=ledger.methods.find(m=>m.id===added.id);
  assert.equal(card?.card?.limit,15000000);
  assert.equal(card?.card?.billingDay,18);
  assert.equal(cardConsumed(card!,cardActivity(ledger.entries,card!.id)),250000);
  // Card details only apply to credit cards, and the limit must be positive.
  await call('preferences/methods','POST',{name:'Wallet',kind:'cash',card:{limit:100,consumed:0,billingDay:null}},400);
  await call('preferences/methods','POST',{name:'Bad Card',kind:'card',card:{limit:0,consumed:0,billingDay:null}},400);
  await db.close();
});
test('AI drafts an entry from a note or photo without saving anything',async()=>{
  const {draftEntry,toDraft}=await import('../server/ai');
  const db=await localDatabase();
  let sent:{url:string;body:any;key:string|null}|null=null;
  let reply:unknown={kind:'debit',amount_rupees:450,date:null,merchant:'swiggy',category:'food',payment_method:'UPI',bank:'HDFC',to_bank:null,note:'Dinner'};
  let status=200;
  const fakeFetch=(async(url:string,init:RequestInit)=>{
    sent={url,body:JSON.parse(init.body as string),key:new Headers(init.headers).get('x-goog-api-key')};
    return new Response(JSON.stringify(status===200?{candidates:[{content:{parts:[{text:JSON.stringify(reply)}]}}]}:{error:{}}),{status});
  }) as unknown as typeof fetch;
  const send=handler(db,{ai:{key:'test-key',fetch:fakeFetch}});
  const credentials={username:'ai-tester@example.test',password:'local-test-only-password'};
  await db.transaction(tx=>createPrivateUser(tx,credentials.username,credentials.password));
  const login=await (await send(new Request('http://localhost/v1/auth/sign-in',{method:'POST',body:JSON.stringify(credentials)}))).json();
  const call=async(path:string,method='GET',data?:object)=>{
    const response=await send(new Request('http://localhost/v1/'+path,{method,body:data?JSON.stringify(data):undefined,headers:{Authorization:'Bearer '+login.access}}));
    return {status:response.status,body:await response.json()};
  };
  await call('accounts','POST',{name:'HDFC Savings',opening:100000,opened:today()});
  const ledger:Ledger=(await call('ledger')).body;
  const food=ledger.categories.find(x=>x.name==='Food')!, upi=ledger.methods.find(x=>x.name==='UPI')!;

  const draft=await call('ai/draft','POST',{text:'450 swiggy upi'});
  assert.equal(draft.status,200);
  assert.deepEqual({...draft.body},{kind:'debit',amount:45000,date:null,merchant:'swiggy',categoryId:food.id,methodId:upi.id,accountId:ledger.accounts[0].id,destinationId:null,note:'Dinner'});
  assert.equal(sent!.key,'test-key');
  assert.match(sent!.url,/gemini-3\.5-flash-lite:generateContent$/);
  assert.match(sent!.body.contents[0].parts[0].text,/User note: 450 swiggy upi/);
  assert.equal((await call('ledger')).body.entries.length,ledger.entries.length); // nothing was saved

  // A photo is passed along as inline data; a large one is accepted up to the limit.
  const photo='A'.repeat(300_000);
  assert.equal((await call('ai/draft','POST',{image:{data:photo,mimeType:'image/jpeg'}})).status,200);
  assert.equal(sent!.body.contents[0].parts[1].inline_data.data.length,300_000);
  assert.equal((await call('ai/draft','POST',{image:{data:photo,mimeType:'application/pdf'}})).status,400);
  assert.equal((await call('ai/draft','POST',{})).status,400);

  // Invalid values from Gemini are dropped instead of guessed.
  const loose=toDraft({kind:'credit',amount_rupees:-5,date:'2999-01-01',merchant:'  Big   Corp ',category:'Unknown',payment_method:'UPI',bank:'Nope'},ledger,'2026-12-11');
  assert.deepEqual([loose.amount,loose.date,loose.merchant,loose.categoryId,loose.methodId,loose.accountId],[null,null,'Big Corp',null,null,null]);

  // Clear errors when Gemini fails or the key is missing.
  status=429; assert.equal((await call('ai/draft','POST',{text:'450'})).status,429);
  status=404; const missing=await call('ai/draft','POST',{text:'450'});
  assert.equal(missing.status,502); assert.match(missing.body.error,/GEMINI_MODEL/);
  const noKey=await draftEntry({},ledger,{text:'450'}).catch(error=>error);
  assert.equal(noKey.status,503);
  await db.close();
});
test('Siri can log one debit, speak the result and keep its key limited to expense logging',async()=>{
  const db=await localDatabase();
  try{
    const send=handler(db);
    const credentials={username:'siri-tester@example.test',password:'local-test-only-password'};
    await db.transaction(tx=>createPrivateUser(tx,credentials.username,credentials.password));
    const request=async(path:string,method='GET',body?:object,token?:string)=>{
      const response=await send(new Request('http://localhost/v1/'+path,{method,body:body&&JSON.stringify(body),headers:token?{Authorization:`Bearer ${token}`}:{}}));
      return {status:response.status,body:response.headers.get('Content-Type')?.includes('json')?await response.json():await response.text()};
    };
    const {body:login}=await request('auth/sign-in','POST',credentials);
    const keyRequest={enabled:true,current:credentials.password};
    assert.equal((await request('siri/key','POST',{...keyRequest,current:'incorrect'},login.access)).status,403);
    const {body:{key}}=await request('siri/key','POST',keyRequest,login.access);
    assert.match(key,/^lbs_/);
    assert.deepEqual((await request('siri/key','GET',undefined,login.access)).body,{enabled:true});
    assert.equal((await request('ledger','GET',undefined,key)).status,401);
    assert.equal((await request('auth/refresh','POST',{refresh:key})).status,401);
    const expense={spoken:'80rs for chai, paid by HDFC CC.',run:'2026-12-15T09:00:00Z'};
    assert.equal((await request('siri/expense','POST',expense,login.access)).status,401);
    const saved=await request('siri/expense','POST',expense,key);
    assert.equal(saved.status,200);
    assert.match(saved.body,/^Logged ₹80 for chai using HDFC CC under Food\.$/);
    assert.deepEqual(await request('siri/expense','POST',expense,key),saved);
    const unknown=await request('siri/expense','POST',{...expense,spoken:'80 rupees for chai paid by HDFC'},key);
    assert.match(unknown.body,/^Nothing saved.*full payment method/);
    const invalid=await request('siri/expense','POST',{...expense,spoken:'80.555 for chai paid by HDFC CC'},key);
    assert.match(invalid.body,/^Nothing saved.*valid amount/);
    const {body:ledger}=await request('ledger','GET',undefined,login.access);
    assert.equal(ledger.entries.length,1);
    assert.equal(ledger.entries[0].accountId,null);
    assert.equal(ledger.entries[0].amount,8000);
    assert.equal(ledger.methods.find((m:Ledger['methods'][number])=>m.id===ledger.entries[0].methodId).name,'HDFC CC');
    const {body:{key:replacement}}=await request('siri/key','POST',keyRequest,login.access);
    assert.equal((await request('siri/expense','POST',expense,key)).status,401);
    const spoken=await request('siri/expense','POST',{...expense,spoken:'eighty rupees for chai paid by HDFC credit card',run:'2026-12-15T09:00:05Z'},replacement);
    assert.match(spoken.body,/^Logged ₹80/);
    const noDictation=await request('siri/expense','POST',{run:expense.run},replacement);
    assert.match(noDictation.body,/^Nothing saved\. No dictation received/);
    const withoutTimestamp={spoken:['81 rupees for chai paid by HDFC CC']};
    const savedWithoutTimestamp=await request('siri/expense','POST',withoutTimestamp,replacement);
    assert.match(savedWithoutTimestamp.body,/^Logged ₹81/);
    assert.deepEqual(await request('siri/expense','POST',{...withoutTimestamp,run:{}},replacement),savedWithoutTimestamp);
    const raw=async(body:string)=>send(new Request('http://localhost/v1/siri/expense-text',{
      method:'POST',body,headers:{Authorization:`Bearer ${replacement}`,'Content-Type':'application/octet-stream'},
    }));
    assert.match(await (await raw('')).text(),/No expense text received/);
    const rawSaved=await raw('82rs for chai paid by hdfc cc');
    assert.equal(rawSaved.status,200);
    assert.match(await rawSaved.text(),/^Logged ₹82 for chai using HDFC CC under Food\./);
    assert.equal((await request('ledger','GET',undefined,login.access)).body.entries.length,4);
    await request('accounts','POST',{name:'HDFC Savings',opening:100000,opened:today()},login.access);
    await request('accounts','POST',{name:'BOI',opening:100000,opened:today()},login.access);
    const cases=[
      ['27rs for so and so','Logged ₹27 for so and so using Cash under Other.'],
      ['450 for amazon shopping','Logged ₹450 for amazon shopping using Cash under Shopping.'],
      ['450 Amazon shopping HDFC CC','Logged ₹450 for Amazon shopping using HDFC CC under Shopping.'],
      ['spent twenty seven on snacks','Logged ₹27 for snacks using Cash under Food.'],
      ['bought groceries for two hundred and thirty-five rupees via PhonePe','Logged ₹235 for groceries using UPI from HDFC Savings under Groceries.'],
      ['received salary of ₹45,000 into HDFC Savings','Logged ₹45,000 credit for salary to HDFC Savings under Salary.'],
      ['I received 500 in my HDFC bank account','Logged ₹500 credit to HDFC Savings under Other income.'],
      ['500 was credited into Bank of India','Logged ₹500 credit to BOI under Other income.'],
      ['credit 999 BOI','Logged ₹999 credit to BOI under Other income.'],
      ['transfer 500 from HDFC Savings to BOI','Logged ₹500 transfer from HDFC Savings to BOI.'],
      ['transferred 750 from HDFC to Bank of India','Logged ₹750 transfer from HDFC Savings to BOI.'],
      ['moved 900 to my HDFC account from BOI','Logged ₹900 transfer from BOI to HDFC Savings.'],
      ['1200 BOI to HDFC','Logged ₹1,200 transfer from BOI to HDFC Savings.'],
      ['got a refund of 99 from Amazon to HDFC CC','Logged ₹99 refund for Amazon on HDFC CC under Shopping.'],
      ['paid my HDFC CC bill of ₹2,000 from BOI','Logged ₹2,000 cc repay on HDFC CC from BOI.'],
      ['paid electricity bill 700 via Cash','Logged ₹700 for electricity bill using Cash under Bills.'],
    ];
    for(const [phrase,message] of cases)assert.equal(await (await raw(phrase)).text(),message,phrase);
    assert.match(await (await raw('transfer 500 to BOI')).text(),/Nothing saved.*both banks/);
    assert.match(await (await raw('transfer 500 from HDFC Bank to HDFC Savings')).text(),/Nothing saved.*different banks/);
    assert.match(await (await raw('credit 500 into unknown bank')).text(),/Nothing saved.*bank you mean/);
    assert.match(await (await raw('450 for petrol and 80 for chai')).text(),/Nothing saved.*one transaction/);
    assert.equal((await request('ledger','GET',undefined,login.access)).body.entries.length,20);
    assert.deepEqual((await request('siri/key','POST',{...keyRequest,enabled:false},login.access)).body,{enabled:false});
    assert.equal((await request('siri/expense','POST',expense,replacement)).status,401);
  }finally{await db.close();}
});
test('AI drafts become ready-to-save entries, or ask for what is missing',()=>{
  const ledger:Ledger={defaultId:'hdfc',entries:[],
    accounts:[{id:'hdfc',name:'HDFC Savings',suffix:'',opening:0,opened:'2026-01-01',archived:false,version:1},{id:'icici',name:'ICICI',suffix:'',opening:0,opened:'2026-01-01',archived:false,version:1}],
    categories:[{id:'food',name:'Food',kind:'debit',color:'#fff',archived:false},{id:'salary',name:'Salary',kind:'credit',color:'#fff',archived:false}],
    methods:[{id:'upi',name:'UPI',kind:'bank',archived:false},{id:'cc',name:'HDFC CC',kind:'card',archived:false}]};
  const base={kind:'debit' as const,amount:45000,date:null,merchant:'Swiggy',categoryId:'food',methodId:'cc',accountId:null,destinationId:null,note:'Chicken and naan'};
  // "450rs paid for swiggy using hdfc cc for chicken and naan": a credit card spend needs no bank.
  assert.deepEqual(entryFromDraft(base,ledger,'2026-12-11'),{input:{kind:'debit',amount:45000,date:'2026-12-11',accountId:null,destinationId:null,
    categoryId:'food',methodId:'cc',merchant:'Swiggy',note:'Chicken and naan',refundId:null}});
  // UPI comes from a bank: the default bank is used when none was named.
  assert.equal((entryFromDraft({...base,methodId:'upi'},ledger) as {input:EntryInput}).input.accountId,'hdfc');
  // Salary lands in the default bank with the income category.
  const salary=entryFromDraft({...base,kind:'credit',categoryId:null,methodId:null},ledger) as {input:EntryInput};
  assert.deepEqual([salary.input.accountId,salary.input.categoryId,salary.input.methodId],['hdfc','salary',null]);
  // Missing pieces are reported instead of guessed.
  assert.deepEqual(entryFromDraft({...base,amount:null},ledger),{missing:'the amount'});
  assert.deepEqual(entryFromDraft({...base,kind:'transfer',accountId:'hdfc',destinationId:null},ledger),{missing:'the receiving bank'});
  assert.equal((entryFromDraft({...base,kind:'transfer',accountId:'hdfc',destinationId:'icici'},ledger) as {input:EntryInput}).input.destinationId,'icici');
  // A future date from the AI falls back to today.
  assert.equal((entryFromDraft({...base,date:'2999-01-01'},ledger,'2026-12-11') as {input:EntryInput}).input.date,'2026-12-11');
});
test('AI can log a credit card bill payment',()=>{
  const ledger:Ledger={defaultId:'hdfc',entries:[],
    accounts:[{id:'hdfc',name:'HDFC Savings',suffix:'',opening:0,opened:'2026-01-01',archived:false,version:1}],
    categories:[{id:'food',name:'Food',kind:'debit',color:'#fff',archived:false}],
    methods:[{id:'upi',name:'UPI',kind:'bank',archived:false},{id:'cc',name:'HDFC CC',kind:'card',archived:false}]};
  const bill={kind:'settlement' as const,amount:1500000,date:null,merchant:'HDFC',categoryId:'food',methodId:null,accountId:null,destinationId:null,note:''};
  // With one credit card it is picked automatically; the default bank pays; no category or merchant.
  assert.deepEqual(entryFromDraft(bill,ledger,'2026-12-11'),{input:{kind:'settlement',amount:1500000,date:'2026-12-11',accountId:'hdfc',destinationId:null,
    categoryId:null,methodId:'cc',merchant:'',note:'',refundId:null}});
  // With two cards and none named, Jateen is asked which card.
  const two={...ledger,methods:[...ledger.methods,{id:'one',name:'OneCard',kind:'card' as const,archived:false}]};
  assert.deepEqual(entryFromDraft(bill,two),{missing:'which credit card was paid'});
});
test('AI shows Google’s reason and retries once when Gemini is overloaded',async()=>{
  const {draftEntry}=await import('../server/ai');
  const ledger:Ledger={accounts:[],categories:[],methods:[],entries:[],defaultId:null};
  const replies=[{status:503,body:{error:{message:'The model is overloaded.'}}},{status:503,body:{error:{message:'The model is overloaded.'}}}];
  let calls=0;
  const fake=(async()=>{const reply=replies[Math.min(calls++,replies.length-1)];return new Response(JSON.stringify(reply.body),{status:reply.status});}) as unknown as typeof fetch;
  const error=await draftEntry({key:'k',fetch:fake},ledger,{text:'450'}).catch(e=>e);
  assert.equal(calls,2);
  assert.equal(error.status,503);
  assert.match(error.message,/503: The model is overloaded/);
  calls=0; replies.splice(0,2,{status:503,body:{error:{message:'busy'}}},{status:200,body:{candidates:[{content:{parts:[{text:'{"kind":"debit","amount_rupees":450,"merchant":"","note":""}'}]}}]} as any});
  const ok=await draftEntry({key:'k',fetch:fake},ledger,{text:'450'});
  assert.equal(ok.amount,45000);
  const denied=await draftEntry({key:'k',fetch:(async()=>new Response(JSON.stringify({error:{message:'API key not valid.'}}),{status:400})) as unknown as typeof fetch},ledger,{text:'450'}).catch(e=>e);
  assert.match(denied.message,/rejected.*API key not valid/);
});
test('AI switches to the fallback model when the main one is overloaded',async()=>{
  const {draftEntry}=await import('../server/ai');
  const ledger:Ledger={accounts:[],categories:[],methods:[],entries:[],defaultId:null};
  const urls:string[]=[];
  const fake=(async(url:string)=>{
    urls.push(url);
    if(url.includes('gemini-3.5-flash-lite'))return new Response(JSON.stringify({error:{message:'This model is currently experiencing high demand.'}}),{status:503});
    return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'{"kind":"debit","amount_rupees":450,"merchant":"Swiggy","note":""}'}]}}]}),{status:200});
  }) as unknown as typeof fetch;
  const draft=await draftEntry({key:'k',fetch:fake},ledger,{text:'450 swiggy'});
  assert.equal(draft.amount,45000);
  assert.equal(urls.length,2);
  assert.match(urls[0],/gemini-3\.5-flash-lite/);
  assert.match(urls[1],/gemini-flash-latest/);
});
test('AI listens to a voice note and returns what it heard',async()=>{
  const {draftEntry}=await import('../server/ai');
  const ledger:Ledger={accounts:[],categories:[],methods:[],entries:[],defaultId:null};
  let sent:any=null;
  const fake=(async(_url:string,init:RequestInit)=>{sent=JSON.parse(init.body as string);
    return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'{"kind":"debit","amount_rupees":450,"merchant":"Swiggy","note":"Chicken and naan","heard":"Paid four fifty for Swiggy on HDFC credit card for chicken and naan"}'}]}}]}),{status:200});}) as unknown as typeof fetch;
  const draft=await draftEntry({key:'k',fetch:fake},ledger,{audio:{data:'UklGRg'+'A'.repeat(2000),mimeType:'audio/wav'}});
  assert.equal(draft.amount,45000);
  assert.equal(draft.heard,'Paid four fifty for Swiggy on HDFC credit card for chicken and naan');
  assert.equal(sent.contents[0].parts[1].inline_data.mime_type,'audio/wav');
  assert.match(sent.contents[0].parts[0].text,/listen to the recording/);
  const bad=await draftEntry({key:'k',fetch:fake},ledger,{audio:{data:'AAAA',mimeType:'video/mp4'}}).catch(e=>e);
  assert.equal(bad.status,400);
});
test('AI gives up within its time budget when Gemini is slow',async()=>{
  const {draftEntry}=await import('../server/ai');
  const ledger:Ledger={accounts:[],categories:[],methods:[],entries:[],defaultId:null};
  let calls=0;
  let recovered=false;
  const slow:typeof fetch=async(_url,init)=>{
    calls++;
    if(recovered&&calls===2)return Response.json({candidates:[{content:{parts:[{text:'{"kind":"debit","amount_rupees":450}'}]}}]});
    return new Promise((_,fail)=>init?.signal?.addEventListener('abort',()=>fail(init.signal!.reason),{once:true}));
  };
  const started=Date.now();
  const keepAlive=setInterval(()=>{},100); // the timeout timers alone don't keep the test runner waiting
  try{
    const error=await draftEntry({key:'k',fetch:slow,budgetMs:500},ledger,{text:'450'}).catch(e=>e);
    assert.ok(Date.now()-started<2000);
    assert.equal(calls,2);
    assert.equal(error.status,504);
    assert.match(error.message,/took too long/);
    calls=0;
    recovered=true;
    const draft=await draftEntry({key:'k',fetch:slow,budgetMs:500},ledger,{text:'450'});
    assert.equal(calls,2);
    assert.equal(draft.amount,45000);
  }finally{clearInterval(keepAlive);}
});
test('Ask your ledger answers with exact numbers and explains what it can’t answer',async()=>{
  const {answerQuestion,periodLabel}=await import('../shared/ask');
  const base={destinationId:null,refundId:null,reference:'R',version:1,created:'2026-12-01T00:00:00Z',note:''};
  const ledger:Ledger={defaultId:'hdfc',
    accounts:[{id:'hdfc',name:'HDFC Savings',suffix:'',opening:10000000,opened:'2026-01-01',archived:false,version:1}],
    categories:[{id:'food',name:'Food',kind:'debit',color:'#fff',archived:false},{id:'fuel',name:'Petrol',kind:'debit',color:'#fff',archived:false},{id:'sal',name:'Salary',kind:'credit',color:'#fff',archived:false}],
    methods:[{id:'upi',name:'UPI',kind:'bank',archived:false},{id:'cc',name:'HDFC CC',kind:'card',archived:false,card:{limit:10000000,consumed:0,billingDay:18,version:1,activityAtSave:0}}],
    entries:[
      {...base,id:'1',date:'2026-12-03',kind:'debit',amount:45000,merchant:'Swiggy',categoryId:'food',methodId:'cc',accountId:null},
      {...base,id:'2',date:'2026-12-05',kind:'debit',amount:85000,merchant:'Swiggy',categoryId:'food',methodId:'upi',accountId:'hdfc'},
      {...base,id:'3',date:'2026-12-08',kind:'debit',amount:160000,merchant:'HP Petrol',categoryId:'fuel',methodId:'upi',accountId:'hdfc'},
      {...base,id:'4',date:'2026-12-01',kind:'credit',amount:4500000,merchant:'Salary',categoryId:'sal',methodId:null,accountId:'hdfc'},
      {...base,id:'5',date:'2026-11-20',kind:'debit',amount:99900,merchant:'Amazon',categoryId:null,methodId:'cc',accountId:null},
    ]};
  const q=(over:object)=>({metric:'spent',start:null,end:null,category:null,merchant:null,payment_method:null,bank:null,...over}) as any;
  const now='2026-12-11';
  assert.equal(periodLabel('2026-12-01','2026-12-31',now),'in December 2026');
  assert.equal(periodLabel('2026-12-01','2026-12-11',now),'this month (1 Dec – 11 Dec)');

  const dec=answerQuestion(q({start:'2026-12-01',end:'2026-12-31'}),ledger,now);
  assert.equal(dec.answer,'You spent ₹2,900.00 this month (1 Dec – 11 Dec).'); // a future end date is capped at today
  const swiggy=answerQuestion(q({merchant:'swiggy'}),ledger,now);
  assert.match(swiggy.answer,/You spent ₹1,300\.00 on swiggy this month/);
  assert.equal(swiggy.items.length,2);
  // "Swiggy" asked as a category is searched as a merchant instead.
  assert.match(answerQuestion(q({category:'Swiggy'}),ledger,now).answer,/₹1,300\.00 on Swiggy/);
  assert.match(answerQuestion(q({category:'food'}),ledger,now).answer,/₹1,300\.00 on Food/);
  const biggest=answerQuestion(q({metric:'biggest',start:'2026-12-01',end:'2026-12-11'}),ledger,now);
  assert.match(biggest.answer,/biggest expense .* was ₹1,600\.00 at HP Petrol on 8 Dec 2026/);
  const card=answerQuestion(q({metric:'card_used',payment_method:'hdfc card'}),ledger,now);
  assert.equal(card.answer,'HDFC CC: ₹1,449.00 used of ₹1,00,000.');
  assert.equal(answerQuestion(q({metric:'received'}),ledger,now).answer,'You received ₹45,000.00 this month (1 Dec – 11 Dec).');
  assert.match(answerQuestion(q({metric:'balance',bank:'hdfc'}),ledger,now).answer,/HDFC Savings balance is ₹1,42,550\.00/);
  // Clear, polite replies when it can't answer.
  const none=answerQuestion(q({merchant:'Zomato'}),ledger,now);
  assert.equal(none.answer,'No spending on Zomato this month (1 Dec – 11 Dec).');
  const noCard=answerQuestion(q({metric:'card_used',payment_method:'SBI'}),ledger,now);
  assert.equal(noCard.understood,false); assert.match(noCard.answer,/couldn’t find a credit card called “SBI”/); assert.match(noCard.detail!,/HDFC CC/);
  const off=answerQuestion(q({metric:'unsupported',reason:'I can’t predict the stock market.'}),ledger,now);
  assert.equal(off.understood,false); assert.equal(off.answer,'I can’t predict the stock market.'); assert.match(off.detail!,/Try “How much did I spend/);
});
test('Ask endpoint: Gemini reads the question, the server calculates the answer',async()=>{
  const db=await localDatabase();
  let reply:Record<string,unknown>={};
  let prompt='';
  const fake=(async(_url:string,init:RequestInit)=>{prompt=JSON.parse(init.body as string).contents[0].parts[0].text;
    return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(reply)}]}}]}),{status:200});}) as unknown as typeof fetch;
  const send=handler(db,{ai:{key:'k',fetch:fake}});
  const credentials={username:'ask-tester@example.test',password:'local-test-only-password'};
  await db.transaction(tx=>createPrivateUser(tx,credentials.username,credentials.password));
  const login=await (await send(new Request('http://localhost/v1/auth/sign-in',{method:'POST',body:JSON.stringify(credentials)}))).json();
  const call=async(path:string,method='GET',data?:object)=>{
    const response=await send(new Request('http://localhost/v1/'+path,{method,body:data?JSON.stringify(data):undefined,headers:{Authorization:'Bearer '+login.access}}));
    return {status:response.status,body:await response.json()};
  };
  const date=today();
  const bank=(await call('accounts','POST',{name:'HDFC Savings',opening:1000000,opened:date})).body;
  const ledger:Ledger=(await call('ledger')).body;
  const food=ledger.categories.find(x=>x.name==='Food')!, upi=ledger.methods.find(x=>x.name==='UPI')!;
  for(const [amount,merchant] of [[45000,'Swiggy'],[85000,'Swiggy'],[120000,'DMart']] as const)
    await call('entries','POST',{requestId:randomUUID(),kind:'debit',amount,date,accountId:bank.id,destinationId:null,categoryId:food.id,methodId:upi.id,merchant,note:'',refundId:null});

  reply={metric:'spent',start:null,end:null,category:null,merchant:'Swiggy',payment_method:null,bank:null};
  const swiggy=await call('ai/ask','POST',{text:'how much went on swiggy this month?'});
  assert.equal(swiggy.status,200);
  assert.match(swiggy.body.answer,/You spent ₹1,300\.00 on Swiggy this month/);
  assert.equal(swiggy.body.items.length,2);
  assert.equal(swiggy.body.question,'how much went on swiggy this month?');
  assert.match(prompt,/never answer it yourself/);
  assert.match(prompt,/"Food"/);

  reply={metric:'unsupported',reason:'I can’t give investment advice, but I can show you what you spent.'};
  const off=await call('ai/ask','POST',{text:'which stock should I buy?'});
  assert.equal(off.body.understood,false);
  assert.equal(off.body.answer,'I can’t give investment advice, but I can show you what you spent.');
  assert.match(off.body.detail,/Try “How much did I spend/);

  reply={metric:'banana'};
  assert.equal((await call('ai/ask','POST',{text:'??'})).body.understood,false);
  assert.equal((await call('ai/ask','POST',{})).status,400);
  // Asking never writes anything.
  assert.equal((await call('ledger')).body.entries.length,3);
  await db.close();
});
