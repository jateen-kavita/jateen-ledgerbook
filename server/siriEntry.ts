import {entryKindLabel,inr,isBankPaymentMethod,isCreditCardMethod,parsePaise,today,type Entry,type EntryInput,type Ledger} from '../shared/ledger';
import {check,entryInput} from './records';

const ones='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens='twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const scales=[['crore',10_000_000],['lakh',100_000],['thousand',1_000],['hundred',100]] as const;
const words=[...ones,...tens,...scales.map(([word])=>word)].join('|');
const numericAmount=/(?<![\w.,+\-−])(?:₹\s*|(?:rs\.?|inr)\s+)?(?<value>\d[\d,]*(?:\.\d+)?)(?:\s*(?:rupees?|rs\.?|inr)\b|\s*\/-)?(?![\w.,])/gi;
const spokenAmount=new RegExp(`\\b(?<value>(?:${words})\\b(?:[ -]+(?:and[ -]+)?(?:${words})\\b)*)(?:\\s+rupees?\\b)?`, 'gi');

function wordNumber(value:string):number|null {
  const unit=ones.indexOf(value);
  if(unit>=0)return unit;
  for(const [scale,multiplier] of scales){
    const split=value.match(new RegExp(`^(.+) ${scale}(?: (?:and )?(.+))?$`));
    if(!split)continue;
    const head=wordNumber(split[1]), tail=split[2]?wordNumber(split[2]):0;
    return head!==null&&head>0&&head<100&&tail!==null&&tail<multiplier?head*multiplier+tail:null;
  }
  const [ten,digit,...extra]=value.split(/[ -]+/);
  const decade=tens.indexOf(ten), remainder=digit?ones.indexOf(digit):0;
  return decade>=0&&!extra.length&&(!digit||remainder>0&&remainder<10)?(decade+2)*10+remainder:null;
}

function splitAmount(phrase:string) {
  const numbers=[...phrase.matchAll(numericAmount)];
  const amounts=numbers.length?numbers:[...phrase.matchAll(spokenAmount)];
  check(amounts.length===1,'Say one transaction with a valid amount in rupees.');
  const match=amounts[0];
  const value=match.groups!.value.toLowerCase();
  const digitFormat=/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/;
  const digits=/^\d/.test(value)?digitFormat.test(value)?value.replaceAll(',',''):'':String(wordNumber(value)??'');
  const amount=parsePaise(digits);
  check(amount&&amount>0,'Say a valid amount in rupees.');
  return {amount,description:`${phrase.slice(0,match.index)} ${phrase.slice(match.index+match[0].length)}`.replace(/\s+/g,' ').trim()};
}

