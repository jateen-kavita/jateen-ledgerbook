import React,{useEffect,useRef,useState} from 'react';
import {Animated,Image,Platform,Pressable,StyleSheet,TextInput,View} from 'react-native';
import * as Haptics from 'expo-haptics';
import {LinearGradient} from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {captureRef} from 'react-native-view-shot';
import * as Print from 'expo-print';
import {monthName,statementHtml} from '../shared/statement';
import {ArrowLeft,BadgeCheck,Check,Clock,Copy,CreditCard,Download,Edit3,House,Landmark,ReceiptText,Share2,StickyNote,Tags,Trash2} from 'lucide-react-native';
import {amountInWords,dateLabel,entryKindLabel,inr,isCreditCardMethod,signedAmount,timezone,today,type Entry,type Filters,type Ledger} from '../shared/ledger';
import {ApiError,errorText,LedgerClient} from './client';
import {useDeleteWithUndo} from './pendingDeletes';
import {playSound} from './sounds';
import {Busy,Button,Card,FadeIn,FullScreen,IconButton,IconTile,Label,Notice,PressScale,Raised,Sheet,T,Well,categoryIcon,dark,depth,editColor,entryIcon,font,paymentColor,s,useReducedMotion,useTheme,useToast} from './ui';

const seal=require('../assets/seal.jpg');
function download(blob:Blob,name:string) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1500);
}
/** Creates the monthly statement PDF and opens the share sheet (or the print dialog on the web). */
export async function exportStatement(ledger:Ledger,month:string) {
  const html=statementHtml(ledger,month,today());
  if(Platform.OS==='web'){await Print.printAsync({html});return;}
  if(!FileSystem.cacheDirectory||!await Sharing.isAvailableAsync())throw new Error('File sharing is unavailable on this device.');
  const {uri}=await Print.printToFileAsync({html});
  const named=FileSystem.cacheDirectory+`Ledgerbook-statement-${month}.pdf`;
  try {
    await FileSystem.deleteAsync(named,{idempotent:true});
    await FileSystem.moveAsync({from:uri,to:named});
    await Sharing.shareAsync(named,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:`Statement ${monthName(month)}`});
  } finally {await FileSystem.deleteAsync(named,{idempotent:true}).catch(()=>{});}
}
export async function exportCsv(client:LedgerClient, filters:Filters) {
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries(filters)) if(value)params.set(key,value);
  const response=await client.request('export?'+params.toString());
  const contents=await response.text();
  if(Platform.OS==='web'){download(new Blob([contents],{type:'text/csv;charset=utf-8'}),'ledgerbook.csv');return;}
  await shareTextFile(contents,'ledgerbook.csv','text/csv');
}
async function shareTextFile(contents:string,name:string,mimeType:string){
  if(!FileSystem.cacheDirectory||!await Sharing.isAvailableAsync())throw new Error('File sharing is unavailable on this device.');
  const uri=FileSystem.cacheDirectory+name;
  try {
    await FileSystem.writeAsStringAsync(uri,contents);
    await Sharing.shareAsync(uri,{mimeType,dialogTitle:name});
  }finally {await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>{});}
}
function details(row:Entry,ledger:Ledger,privateFields=false,includeNote=privateFields) {
  const byId=ledger.accounts.find(x=>x.id===row.accountId);
  const to=ledger.accounts.find(x=>x.id===row.destinationId);
  const method=ledger.methods.find(x=>x.id===row.methodId);
  const card=!row.accountId&&method?.kind==='card'?method:undefined;
  const displayAccount=byId?byId.name+(privateFields&&byId.suffix?' •••• '+byId.suffix:'')
    :card?`${isCreditCardMethod(card)?'Credit card':'Debit card'} – ${card.name}`:'Outside tracked banks';
  const repayment=row.kind==='settlement'&&method&&isCreditCardMethod(method);
  return [
    ['Date',dateLabel(row.date,true)],['Type',entryKindLabel(row.kind,method)],['Merchant',row.merchant],
    ['Category',ledger.categories.find(x=>x.id===row.categoryId)?.name],
    ['Payment method',method?.name],
    [row.destinationId?'From bank':card?'Account':'Bank account',displayAccount],
    ['Bank debit',repayment?'−'+inr(row.amount):undefined],
    ['Card credit',repayment?'+'+inr(row.amount):undefined],
    ['To bank',to?to.name+(privateFields&&to.suffix?' •••• '+to.suffix:''):undefined],
    ['Original expense',row.refundId?ledger.entries.find(x=>x.id===row.refundId)?.reference:undefined],
    ['Note',includeNote?row.note:undefined]
  ].filter((pair):pair is [string,string]=>!!pair[1]);
}
async function shareReceiptImage(entry:Entry,ledger:Ledger,save:boolean,view:React.RefObject<React.ComponentRef<typeof View>|null>) {
  let uri:string|undefined;
  try {
    const name=entry.reference+'.png';
    if(Platform.OS==='web'){
      const blob=await webImage(entry,details(entry,ledger,false,save));
      const file=new File([blob],name,{type:'image/png'});
      if(!save&&navigator.canShare?.({files:[file]}))await navigator.share({files:[file],title:'Ledgerbook receipt'});
      else download(blob,name);
      return;
    }
    if(!await Sharing.isAvailableAsync())throw new Error('Image sharing is unavailable on this device.');
    uri=await captureRef(view,{format:'png',quality:1,result:'tmpfile'});
    await Sharing.shareAsync(uri,{mimeType:'image/png',UTI:'public.png',dialogTitle:save?'Save receipt image':'Share receipt'});
  } finally {
    if(uri)await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>{});
  }
}
const deletePrompt=(entry:Entry,ledger:Ledger)=>entry.kind==='settlement'&&ledger.methods.some(method=>method.id===entry.methodId&&isCreditCardMethod(method))
  ?'Delete this repayment and reverse both balance changes?':'Delete this transaction and update the affected balances?';
