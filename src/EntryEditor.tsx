import React,{useRef,useState} from 'react';
import {PanResponder,Platform,Pressable,ScrollView,TextInput,View} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import {ArrowRight,CalendarDays,Check,ChevronDown,Delete,X} from 'lucide-react-native';
import {dateLabel,inr,kinds,parsePaise,today,validDate,type Entry,type EntryInput,type Kind,type Ledger} from '../shared/ledger';
import {ApiError,errorText,LedgerClient} from './client';
import {Button,Chip,DateField,Field,FullScreen,IconButton,Label,Notice,Segments,T,categoryIcons,dark,font,paymentColor,s,useTheme} from './ui';

const keys=['1','2','3','4','5','6','7','8','9','.','0','⌫'];
export function keypadFeedback(){
  if(Platform.OS!=='web')void Haptics.selectionAsync().catch(()=>{});
}
function Slide({amount,save,disabled}:{amount:number|null;save:()=>void;disabled:boolean}) {
  const c=useTheme();
  const [width,setWidth]=useState(0);
  const [move,setMove]=useState(0);
  const movable=Math.max(1,width-54);
  const pan=PanResponder.create({
    onStartShouldSetPanResponder:()=>!disabled,
    onMoveShouldSetPanResponder:(_,g)=>!disabled&&Math.abs(g.dx)>5,
    onPanResponderMove:(_,g)=>setMove(Math.min(movable,Math.max(0,g.dx))),
    onPanResponderRelease:(_,g)=>{setMove(0);if(g.dx>=movable*.72)save();},
    onPanResponderTerminate:()=>setMove(0),
  });
  return <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={[s.row,{height:56,borderRadius:29,backgroundColor:c.surface,borderWidth:1,borderColor:c.coral+'65',overflow:'hidden',justifyContent:'center'}]}>
    <View style={{position:'absolute',left:0,top:0,bottom:0,width:move+26,backgroundColor:c.coral+'45'}}/>
    <T size={13} tone="accent" weight="bold">{amount&&amount>0?`Slide to save ${inr(amount)}`:'Slide to save'}</T>
    <View {...pan.panHandlers} accessible={false} style={{position:'absolute',left:4+move,top:4,width:46,height:46,borderRadius:24,backgroundColor:dark.coral,alignItems:'center',justifyContent:'center'}}>
      <ArrowRight size={20} color={c.ink}/>
    </View>
  </View>;
}
export function EntryEditor({ledger,client,entry,initial='debit',source,onClose,onSaved,onStale}:{ledger:Ledger;client:LedgerClient;entry?:Entry;initial?:Kind;source?:string;onClose:()=>void;onSaved:(row:Entry,updated:boolean)=>void;onStale:(id:string)=>void}) {
  const c=useTheme();
  const methodDefault=ledger.methods.find(m=>!m.archived)?.id??'';
  const defaultBank=source??ledger.defaultId??ledger.accounts.find(a=>!a.archived)?.id??'';
  const defaultCategory=(kind:Kind)=>ledger.categories.find(x=>!x.archived&&x.kind===(kind==='credit'?'credit':'debit'))?.id??'';
  const [kind,setKind]=useState<Kind>(entry?.kind??initial);
  const [value,setValue]=useState(entry?String(entry.amount/100):'');
  const [date,setDate]=useState(entry?.date??today());
  const [method,setMethod]=useState(entry?.methodId??methodDefault);
  const [category,setCategory]=useState(entry?.categoryId??defaultCategory(initial));
  const [bank,setBank]=useState(entry?.accountId??defaultBank);
  const [destination,setDestination]=useState(entry?.destinationId??'');
  const [merchant,setMerchant]=useState(entry?.merchant??'');
  const [note,setNote]=useState(entry?.note??'');
  const [refund,setRefund]=useState(entry?.refundId??'');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [stale,setStale]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [showRefunds,setShowRefunds]=useState(false);
  const [showDetails,setShowDetails]=useState(!!entry);
  const [showDate,setShowDate]=useState(false);
  const pending=useRef<{requestId:string;input:EntryInput}|null>(null);
  const sending=useRef(false);
  const selectedMethod=ledger.methods.find(x=>x.id===method);
  const needsBank=kind==='transfer'||kind==='credit'||kind==='settlement'||(kind==='debit'&&selectedMethod?.kind==='bank');
  const bankShown=needsBank||kind==='refund';
  const amount=parsePaise(value);
  const available=ledger.accounts.filter(x=>!x.archived||x.id===entry?.accountId||x.id===entry?.destinationId);
  const activeCategories=ledger.categories.filter(x=>(!x.archived||x.id===entry?.categoryId)&&x.kind===(kind==='credit'?'credit':'debit'));
  const merchants=Array.from(new Set(ledger.entries.filter(x=>x.categoryId===category&&x.merchant&&x.merchant!==merchant&&x.merchant.toLowerCase().includes(merchant.toLowerCase())).map(x=>x.merchant))).slice(0,4);
  const linked=ledger.entries.find(x=>x.id===refund);
  const editLocked=uncertain||saving||stale;
  const setType=(type:Kind)=>{if(editLocked)return;setKind(type);setCategory(defaultCategory(type));setRefund('');setError('');};
  const key=(digit:string)=>{
    if(editLocked)return;
    keypadFeedback();
    setValue(previous=>{
      if(digit==='⌫')return previous.slice(0,-1);
      const next=(digit==='.'&&!previous?'0':previous)+digit;
      if(!/^\d{1,9}(\.\d{0,2})?$/.test(next))return previous;
      return next.replace(/^0+(?=\d)/,'');
    });
  };
  async function save(){
    if(sending.current||stale)return;
    if(!pending.current) {
      if(!amount||amount<0){setError('Enter an amount greater than zero.');return;}
      if(!validDate(date)||date>today()){setError('Select a valid date through today.');return;}
      if(needsBank&&!bank){setError('Choose a bank for this transaction.');return;}
      if(kind==='transfer'&&(!destination||destination===bank)){setError('Choose two different banks.');return;}
      const input:EntryInput={kind,amount,date,methodId:kind==='transfer'?null:method||null,
        categoryId:kind==='transfer'||kind==='settlement'?null:linked?.categoryId??(category||null),
        accountId:bankShown?bank||null:null,destinationId:kind==='transfer'?destination:null,
        merchant,note,refundId:kind==='refund'?refund||null:null};
      pending.current={input,requestId:Crypto.randomUUID()};
    }
    sending.current=true;setSaving(true);setError('');
    try {
      const current=pending.current;
      const saved=entry?await client.call<Entry>('entries/'+entry.id,'PATCH',{...current.input,version:entry.version})
        :await client.call<Entry>('entries','POST',{...current.input,requestId:current.requestId});
      pending.current=null;setUncertain(false);
      if(Platform.OS!=='web')void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
      onSaved(saved,!!entry);
    } catch(error) {
      const status=error instanceof ApiError?error.status:0;
      if(!entry&&(status===0||status>=500)){
        setUncertain(true);setError('The save may have reached the server. Retry this same entry to confirm the result.');
      } else {
        pending.current=null;setUncertain(false);setError(errorText(error));
        if(status===409&&entry)setStale(true);
      }
    } finally {sending.current=false;setSaving(false);}
  }
  const close=()=>{if(!sending.current&&!uncertain)onClose();};
  const selectableKind=kind==='refund'?'credit':kind==='settlement'?'debit':kind;
  const header=<View style={[s.row,{gap:6}]}>
    <IconButton icon={X} label={entry?'Close edit transaction':'Close quick entry'} onPress={close}/>
    <Segments items={[{key:'debit',label:'Debit',color:dark.coral},{key:'credit',label:'Credit',color:dark.teal},{key:'transfer',label:'Transfer',color:dark.accent}]}
      value={selectableKind} onChange={setType} rounded/>
    <IconButton icon={CalendarDays} label={`Transaction date, ${dateLabel(date,true)}`} onPress={()=>{if(!editLocked)setShowDate(!showDate);}}/>
  </View>;
  return <FullScreen onClose={close} header={header}>
    {showDate&&<DateField label="Transaction date" value={date} onChange={next=>{if(!editLocked)setDate(next);}} onDismiss={()=>setShowDate(false)}/>}
    <View style={{gap:8,alignItems:'center',paddingBottom:4}}>
        <View style={{alignItems:'center',gap:4,paddingVertical:6}}>
          <View style={[s.row,{justifyContent:'center',gap:3}]}><T size={24} weight="display" tone="muted">₹</T>
            <TextInput accessibilityLabel="Amount" editable={!editLocked} keyboardType="decimal-pad" showSoftInputOnFocus={Platform.OS==='web'} value={value}
              placeholder="0" placeholderTextColor={c.dim} selectTextOnFocus onChangeText={next=>{if(/^\d{0,9}(\.\d{0,2})?$/.test(next))setValue(next.startsWith('.')?'0'+next:next);}}
              style={{color:c.text,fontFamily:font.display,fontSize:48,minWidth:39,maxWidth:'83%',width:Math.max(39,value.length*29),paddingVertical:1}}/>
          </View>
        </View>
      <TextInput accessibilityLabel="Merchant or subcategory" value={merchant} editable={!editLocked} onChangeText={setMerchant} maxLength={100}
        placeholder="Merchant or subcategory" placeholderTextColor={c.muted} style={{width:'84%',maxWidth:290,minHeight:38,textAlign:'center',paddingHorizontal:12,borderRadius:20,
        borderWidth:1,borderColor:c.border,backgroundColor:c.surface,color:c.text,fontFamily:font.regular,fontSize:13}}/>
      {!!merchant&&!!merchants.length&&<View style={[s.wrap,{justifyContent:'center'}]}>{merchants.map(name=><Chip key={name} label={name} onPress={()=>{if(!editLocked)setMerchant(name);}}/>)}</View>}
    </View>
    <View style={{gap:8}}>
        {kind!=='transfer'&&<View style={{gap:7}}><Label>Payment method</Label><View style={s.wrap}>
          {ledger.methods.filter(x=>!x.archived||x.id===entry?.methodId).map(x=><Chip key={x.id} label={x.name} color={paymentColor(x.name,c)} selected={method===x.id} onPress={()=>{if(!editLocked)setMethod(x.id);}}/>)}
        </View></View>}
        {kind!=='transfer'&&kind!=='settlement'&&<View style={{gap:7}}><Label>Category</Label>
          {linked?<T size={13}>{ledger.categories.find(x=>x.id===linked.categoryId)?.name??'Original category'}</T>:<View style={s.wrap}>
            {activeCategories.map(x=><Chip key={x.id} label={x.name} icon={categoryIcons[x.name]} color={kind==='credit'?c.teal:c.coral} selected={category===x.id} onPress={()=>{if(!editLocked)setCategory(x.id);}}/>)}
          </View>}
        </View>}
      <View style={[s.wrap,{justifyContent:'space-between'}]}>
        <T size={11} tone="muted">{bankShown?(available.find(account=>account.id===bank)?.name??'Choose bank'):'Outside tracked banks'} · {dateLabel(date)}</T>
        <Chip label={showDetails?'Hide details':'Entry details'} icon={ChevronDown} selected={showDetails} onPress={()=>setShowDetails(!showDetails)}/>
      </View>
      {(showDetails||kind==='transfer'||kind==='refund'||kind==='settlement')&&<>
        <View style={s.wrap}>
          <Chip label="Refund" color={c.teal} selected={kind==='refund'} onPress={()=>setType('refund')}/>
          <Chip label="Bank settlement" color={c.coral} selected={kind==='settlement'} onPress={()=>setType('settlement')}/>
        </View>
        {bankShown&&<View style={{gap:7}}><Label>{kind==='transfer'?'From bank':kind==='refund'?'Receiving bank':kind==='credit'?'Receiving bank':'Funding bank'}</Label><View style={s.wrap}>
          {kind==='refund'&&<Chip label="Outside tracked banks" selected={!bank} onPress={()=>{if(!editLocked)setBank('');}}/>}
          {available.map(x=><Chip key={x.id} label={x.name} selected={bank===x.id} onPress={()=>{if(!editLocked)setBank(x.id);}}/>)}
        </View></View>}
        {kind==='transfer'&&<View style={{gap:7}}><Label>To bank</Label><View style={s.wrap}>
          {available.filter(x=>x.id!==bank).map(x=><Chip key={x.id} label={x.name} selected={destination===x.id} onPress={()=>{if(!editLocked)setDestination(x.id);}}/>)}
        </View></View>}
        {kind==='refund'&&<View style={{gap:7}}>
          <Button onPress={()=>setShowRefunds(!showRefunds)}>{linked?`Linked to ${linked.merchant||linked.reference}`:'Link original expense'}</Button>
          {showRefunds&&<ScrollView style={{maxHeight:150}} nestedScrollEnabled contentContainerStyle={{gap:6}}>
            <Chip label="No linked expense" selected={!refund} onPress={()=>{if(!editLocked){setRefund('');setShowRefunds(false);}}}/>
            {ledger.entries.filter(x=>x.kind==='debit').map(x=><Chip key={x.id} label={`${x.merchant||x.reference} · ${inr(x.amount)} · ${dateLabel(x.date)}`} selected={x.id===refund} onPress={()=>{if(!editLocked){setRefund(x.id);setShowRefunds(false);}}}/>)}
          </ScrollView>}
        </View>}
        <Field label="Note (optional)" value={note} onChange={next=>{if(!editLocked)setNote(next);}} placeholder="Add a note" maxLength={500}/>
      </>}
    </View>
    <View style={{gap:10,marginTop:'auto',paddingTop:5}}>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,justifyContent:'space-between'}}>
          {keys.map(k=><Pressable key={k} disabled={editLocked} accessibilityRole="button" accessibilityLabel={k==='⌫'?'Backspace':k==='.'?'Decimal point':k} onPress={()=>key(k)}
            style={({pressed})=>({width:'32%',minHeight:46,alignItems:'center',justifyContent:'center',borderRadius:9,borderWidth:1,borderColor:c.border,backgroundColor:pressed?c.copper+'38':c.surface})}>
            {k==='⌫'?<Delete size={18} color={c.muted}/>:<T size={17} weight="mono">{k}</T>}
          </Pressable>)}
        </View>
      {!entry&&!uncertain&&<Slide amount={amount} save={save} disabled={editLocked}/>}
      {error&&<Notice>{error}</Notice>}
      {stale&&<Button onPress={()=>onStale(entry!.id)}>Reload transaction</Button>}
      <Button kind={entry||uncertain?'primary':'ghost'} style={{minHeight:38,borderRadius:24}} disabled={saving||stale} icon={Check} onPress={save}>
        {saving?'Saving…':uncertain?'Retry save':entry?'Save changes':'Save transaction'}
      </Button>
    </View>
  </FullScreen>;
}
