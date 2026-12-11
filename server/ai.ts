import {isCreditCardMethod,maxPaise,today,validDate,type Kind,type Ledger} from '../shared/ledger';
import {check} from './records';
import {answerQuestion,askMetrics,unsupportedAnswer,type AskAnswer} from '../shared/ask';

/**
 * Turns a short note ("450 swiggy upi") or a photo of a bill / UPI screenshot into a draft entry
 * using Gemini. The draft is only returned to the app to pre-fill the Add screen; nothing is saved
 * here. Names from Gemini are matched back to Jateen's own categories, methods and banks.
 */
export type AiConfig={key?:string;model?:string;fallbackModel?:string;fetch?:typeof fetch;
  /** Total time for all Gemini attempts. Netlify stops functions after ~10 s, so the live server uses 9 s. */
  budgetMs?:number};
export type Draft={kind:Kind;amount:number|null;date:string|null;merchant:string;
  categoryId:string|null;methodId:string|null;accountId:string|null;destinationId:string|null;note:string;heard?:string};

// "gemini-flash-latest" always points at Google's current Flash model; set GEMINI_MODEL to pin another.
export const defaultModel='gemini-flash-latest';
// Used when the main model is overloaded; set GEMINI_FALLBACK_MODEL to change it.
export const defaultFallback='gemini-flash-lite-latest';
const imageTypes=['image/jpeg','image/png','image/webp','image/heic','image/heif'];
const audioTypes=['audio/wav','audio/x-wav','audio/aac','audio/mp4','audio/m4a','audio/mpeg','audio/mp3','audio/ogg','audio/webm','audio/flac'];
const maxImageChars=5_500_000; // base64 characters (~4 MB image)

const schema={
  type:'OBJECT',
  properties:{
    kind:{type:'STRING',enum:['debit','credit','transfer','refund','settlement']},
    amount_rupees:{type:'NUMBER',nullable:true},
    date:{type:'STRING',nullable:true,description:'YYYY-MM-DD'},
    merchant:{type:'STRING'},
    category:{type:'STRING',nullable:true},
    payment_method:{type:'STRING',nullable:true},
    bank:{type:'STRING',nullable:true},
    to_bank:{type:'STRING',nullable:true},
    note:{type:'STRING'},
    heard:{type:'STRING',description:'For a voice recording: what the user said, written out. Empty otherwise.'},
  },
  required:['kind','amount_rupees','merchant','note'],
};

export function prompt(ledger:Ledger,now=today()) {
  const active=<T extends {archived:boolean}>(rows:T[])=>rows.filter(row=>!row.archived);
  const spending=active(ledger.categories).filter(x=>x.kind==='debit').map(x=>x.name);
  const income=active(ledger.categories).filter(x=>x.kind==='credit').map(x=>x.name);
  const methods=active(ledger.methods).map(x=>`${x.name} (${x.kind==='card'?(isCreditCardMethod(x)?'credit card':'debit card'):x.kind})`);
  const banks=active(ledger.accounts).map(x=>x.name);
  return `You fill in one entry for an Indian personal expense ledger (amounts in Indian rupees).
Today is ${now} (Asia/Kolkata). Read the user's note and/or the attached bill, receipt or UPI payment screenshot, or listen to the attached voice recording (the user speaking the note, possibly in English, Hindi or Hinglish; spoken numbers like "four fifty" mean 450 and "do hazaar" means 2000). For a recording, also put what was said in "heard".

Choose:
- kind: "debit" for money spent or paid, "credit" for money received (salary, refund to bank counts as "refund" only when it reverses an earlier purchase), "transfer" for moving money between the user's own banks, "refund" for a merchant refund, "settlement" for paying a credit card bill from a bank (e.g. "paid hdfc cc bill 15000 from hdfc savings").
- amount_rupees: the total paid or received as a number (e.g. "1.2k" = 1200, "₹1,499.50" = 1499.5). For bills use the final total after tax and discounts. null if you cannot tell.
- date: YYYY-MM-DD only if a date is written or clearly implied ("yesterday"); otherwise null. Never in the future.
- merchant: the shop, app or person, short and properly capitalised (e.g. "Swiggy", "HP Petrol Pump", "Rahul"). Empty if unknown.
- category: exactly one of these spending categories ${JSON.stringify(spending)} for debits/refunds, or one of these income categories ${JSON.stringify(income)} for credits; null if none fits.
- payment_method: exactly one of ${JSON.stringify(active(ledger.methods).map(x=>x.name))} (details: ${methods.join(', ')}); UPI apps like GPay, PhonePe and Paytm mean the UPI method; null if unclear.
- bank: exactly one of ${JSON.stringify(banks)} if the bank is mentioned or shown (match by bank name or last digits); null otherwise. For transfers and credit card bill payments this is the bank money leaves.
- For "settlement", payment_method is the credit card whose bill is being paid, category is null and merchant is empty.
- to_bank: for transfers only, the receiving bank from the same list; otherwise null.
- note: what was bought or why, in a few words with the first letter capitalised (e.g. "Chicken and naan", "Electricity bill for November"), or a UPI reference from a screenshot; empty if nothing useful. Don't repeat the merchant, amount or payment method here.
Never invent details that are not in the note or image. "rs", "rupees", "/-" and "₹" all mean rupees; "cc" means credit card; "dc" means debit card.

Example: "450rs paid for swiggy using hdfc cc for chicken and naan" → kind "debit", amount_rupees 450, merchant "Swiggy", category "Food" (if it exists), payment_method the HDFC credit card, bank null, note "Chicken and naan".`;
}

