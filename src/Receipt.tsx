import React,{useEffect,useRef,useState} from 'react';
import {Animated,Easing,Image,Platform,Pressable,StyleSheet,TextInput,View} from 'react-native';
import * as Haptics from 'expo-haptics';
import {LinearGradient} from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {captureRef} from 'react-native-view-shot';
import {ArrowLeft,BadgeCheck,CalendarDays,Check,CreditCard,Download,Edit3,House,Landmark,ReceiptText,Share2,StickyNote,Tags,Trash2} from 'lucide-react-native';
import {dateLabel,entryKindLabel,inr,isCreditCardMethod,signedAmount,type Entry,type Filters,type Ledger} from '../shared/ledger';
import {ApiError,errorText,LedgerClient} from './client';
import {Busy,Button,Card,FadeIn,FullScreen,IconButton,IconTile,Label,Notice,PressScale,Sheet,T,categoryIcon,editColor,font,paymentColor,s,useReducedMotion,useTheme,useToast} from './ui';

const banner=require('../assets/receipt-banner.png');
const seal=require('../assets/rupee.png');
function download(blob:Blob,name:string) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1500);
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
export function QuickReceiptAction({entry,ledger,client,action,onDone,onDeleted}:{entry:Entry;ledger:Ledger;client:LedgerClient;action:'share'|'download'|'delete';onDone:()=>void;onDeleted:()=>void}) {
  const c=useTheme();
  const view=useRef<React.ComponentRef<typeof View>>(null);
  const toast=useToast();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const started=useRef(false);
  const done=useRef(onDone);done.current=onDone;
  // Share/Download: the hidden receipt below renders first, then its image is shared.
  useEffect(()=>{
    if(action==='delete'||started.current)return;
    started.current=true;
    const timer=setTimeout(()=>{
      void shareReceiptImage(entry,ledger,action==='download',view)
        .then(()=>{toast(action==='download'?'Receipt downloaded':'Receipt shared');done.current();})
        .catch(error=>{if(error instanceof Error&&error.name==='AbortError')done.current();else setError(errorText(error));});
    },Platform.OS==='web'?0:450);
    return ()=>clearTimeout(timer);
  },[]);
  async function remove() {
    if(busy)return;
    setBusy(true);setError('');
    try{await client.call('entries/'+entry.id,'DELETE',{version:entry.version});toast('Transaction deleted');onDeleted();onDone();}
    catch(error){
      setError((error as {status?:number}).status===409?'This entry changed. Refresh and review the latest version before deleting.':errorText(error));
    }finally{setBusy(false);}
  }
  const title=entry.merchant||ledger.categories.find(x=>x.id===entry.categoryId)?.name||entryKindLabel(entry.kind,ledger.methods.find(x=>x.id===entry.methodId));
  if(action==='delete')return <Sheet title="Delete transaction?" onClose={()=>{if(!busy)onDone();}}>
    <Card style={{padding:12}}><View style={s.between}>
      <View style={{flex:1,gap:3}}><T size={15} weight="bold" lines={1}>{title}</T><T size={11} tone="muted" weight="mono">{dateLabel(entry.date,true)} · {entry.reference}</T></View>
      <T size={16} weight="bold" tone={entry.kind==='credit'||entry.kind==='refund'?'teal':entry.kind==='transfer'?'text':'coral'}>{signedAmount(entry)}</T>
    </View></Card>
    <T tone="muted">{deletePrompt(entry,ledger)}</T>
    {error&&<Notice>{error}</Notice>}
    <View style={{flexDirection:'row',gap:8}}>
      <Button disabled={busy} onPress={onDone} style={{flex:1}}>Cancel</Button>
      <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void remove()}
        style={({pressed})=>[s.row,{flex:1,gap:7,minHeight:42,justifyContent:'center',borderRadius:10,borderWidth:1,borderColor:c.coral+'80',
          backgroundColor:c.coral+(pressed?'40':'26'),opacity:busy?.5:1}]}>
        <Trash2 size={16} color={c.coral}/><T size={13} weight="bold" tone="coral">{busy?'Deleting…':'Delete'}</T>
      </Pressable>
    </View>
  </Sheet>;
  return <>
    {Platform.OS!=='web'&&<View pointerEvents="none" style={{position:'absolute',left:-10000,top:0,width:390}}>
      <View ref={view} collapsable={false} style={{backgroundColor:c.bg,gap:8,padding:8}}>
        <ReceiptArtwork title="Transaction Receipt" row={entry} showReference/>
        <ReceiptDetails row={entry} ledger={ledger} privateFields={false} includeNote={action==='download'}/>
      </View>
    </View>}
    {error?<Sheet title={action==='share'?'Couldn’t share':'Couldn’t download'} onClose={onDone}><Notice>{error}</Notice><Button onPress={onDone}>Close</Button></Sheet>
      :<View pointerEvents="none" style={{position:'absolute',left:0,right:0,bottom:96,alignItems:'center'}}>
        <View style={[s.row,{gap:8,paddingHorizontal:14,paddingVertical:9,borderRadius:20,borderWidth:1,borderColor:c.border,backgroundColor:c.raised}]}>
          {action==='share'?<Share2 size={15} color={c.accent}/>:<Download size={15} color={c.teal}/>}
          <T size={12} weight="medium">Preparing receipt image…</T>
        </View>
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
  ctx.fillStyle='#191C20';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#D9825B';ctx.fillRect(0,0,canvas.width,7);ctx.fillStyle='#FFB596';
  ctx.font='600 23px Geist, sans-serif';ctx.fillText('JATEEN’S LEDGERBOOK',40,57);
  ctx.textAlign='right';ctx.fillStyle='#F3EFEA';ctx.font='20px GeistMono, monospace';ctx.fillText(row.reference,700,57);
  ctx.textAlign='left';
  ctx.fillStyle='#F3EFEA';ctx.font='bold 35px SpaceBold, sans-serif';ctx.fillText('Transaction Receipt',40,114);
  ctx.fillStyle=row.kind==='credit'||row.kind==='refund'?'#6FD7D2':'#FFB596';ctx.font='bold 55px SpaceBold, sans-serif';
  ctx.fillText(signedAmount(row),40,191);
  rows.forEach(([label,value],i)=>{
    const y=247+i*52;ctx.fillStyle='#A2A7B0';ctx.font='20px Geist, sans-serif';ctx.textAlign='left';ctx.fillText(label,40,y);
    ctx.fillStyle='#F3EFEA';ctx.font='600 21px Geist, sans-serif';ctx.textAlign='right';ctx.fillText(value,700,y,455);
    ctx.fillStyle='#30353D';ctx.fillRect(40,y+17,660,1);
  });
  if(noteLines.length){
    ctx.textAlign='left';ctx.fillStyle='#A2A7B0';ctx.font='20px Geist, sans-serif';ctx.fillText('Notes',40,noteY);
    ctx.fillStyle='#F3EFEA';ctx.font=noteFont;
    noteLines.forEach((line,index)=>ctx.fillText(line,40,noteY+29+index*29));
  }
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not create the receipt image.')),'image/png'));
}
function ReceiptArtwork({title,row,close,showReference=false}:{title:string;row:Entry;close?:()=>void;showReference?:boolean}) {
  const c=useTheme();
  return <>
    <View style={{height:208,borderRadius:17,overflow:'hidden',borderWidth:1,borderColor:c.teal+'50',backgroundColor:c.surface}}>
      <Image source={banner} accessible={false} resizeMode="cover" style={{width:'100%',height:'100%'}}/>
      <LinearGradient colors={['#11131500','#11131535','#111315F0']} locations={[0,.48,1]} style={StyleSheet.absoluteFill}/>
      {close&&<View style={{position:'absolute',top:8,left:8}}><IconButton label="Back to ledger" icon={ArrowLeft} onPress={close}/></View>}
      <View style={[s.between,{position:'absolute',left:13,right:13,bottom:11}]}>
        <View style={[s.row,{gap:5,paddingHorizontal:9,paddingVertical:4,borderRadius:50,borderWidth:1,borderColor:'#6FD7D277',backgroundColor:'#111315E5'}]}>
          <BadgeCheck size={15} color="#6FD7D2"/><T size={12} weight="medium" style={{color:'#6FD7D2'}}>Recorded</T>
        </View>
        <T size={12} weight="mono" style={{color:'#E4E0DA'}}>{showReference?row.reference:dateLabel(row.date,true)}</T>
      </View>
    </View>
    <T size={30} weight="display" style={{textAlign:'center',letterSpacing:-.7,paddingVertical:3}}>{title}</T>
  </>;
}
function ReceiptDetails({row,ledger,privateFields,includeNote=privateFields}:{row:Entry;ledger:Ledger;privateFields:boolean;includeNote?:boolean}) {
  const c=useTheme();
  const pairs=Object.fromEntries(details(row,ledger,privateFields));
  const account=row.destinationId?`${pairs['From bank']} → ${pairs['To bank']}`:pairs.Account??pairs['Bank account'];
  const metadata=[
    {label:'Paid via',value:pairs['Payment method'],icon:CreditCard,color:pairs['Payment method']?paymentColor(pairs['Payment method'],c):c.accent},
    {label:'Category',value:pairs.Category,icon:categoryIcon(pairs.Category)??Tags,color:c.teal},
    {label:'Account',value:account,icon:pairs.Account?CreditCard:Landmark,color:c.accent},
    {label:'Transaction date',value:pairs.Date,icon:CalendarDays,color:c.accent},
  ];
  return <>
    <Card style={{borderRadius:15,borderColor:c.accent+'65',padding:12}}>
      <View style={[s.row,{gap:12}]}>
        <Image source={seal} accessible={false} resizeMode="cover" style={{width:76,height:76,borderRadius:12,borderWidth:1,borderColor:c.accent+'55'}}/>
        <View style={{flex:1,gap:2}}>
          <Label>{pairs.Type} entry</Label>
          <T size={32} weight="display" tone={row.kind==='credit'||row.kind==='refund'?'teal':row.kind==='transfer'?'text':'coral'}>{signedAmount(row)}</T>
          <T size={18} weight="medium" lines={2}>{row.merchant||pairs.Category||pairs.Type}</T>
        </View>
      </View>
    </Card>
    {!!pairs['Card credit']&&<Card style={{padding:12,gap:8}}>
      <View style={s.between}><View style={{flex:1}}><T size={12} tone="muted">Bank debit</T><T size={14}>{account}</T></View>
        <T size={15} tone="coral" weight="bold">{pairs['Bank debit']}</T></View>
      <View style={s.between}><View style={{flex:1}}><T size={12} tone="muted">Card credit</T><T size={14}>{pairs['Payment method']}</T></View>
        <T size={15} tone="teal" weight="bold">{pairs['Card credit']}</T></View>
    </Card>}
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      {metadata.map(({label,value,icon,color})=><Card key={label} style={{width:'48.4%',flexGrow:1,padding:9}}>
        <View style={[s.row,{gap:7,minHeight:47}]}>
          <IconTile icon={icon} color={color} size={33}/>
          <View style={{flex:1,gap:2}}><T size={11} tone="muted">{label}</T><T size={13} weight="medium" style={{color}}>{value??'—'}</T></View>
        </View>
      </Card>)}
    </View>
    {includeNote&&row.note&&<Card style={{padding:9}}><View style={[s.row,{alignItems:'flex-start'}]}>
      <IconTile icon={StickyNote} color={c.accent}/><View style={{flex:1,gap:2}}><T size={11} tone="muted">Notes</T><T size={13}>{row.note}</T></View>
    </View></Card>}
    {!!pairs['Original expense']&&<T size={10} tone="muted" weight="mono" style={{paddingHorizontal:3}}>Original {pairs['Original expense']}</T>}
  </>;
}
function ShareCards({onPick}:{onPick:(key:'share'|'download')=>void}) {
  const c=useTheme();
  return <View style={{flexDirection:'row',gap:8}}>
    {([{label:'Share',key:'share',icon:Share2,color:c.accent},{label:'Download',key:'download',icon:Download,color:c.teal}] as const).map(action=><PressScale
      accessibilityRole="button" key={action.key} onPress={()=>onPick(action.key)}
      style={[s.row,{flex:1,gap:7,padding:9,minHeight:67,borderWidth:1,borderRadius:13,borderColor:action.color+'70',backgroundColor:action.color+'20'}]}>
      <IconTile icon={action.icon} color={action.color} size={34}/>
      <View style={{flex:1}}><T size={15} weight="bold" style={{color:action.color}}>{action.label}</T><T size={11} tone="muted">Receipt image</T></View>
    </PressScale>)}
  </View>;
}
function ManageButtons({hasNote,onNotes,onEdit,onDelete}:{hasNote:boolean;onNotes:()=>void;onEdit:()=>void;onDelete:()=>void}) {
  const c=useTheme();
  return <View style={{flexDirection:'row',gap:8}}>
    {([
      {key:'notes',label:hasNote?'Edit notes':'Add notes',icon:StickyNote,color:c.netFlow,press:onNotes},
      {key:'edit',label:'Edit',icon:Edit3,color:editColor(c),press:onEdit},
      {key:'delete',label:'Delete',icon:Trash2,color:c.coral,press:onDelete},
    ] as const).map(action=><PressScale key={action.key} accessibilityRole="button" onPress={action.press}
      style={({pressed})=>[s.row,{flex:1,minWidth:0,gap:6,minHeight:44,paddingHorizontal:8,justifyContent:'center',borderRadius:11,borderWidth:1,
        borderColor:action.color+'70',backgroundColor:action.color+(pressed?'38':'20')}]}>
      <action.icon size={16} color={action.color} strokeWidth={2}/>
      <T size={13} weight="bold" lines={1} style={{color:action.color,flexShrink:1}}>{action.label}</T>
    </PressScale>)}
  </View>;
}
/** Celebratory pop-in for the "All logged" banner, with a check that bursts in over the artwork. */
function SuccessPop({children}:{children:React.ReactNode}) {
  const c=useTheme();
  const reduced=useReducedMotion();
  const native=Platform.OS!=='web';
  const [value]=useState(()=>new Animated.Value(0));
  const [check]=useState(()=>new Animated.Value(0));
  const [ring]=useState(()=>new Animated.Value(0));
  const [badge]=useState(()=>new Animated.Value(1));
  useEffect(()=>{
    if(reduced){value.setValue(1);check.setValue(1);badge.setValue(0);return;}
    if(native)void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
    Animated.sequence([
      Animated.parallel([
        Animated.spring(value,{toValue:1,useNativeDriver:native,speed:10,bounciness:9}),
        Animated.sequence([Animated.delay(120),Animated.spring(check,{toValue:1,useNativeDriver:native,speed:9,bounciness:14})]),
        Animated.sequence([Animated.delay(200),Animated.timing(ring,{toValue:1,duration:700,easing:Easing.out(Easing.cubic),useNativeDriver:native})]),
      ]),
      Animated.delay(650),
      // The check then fades away so the artwork shows clearly.
      Animated.timing(badge,{toValue:0,duration:350,easing:Easing.inOut(Easing.quad),useNativeDriver:native}),
    ]).start();
  },[reduced]);
  return <Animated.View style={{gap:8,opacity:value.interpolate({inputRange:[0,.5,1],outputRange:[0,1,1]}),transform:[{scale:value.interpolate({inputRange:[0,1],outputRange:[.9,1]})}]}}>
    {children}
    <Animated.View pointerEvents="none" style={{position:'absolute',top:104-44,left:0,right:0,alignItems:'center',opacity:badge}}>
      <Animated.View style={{position:'absolute',width:88,height:88,borderRadius:44,borderWidth:2,borderColor:c.teal,
        opacity:ring.interpolate({inputRange:[0,1],outputRange:[.9,0]}),transform:[{scale:ring.interpolate({inputRange:[0,1],outputRange:[.8,1.9]})}]}}/>
      <Animated.View style={{width:88,height:88,borderRadius:44,alignItems:'center',justifyContent:'center',backgroundColor:'#6FD7D2',
        shadowColor:'#6FD7D2',shadowOpacity:.55,shadowRadius:18,shadowOffset:{width:0,height:0},
        opacity:check.interpolate({inputRange:[0,.3,1],outputRange:[0,1,1]}),transform:[{scale:check}]}}>
        <Check size={46} color="#11201F" strokeWidth={3}/>
      </Animated.View>
    </Animated.View>
  </Animated.View>;
}
export function Saved({row,ledger,client,onHome,onReceipt,onEdit,onNotes,onDeleted}:{row:Entry;ledger:Ledger;client:LedgerClient;onHome:()=>void;onReceipt:()=>void;
  onEdit:(entry:Entry)=>void;onNotes:()=>void;onDeleted:()=>void}){
  const c=useTheme();
  const [time,setTime]=useState(10);
  const [paused,setPaused]=useState(false);
  const [quick,setQuick]=useState<'share'|'download'|'delete'|null>(null);
  const go=useRef(onHome);go.current=onHome;
  const act=(action:'share'|'download'|'delete')=>{setPaused(true);setQuick(action);};
  useEffect(()=>{
    if(paused)return;
    const started=Date.now();
    const timer=setInterval(()=>{
      const next=Math.max(0,10-Math.floor((Date.now()-started)/1000));
      setTime(next);
      if(next===0){clearInterval(timer);go.current();}
    },250);
    return ()=>clearInterval(timer);
  },[row.id,paused]);
  return <FullScreen onClose={onHome}>
    <SuccessPop><ReceiptArtwork row={row} title="All logged, Jateen!"/></SuccessPop>
    <FadeIn delay={160} style={{gap:8}}><ReceiptDetails row={row} ledger={ledger} privateFields/></FadeIn>
    <FadeIn delay={260}><ShareCards onPick={act}/></FadeIn>
    <FadeIn delay={320}><ManageButtons hasNote={!!row.note} onNotes={()=>{setPaused(true);onNotes();}} onEdit={()=>{setPaused(true);onEdit(row);}} onDelete={()=>act('delete')}/></FadeIn>
    {quick&&<QuickReceiptAction key={quick} entry={row} ledger={ledger} client={client} action={quick} onDone={()=>setQuick(null)}
      onDeleted={()=>{onDeleted();onHome();}}/>}
    <View style={{gap:9,paddingTop:7,marginTop:'auto'}}>
      {!paused&&<View style={[s.row,{justifyContent:'center'}]}>
        <View style={{width:37,height:37,alignItems:'center',justifyContent:'center',borderRadius:20,borderWidth:1,borderColor:c.teal+'70',backgroundColor:c.teal+'24'}}>
          <T size={12} weight="mono" tone="teal">{time}s</T>
        </View><T size={13} tone="muted">Heading home automatically</T>
      </View>}
      <Button kind="primary" icon={House} onPress={onHome} style={{minHeight:47,borderRadius:28,backgroundColor:'#FFB4AB'}}>Go to Home</Button>
      <Button kind="ghost" onPress={onReceipt} style={{minHeight:32,paddingVertical:5}}>View receipt</Button>
    </View>
  </FullScreen>;
}
export function Receipt({id,client,ledger,onClose,onEdit,onDelete,onNoteSaved,navigation,actions=false,confirmDelete=false,start}:{id:string;client:LedgerClient;ledger:Ledger;onClose:()=>void;onEdit:(entry:Entry)=>void;onDelete:()=>void;onNoteSaved:()=>void;navigation?:React.ReactNode;actions?:boolean;confirmDelete?:boolean;start?:'notes'}) {
  const c=useTheme();
  const [entry,setEntry]=useState<Entry|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  // Share/Download act straight away (no preview step).
  const [quick,setQuick]=useState<'share'|'download'|'delete'|null>(null);
  const toast=useToast();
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
      setEntry(saved);setNoteDraft(null);onNoteSaved();toast('Notes updated');if(start==='notes')onClose();
    }catch(error){
      if(error instanceof ApiError&&error.status===409)setNoteStale(true);
      setNoteError(errorText(error));
    }finally{noteRequest.current=false;setSavingNote(false);}
  }
  async function remove() {
    if(!entry||deleting)return;
    setDeleting(true);setError('');
    try {
      await client.call('entries/'+entry.id,'DELETE',{version:entry.version});toast('Transaction deleted');onDelete();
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
        style={{height:116,padding:12,borderRadius:10,borderWidth:1,borderColor:c.border,backgroundColor:c.raised,color:c.text,fontFamily:font.regular,fontSize:16}}/>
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
  </View>:<ManageButtons hasNote={!!entry.note} onNotes={()=>{setNoteError('');setNoteDraft(entry.note);}} onEdit={()=>onEdit(entry)} onDelete={()=>setQuick('delete')}/>);
  return <FullScreen onClose={onClose}
    header={!entry?<View style={s.row}><IconButton label="Back" icon={ArrowLeft} onPress={onClose}/>
      <T weight="display" size={21}>Transaction Receipt</T></View>:undefined}
    footer={navigation}>
    {loading&&<Busy/>}
    {error&&<Notice onRetry={!entry?()=>reload(generation+1):undefined}>{error}</Notice>}
    {entry&&<>
      {!!actions&&management}
      <ReceiptArtwork title="Transaction Receipt" row={entry} close={onClose} showReference/>
      <ReceiptDetails row={entry} ledger={ledger} privateFields/>
      {!confirm&&<ShareCards onPick={setQuick}/>}
      {!actions&&management}
    </>}
    {entry&&quick&&<QuickReceiptAction key={quick} entry={entry} ledger={ledger} client={client} action={quick} onDone={()=>setQuick(null)} onDeleted={onDelete}/>}
  </FullScreen>;
}