/** Runs Share, Download or Delete straight from the Transactions list, without opening the receipt. */
export function QuickReceiptAction({entry,ledger,action,onDone}:{entry:Entry;ledger:Ledger;client?:LedgerClient;action:'share'|'download';onDone:()=>void}) {
  const c=useTheme();
  const view=useRef<React.ComponentRef<typeof View>>(null);
  const toast=useToast();
  const [error,setError]=useState('');
  const started=useRef(false);
  const done=useRef(onDone);done.current=onDone;
  // The hidden receipt below renders first, then its image is shared.
  useEffect(()=>{
    if(started.current)return;
    started.current=true;
    const timer=setTimeout(()=>{
      void shareReceiptImage(entry,ledger,action==='download',view)
        .then(()=>{playSound('done');toast(action==='download'?'Receipt downloaded':'Receipt shared');done.current();})
        .catch(error=>{if(error instanceof Error&&error.name==='AbortError')done.current();else setError(errorText(error));});
    },Platform.OS==='web'?0:450);
    return ()=>clearTimeout(timer);
  },[]);
  return <>
    {Platform.OS!=='web'&&<View pointerEvents="none" style={{position:'absolute',left:-10000,top:0,width:390}}>
      <View ref={view} collapsable={false} style={{backgroundColor:c.bg,gap:8,padding:8}}>
        <ReceiptTicket row={entry} ledger={ledger} privateFields={false} includeNote={action==='download'}/>
      </View>
    </View>}
    {error?<Sheet title={action==='share'?'Couldn’t share':'Couldn’t download'} onClose={onDone}><Notice>{error}</Notice><Button onPress={onDone}>Close</Button></Sheet>
      :<View pointerEvents="none" style={{position:'absolute',left:0,right:0,bottom:96,alignItems:'center'}}>
        <Raised kind="tactile" style={[s.row,{gap:8,paddingHorizontal:14,paddingVertical:9,borderRadius:20}]}>
          {action==='share'?<Share2 size={15} color={c.accent}/>:<Download size={15} color={c.teal}/>}
          <T size={12} weight="medium">Preparing receipt image…</T>
        </Raised>
      </View>}
  </>;
}
function wrapReceiptNote(ctx:CanvasRenderingContext2D,note:string,width:number) {
  return note.split(/\r?\n/).flatMap(paragraph=>{
    const lines:string[]=[];
    let line='';
    for(const word of paragraph.split(/\s+/)) {
      const next=line?line+' '+word:word;
      if(ctx.measureText(next).width<=width){line=next;continue;}
      if(line)lines.push(line);
      line='';
      for(const char of word) {
        if(ctx.measureText(line+char).width>width){lines.push(line);line='';}
        line+=char;
      }
    }
    return [...lines,line];
  });
}
async function webImage(row:Entry,pairs:[string,string][]) {
  const canvas=document.createElement('canvas');canvas.width=740;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Could not generate a receipt image.');
  const note=pairs.find(([label])=>label==='Note')?.[1];
  const rows=pairs.filter(([label])=>label!=='Note');
  const noteFont='21px Geist, sans-serif';
  ctx.font=noteFont;
  const noteLines=note?wrapReceiptNote(ctx,note,660):[];
  const noteY=247+rows.length*52;
  canvas.height=270+rows.length*52+(noteLines.length?32+noteLines.length*29:0);
  ctx.fillStyle='#14171E';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#D97E4A';ctx.fillRect(0,0,canvas.width,7);ctx.fillStyle='#D97E4A';
  ctx.font='600 23px Geist, sans-serif';ctx.fillText('JATEEN’S LEDGERBOOK',40,57);
  ctx.textAlign='right';ctx.fillStyle='#F8FAFC';ctx.font='20px GeistMono, monospace';ctx.fillText(row.reference,700,57);
  ctx.textAlign='left';
  ctx.fillStyle='#F8FAFC';ctx.font='bold 35px SpaceBold, sans-serif';ctx.fillText('Transaction Receipt',40,114);
  ctx.fillStyle=row.kind==='credit'||row.kind==='refund'?'#34D399':'#F66A78';ctx.font='bold 55px SpaceBold, sans-serif';
  ctx.fillText(signedAmount(row),40,191);
  rows.forEach(([label,value],i)=>{
    const y=247+i*52;ctx.fillStyle='#94A3B8';ctx.font='20px Geist, sans-serif';ctx.textAlign='left';ctx.fillText(label,40,y);
    ctx.fillStyle='#F8FAFC';ctx.font='600 21px Geist, sans-serif';ctx.textAlign='right';ctx.fillText(value,700,y,455);
    ctx.fillStyle='#232833';ctx.fillRect(40,y+17,660,1);
  });
  if(noteLines.length){
    ctx.textAlign='left';ctx.fillStyle='#94A3B8';ctx.font='20px Geist, sans-serif';ctx.fillText('Notes',40,noteY);
    ctx.fillStyle='#F8FAFC';ctx.font=noteFont;
    noteLines.forEach((line,index)=>ctx.fillText(line,40,noteY+29+index*29));
  }
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not create the receipt image.')),'image/png'));
}
/** Time the entry was recorded, shown only when it was logged on the transaction's own day. */
function loggedTime(row:Entry) {
  const created=new Date(row.created);
  if(Number.isNaN(created.getTime())||today(created)!==row.date)return '';
  return new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:timezone}).format(created).toUpperCase();
}
const amountToneFor=(row:Entry)=>row.kind==='credit'||row.kind==='refund'?'teal':row.kind==='transfer'?'text':'coral';
function Badge({icon:Icon,label,color}:{icon:typeof Check;label:string;color:string}) {
  return <Well small style={[s.row,{gap:5,paddingHorizontal:10,paddingVertical:4,borderRadius:20}]}>
    <Icon size={13} color={color}/><T size={12} weight="medium" style={{color}}>{label}</T>
  </Well>;
}
/** The receipt as a perforated metallic ticket: hero with the amount, a tear line, then the breakdown. */
function ReceiptTicket({row,ledger,privateFields,includeNote=privateFields}:{row:Entry;ledger:Ledger;privateFields:boolean;includeNote?:boolean}) {
  const c=useTheme();
  const toast=useToast();
  const pairs=Object.fromEntries(details(row,ledger,privateFields));
  const category=ledger.categories.find(x=>x.id===row.categoryId);
  const method=pairs['Payment method'];
  const account=row.destinationId?`${pairs['From bank']} → ${pairs['To bank']}`:pairs.Account??pairs['Bank account'];
  const time=loggedTime(row);
  const lines:[string,React.ReactNode][]=[
    ['Type',<T size={13} weight="medium">{pairs.Type}</T>],
    ...(method?[['Payment rail',<Well small style={{paddingHorizontal:9,paddingVertical:2,borderRadius:12}}><T size={12} weight="medium" style={{color:paymentColor(method,c)}}>{method}</T></Well>] as [string,React.ReactNode]]:[]),
    [row.destinationId?'Banks':'Card / Account',<T size={13} weight="medium" style={{textAlign:'right',flexShrink:1}}>{account}</T>],
    ...(pairs.Category?[['Category',<T size={13} weight="medium">{pairs.Category}</T>] as [string,React.ReactNode]]:[]),
    ...(pairs['Bank debit']?[['Bank debit',<T size={13} weight="mono" tone="coral">{pairs['Bank debit']}</T>] as [string,React.ReactNode]]:[]),
    ...(pairs['Card credit']?[['Card credit',<T size={13} weight="mono" tone="teal">{pairs['Card credit']}</T>] as [string,React.ReactNode]]:[]),
    ...(pairs['Original expense']?[['Original expense',<T size={13} weight="mono">{pairs['Original expense']}</T>] as [string,React.ReactNode]]:[]),
    ...(includeNote&&row.note?[['Note',<T size={13} style={{textAlign:'right',flexShrink:1}}>{row.note}</T>] as [string,React.ReactNode]]:[]),
  ];
  const copy=Platform.OS==='web'&&typeof navigator!=='undefined'&&!!navigator.clipboard;
  return <Raised kind="vault" style={{borderRadius:24,overflow:'hidden'}}>
    <View style={{padding:16,gap:10,alignItems:'center'}}>
      <View style={[s.between,{width:'100%'}]}>
        <Badge icon={BadgeCheck} label="Recorded" color={c.teal}/>
        <View style={[s.row,{gap:6}]}>
          <Image source={seal} accessible={false} style={{width:24,height:24,borderRadius:12,borderWidth:1,borderColor:c.copper+'66'}}/>
          <T size={11} weight="bold" style={{color:c.copper,letterSpacing:1.2,textTransform:'uppercase'}}>Verified</T>
        </View>
      </View>
      <IconTile icon={entryIcon(row,category?.name)} color={category?.kind==='debit'&&row.kind==='debit'?category.color:c[amountToneFor(row)==='text'?'accent':amountToneFor(row) as 'teal'|'coral']} size={56}/>
      <View style={{alignItems:'center',gap:2}}>
        <T size={17} weight="bold" lines={2} style={{textAlign:'center'}}>{row.merchant||pairs.Category||pairs.Type}</T>
        <T size={12} tone="muted">{dateLabel(row.date,true)}{time?` · ${time}`:''}</T>
      </View>
      <Well style={{width:'100%',paddingHorizontal:14,paddingVertical:12,alignItems:'center',gap:3,borderRadius:18}}>
        <T size={32} weight="display" tone={amountToneFor(row)} style={{letterSpacing:-.75,fontVariant:['tabular-nums']}}>{signedAmount(row)}</T>
        <T size={12} tone="muted" style={{textAlign:'center'}}>{amountInWords(row.amount)}</T>
      </Well>
    </View>
    <View style={[s.row,{gap:0}]}>
      <View style={{width:24,height:24,borderRadius:12,marginLeft:-12,backgroundColor:c.bg,borderWidth:1,borderColor:depth(c).well.border}}/>
      <View style={{flex:1,marginHorizontal:8,borderTopWidth:1,borderStyle:'dashed',borderColor:c===dark?'#FFFFFF26':'#14161926'}}/>
      <View style={{width:24,height:24,borderRadius:12,marginRight:-12,backgroundColor:c.bg,borderWidth:1,borderColor:depth(c).well.border}}/>
    </View>
    <View style={{padding:16,paddingTop:10,gap:10}}>
      <Well style={{padding:12,gap:11,borderRadius:18}}>
        {lines.map(([label,value])=><View key={label} style={[s.between,{alignItems:'flex-start'}]}>
          <T size={12} tone="muted">{label}</T>{value}
        </View>)}
        <View style={[s.between,{borderTopWidth:1,borderTopColor:depth(c).card.border,paddingTop:9}]}>
          <T size={12} tone="muted">Reference ID</T>
          <Pressable disabled={!copy} accessibilityRole={copy?'button':undefined} accessibilityLabel={copy?`Copy reference ${row.reference}`:undefined}
            onPress={()=>{void navigator.clipboard.writeText(row.reference).then(()=>toast('Reference copied')).catch(()=>{});}} style={[s.row,{gap:5}]}>
            <T size={12} weight="mono" style={{color:c.accent}}>{row.reference}</T>{copy&&<Copy size={13} color={c.accent}/>}
          </Pressable>
        </View>
      </Well>
      <T size={10} weight="mono" tone="muted" style={{letterSpacing:2,textTransform:'uppercase',opacity:.8,paddingHorizontal:2}}>Jateen’s Ledgerbook</T>
    </View>
  </Raised>;
}
/** Tactile pill used for the receipt's actions; `primary` is the brushed-platinum one. */
function ActionPill({label,icon:Icon,color,onPress,primary=false}:{label:string;icon:typeof Check;color?:string;onPress:()=>void;primary?:boolean}) {
  const c=useTheme();
  const d=depth(c);
  const tint=primary?c.ink:color??c.text;
  return <PressScale accessibilityRole="button" onPress={onPress} scale={.96} style={{flex:1,minWidth:0}}>
    <View style={[s.row,{gap:6,minHeight:46,paddingHorizontal:8,justifyContent:'center',borderRadius:23,borderWidth:1,
      borderColor:primary?'transparent':d.tactile.border,boxShadow:primary?d.fab.shadow:d.tactile.shadow}]}>
      <LinearGradient pointerEvents="none" colors={primary?d.fab.colors:d.tactile.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:23}]}/>
      <Icon size={16} color={tint} strokeWidth={2}/>
      <T size={13} weight="bold" lines={1} style={{color:primary?c.ink:c.text,flexShrink:1}}>{label}</T>
    </View>
  </PressScale>;
}
function ShareCards({onPick}:{onPick:(key:'share'|'download')=>void}) {
  return <View style={{flexDirection:'row',gap:8}}>
    <ActionPill label="Save" icon={Download} onPress={()=>onPick('download')}/>
    <ActionPill label="Share" icon={Share2} primary onPress={()=>onPick('share')}/>
  </View>;
}
function ManageButtons({hasNote,onNotes,onEdit,onDelete}:{hasNote:boolean;onNotes:()=>void;onEdit?:()=>void;onDelete?:()=>void}) {
  const c=useTheme();
  return <View style={{flexDirection:'row',gap:8}}>
    {([
      {key:'notes',label:hasNote?'Edit notes':'Add notes',icon:StickyNote,color:c.copper,press:onNotes},
      {key:'edit',label:'Edit',icon:Edit3,color:editColor(c),press:onEdit},
      {key:'delete',label:'Delete',icon:Trash2,color:c.coral,press:onDelete},
    ] as const).filter(action=>action.press).map(action=><ActionPill key={action.key} label={action.label} icon={action.icon} color={action.color} onPress={action.press!}/>)}
  </View>;
}
/** The "All logged" banner glides up and settles into place. */
function SuccessPop({children}:{children:React.ReactNode}) {
  const reduced=useReducedMotion();
  const [value]=useState(()=>new Animated.Value(0));
  useEffect(()=>{
    if(reduced){value.setValue(1);return;}
    if(Platform.OS!=='web')void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
    Animated.spring(value,{toValue:1,useNativeDriver:Platform.OS!=='web',speed:11,bounciness:6}).start();
  },[reduced]);
  return <Animated.View style={{gap:8,opacity:value.interpolate({inputRange:[0,.6,1],outputRange:[0,1,1]}),
    transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[40,0]})},{scale:value.interpolate({inputRange:[0,1],outputRange:[.94,1]})}]}}>{children}</Animated.View>;
}
export function Saved({row,ledger,client,onHome,onReceipt,onEdit,onNotes}:{row:Entry;ledger:Ledger;client:LedgerClient;onHome:()=>void;onReceipt:()=>void;
  onEdit:(entry:Entry)=>void;onNotes:()=>void}){
  const c=useTheme();
  const [countdown,setCountdown]=useState(10);
  const [paused,setPaused]=useState(false);
  const [quick,setQuick]=useState<'share'|'download'|null>(null);
  const go=useRef(onHome);go.current=onHome;
  const act=(action:'share'|'download')=>{setPaused(true);setQuick(action);};
  useEffect(()=>{
    if(paused)return;
    const started=Date.now();
    const timer=setInterval(()=>{
      const next=Math.max(0,10-Math.floor((Date.now()-started)/1000));
      setCountdown(next);
      if(next===0){clearInterval(timer);go.current();}
    },250);
    return ()=>clearInterval(timer);
  },[row.id,paused]);
  const pairs=Object.fromEntries(details(row,ledger,true));
  const category=ledger.categories.find(x=>x.id===row.categoryId);
  const account=row.destinationId?`${pairs['From bank']} → ${pairs['To bank']}`:pairs.Account??pairs['Bank account'];
  const time=loggedTime(row);
  const metadata=[
    {label:'Paid via',value:pairs['Payment method']??pairs.Type,icon:CreditCard,color:pairs['Payment method']?paymentColor(pairs['Payment method'],c):c.accent},
    {label:'Category',value:pairs.Category??pairs.Type,icon:categoryIcon(pairs.Category)??Tags,color:c.teal},
    {label:'Account',value:account,icon:Landmark,color:c.copper},
    {label:time?'Date & time':'Date',value:`${dateLabel(row.date)}${time?` · ${time}`:''}`,icon:Clock,color:c.muted},
  ];
  return <FullScreen onClose={onHome} toastBottom={paused?140:150}>
    <View style={[s.between,{paddingTop:4}]}>
      <Badge icon={BadgeCheck} label="Recorded" color={c.teal}/>
      <Well small style={{paddingHorizontal:11,paddingVertical:4,borderRadius:20}}><T size={12} weight="mono" style={{color:c.accent}}>Ref #{row.reference}</T></Well>
    </View>
    <SuccessPop><Card raised style={{padding:16,gap:12,alignItems:'center',borderRadius:24}}>
      <View>
        <Raised kind="tactile" style={{width:96,height:96,borderRadius:48,padding:6,borderColor:c.copper+'55'}}>
          <Image source={seal} accessible={false} style={{width:82,height:82,borderRadius:41}}/>
        </Raised>
        <Raised kind="tactile" style={{position:'absolute',right:-2,bottom:-2,width:28,height:28,borderRadius:14,alignItems:'center',justifyContent:'center',borderColor:c.teal+'59'}}>
          <Check size={16} color={c.teal} strokeWidth={2.6}/>
        </Raised>
      </View>
      <View style={{alignItems:'center',gap:3}}>
        <T size={11} weight="bold" style={{color:c.copper,letterSpacing:1.2,textTransform:'uppercase'}}>{pairs.Type} entry logged</T>
        <T size={24} weight="display" style={{letterSpacing:-.4,textAlign:'center'}}>All logged, Jateen!</T>
      </View>
      <Well style={{width:'100%',paddingHorizontal:16,paddingVertical:12,alignItems:'center',gap:3,borderRadius:18}}>
        <T size={32} weight="display" tone={amountToneFor(row)} style={{letterSpacing:-.75,fontVariant:['tabular-nums']}}>{signedAmount(row)}</T>
        <T size={16} weight="bold" lines={1}>{row.merchant||category?.name||pairs.Type}</T>
        <T size={12} tone="muted" style={{textAlign:'center'}}>{amountInWords(row.amount)}</T>
      </Well>
    </Card></SuccessPop>
    <FadeIn delay={160} style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      {metadata.map(({label,value,icon:Icon,color})=><Card key={label} style={{flexBasis:'47%',flexGrow:1,padding:11,borderRadius:18}}>
        <View style={[s.row,{gap:9}]}>
          <Well small style={{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center'}}><Icon size={17} color={color}/></Well>
          <View style={{flex:1,minWidth:0}}><T size={12} tone="muted">{label}</T><T size={13} weight="bold" lines={1} style={{color:label==='Account'?color:c.text}}>{value??'—'}</T></View>
        </View>
      </Card>)}
      {!!row.note&&<Card style={{flexBasis:'100%',padding:11,borderRadius:18}}>
        <View style={[s.row,{gap:9}]}>
          <Well small style={{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center'}}><StickyNote size={17} color={c.copper}/></Well>
          <View style={{flex:1,minWidth:0}}><T size={12} tone="muted">Note</T><T size={14}>{row.note}</T></View>
        </View>
      </Card>}
    </FadeIn>
    <FadeIn delay={260}><ShareCards onPick={act}/></FadeIn>
    {/* The confirmation keeps to Share, Download and notes; changes are made from the receipt or the list. */}
    <FadeIn delay={320}><ManageButtons hasNote={!!row.note} onNotes={()=>{setPaused(true);onNotes();}}/></FadeIn>
    {quick&&<QuickReceiptAction key={quick} entry={row} ledger={ledger} client={client} action={quick} onDone={()=>setQuick(null)}/>}
    <View style={{gap:9,paddingTop:7,marginTop:'auto'}}>
      {!paused&&<View style={[s.row,{justifyContent:'center'}]}>
        <Well small style={{width:38,height:38,alignItems:'center',justifyContent:'center',borderRadius:19}}>
          <T size={12} weight="mono" tone="teal">{countdown}s</T>
        </Well><T size={13} tone="muted">Heading home automatically</T>
      </View>}
      <View style={{flexDirection:'row',gap:8}}>
        <ActionPill label="View receipt" icon={ReceiptText} onPress={onReceipt}/>
        <ActionPill label="Back to Home" icon={House} primary onPress={onHome}/>
      </View>
    </View>
  </FullScreen>;
}
export function Receipt({id,client,ledger,onClose,onEdit,onDelete,onNoteSaved,navigation,actions=false,confirmDelete=false,start}:{id:string;client:LedgerClient;ledger:Ledger;onClose:()=>void;onEdit:(entry:Entry)=>void;onDelete:()=>void;onNoteSaved:()=>void;navigation?:React.ReactNode;actions?:boolean;confirmDelete?:boolean;start?:'notes'}) {
  const c=useTheme();
  const [entry,setEntry]=useState<Entry|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  // Share/Download act straight away (no preview step).
  const [quick,setQuick]=useState<'share'|'download'|null>(null);
  const toast=useToast();
  const removeWithUndo=useDeleteWithUndo();
  const [deleting,setDeleting]=useState(false);
  const [confirm,setConfirm]=useState(confirmDelete);
  const [generation,reload]=useState(0);
  const [noteDraft,setNoteDraft]=useState<string|null>(null);
  const [noteError,setNoteError]=useState('');
  const [noteStale,setNoteStale]=useState(false);
  const [savingNote,setSavingNote]=useState(false);
  const noteRequest=useRef(false);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');setEntry(null);
    client.call<Entry>('entries/'+id).then(row=>{if(active)setEntry(row);})
      .catch(error=>{if(active)setError(errorText(error));}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[id,client,generation]);
  // Opened from a swipe action: jump straight into the notes editor once the entry loads.
  const startedNotes=useRef(false);
  useEffect(()=>{
    if(start==='notes'&&entry&&!startedNotes.current){startedNotes.current=true;setNoteDraft(entry.note);}
  },[start,entry]);
  async function saveNote() {
    if(!entry||noteDraft===null||noteRequest.current||noteStale)return;
    noteRequest.current=true;setSavingNote(true);setNoteError('');
    try{
      const saved=await client.call<Entry>('entry-notes/'+entry.id,'PATCH',{note:noteDraft,version:entry.version});
      setEntry(saved);setNoteDraft(null);onNoteSaved();playSound('edit');toast('Notes updated');if(start==='notes')onClose();
    }catch(error){
      if(error instanceof ApiError&&error.status===409)setNoteStale(true);
      setNoteError(errorText(error));
    }finally{noteRequest.current=false;setSavingNote(false);}
  }
  async function remove() {
    if(!entry||deleting)return;
    setDeleting(true);setError('');
    try {
      await client.call('entries/'+entry.id,'DELETE',{version:entry.version});playSound('delete');toast('Transaction deleted');onDelete();
    } catch(error){
      setError(errorText(error));setConfirm(false);
      if((error as {status?:number}).status===409){reload(generation+1);setError('This entry changed. Review the latest version before deleting.');}
    }finally{setDeleting(false);}
  }
  if(noteDraft!==null) {
    const closeNotes=()=>{
      if(noteRequest.current)return;
      setNoteDraft(null);setNoteError('');
      if(start==='notes'){onClose();return;}
      if(noteStale){setNoteStale(false);reload(value=>value+1);}
    };
    return <FullScreen key="receipt-note-editor" avoidKeyboard onClose={closeNotes}
      header={<View style={s.row}><IconButton label="Back to receipt" icon={ArrowLeft} onPress={closeNotes}/>
        <T weight="display" size={21}>{entry?.note?'Edit notes':'Add notes'}</T></View>}>
      <TextInput accessibilityLabel="Receipt notes" autoFocus multiline editable={!savingNote} value={noteDraft} onChangeText={setNoteDraft}
        maxLength={500} placeholder="Add a note" placeholderTextColor={c.muted} textAlignVertical="top"
        style={{height:116,padding:14,borderRadius:18,borderWidth:1,borderColor:depth(c).well.border,backgroundColor:c.well,boxShadow:depth(c).well.shadow,color:c.text,fontFamily:font.regular,fontSize:16}}/>
      {noteError&&<Notice>{noteError}</Notice>}
      <View style={s.wrap}>
        <Button kind="primary" disabled={savingNote||noteStale||loading} onPress={()=>void saveNote()}>{savingNote?'Saving…':'Save notes'}</Button>
        {noteStale&&<Button onPress={()=>{setNoteStale(false);setNoteError('');reload(value=>value+1);}}>Reload receipt</Button>}
        <Button disabled={savingNote} onPress={closeNotes}>Cancel</Button>
      </View>
    </FullScreen>;
  }
  const management=entry&&(confirm?<View style={{gap:8}}>
    <T tone="muted">{deletePrompt(entry,ledger)}</T>
    <View style={s.wrap}>
      <Button kind="danger" disabled={deleting} onPress={()=>void remove()}>{deleting?'Deleting…':'Delete transaction'}</Button>
      <Button disabled={deleting} onPress={()=>setConfirm(false)}>Cancel</Button>
    </View>
  </View>:<ManageButtons hasNote={!!entry.note} onNotes={()=>{setNoteError('');setNoteDraft(entry.note);}} onEdit={()=>onEdit(entry)} onDelete={()=>{removeWithUndo(entry);onDelete();}}/>);
  return <FullScreen onClose={onClose}
    header={<View style={s.between}>
      <IconButton label="Back to ledger" icon={ArrowLeft} onPress={onClose}/>
      <T weight="bold" size={16}>Receipt</T>
      {entry?<Well small style={{paddingHorizontal:11,paddingVertical:4,borderRadius:20}}><T size={12} weight="mono" style={{color:c.accent}}>Ref #{entry.reference}</T></Well>:<View style={{width:42}}/>}
    </View>}
    footer={navigation}>
    {loading&&<Busy/>}
    {error&&<Notice onRetry={!entry?()=>reload(generation+1):undefined}>{error}</Notice>}
    {entry&&<>
      {!!actions&&management}
      <FadeIn offset={10}><ReceiptTicket row={entry} ledger={ledger} privateFields/></FadeIn>
      {!confirm&&<ShareCards onPick={setQuick}/>}
      {!actions&&management}
    </>}
    {entry&&quick&&<QuickReceiptAction key={quick} entry={entry} ledger={ledger} client={client} action={quick} onDone={()=>setQuick(null)}/>}
  </FullScreen>;
}
