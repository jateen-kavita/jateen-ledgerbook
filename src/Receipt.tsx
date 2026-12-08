import React,{useEffect,useRef,useState} from 'react';
import {Image,Platform,View} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {captureRef} from 'react-native-view-shot';
import {Check,Download,Edit3,ReceiptText,Share2,Trash2} from 'lucide-react-native';
import {dateLabel,kinds,signedAmount,type Entry,type Filters,type Ledger} from '../shared/ledger';
import {errorText,LedgerClient} from './client';
import {Busy,Button,Card,Label,Notice,Sheet,T,s,useTheme} from './ui';

const banner=require('../assets/receipt-banner.png');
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
  return <Sheet title="Entry saved" onClose={onHome}>
    <View style={{alignItems:'center',gap:8}}>
      <Image accessible={false} source={require('../assets/rupee.png')} style={{width:62,height:62,borderRadius:31}}/>
      <T size={27} weight="display">All logged, Jateen!</T>
      <T tone="muted" size={13}>Your transaction is in the ledger.</T>
    </View>
    <Image accessible={false} source={banner} resizeMode="cover" style={{width:'100%',height:128,borderRadius:12}}/>
    <Card style={{gap:10,padding:15}}>
      <T size={28} tone={row.kind==='credit'||row.kind==='refund'?'teal':'accent'} weight="display">{signedAmount(row)}</T>
      {details(row,ledger).filter(([label])=>['Reference','Date','Category','Payment method','Bank account','From bank','To bank'].includes(label)).map(([label,value])=><View style={s.between} key={label}><T size={12} tone="muted">{label}</T><T size={12} weight="bold">{value}</T></View>)}
    </Card>
    <Button kind="primary" icon={Check} onPress={onHome}>Go to Home</Button>
    <View style={s.between}><T size={11} tone="muted">Returning in {time}s</T><Button kind="ghost" onPress={onReceipt}>View receipt</Button></View>
    <View style={{height:3,backgroundColor:c.raised,borderRadius:4}}><View style={{width:`${time*10}%`,height:3,backgroundColor:c.copper,borderRadius:4}}/></View>
  </Sheet>;
}
export function Receipt({id,client,ledger,onClose,onEdit,onDelete,actions=false}:{id:string;client:LedgerClient;ledger:Ledger;onClose:()=>void;onEdit:(entry:Entry)=>void;onDelete:()=>void;actions?:boolean}) {
  const c=useTheme();
  const [entry,setEntry]=useState<Entry|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [sharing,setSharing]=useState(false);
  const [sharePreview,setSharePreview]=useState(false);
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
  return <Sheet title={sharePreview?'Receipt share preview':'Transaction receipt'} onClose={sharePreview?()=>setSharePreview(false):onClose}>
    {loading&&<Busy/>}
    {error&&<Notice onRetry={!entry?()=>reload(generation+1):undefined}>{error}</Notice>}
    {entry&&<>
      <View ref={exportCard} collapsable={false} style={{backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:14,overflow:'hidden'}}>
        <Image source={banner} accessible={false} resizeMode="cover" style={{width:'100%',height:124}}/>
        <View style={{gap:12,padding:17}}>
          <View style={{gap:5}}><Label tone="accent">{sharePreview?'Jateen’s Ledgerbook':kinds[entry.kind]}</Label>
            <T size={32} weight="display" tone={entry.kind==='credit'||entry.kind==='refund'?'teal':entry.kind==='transfer'?'text':'coral'}>{signedAmount(entry)}</T>
          </View>
          {details(entry,ledger,!sharePreview).map(([label,value])=><View key={label} style={[s.between,{alignItems:'flex-start',paddingTop:8,borderTopWidth:1,borderTopColor:c.border}]}>
            <T size={12} tone="muted">{label}</T><T size={13} weight="medium" style={{textAlign:'right',flex:1}}>{value}</T>
          </View>)}
        </View>
      </View>
      {sharePreview?<><T size={12} tone="muted">Notes and account suffixes are hidden.</T><View style={s.wrap}>
        <Button icon={Share2} disabled={sharing} kind="primary" onPress={()=>void share(false)}>{sharing?'Preparing…':'Share image'}</Button>
        <Button icon={Download} disabled={sharing} onPress={()=>void share(true)}>Download image</Button>
        <Button onPress={()=>setSharePreview(false)}>Back to receipt</Button>
      </View></>:<>
        {!confirm&&<View style={s.wrap}>
          <Button icon={Share2} onPress={()=>setSharePreview(true)} kind="primary">Share or download</Button>
          <Button icon={Edit3} onPress={()=>onEdit(entry)}>Edit</Button>
          <Button icon={Trash2} kind="danger" onPress={()=>setConfirm(true)}>Delete</Button>
        </View>}
        {confirm&&<><T tone="muted">Delete this transaction and update the affected balances?</T><View style={s.wrap}>
          <Button kind="danger" disabled={deleting} onPress={()=>void remove()}>{deleting?'Deleting…':'Delete transaction'}</Button>
          <Button disabled={deleting} onPress={()=>setConfirm(false)}>Cancel</Button>
        </View></>}
      </>}
    </>}
  </Sheet>;
}