const match=(value:unknown,options:{id:string;name:string}[])=>{
  if(typeof value!=='string'||!value.trim())return null;
  const wanted=value.trim().toLowerCase();
  return (options.find(x=>x.name.toLowerCase()===wanted)??options.find(x=>x.name.toLowerCase().includes(wanted)||wanted.includes(x.name.toLowerCase())))?.id??null;
};

/** Checks Gemini's JSON and maps it onto the ledger. Anything unknown or invalid becomes empty, never guessed. */
export function toDraft(raw:Record<string,unknown>,ledger:Ledger,now=today()):Draft {
  const kind=(['debit','credit','transfer','refund','settlement'] as const).find(k=>k===raw.kind)??'debit';
  const rupees=typeof raw.amount_rupees==='number'&&Number.isFinite(raw.amount_rupees)?raw.amount_rupees:null;
  const paise=rupees===null?null:Math.round(rupees*100);
  const amount=paise!==null&&paise>0&&paise<=maxPaise?paise:null;
  const date=typeof raw.date==='string'&&validDate(raw.date)&&raw.date<=now?raw.date:null;
  const active=<T extends {archived:boolean}>(rows:T[])=>rows.filter(row=>!row.archived);
  const categories=active(ledger.categories).filter(x=>x.kind===(kind==='credit'?'credit':'debit'));
  const banks=active(ledger.accounts);
  const accountId=match(raw.bank,banks);
  const destinationId=kind==='transfer'?match(raw.to_bank,banks.filter(x=>x.id!==accountId)):null;
  const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';
  const noCategory=kind==='transfer'||kind==='settlement';
  return {kind,amount,date,merchant:noCategory?'':clean(raw.merchant,100),
    categoryId:noCategory?null:match(raw.category,categories),
    methodId:kind==='debit'||kind==='refund'?match(raw.payment_method,active(ledger.methods))
      :kind==='settlement'?match(raw.payment_method,active(ledger.methods).filter(isCreditCardMethod)):null,
    accountId,destinationId,note:clean(raw.note,200)};
}

/** The typed text plus an optional voice note or photo, checked and ready to send to Gemini. */
function inputs(body:Record<string,unknown>,intro:string,{allowImage}:{allowImage:boolean}) {
  const note=typeof body.text==='string'?body.text.trim().slice(0,500):'';
  const image=allowImage?body.image as {data?:unknown;mimeType?:unknown}|undefined:undefined;
  const audio=body.audio as {data?:unknown;mimeType?:unknown}|undefined;
  const hasImage=!!image&&typeof image==='object';
  const hasAudio=!!audio&&typeof audio==='object';
  check(note||hasImage||hasAudio,allowImage?'Type a few words, speak, or choose a photo.':'Type or speak your question.');
  const parts:Record<string,unknown>[]=[{text:intro+(note?`\n\nUser note: ${note}`:hasAudio?'\n\nNo typed note; listen to the recording.':'\n\nNo note; use the image.')}];
  if(hasAudio){
    check(typeof audio.data==='string'&&/^[A-Za-z0-9+/=]+$/.test(audio.data.slice(0,200))&&audio.data.length<=maxImageChars,'That recording is too long. Keep it under 30 seconds.',413);
    const type=typeof audio.mimeType==='string'?audio.mimeType.split(';')[0].trim().toLowerCase():'';
    check(audioTypes.includes(type),'That recording format isn’t supported.');
    parts.push({inline_data:{mime_type:type,data:audio.data}});
  }
  if(hasImage){
    check(typeof image.data==='string'&&/^[A-Za-z0-9+/=]+$/.test(image.data.slice(0,200))&&image.data.length<=maxImageChars,'Choose a smaller photo.',413);
    check(typeof image.mimeType==='string'&&imageTypes.includes(image.mimeType),'Use a JPEG, PNG or HEIC photo.');
    parts.push({inline_data:{mime_type:image.mimeType,data:image.data}});
  }
  return {parts,hasAudio};
}