const clean=(value:string)=>value.trim().replace(/^[,; ]+|[,; ]+$/g,'');
const name=(value:string)=>clean(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').replace(/creditcard$/,'cc').replace(/debitcard$/,'dc').replace(/savings$/,'saving');
const methodName=(value:string)=>{
  const key=name(value);
  return /^(?:googlepay|gpay|phonepe|paytm|bhim|upi)$/.test(key)?'upi':key;
};
const bankName=(value:string)=>name(value.replace(/\b(?:my|the|banking|accounts?|a\s*\/\s*c)\b/gi,' '))
  .replace(/^bankofindia/,'boi').replace(/bank(?=saving|current|$)/,'');

export function siriEntry(phrase:string,ledger:Ledger):EntryInput {
  const day=new Date();
  const date=/\byesterday\b/i.test(phrase)?today(new Date(day.getTime()-86400000)):today(day);
  const command=phrase.normalize('NFKC').replace(/[.!?]+$/,'').replace(/^\s*(?:please\s+)?(?:just\s+)?(?:today|yesterday)[, ]+|[, ]+(?:today|yesterday)\s*$/gi,'')
    .replace(/^(?:please\s+)?(?:(?:log|add|record)\s+(?:an?\s+)?(?:expense\s+(?:of\s+)?)?|i\s+)/i,'').trim();
  check(!/^(?:what|how|did|delete|edit|show|list|remember|remind|will)\b/i.test(command)&&!/[;?]|\b(?:and then|tomorrow)\b/i.test(phrase),'Say one transaction that already happened.');
  const {amount,description}=splitAmount(command);
  const methods=ledger.methods.filter(row=>!row.archived);
  const banks=ledger.accounts.filter(row=>!row.archived);
  const defaultBank=banks.find(row=>row.id===ledger.defaultId)??(banks.length===1?banks[0]:undefined);
  function bankMatches(spoken:string){
    const wanted=bankName(spoken);
    const exact=banks.filter(row=>bankName(row.name)===wanted);
    if(exact.length||!wanted)return exact;
    return banks.filter(row=>bankName(row.name).replace(/(?:saving|current)$/,'')===wanted);
  }
  function bank(spoken?:string){
    if(!spoken)return defaultBank;
    const matches=bankMatches(spoken);
    check(matches.length===1,`Say which bank you mean by ${clean(spoken)}. Use the name shown in Accounts.`);
    return matches[0];
  }
  function method(spoken?:string,cardOnly=false){
    const value=spoken?methodName(spoken):'';
    const matches=methods.filter(row=>(!cardOnly||isCreditCardMethod(row))&&methodName(row.name)===value);
    check(matches.length===1,cardOnly?'Say the full credit card name from Ledgerbook.':'Say the full payment method name from Ledgerbook.');
    return matches[0];
  }
  function category(description:string,income=false){
    const choices=ledger.categories.filter(row=>!row.archived&&row.kind===(income?'credit':'debit'));
    const prior=ledger.entries.find(row=>row.kind===(income?'credit':'debit')&&name(row.merchant)===name(description)&&choices.some(choice=>choice.id===row.categoryId));
    const topic=description.toLowerCase();
    const defaultName=income?'otherincome':'other';
    const preferred=income?(/\bsalary\b/.test(topic)?'salary':/\binterest\b/.test(topic)?'interest':defaultName)
      :/\b(?:chai|tea|coffee|snacks?|breakfast|lunch|dinner|swiggy|zomato)\b/.test(topic)?'food'
      :/\b(?:petrol|fuel|diesel)\b/.test(topic)?'petrol'
      :/\b(?:electricity|bills?)\b/.test(topic)?'bills'
      :/\b(?:amazon|shopping)\b/.test(topic)?'shopping':defaultName;
    const found=choices.find(row=>row.id===prior?.categoryId)??choices.find(row=>name(row.name)===name(description))
      ??choices.find(row=>name(row.name)===preferred)??choices.find(row=>name(row.name)===defaultName);
    check(found,`Add an ${income?'Other income':'Other spending'} category in Ledgerbook.`);
    return found;
  }
  const bankLabel=(value:string)=>clean(value.replace(/(?:\s+|^)(?:of|worth|amounting to)\s*$/i,''));
  const from=description.match(/\bfrom (.+?)(?=\s+(?:to|into|in|using|via|with)\s|$)/i)?.[1];
  const to=description.match(/\b(?:to|into) (.+?)(?=\s+from\s|$)/i)?.[1];
  const make=(fields:Partial<EntryInput> & Pick<EntryInput,'kind'>)=>entryInput({amount,date,...fields},ledger);

  const transferLead=/^(?:was\s+)?(?:transfer(?:red)?|mov(?:e|ed))\b\s*/i;
  const transfer=transferLead.test(description);
  const transferDetails=description.replace(transferLead,'');
  const bankPair=transferDetails.match(/^(.+?)\s+(?:to|into|→)\s+(.+)$/i);
  if(transfer||bankPair&&bankMatches(bankLabel(bankPair[1])).length===1&&bankMatches(bankLabel(bankPair[2])).length===1){
    const source=from??bankPair?.[1];
    const destination=to??bankPair?.[2]??description.match(/\bin (.+?)(?=\s+from\s|$)/i)?.[1];
    check(source&&destination,'Say both banks, for example transfer 500 from HDFC Savings to BOI.');
    const sourceBank=bank(bankLabel(source)), destinationBank=bank(bankLabel(destination));
    check(sourceBank&&destinationBank&&sourceBank.id!==destinationBank.id,'Say two different banks for a transfer.');
    return make({kind:'transfer',accountId:sourceBank.id,destinationId:destinationBank.id});
  }
  const repayment=description.match(/^(?:paid|pay|(?:cc\s+)?repay(?:ed)?|repaid|settle(?:d)?)\s+(?:my\s+)?(?:to\s+)?(.+?)(?:\s+bill\b|\s+(?=from\s)|$)/i);
  const repayingCard=/^(?:(?:cc\s+)?repay(?:ed)?|repaid|settle(?:d)?)\b/i.test(description)||
    !!repayment&&/\bbill\b/i.test(description)&&(/\b(?:cc|credit card)\b/i.test(repayment[1])||methods.some(row=>isCreditCardMethod(row)&&methodName(row.name)===methodName(repayment[1])));
  if(repayment&&repayingCard){
    const card=method(repayment[1],true), source=bank(from);
    check(source,'Name the bank you paid the card bill from.');
    return make({kind:'settlement',methodId:card.id,accountId:source.id});
  }
  const paymentClause=/(?:[, ]+)(?:(?:paid\s+(?:by|with|using))|using|via|with|on|by|in(?= cash\b))\s+(.+)$/i;
  if(/\brefund(?:ed)?\b/i.test(description)){
    const payment=description.match(paymentClause);
    const merchant=clean(from??description.replace(/^(?:(?:received|got)\s+(?:a\s+)?)?refund(?:ed)?\b(?:\s+for\s+)?/i,'').replace(/\b(?:to|into|using|via|with)\s+.*$/i,''));
    check(merchant,'Say who refunded you.');
    const namedBank=to?banks.find(row=>name(row.name)===name(to)):undefined;
    const paidVia=payment||!namedBank?method(payment?.[1]??to):method('UPI');
    const account=namedBank??(isBankPaymentMethod(paidVia)?bank():undefined);
    check(!isBankPaymentMethod(paidVia)||account,'Name the bank where you received the refund.');
    return make({kind:'refund',merchant,categoryId:category(merchant).id,methodId:paidVia.id,accountId:account?.id});
  }
  const creditLead=/^(?:(?:was|is)\s+)?(?:received|got|credit(?:ed)?(?!\s+card\b)|income|salary|interest|deposit(?:ed)?|from)\b/i;
  if(creditLead.test(description)||/\b(?:salary|interest)\s+(?:(?:was|got)\s+)?(?:received|credited|deposited)\b/i.test(description)){
    const details=description.replace(/^(?:(?:was|is)\s+)?(?:received|got|credit(?:ed)?|deposited?|income)\b\s*/i,'');
    const bankPhrase=details.match(/(?:^|\s)(?:in|into|to)\s+(.+?)(?=\s+from\s|$)/i);
    const bankSuffix=bankPhrase?undefined:[0,...Array.from(details.matchAll(/\s+/g),part=>part.index+part[0].length)]
      .find(index=>bankMatches(bankLabel(details.slice(index))).length>0);
    const spokenBank=bankPhrase?.[1]??(bankSuffix===undefined?undefined:details.slice(bankSuffix));
    const bankStart=bankPhrase?.index??0;
    const label=clean((bankPhrase?`${details.slice(0,bankStart)} ${details.slice(bankStart+bankPhrase[0].length)}`:details.slice(0,bankSuffix))
      .replace(/^from\s+|\s+(?:(?:was|got)\s+)?(?:of|received|credited|deposited)\s*$/gi,''));
    const account=bank(spokenBank?bankLabel(spokenBank):undefined);
    check(account,'Name the bank where you received the money.');
    return make({kind:'credit',merchant:label,categoryId:category(label,true).id,accountId:account.id});
  }
  const expense=description.replace(/^(?:debit(?:ed)?|spent|paid out|paid|bought)\b\s*/i,'');
  const payment=expense.match(paymentClause);
  const trailingMethod=payment?undefined:[...expense.matchAll(/\s+/g)].find(space=>{
    const suffix=methodName(expense.slice(space.index));
    return methods.some(row=>methodName(row.name)===suffix);
  });
  const namedMethod=payment?.[1]??(trailingMethod?expense.slice(trailingMethod.index):'');
  const suffix=payment?.[1].match(/^(.+?)\s+from\s+(.+)$/i);
  const paidVia=namedMethod?method(suffix?.[1]??namedMethod):methods.find(row=>row.kind==='cash');
  check(paidVia,'Say the payment method you used.');
  const merchant=clean(expense.slice(0,payment?.index??trailingMethod?.index??expense.length).replace(/^(?:for|at|on|to)\b\s*|\s+for\s*$/gi,''));
  check(merchant,'Say what the expense was for.');
  const account=isBankPaymentMethod(paidVia)?bank(suffix?.[2]):undefined;
  check(!isBankPaymentMethod(paidVia)||account,'Name the bank or set a default bank for this payment method.');
  return make({kind:'debit',merchant,categoryId:category(merchant).id,methodId:paidVia.id,accountId:account?.id});
}

export function siriConfirmation(entry:Entry,ledger:Ledger) {
  const method=ledger.methods.find(row=>row.id===entry.methodId);
  const category=ledger.categories.find(row=>row.id===entry.categoryId);
  const account=ledger.accounts.find(row=>row.id===entry.accountId);
  const destination=ledger.accounts.find(row=>row.id===entry.destinationId);
  if(entry.kind==='debit')return `Logged ${inr(entry.amount)} for ${entry.merchant} using ${method?.name}${account?` from ${account.name}`:''} under ${category?.name}.`;
  return `Logged ${inr(entry.amount)} ${entryKindLabel(entry.kind,method).toLowerCase()}`+
    `${entry.merchant?` for ${entry.merchant}`:''}${method?` on ${method.name}`:''}`+
    `${account?` ${entry.kind==='credit'||entry.kind==='refund'?'to':'from'} ${account.name}`:''}${destination?` to ${destination.name}`:''}${category?` under ${category.name}`:''}.`;
}
