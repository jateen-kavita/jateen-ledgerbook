import React,{useEffect,useRef,useState} from 'react';
import {Animated,Platform,Pressable,ScrollView,Text,TextInput,View,type TextStyle} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import {ArrowRight,CalendarDays,ChevronDown,ChevronUp,CreditCard,Delete,Landmark,Link2,RotateCcw,Sparkles,Tags,X} from 'lucide-react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {amountInWords,dateLabel,groupAmountInput,inr,isBankPaymentMethod,isCreditCardMethod,kinds,parsePaise,today,validDate,type Entry,type EntryInput,type Kind,type Ledger} from '../shared/ledger';
import {ApiError,errorText,LedgerClient} from './client';
import {Button,Card,Chip,DateField,FadeIn,FullScreen,IconButton,Label,Notice,PressScale,Raised,Segments,T,Well,categoryIcon,depth,font,paymentColor,s,useReducedMotion,useTheme,useToast} from './ui';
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
  const tone=selectableKind==='credit'?'teal':selectableKind==='transfer'?'accent':'copper';
  const context=kind==='debit'||kind==='settlement'?selectedMethod?.name:kind==='credit'?selectedCategory?.name:undefined;
  const types=[{key:'debit',label:'Debit',color:c.copper},{key:'credit',label:'Credit',color:c.teal},{key:'transfer',label:'Transfer',color:c.accent}] as const;
  const header=<View style={[s.row,{gap:6}]}>
    <IconButton icon={CalendarDays} color={showDate?c.copper:c.accent} label={`Transaction date, ${dateLabel(date,true)}`} onPress={()=>{if(!editLocked)setShowDate(!showDate);}}/>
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
  const accent=c[tone];
  const amountStyle:TextStyle={flexShrink:1,color:value?c.text:c.dim,fontFamily:font.display,letterSpacing:-.8,
    fontVariant:['tabular-nums'],textAlign:'center',
    fontSize:Math.max(28,Math.min(48,Math.floor(amountWidth/((Math.max(1,displayAmount.length)+.5)*.62))))};
  const dayText=date===today()?`${dateLabel(date)} · Today`:dateLabel(date,true);
  // The pickers sit behind compact trigger pills; tapping one opens its drawer (one at a time).
  const [drawer,setDrawer]=useState<string|null>(null);
  type Section={key:string;icon:typeof X;label:string;title:string;color:string;content:React.ReactNode};
  const sections:Section[]=[];
  if(kind==='debit'||kind==='refund')sections.push({key:'method',icon:CreditCard,title:'Payment method',
    label:selectedMethod?.name??'Payment',color:selectedMethod?paymentColor(selectedMethod.name,c):c.muted,
    content:<View style={[s.wrap,{gap:6}]}>
      {activeMethods.map(x=><Chip key={x.id} label={x.name} color={paymentColor(x.name,c)} selected={method===x.id}
        onPress={()=>{if(!editLocked){chooseMethod(x.id);setDrawer(null);}}}/>)}
    </View>});
  if(kind!=='transfer')sections.push({key:'category',icon:kind==='refund'?RotateCcw:kind==='settlement'?CreditCard:categoryIcon(selectedCategory?.name)??Tags,
    title:selectableKind==='credit'?'Credit type':'Category',color:accent,
    label:kind==='refund'?'Refund':kind==='settlement'?'CC Repay':selectedCategory?.name??'Category',
    content:<View style={[s.wrap,{gap:6}]}>
      {(selectableKind==='credit'?ledger.categories.filter(x=>(!x.archived||x.id===entry?.categoryId)&&x.kind==='credit'):activeCategories).map(x=>
        <Chip key={x.id} label={x.name} icon={categoryIcon(x.name)} color={accent} selected={(kind==='debit'||kind==='credit')&&category===x.id}
          onPress={()=>{if(!editLocked){if(selectableKind==='credit')setType('credit');setCategory(x.id);setDrawer(null);}}}/>)}
      {selectableKind==='credit'&&<Chip label="Refund" icon={RotateCcw} color={c.teal} selected={kind==='refund'} onPress={()=>{if(kind!=='refund')setType('refund');}}/>}
      {selectableKind==='credit'&&<Chip label="CC Repay" icon={CreditCard} color={c.teal} selected={kind==='settlement'} onPress={()=>setType('settlement')}/>}
    </View>});
  if(kind==='settlement'){
    const card=repayCards.find(item=>item.id===repayCard);
    sections.push({key:'card',icon:CreditCard,title:'Credit card',label:card?.name??'Card',color:card?paymentColor(card.name,c):c.muted,
      content:repayCards.length?<View style={[s.wrap,{gap:6}]}>
        {repayCards.map(x=><Chip key={x.id} label={x.name} color={paymentColor(x.name,c)} selected={repayCard===x.id}
          onPress={()=>{if(!editLocked){setRepayCard(x.id);setDrawer(null);}}}/>)}
      </View>
        :<T size={12} tone="muted">Add a credit card payment method in Settings.</T>});
  }
  if(bankShown)sections.push({key:'bank',icon:Landmark,title:kind==='transfer'?'From bank':kind==='refund'?'Receiving bank':'Bank A/C',color:c.accent,
    label:available.find(x=>x.id===bank)?.name??(kind==='refund'||wasUntracked?'Outside banks':'Bank'),
    content:<View style={[s.wrap,{gap:6}]}>
      {(kind==='refund'||wasUntracked)&&<Chip label="Outside tracked banks" selected={!bank} onPress={()=>{if(!editLocked){setBank('');setDrawer(null);}}}/>}
      {available.map(x=><Chip key={x.id} label={x.name} selected={bank===x.id} onPress={()=>{if(!editLocked){setBank(x.id);setDrawer(null);}}}/>)}
    </View>});
  if(kind==='transfer')sections.push({key:'to',icon:ArrowRight,title:'To bank',color:c.accent,label:available.find(x=>x.id===destination)?.name??'To bank',
    content:<View style={[s.wrap,{gap:6}]}>
      {available.filter(x=>x.id!==bank).map(x=><Chip key={x.id} label={x.name} selected={destination===x.id} onPress={()=>{if(!editLocked){setDestination(x.id);setDrawer(null);}}}/>)}
    </View>});
  if(kind==='refund')sections.push({key:'link',icon:Link2,title:linked?'Linked expense':'Original expense',color:c.teal,label:linked?'Linked':'Link expense',
    content:<View style={{gap:8}}>
      {!linked&&<><Label>Expense category</Label><View style={[s.wrap,{gap:6}]}>{activeCategories.map(x=><Chip key={x.id} label={x.name} icon={categoryIcon(x.name)} color={c.teal}
        selected={category===x.id} onPress={()=>{if(!editLocked)setCategory(x.id);}}/>)}</View></>}
      <Button onPress={()=>setShowRefunds(!showRefunds)}>{linked?`Linked to ${linked.merchant||linked.reference}`:'Link original expense'}</Button>
      {showRefunds&&<ScrollView style={{maxHeight:150}} nestedScrollEnabled contentContainerStyle={{gap:6}}>
        <Chip label="No linked expense" selected={!refund} onPress={()=>{if(!editLocked){setRefund('');setShowRefunds(false);}}}/>
        {ledger.entries.filter(x=>x.kind==='debit').map(x=><Chip key={x.id} label={`${x.merchant||x.reference} · ${inr(x.amount)} · ${dateLabel(x.date)}`} selected={x.id===refund} onPress={()=>{if(!editLocked){setRefund(x.id);setShowRefunds(false);}}}/>)}
      </ScrollView>}
    </View>});
  const openSection=sections.find(section=>section.key===drawer);
  const d=depth(c);
  return <FullScreen onClose={close} header={header} scrollEnabled={!slideDragging} enter="slideUp">
    {showDate&&<DateField label="Transaction date" value={date} onChange={next=>{if(!editLocked)setDate(next);}} onDismiss={()=>setShowDate(false)}/>}
    <View style={{flexGrow:1,justifyContent:'space-evenly',gap:14,paddingVertical:8}}>
    <Card raised style={{padding:10,gap:10,alignItems:'center',borderRadius:24}}>
      <View onLayout={event=>setAmountWidth(event.nativeEvent.layout.width-96)} style={[s.between,{width:'100%',paddingHorizontal:4}]}>
        <FadeIn key={kind} offset={6} duration={220} style={{flexShrink:1}}><Label tone={tone}>{kind==='debit'?'Log expense':`Log ${kinds[kind].toLowerCase()}`}{context?` · ${context}`:''}</Label></FadeIn>
        <T size={12} tone="muted" weight="medium">{dayText}</T>
      </View>
      <Animated.View style={{maxWidth:'100%',transform:[{scale:pop}]}}>
        <Well style={[s.row,{gap:6,paddingHorizontal:24,paddingVertical:10,borderRadius:40,justifyContent:'center'}]}>
          <Text style={{fontFamily:font.display,fontSize:28,color:accent}}>₹</Text>
          {Platform.OS==='web'?
            <TextInput accessibilityLabel="Amount" editable={!editLocked} inputMode="decimal" value={displayAmount}
              placeholder="0" placeholderTextColor={c.dim} selectTextOnFocus onChangeText={input=>{
                const next=input.replaceAll(',','');
                if(/^\d{0,9}(\.\d{0,2})?$/.test(next))setValue(next.startsWith('.')?'0'+next:next);
              }} style={[amountStyle,{minWidth:60,maxWidth:280}]}/>:
            <Text accessibilityLabel={`Amount, ₹${displayAmount||'0'}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={amountStyle}>{displayAmount||'0'}</Text>}
          <View style={{width:2,height:34,borderRadius:1,backgroundColor:accent,opacity:.8}}/>
        </Well>
      </Animated.View>
      {value!==''&&amount!==null&&<Well style={{maxWidth:'100%',paddingHorizontal:16,paddingVertical:6,borderRadius:20}}>
        <T size={13} lines={2} style={{color:accent,textAlign:'center'}}>{amountInWords(amount)}</T>
      </Well>}
    </Card>
    <View style={{width:'100%',maxWidth:300,alignSelf:'center',gap:12,alignItems:'center'}}>
      <Raised kind="vault" style={{width:'100%',padding:4,borderRadius:26}}>
        <TextInput accessibilityLabel="Merchant or subcategory" value={merchant} editable={!editLocked} onChangeText={setMerchant} maxLength={100}
          placeholder="Merchant name" placeholderTextColor={c.muted} style={{minHeight:40,textAlign:'center',paddingHorizontal:14,borderRadius:22,
          borderWidth:1,borderColor:d.well.border,backgroundColor:c.well,boxShadow:d.well.shadow,color:c.text,fontFamily:font.regular,fontSize:14}}/>
      </Raised>
      <TextInput accessibilityLabel="Note (optional)" value={note} editable={!editLocked} onChangeText={setNote} maxLength={500}
        placeholder="Add a note (optional)" placeholderTextColor={c.muted} style={{width:'78%',minHeight:34,textAlign:'center',paddingHorizontal:12,borderRadius:18,
        borderWidth:1,borderColor:d.wellSm.border,backgroundColor:c.well,boxShadow:d.wellSm.shadow,color:c.text,fontFamily:font.regular,fontSize:12}}/>
      {!!draft&&!entry&&<Well small style={[s.row,{gap:5,paddingHorizontal:10,paddingVertical:4,borderRadius:14}]}>
        <Sparkles size={12} color={c.copper}/><T size={11} weight="medium" style={{color:c.copper}}>Prepared by AI · please review</T>
      </Well>}
      {!!merchant&&!!merchants.length&&<View style={[s.wrap,{justifyContent:'center'}]}>{merchants.map(name=><Chip key={name} label={name} onPress={()=>{if(!editLocked)setMerchant(name);}}/>)}</View>}
    </View>
    <FadeIn key={selectableKind} offset={14} duration={260} style={{gap:8}}>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
        {sections.map(section=>{const opened=drawer===section.key;
          return <PressScale key={section.key} accessibilityRole="button" accessibilityLabel={`${section.title}: ${section.label}`} accessibilityState={{expanded:opened}}
            onPress={()=>setDrawer(opened?null:section.key)} scale={.95} style={{flexGrow:1,flexBasis:sections.length>3?'30%':0,minWidth:0}}>
            <Raised kind={opened?'active':'tactile'} style={[s.row,{gap:4,height:38,paddingHorizontal:10,borderRadius:19,justifyContent:'center'}]}>
              <section.icon size={14} color={section.color}/>
              <T size={12} weight="medium" lines={1} style={{color:section.color,flexShrink:1}}>{section.label}</T>
              {opened?<ChevronUp size={14} color={c.muted}/>:<ChevronDown size={14} color={c.muted}/>}
            </Raised>
          </PressScale>;})}
      </View>
      {openSection&&<FadeIn key={openSection.key} offset={6} duration={200}><Well style={{padding:10,gap:8,borderRadius:20}}>
        <Label>{openSection.title}</Label>{openSection.content}
      </Well></FadeIn>}
    </FadeIn>
    </View>
    <View style={{gap:10,paddingTop:5}}>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,justifyContent:'space-between'}}>
          {keys.map(k=><Pressable key={k} disabled={editLocked} accessibilityRole="button" accessibilityLabel={k==='⌫'?'Backspace':k==='.'?'Decimal point':k} onPress={()=>key(k)}
            style={({pressed})=>({width:'31.6%',minHeight:54,alignItems:'center',justifyContent:'center',borderRadius:14,borderWidth:1,
              borderColor:d.tactile.border,backgroundColor:c.raised,boxShadow:pressed?d.wellSm.shadow:d.tactile.shadow,transform:[{translateY:pressed?1:0}]})}>
            {({pressed})=><>
              {!pressed&&<LinearGradient pointerEvents="none" colors={d.tactile.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={{position:'absolute',left:0,right:0,top:0,bottom:0,borderRadius:13}}/>}
              {k==='⌫'?<Delete size={22} color={c.text}/>:<T size={24} weight="mono">{k}</T>}
            </>}
          </Pressable>)}
        </View>
      {error&&<Notice>{error}</Notice>}
      {stale&&<Button onPress={()=>onStale(entry!.id)}>Reload transaction</Button>}
      <SlideToSave amount={amount} kind={kind} disabled={!amount||saving||stale} busy={saving} retry={uncertain} editing={!!entry}
        onDrag={setSlideDragging} onSave={save}/>
    </View>
  </FullScreen>;
}
