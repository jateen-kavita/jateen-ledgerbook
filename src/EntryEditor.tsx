import React,{useEffect,useRef,useState} from 'react';
import {Animated,Platform,Pressable,ScrollView,Text,TextInput,View,type TextStyle} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import {CalendarDays,CreditCard,Delete,RotateCcw,Sparkles,X} from 'lucide-react-native';
import {amountInWords,dateLabel,groupAmountInput,inr,isBankPaymentMethod,isCreditCardMethod,kinds,parsePaise,today,validDate,type Entry,type EntryInput,type Kind,type Ledger} from '../shared/ledger';
import {ApiError,errorText,LedgerClient} from './client';
import {Button,Chip,DateField,FadeIn,FullScreen,IconButton,Label,Notice,PaymentMethodRow,Segments,T,categoryIcon,dark,font,s,useReducedMotion,useTheme,useToast} from './ui';
import {SlideToSave} from './SlideToSave';
import type {AiDraft} from './AiFill';

const keys=['1','2','3','4','5','6','7','8','9','.','0','⌫'];
export function keypadFeedback(){
  if(Platform.OS!=='web')void Haptics.selectionAsync().catch(()=>{});
}
export function EntryEditor({ledger,client,entry,initial='debit',source,draft,onClose,onSaved,onStale}:{ledger:Ledger;client:LedgerClient;entry?:Entry;initial?:Kind;source?:string;draft?:AiDraft;onClose:()=>void;onSaved:(row:Entry,updated:boolean)=>void;onStale:(id:string)=>void}) {
  const c=useTheme();
  const methodDefault=ledger.methods.find(m=>!m.archived)?.id??'';
  const defaultBank=source??ledger.defaultId??ledger.accounts.find(a=>!a.archived)?.id??'';
  const defaultCategory=(kind:Kind)=>ledger.categories.find(x=>!x.archived&&x.kind===(kind==='credit'?'credit':'debit'))?.id??'';
  const [kind,setKind]=useState<Kind>(entry?.kind??initial);
  const [value,setValue]=useState(entry?String(entry.amount/100):'');
  const [date,setDate]=useState(entry?.date??today());
  const [method,setMethod]=useState(entry?.methodId??methodDefault);
  const [repayCard,setRepayCard]=useState(entry?.kind==='settlement'?entry.methodId??'':ledger.methods.find(item=>!item.archived&&isCreditCardMethod(item))?.id??'');
  const [category,setCategory]=useState(entry?.categoryId??defaultCategory(initial));
  const [bank,setBank]=useState(entry?entry.accountId??'':defaultBank);
  const [destination,setDestination]=useState(entry?.destinationId??'');
  const [merchant,setMerchant]=useState(entry?.merchant??'');
  const [note,setNote]=useState(entry?.note??'');
  const toast=useToast();
  const [refund,setRefund]=useState(entry?.refundId??'');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [stale,setStale]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [showRefunds,setShowRefunds]=useState(false);
  const [showDate,setShowDate]=useState(false);
  const [slideDragging,setSlideDragging]=useState(false);
  const [amountWidth,setAmountWidth]=useState(290);
  const pending=useRef<{requestId:string;input:EntryInput}|null>(null);
  const sending=useRef(false);
  const activeMethods=ledger.methods.filter(x=>!x.archived||x.id===entry?.methodId);
  const repayCards=activeMethods.filter(item=>isCreditCardMethod(item)||(entry?.kind==='settlement'&&item.id===entry.methodId));
  const selectedMethod=activeMethods.find(x=>x.id===(kind==='settlement'?repayCard:method));
  const selectedCategory=ledger.categories.find(x=>x.id===category);
  const bankDebit=kind==='debit'&&isBankPaymentMethod(selectedMethod);
  const wasUntracked=bankDebit&&entry?.kind==='debit'&&entry.methodId===selectedMethod?.id&&!entry.accountId;
  const needsBank=kind==='transfer'||kind==='credit'||kind==='settlement'||(bankDebit&&!wasUntracked);
  const bankShown=bankDebit||needsBank||kind==='refund';
  const amount=parsePaise(value);
  const available=ledger.accounts.filter(x=>!x.archived||x.id===entry?.accountId||x.id===entry?.destinationId);
  const activeCategories=ledger.categories.filter(x=>(!x.archived||x.id===entry?.categoryId)&&x.kind===(kind==='credit'?'credit':'debit'));
  const merchants=Array.from(new Set(ledger.entries.filter(x=>x.categoryId===category&&x.merchant&&x.merchant!==merchant&&x.merchant.toLowerCase().includes(merchant.toLowerCase())).map(x=>x.merchant))).slice(0,4);
  const linked=ledger.entries.find(x=>x.id===refund);
  const editLocked=uncertain||saving||stale||slideDragging;
  const setType=(type:Kind)=>{
    if(editLocked||type===kind)return;
    setKind(type);setCategory(defaultCategory(type));setRefund('');setError('');
    if(type!=='refund')setBank(current=>current||defaultBank);
  };
  /** Fills the form from a Gemini draft. Only what Gemini could read is changed; the rest stays as it was. */
  function applyDraft(draft:AiDraft) {
    if(editLocked)return;
    const next=draft.kind;
    setKind(next);setRefund('');setError('');
    if(draft.amount)setValue(String(draft.amount/100));
    if(draft.date)setDate(draft.date);
    setMerchant(draft.merchant);
    setCategory(draft.categoryId??defaultCategory(next));
    if(draft.methodId){if(next==='settlement')setRepayCard(draft.methodId);else setMethod(draft.methodId);}
    if(draft.accountId)setBank(draft.accountId);
    else if(next!=='refund')setBank(current=>current||defaultBank);
    setDestination(draft.destinationId??'');
    if(draft.note)setNote(draft.note);
    toast(draft.amount?'Filled by AI. Check it, then slide to save.':'AI couldn’t find the amount. Enter it, then save.',draft.amount?{}:{tone:'error'});
  }
  // Opened from the AI screen: fill the form once with the prepared draft.
  const drafted=useRef(false);
  useEffect(()=>{if(draft&&!entry&&!drafted.current){drafted.current=true;applyDraft(draft);}},[]);
  function chooseMethod(id:string) {
    if(editLocked)return;
    setMethod(id);
    if(kind==='debit'&&id!==method&&isBankPaymentMethod(activeMethods.find(item=>item.id===id)))setBank(current=>current||defaultBank);
  }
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
      if(kind==='settlement'&&!repayCards.some(card=>card.id===repayCard)){setError('Choose a credit card to repay.');return;}
      const methodId=kind==='credit'?(entry?.kind==='credit'?entry.methodId:null):kind==='transfer'?null:kind==='settlement'?repayCard:method||null;
      const input:EntryInput={kind,amount,date,methodId,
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
  const close=()=>{if(!sending.current&&!uncertain&&!slideDragging)onClose();};
  const selectableKind=kind==='refund'||kind==='settlement'?'credit':kind;
  const tone=selectableKind==='credit'?'teal':selectableKind==='transfer'?'accent':'coral';
  const context=kind==='debit'||kind==='settlement'?selectedMethod?.name:kind==='credit'?selectedCategory?.name:undefined;
  const types=[{key:'debit',label:'Debit',color:dark.coral},{key:'credit',label:'Credit',color:dark.teal},{key:'transfer',label:'Transfer',color:dark.accent}] as const;
  const header=<View style={[s.row,{gap:6}]}>
    <IconButton icon={CalendarDays} color={showDate?c.accent:c.teal} label={`Transaction date, ${dateLabel(date,true)}`} onPress={()=>{if(!editLocked)setShowDate(!showDate);}}/>
    <Segments items={types}
      value={selectableKind} onChange={setType} rounded/>
    <IconButton icon={X} color={c.coral} label={entry?'Close edit transaction':'Close quick entry'} onPress={close}/>
  </View>;
  const displayAmount=groupAmountInput(value);
  const reduced=useReducedMotion();
  const [pop]=useState(()=>new Animated.Value(1));
  useEffect(()=>{
    if(reduced)return;
    pop.setValue(1.06);
    Animated.spring(pop,{toValue:1,useNativeDriver:Platform.OS!=='web',speed:30,bounciness:10}).start();
  },[value,kind]);
  const amountStyle:TextStyle={width:'100%',color:value?c.text:c.dim,fontFamily:font.display,
    fontVariant:['tabular-nums'],textAlign:'center',
    fontSize:Math.min(48,Math.floor(amountWidth/((Math.max(1,displayAmount.length)+1.5)*.72)))};
  return <FullScreen onClose={close} header={header} scrollEnabled={!slideDragging} enter="slideUp">
    {showDate&&<DateField label="Transaction date" value={date} onChange={next=>{if(!editLocked)setDate(next);}} onDismiss={()=>setShowDate(false)}/>}
    <View style={{flexGrow:1,justifyContent:'space-evenly',gap:19,paddingVertical:12}}>
    <View style={{gap:7,alignItems:'center'}}>
      <FadeIn key={kind} offset={6} duration={220}><Label tone={tone}>{kind==='debit'?'Log expense':`Log ${kinds[kind].toLowerCase()}`}{context?` · ${context}`:''}</Label></FadeIn>
      <Animated.View onLayout={event=>setAmountWidth(event.nativeEvent.layout.width)} style={{width:'100%',minHeight:52,justifyContent:'center',transform:[{scale:pop}]}}>
        {Platform.OS==='web'?
          <TextInput accessibilityLabel="Amount" editable={!editLocked} inputMode="decimal" value={value?`₹${displayAmount}`:''}
            placeholder="₹0" placeholderTextColor={c.dim} selectTextOnFocus onChangeText={input=>{
              const next=input.replace(/^₹/,'').replaceAll(',','');
              if(/^\d{0,9}(\.\d{0,2})?$/.test(next))setValue(next.startsWith('.')?'0'+next:next);
            }} style={amountStyle}/>:
          <Text accessibilityLabel={`Amount, ₹${displayAmount||'0'}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={amountStyle}>₹{displayAmount||'0'}</Text>}
      </Animated.View>
      {value!==''&&amount!==null&&<T size={13} tone="muted" style={{textAlign:'center',width:'100%',paddingHorizontal:8}}>
        {amountInWords(amount)}
      </T>}
      <TextInput accessibilityLabel="Merchant or subcategory" value={merchant} editable={!editLocked} onChangeText={setMerchant} maxLength={100}
        placeholder="Merchant or subcategory" placeholderTextColor={c.muted} style={{width:'84%',maxWidth:290,minHeight:38,textAlign:'center',paddingHorizontal:12,borderRadius:20,
        borderWidth:1,borderColor:c.border,backgroundColor:c.surface,color:c.text,fontFamily:font.regular,fontSize:13}}/>
      {!!draft&&!entry&&<View style={[s.row,{gap:5,paddingHorizontal:10,paddingVertical:4,borderRadius:14,backgroundColor:c.netFlow+'1F',borderWidth:1,borderColor:c.netFlow+'55'}]}>
        <Sparkles size={12} color={c.netFlow}/><T size={11} weight="medium" tone="netFlow">Prepared by AI · please review</T>
      </View>}
      {!!note&&!entry&&<T size={11} tone="muted" lines={2} style={{textAlign:'center',maxWidth:300}}>Note: {note}</T>}
      {!!merchant&&!!merchants.length&&<View style={[s.wrap,{justifyContent:'center'}]}>{merchants.map(name=><Chip key={name} label={name} onPress={()=>{if(!editLocked)setMerchant(name);}}/>)}</View>}
    </View>
    <FadeIn key={selectableKind} offset={14} duration={260} style={{gap:7}}>
        {(kind==='debit'||kind==='refund')&&<View style={{gap:7}}>
          <Label>Payment method</Label>
          <PaymentMethodRow methods={activeMethods} value={method} onChange={chooseMethod} tinted={false}/>
        </View>}
        {kind!=='transfer'&&<View style={{gap:7}}><Label>{selectableKind==='credit'?'Credit type':'Category'}</Label><View style={[s.wrap,{gap:5}]}>
          {(selectableKind==='credit'?ledger.categories.filter(x=>(!x.archived||x.id===entry?.categoryId)&&x.kind==='credit'):activeCategories).map(x=>
            <Chip key={x.id} label={x.name} icon={categoryIcon(x.name)} color={c[tone]} selected={(kind==='debit'||kind==='credit')&&category===x.id}
              onPress={()=>{if(!editLocked){if(selectableKind==='credit')setType('credit');setCategory(x.id);}}}/>)}
          {selectableKind==='credit'&&<Chip label="Refund" icon={RotateCcw} color={c.teal} selected={kind==='refund'} onPress={()=>{if(kind!=='refund')setType('refund');}}/>}
          {selectableKind==='credit'&&<Chip label="CC Repay" icon={CreditCard} color={c.teal} selected={kind==='settlement'} onPress={()=>setType('settlement')}/>}
        </View></View>}
        {kind==='settlement'&&<View style={{gap:7}}>
          <Label>Credit card</Label>
          {repayCards.length?<PaymentMethodRow methods={repayCards} label="Credit card to repay" value={repayCard} onChange={id=>{if(!editLocked)setRepayCard(id);}} tinted={false}/>
            :<T size={12} tone="muted">Add a credit card payment method in Settings.</T>}
        </View>}
        {bankShown&&<View style={{gap:7}}><Label>{kind==='transfer'?'From bank':kind==='refund'?'Receiving bank':'Bank A/C'}</Label><View style={s.wrap}>
          {(kind==='refund'||wasUntracked)&&<Chip label="Outside tracked banks" selected={!bank} onPress={()=>{if(!editLocked)setBank('');}}/>}
          {available.map(x=><Chip key={x.id} label={x.name} selected={bank===x.id} onPress={()=>{if(!editLocked)setBank(x.id);}}/>)}
        </View></View>}
        {kind==='transfer'&&<View style={{gap:7}}><Label>To bank</Label><View style={s.wrap}>
          {available.filter(x=>x.id!==bank).map(x=><Chip key={x.id} label={x.name} selected={destination===x.id} onPress={()=>{if(!editLocked)setDestination(x.id);}}/>)}
        </View></View>}
        {kind==='refund'&&<View style={{gap:7}}>
          {!linked&&<><Label>Expense category</Label><View style={s.wrap}>{activeCategories.map(x=><Chip key={x.id} label={x.name} icon={categoryIcon(x.name)} color={c.teal}
            selected={category===x.id} onPress={()=>{if(!editLocked)setCategory(x.id);}}/>)}</View></>}
          <Button onPress={()=>setShowRefunds(!showRefunds)}>{linked?`Linked to ${linked.merchant||linked.reference}`:'Link original expense'}</Button>
          {showRefunds&&<ScrollView style={{maxHeight:150}} nestedScrollEnabled contentContainerStyle={{gap:6}}>
            <Chip label="No linked expense" selected={!refund} onPress={()=>{if(!editLocked){setRefund('');setShowRefunds(false);}}}/>
            {ledger.entries.filter(x=>x.kind==='debit').map(x=><Chip key={x.id} label={`${x.merchant||x.reference} · ${inr(x.amount)} · ${dateLabel(x.date)}`} selected={x.id===refund} onPress={()=>{if(!editLocked){setRefund(x.id);setShowRefunds(false);}}}/>)}
          </ScrollView>}
        </View>}
    </FadeIn>
    </View>
    <View style={{gap:10,paddingTop:5}}>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,justifyContent:'space-between'}}>
          {keys.map(k=><Pressable key={k} disabled={editLocked} accessibilityRole="button" accessibilityLabel={k==='⌫'?'Backspace':k==='.'?'Decimal point':k} onPress={()=>key(k)}
            style={({pressed})=>({width:'32%',minHeight:48,alignItems:'center',justifyContent:'center',borderRadius:12,borderWidth:1,borderColor:c.border,backgroundColor:pressed?c.copper+'38':k==='⌫'||k==='.'?c.raised:c.surface})}>
            {k==='⌫'?<Delete size={18} color={c.muted}/>:<T size={17} weight="mono">{k}</T>}
          </Pressable>)}
        </View>
      {error&&<Notice>{error}</Notice>}
      {stale&&<Button onPress={()=>onStale(entry!.id)}>Reload transaction</Button>}
      <SlideToSave amount={amount} kind={kind} disabled={!amount||saving||stale} busy={saving} retry={uncertain} editing={!!entry}
        onDrag={setSlideDragging} onSave={save}/>
    </View>
  </FullScreen>;
}