/**
 * Asks Gemini for a JSON answer matching `responseSchema`. Main model first; if it's busy or slow,
 * switch straight to the lighter model, then try the main one once more if there's still time.
 * All attempts stay within the time budget. Errors carry Google's own reason.
 */
async function generate(config:AiConfig,parts:Record<string,unknown>[],responseSchema:object):Promise<Record<string,unknown>> {
  check(config.key,'AI isn’t set up yet. Add GEMINI_API_KEY in Netlify and redeploy.',503);
  const primary=config.model?.trim()||defaultModel;
  const fallback=config.fallbackModel?.trim()||defaultFallback;
  const deadline=Date.now()+(config.budgetMs??9000);
  let model=primary;
  const call=(name:string)=>{
    const remaining=deadline-Date.now();
    return (config.fetch??fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(name)}:generateContent`,{
      method:'POST',
      headers:{'Content-Type':'application/json','x-goog-api-key':config.key!},
      body:JSON.stringify({contents:[{role:'user',parts}],generationConfig:{temperature:0.1,responseMimeType:'application/json',responseSchema}}),
      signal:AbortSignal.timeout(Math.max(1000,remaining)),
    }).catch(error=>{
      if((error as Error)?.name==='TimeoutError'||(error as Error)?.name==='AbortError')
        return new Response(JSON.stringify({error:{message:'Gemini took too long to answer.'}}),{status:504});
      throw error;
    });
  };
  const busy=(status:number)=>status===500||status===503||status===429||status===504;
  let response:Response;
  try {
    response=await call(model);
    for(const next of [fallback,primary]) {
      if(!busy(response.status)||next===model)break;
      if(deadline-Date.now()<1500)break;
      console.error(`[ai] ${model} answered ${response.status}; trying ${next}`);
      model=next;
      response=await call(model);
    }
  } catch(error) {
    console.error('[ai] Could not reach Gemini:',(error as Error)?.message);
    check(false,'Couldn’t reach Gemini. Check the internet connection and try again.',502);
    throw error;
  }
  if(!response.ok){
    const status=response.status;
    // Google's own explanation (never includes the key), shown in the app and logged for the server owner.
    const reason=await response.json().then((body:{error?:{message?:string;status?:string}})=>body?.error?.message??body?.error?.status??'').catch(()=>'');
    console.error(`[ai] Gemini answered ${status}: ${reason}`);
    const detail=reason?` (${status}: ${reason.slice(0,180)})`:` (${status})`;
    check(status!==429,'Gemini is busy or the free limit was reached. Try again in a minute.'+detail,429);
    check(status!==504&&status!==503&&status!==500,'Gemini is very busy right now. Try again in a minute.'+detail,503);
    check(status!==404,`Gemini model "${model}" was not found. Set GEMINI_MODEL to a current model.`+detail,502);
    check(status!==400&&status!==401&&status!==403,'Gemini rejected the request. Check the API key and that the Gemini API is enabled for its project.'+detail,502);
    check(false,'Gemini is unavailable right now. Try again.'+detail,502);
  }
  const result=await response.json() as {candidates?:{content?:{parts?:{text?:string}[]}}[]};
  const text=result.candidates?.[0]?.content?.parts?.map(part=>part.text??'').join('')??'';
  let parsed:Record<string,unknown>;
  try{parsed=JSON.parse(text);}catch{parsed={};}
  return parsed&&typeof parsed==='object'?parsed:{};
}

export async function draftEntry(config:AiConfig,ledger:Ledger,body:Record<string,unknown>):Promise<Draft> {
  check(config.key,'AI isn’t set up yet. Add GEMINI_API_KEY in Netlify and redeploy.',503);
  const {parts,hasAudio}=inputs(body,prompt(ledger),{allowImage:true});
  const parsed=await generate(config,parts,schema);
  check(Object.keys(parsed).length,'Gemini couldn’t read that. Try a clearer photo or add a few words.',422);
  const draft=toDraft(parsed,ledger);
  return hasAudio&&typeof parsed.heard==='string'&&parsed.heard.trim()?{...draft,heard:parsed.heard.trim().slice(0,300)}:draft;
}

// ---------- Ask your ledger ----------
const askSchema={
  type:'OBJECT',
  properties:{
    metric:{type:'STRING',enum:[...askMetrics]},
    start:{type:'STRING',nullable:true,description:'YYYY-MM-DD'},
    end:{type:'STRING',nullable:true,description:'YYYY-MM-DD'},
    category:{type:'STRING',nullable:true},
    merchant:{type:'STRING',nullable:true},
    payment_method:{type:'STRING',nullable:true},
    bank:{type:'STRING',nullable:true},
    reason:{type:'STRING',nullable:true,description:'For unsupported: one short, polite sentence saying what you cannot answer.'},
    heard:{type:'STRING',description:'For a voice recording: the question as spoken. Empty otherwise.'},
  },
  required:['metric'],
};
export function askPrompt(ledger:Ledger,now=today()) {
  const names=<T extends {name:string;archived:boolean}>(rows:T[])=>JSON.stringify(rows.filter(x=>!x.archived).map(x=>x.name));
  const day=new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:'UTC'}).format(new Date(now+'T00:00:00Z'));
  return `You turn a question about an Indian personal expense ledger into a structured query. You never answer it yourself; the app calculates the numbers.
Today is ${day}, ${now} (Asia/Kolkata). Weeks start on Monday.

Choose metric:
- "spent": how much was spent (optionally on a category, at a merchant, with a payment method or from a bank).
- "received": income / money received.
- "net": money in minus money out, savings, "did I save".
- "count": how many expenses / transactions.
- "biggest": the largest expense.
- "top_categories": where most money went by category.
- "top_merchants": where most money went by shop / app / person.
- "balance": current bank balance.
- "card_used": how much is used / outstanding on a credit card, or available limit.
- "unsupported": anything else (advice, predictions, other people's money, general knowledge, or not about this ledger). Then give "reason" as one short polite sentence, e.g. "I can’t predict future prices, but I can tell you what you spent."

Dates: set start and end (YYYY-MM-DD) for the period asked. "this month" = 1st of this month to today; "last month" = the whole previous month; "this week" = Monday of this week to today; "last week" = the previous Monday to Sunday; "today"/"yesterday" = that single day; a month name alone = that month in the most recent year it has happened (not in the future); "this year" = 1 January to today. If no period is mentioned, leave start and end null.
Names: use exactly one of these when the question refers to it, otherwise null.
- category: ${names(ledger.categories)}
- payment_method: ${names(ledger.methods)} ("cc" means credit card)
- bank: ${names(ledger.accounts)}
- merchant: a shop, app or person named in the question that is not a category (e.g. "Swiggy", "Amazon", "Rahul"), as written.
A voice recording may be in English, Hindi or Hinglish; also put the question as spoken in "heard".`;
}
export async function askLedger(config:AiConfig,ledger:Ledger,body:Record<string,unknown>):Promise<AskAnswer&{question?:string}> {
  check(config.key,'AI isn’t set up yet. Add GEMINI_API_KEY in Netlify and redeploy.',503);
  const {parts,hasAudio}=inputs(body,askPrompt(ledger),{allowImage:false});
  const parsed=await generate(config,parts,askSchema);
  const metric=askMetrics.find(m=>m===parsed.metric);
  const str=(value:unknown)=>typeof value==='string'&&value.trim()?value.trim().slice(0,80):null;
  const typed=typeof body.text==='string'?body.text.trim().slice(0,300):'';
  const question=typed||(hasAudio?str(parsed.heard)??undefined:undefined);
  if(!metric)return {...unsupportedAnswer(null),question};
  const answer=answerQuestion({metric,start:str(parsed.start),end:str(parsed.end),category:str(parsed.category),merchant:str(parsed.merchant),
    payment_method:str(parsed.payment_method),bank:str(parsed.bank),reason:typeof parsed.reason==='string'?parsed.reason.slice(0,200):null},ledger);
  return {...answer,question};
}
