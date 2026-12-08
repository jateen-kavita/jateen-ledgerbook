import React,{useEffect,useRef,useState} from 'react';
import {Image,Platform,Pressable,StyleSheet,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {captureRef} from 'react-native-view-shot';
import {ArrowLeft,BadgeCheck,CalendarDays,CreditCard,Download,Edit3,House,Landmark,ReceiptText,Share2,StickyNote,Tags,Trash2} from 'lucide-react-native';
import {dateLabel,kinds,signedAmount,type Entry,type Filters,type Ledger} from '../shared/ledger';
import {errorText,LedgerClient} from './client';
import {Busy,Button,Card,FullScreen,IconButton,IconTile,Label,Notice,T,categoryIcons,paymentColor,s,useTheme} from './ui';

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
function details(row:Entry,ledger:Ledger,privateFields=false) {
  const byId=ledger.accounts.find(x=>x.id===row.accountId);
  const to=ledger.accounts.find(x=>x.id===row.destinationId);
  const displayBank=byId?byId.name+(privateFields&&byId.suffix?' •••• '+byId.suffix:''):'Outside tracked banks';
  return [
    ['Reference',row.reference],['Date',dateLabel(row.date,true)],['Type',kinds[row.kind]],['Merchant',row.merchant],
    ['Category',ledger.categories.find(x=>x.id===row.categoryId)?.name],
    ['Payment method',ledger.methods.find(x=>x.id===row.methodId)?.name],
    [row.destinationId?'From bank':'Bank account',displayBank],
    ['To bank',to?to.name+(privateFields&&to.suffix?' •••• '+to.suffix:''):undefined],
    ['Original expense',row.refundId?ledger.entries.find(x=>x.id===row.refundId)?.reference:undefined],
    ['Note',privateFields?row.note:undefined]
  ].filter((pair):pair is [string,string]=>!!pair[1]);
}
async function webImage(row:Entry,pairs:[string,string][]) {
  const canvas=document.createElement('canvas');canvas.width=740;canvas.height=270+pairs.length*52;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Could not generate a receipt image.');
  ctx.fillStyle='#191C20';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#D9825B';ctx.fillRect(0,0,canvas.width,7);ctx.fillStyle='#FFB596';
  ctx.font='600 23px Geist, sans-serif';ctx.fillText('JATEEN’S LEDGERBOOK',40,57);
  ctx.fillStyle='#F3EFEA';ctx.font='bold 35px SpaceBold, sans-serif';ctx.fillText('Transaction receipt',40,114);
  ctx.fillStyle=row.kind==='credit'||row.kind==='refund'?'#6FD7D2':'#FFB596';ctx.font='bold 55px SpaceBold, sans-serif';
  ctx.fillText(signedAmount(row),40,191);
  pairs.forEach(([label,value],i)=>{
    const y=247+i*52;ctx.fillStyle='#A2A7B0';ctx.font='20px Geist, sans-serif';ctx.textAlign='left';ctx.fillText(label,40,y);
    ctx.fillStyle='#F3EFEA';ctx.font='600 21px Geist, sans-serif';ctx.textAlign='right';ctx.fillText(value,700,y,455);
    ctx.fillStyle='#30353D';ctx.fillRect(40,y+17,660,1);
  });
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not create the receipt image.')),'image/png'));
}
function ReceiptArtwork({title,row,close}:{title:string;row:Entry;close?:()=>void}) {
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
        <T size={12} weight="mono" style={{color:'#E4E0DA'}}>{dateLabel(row.date,true)}</T>
      </View>
    </View>
    <T size={30} weight="display" style={{textAlign:'center',letterSpacing:-.7,paddingVertical:3}}>{title}</T>
  </>;
}
function ReceiptDetails({row,ledger,privateFields}:{row:Entry;ledger:Ledger;privateFields:boolean}) {
  const c=useTheme();
  const pairs=Object.fromEntries(details(row,ledger,privateFields));
  const account=row.destinationId?`${pairs['From bank']} → ${pairs['To bank']}`:pairs['Bank account'];
  const metadata=[
    {label:'Paid via',value:pairs['Payment method'],icon:CreditCard,color:pairs['Payment method']?paymentColor(pairs['Payment method'],c):c.accent},
    {label:'Category',value:pairs.Category,icon:categoryIcons[pairs.Category]??Tags,color:c.teal},
    {label:'Account',value:account,icon:Landmark,color:c.accent},
    {label:'Transaction date',value:pairs.Date,icon:CalendarDays,color:c.accent},
  ];
  return <>
    <Card style={{borderRadius:15,borderColor:c.accent+'65',padding:12}}>
      <View style={[s.row,{gap:12}]}>
        <Image source={seal} accessible={false} resizeMode="cover" style={{width:76,height:76,borderRadius:12,borderWidth:1,borderColor:c.accent+'55'}}/>
        <View style={{flex:1,gap:2}}>
          <Label>{kinds[row.kind]} entry</Label>
          <T size={32} weight="display" tone={row.kind==='credit'||row.kind==='refund'?'teal':row.kind==='transfer'?'text':'coral'}>{signedAmount(row)}</T>
          <T size={18} weight="medium" lines={2}>{row.merchant||pairs.Category||kinds[row.kind]}</T>
        </View>
      </View>
    </Card>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      {metadata.map(({label,value,icon,color})=><Card key={label} style={{width:'48.4%',flexGrow:1,padding:9}}>
        <View style={[s.row,{gap:7,minHeight:47}]}>
          <IconTile icon={icon} color={color} size={33}/>
          <View style={{flex:1,gap:2}}><T size={11} tone="muted">{label}</T><T size={13} weight="medium" style={{color}}>{value??'—'}</T></View>
        </View>
      </Card>)}
    </View>
    {privateFields&&row.note&&<Card style={{padding:9}}><View style={s.row}>
      <IconTile icon={StickyNote} color={c.accent}/><View style={{flex:1,gap:2}}><T size={11} tone="muted">Notes</T><T size={13}>{row.note}</T></View>
    </View></Card>}
    <View style={[s.between,{flexWrap:'wrap',paddingHorizontal:3,paddingVertical:3}]}>
      <T size={10} tone="muted" weight="mono">Ref {row.reference}</T>
      {!!pairs['Original expense']&&<T size={10} tone="muted" weight="mono">Original {pairs['Original expense']}</T>}
    </View>
  </>;
}
export function Saved({row,ledger,onHome,onReceipt}:{row:Entry;ledger:Ledger;onHome:()=>void;onReceipt:()=>void}){
  const c=useTheme();
  const [time,setTime]=useState(10);
  const go=useRef(onHome);go.current=onHome;
  useEffect(()=>{
    const started=Date.now();
    const timer=setInterval(()=>{
      const next=Math.max(0,10-Math.floor((Date.now()-started)/1000));
      setTime(next);
      if(next===0){clearInterval(timer);go.current();}
    },250);
    return ()=>clearInterval(timer);
  },[row.id]);
  return <FullScreen onClose={onHome}>
    <ReceiptArtwork row={row} title="All logged, Jateen!"/>
    <ReceiptDetails row={row} ledger={ledger} privateFields/>
    <View style={{gap:9,paddingTop:7,marginTop:'auto'}}>
      <View style={[s.row,{justifyContent:'center'}]}>
        <View style={{width:37,height:37,alignItems:'center',justifyContent:'center',borderRadius:20,borderWidth:1,borderColor:c.teal+'70',backgroundColor:c.teal+'24'}}>
          <T size={12} weight="mono" tone="teal">{time}s</T>
        </View><T size={13} tone="muted">Heading home automatically</T>
      </View>
      <Button kind="primary" icon={House} onPress={onHome} style={{minHeight:47,borderRadius:28,backgroundColor:'#FFB4AB'}}>Go to Home</Button>
      <Button kind="ghost" onPress={onReceipt} style={{minHeight:32,paddingVertical:5}}>View receipt</Button>
    </View>
  </FullScreen>;
}
export function Receipt({id,client,ledger,onClose,onEdit,onDelete,navigation,actions=false}:{id:string;client:LedgerClient;ledger:Ledger;onClose:()=>void;onEdit:(entry:Entry)=>void;onDelete:()=>void;navigation?:React.ReactNode;actions?:boolean}) {
  const c=useTheme();
  const [entry,setEntry]=useState<Entry|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [sharing,setSharing]=useState(false);
  const [sharePreview,setSharePreview]=useState<'share'|'download'|null>(null);
  const [deleting,setDeleting]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [generation,reload]=useState(0);
  const exportCard=useRef<React.ComponentRef<typeof View>>(null);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');setEntry(null);
    client.call<Entry>('entries/'+id).then(row=>{if(active)setEntry(row);})
      .catch(error=>{if(active)setError(errorText(error));}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[id,client,generation]);
  async function remove() {
    if(!entry||deleting)return;
    setDeleting(true);setError('');
    try {
      await client.call('entries/'+entry.id,'DELETE',{version:entry.version});onDelete();
    } catch(error){
      setError(errorText(error));setConfirm(false);
      if((error as {status?:number}).status===409){reload(generation+1);setError('This entry changed. Review the latest version before deleting.');}
    }finally{setDeleting(false);}
  }
  async function share(save:boolean) {
    if(!entry||sharing)return;
    setSharing(true);setError('');
    let uri:string|undefined;
    try {
      const name=entry.reference+'.png';
      if(Platform.OS==='web'){
        const blob=await webImage(entry,details(entry,ledger));
        const file=new File([blob],name,{type:'image/png'});
        if(!save&&navigator.canShare?.({files:[file]}))await navigator.share({files:[file],title:'Ledgerbook receipt'});
        else download(blob,name);
        return;
      }
      if(!await Sharing.isAvailableAsync())throw new Error('Image sharing is unavailable on this device.');
      uri=await captureRef(exportCard,{format:'png',quality:1,result:'tmpfile'});
      await Sharing.shareAsync(uri,{mimeType:'image/png',UTI:'public.png',dialogTitle:save?'Save receipt image':'Share receipt'});
    } catch(error) {
      if(!(error instanceof Error&&error.name==='AbortError'))setError(errorText(error));
    } finally {
      if(uri)await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>{});
      setSharing(false);
    }
  }
  const management=entry&&(confirm?<View style={{gap:8}}>
    <T tone="muted">Delete this transaction and update the affected balances?</T>
    <View style={s.wrap}>
      <Button kind="danger" disabled={deleting} onPress={()=>void remove()}>{deleting?'Deleting…':'Delete transaction'}</Button>
      <Button disabled={deleting} onPress={()=>setConfirm(false)}>Cancel</Button>
    </View>
  </View>:<View style={s.wrap}>
    <Button icon={Edit3} onPress={()=>onEdit(entry)}>Edit</Button>
    <Button icon={Trash2} kind="danger" onPress={()=>setConfirm(true)}>Delete</Button>
  </View>);
  return <FullScreen onClose={sharePreview?()=>setSharePreview(null):onClose}
    header={(!entry||sharePreview)?<View style={s.row}><IconButton label="Back" icon={ArrowLeft} onPress={()=>sharePreview?setSharePreview(null):onClose()}/>
      <T weight="display" size={21}>{sharePreview?'Receipt share preview':'Transaction receipt'}</T></View>:undefined}
    footer={!sharePreview?navigation:undefined}>
    {loading&&<Busy/>}
    {error&&<Notice onRetry={!entry?()=>reload(generation+1):undefined}>{error}</Notice>}
    {entry&&<>
      {!!actions&&!sharePreview&&management}
      {!sharePreview&&<ReceiptArtwork title="Transaction receipt" row={entry} close={onClose}/>}
      <View ref={exportCard} collapsable={false} style={{backgroundColor:c.bg,gap:8,padding:sharePreview?8:0}}>
        {sharePreview&&<ReceiptArtwork title="Transaction receipt" row={entry}/>}
        <ReceiptDetails row={entry} ledger={ledger} privateFields={!sharePreview}/>
      </View>
      {sharePreview?<><T size={12} tone="muted">Notes and account suffixes are hidden.</T>
        <Button icon={sharePreview==='share'?Share2:Download} disabled={sharing} kind="primary" onPress={()=>void share(sharePreview==='download')}>
          {sharing?'Preparing…':sharePreview==='share'?'Share image':'Download image'}
        </Button>
      </>:<>
        {!confirm&&<><View style={{flexDirection:'row',gap:8}}>
          {([{label:'Share',key:'share',icon:Share2,color:c.accent},{label:'Download',key:'download',icon:Download,color:c.teal}] as const).map(action=><Pressable
            accessibilityRole="button" key={action.key} onPress={()=>setSharePreview(action.key)}
            style={[s.row,{flex:1,gap:7,padding:9,minHeight:67,borderWidth:1,borderRadius:13,borderColor:action.color+'70',backgroundColor:action.color+'20'}]}>
            <IconTile icon={action.icon} color={action.color} size={34}/>
            <View style={{flex:1}}><T size={15} weight="bold" style={{color:action.color}}>{action.label}</T><T size={11} tone="muted">Receipt image</T></View>
          </Pressable>)}
        </View></>}
        {!actions&&management}
      </>}
    </>}
  </FullScreen>;
}
