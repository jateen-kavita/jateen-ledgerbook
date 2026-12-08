import React,{useState} from 'react';
import {Image,Pressable,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {ArrowDownLeft,ArrowDownRight,ArrowRight,ArrowUpRight,CalendarDays,ChevronDown,ChevronUp,Eye,EyeOff,Landmark,ReceiptText,TrendingDown} from 'lucide-react-native';
import Svg,{Circle} from 'react-native-svg';
import {accountBalance,dateLabel,filterEntries,inr,kinds,periods,rangeFor,signedAmount,summarize,today,validDate,type Entry,type Ledger,type Period} from '../shared/ledger';
import {Button,Card,Chip,DateField,Empty,IconButton,Label,Notice,Sheet,T,dark,entryIcon,s,useMedium,useTheme} from './ui';

const amountTone=(entry:Entry)=>entry.kind==='credit'||entry.kind==='refund'?'teal':entry.kind==='transfer'?'muted':'coral';
export function EntryRow({entry,ledger,onPress,onLongPress,showDate=true,last=false}:{entry:Entry;ledger:Ledger;onPress:()=>void;onLongPress?:()=>void;showDate?:boolean;last?:boolean}) {
  const c=useTheme();
  const category=ledger.categories.find(x=>x.id===entry.categoryId);
  const method=ledger.methods.find(x=>x.id===entry.methodId);
  const account=ledger.accounts.find(x=>x.id===entry.accountId);
  const destination=ledger.accounts.find(x=>x.id===entry.destinationId);
  const Icon=entryIcon(entry,category?.name);
  const color=category?.kind==='debit'&&entry.kind==='debit'?category.color:c[amountTone(entry)];
  const title=entry.merchant||(entry.kind==='transfer'?`${account?.name??'Bank'} → ${destination?.name??'Bank'}`:category?.name??kinds[entry.kind]);
  const meta=[category?.name??kinds[entry.kind],method?.name??account?.name].filter(Boolean).join(' · ');
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${signedAmount(entry)}, ${dateLabel(entry.date,true)}`} onPress={onPress} onLongPress={onLongPress}
    style={({hovered,pressed}:{hovered?:boolean;pressed:boolean})=>[s.between,{paddingVertical:11,paddingHorizontal:17,borderBottomWidth:last?0:1,borderBottomColor:c.border,backgroundColor:hovered||pressed?c.raised:'transparent'}]}>
    <View style={[s.row,{flex:1,gap:12}]}>
      <View style={[s.iconBox,{backgroundColor:color+'1D',borderColor:color+'22',borderWidth:1}]}><Icon size={17} color={color} strokeWidth={1.8}/></View>
      <View style={{flex:1,gap:4}}><T size={13} weight="bold" lines={1}>{title}</T><T size={11} tone="muted" lines={1}>{meta}</T></View>
    </View>
    <View style={{alignItems:'flex-end',gap:4}}><T weight="bold" size={14} tone={amountTone(entry)}>{signedAmount(entry)}</T>
      {showDate&&<T size={10} tone="dim" weight="mono">{dateLabel(entry.date)}</T>}
    </View>
  </Pressable>;
}
export function Balance({ledger,masked,toggle,art=true}:{ledger:Ledger;masked:boolean;toggle:()=>void;art?:boolean}) {
  const c=useTheme();
  const [open,setOpen]=useState(false);
  const active=ledger.accounts.filter(x=>!x.archived).map(account=>({...account,...accountBalance(account,ledger.entries)}));
  const total=active.reduce((sum,a)=>sum+a.balance,0);
  const hero=c===dark?'#1C1919':'#FFF9F3';
  return <Card style={{overflow:'hidden',flex:1,backgroundColor:hero,borderColor:c===dark?'#3A302D':c.border}}>
    <View style={{minHeight:art?216:172,justifyContent:'space-between',padding:20,gap:17}}>
      {art&&c===dark&&<>
        <Image source={require('../assets/rupee.png')} accessibilityIgnoresInvertColors accessible={false} resizeMode="cover" style={{position:'absolute',width:'62%',height:'135%',right:0,top:'-17%',opacity:.94}}/>
        <LinearGradient pointerEvents="none" colors={['#1C1919','#1C1919','#1C1919C9','#1C19192A','#1C191920']} locations={[0,.28,.46,.7,1]} start={{x:0,y:.5}} end={{x:1,y:.5}} style={{position:'absolute',left:0,right:0,top:0,bottom:0}}/>
      </>}
      <View style={[s.row,{gap:9}]}>
        <View style={[s.iconBox,{width:32,height:32,backgroundColor:c.copper+'22',borderColor:c.copper+'35',borderWidth:1}]}><Landmark size={16} color={c.accent}/></View>
        <Label>Available bank balance</Label>
      </View>
      <View style={{gap:7,alignSelf:'flex-start'}}>
        <View style={[s.row,{gap:8,flexWrap:'wrap'}]}>
          <T weight="display" size={art?43:36} style={{letterSpacing:-1.8,fontVariant:['tabular-nums']}}>{masked?'₹ ••••••':inr(total,true)}</T>
          <IconButton icon={masked?EyeOff:Eye} quiet label={masked?'Show bank balance':'Hide bank balance'} onPress={toggle}/>
        </View>
        <T tone="muted" size={12}>Combined balance across active banks</T>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} accessibilityLabel="Bank balance breakdown" onPress={()=>setOpen(!open)}
        style={[s.row,{alignSelf:'flex-start',backgroundColor:c===dark?'#2E2523':c.raised,paddingHorizontal:11,paddingVertical:7,borderRadius:8,borderWidth:1,borderColor:c.copper+'44',gap:6}]}>
        <T size={11} tone="accent" weight="bold">{active.length} {active.length===1?'bank':'banks'}</T>
        {open?<ChevronUp size={13} color={c.accent}/>:<ChevronDown size={13} color={c.accent}/>}
      </Pressable>
    </View>
    {open&&<View style={{paddingHorizontal:20,paddingBottom:15,gap:10}}>
      {active.map(account=><View key={account.id} style={s.between}><T size={13}>{account.name}</T><T size={13} weight="mono">{masked?'₹ ••••••':inr(account.balance,true)}</T></View>)}
      {!active.length&&<T tone="muted">Add a bank to start tracking its balance.</T>}
    </View>}
  </Card>;
}
export function CashFlow({entries,range,compact=false}:{entries:Entry[];range?:string;compact?:boolean}) {
  const c=useTheme();
  const {income,gross,refunds,net}=summarize(entries);
  return <Card style={{padding:compact?14:18,gap:14}}>
    {!compact&&<View style={s.between}><View style={{gap:4}}><T size={17} weight="display">Income & spending</T>{range&&<T size={11} tone="muted">{range}</T>}</View></View>}
    <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
      {([{label:'Money in',value:income,color:'teal',icon:ArrowDownLeft},{label:'Money out',value:gross,color:'coral',icon:ArrowUpRight},{label:'Net flow',value:net,color:net>=0?'teal':'coral',icon:ArrowDownRight}] as const).map(m=>(
        <View key={m.label} style={{flexGrow:1,flexBasis:95,gap:8,backgroundColor:c.raised,borderColor:c.border,borderWidth:1,borderRadius:10,padding:11}}>
          <View style={[s.row,{gap:5}]}><m.icon size={14} color={c[m.color]}/><T size={11} tone="muted">{m.label}</T></View>
          <T size={18} weight="display" tone={m.color}>{m.label==='Net flow'&&m.value>0?'+':''}{inr(m.value)}</T>
        </View>
      ))}
    </View>
    {refunds>0&&<T size={11} tone="muted">Refunds received {inr(refunds)} · Net spending {inr(gross-refunds)}</T>}
  </Card>;
}
type CategoryTotals=ReturnType<typeof summarize>['categories'];
function SpendingChart({categories,ledger,open}:{categories:CategoryTotals;ledger:Ledger;open:(id:string)=>void}) {
  const c=useTheme();
  const rows=Object.entries(categories).map(([id,value])=>({id,value,category:ledger.categories.find(x=>x.id===id)})).filter(x=>x.value!==0)
    .sort((a,b)=>b.value-a.value);
  const total=rows.reduce((sum,x)=>sum+Math.max(0,x.value),0);
  const circumference=2*Math.PI*54;
  let position=0;
  return <Card style={{overflow:'hidden'}}>
    <View style={{paddingHorizontal:18,paddingTop:17,gap:4}}>
      <T size={18} weight="display">Where your money went</T><T size={12} tone="muted">Net spending by category</T>
    </View>
    {total>0&&<View style={{height:179,alignItems:'center',justifyContent:'center'}}>
      <Svg width={145} height={145} viewBox="0 0 145 145">
        <Circle cx={72.5} cy={72.5} r={54} stroke={c.raised} strokeWidth={22} fill="none"/>
        {rows.filter(x=>x.value>0).map(row=>{
          const size=(row.value/total)*circumference;
          const offset=position;
          position+=size;
          return <Circle key={row.id} cx={72.5} cy={72.5} r={54} stroke={row.category?.color??c.copper} strokeWidth={22} fill="none"
            strokeDasharray={[Math.max(0,size-(rows.length>1?3.5:0)),circumference]} strokeDashoffset={-offset} rotation={-90} origin="72.5,72.5" onPress={()=>open(row.id)}/>;
        })}
      </Svg>
      <View pointerEvents="none" style={{position:'absolute',alignItems:'center',gap:3}}><T tone="muted" size={10} weight="medium">Net spent</T><T size={19} weight="display">{inr(rows.reduce((sum,row)=>sum+row.value,0))}</T></View>
    </View>}
    {!rows.length&&<Empty title="No spending in this period" detail="Expenses in the selected range will appear here."/>}
    <View style={{paddingHorizontal:17,paddingBottom:11}}>
      {rows.map((row,i)=><Pressable accessibilityRole="button" accessibilityLabel={`View ${row.category?.name??'category'} transactions`} key={row.id} onPress={()=>open(row.id)}
        style={({hovered}:{hovered?:boolean;pressed:boolean})=>[s.between,{paddingVertical:9,borderTopWidth:i?1:0,borderTopColor:c.border,backgroundColor:hovered?c.raised:'transparent'}]}>
        <View style={s.row}><View style={{width:8,height:8,borderRadius:3,backgroundColor:row.category?.color??c.copper}}/><T size={12}>{row.category?.name??'Other'}</T></View>
        <View style={s.row}><T size={12} weight="bold">{inr(row.value)}</T><ArrowRight size={12} color={c.dim}/></View>
      </Pressable>)}
    </View>
  </Card>;
}
export function Dashboard({ledger,masked,toggle,openEntry,viewAll,add}:{ledger:Ledger;masked:boolean;toggle:()=>void;openEntry:(id:string)=>void;viewAll:()=>void;add:()=>void}) {
  const c=useTheme();
  const wide=useMedium();
  const [period,setPeriod]=useState<Period>('This Month');
  const [select,setSelect]=useState(false);
  const [custom,setCustom]=useState(rangeFor('This Month'));
  const [dates,setDates]=useState(custom);
  const [dateError,setDateError]=useState('');
  const [categoryId,setCategoryId]=useState('');
  const range=period==='Custom'?custom:rangeFor(period);
  const label=`${dateLabel(range.start)} – ${dateLabel(range.end,true)}`;
  const entries=filterEntries(ledger,range);
  const {gross,refunds,spending,categories}=summarize(entries);
  const recent=ledger.entries.slice(0,5);
  const detail=entries.filter(row=>row.categoryId===categoryId&&(row.kind==='debit'||row.kind==='refund'));
  const subcategories=detail.reduce<Record<string,number>>((sum,row)=>{
    const name=row.merchant||'Unspecified';
    sum[name]=(sum[name]??0)+(row.kind==='refund'?-row.amount:row.amount);
    return sum;
  },{});
  const recentList=<Card style={{overflow:'hidden'}}>
    <View style={[s.between,{paddingHorizontal:17,paddingVertical:14,borderBottomColor:c.border,borderBottomWidth:1}]}>
      <View style={{gap:4}}><T size={18} weight="display">Recent transactions</T><T size={12} tone="muted">Your latest ledger activity</T></View>
      <Button onPress={viewAll} icon={ArrowRight} kind="ghost">View all</Button>
    </View>
    {recent.map((entry,i)=><EntryRow key={entry.id} entry={entry} ledger={ledger} onPress={()=>openEntry(entry.id)} last={i===recent.length-1}/>)}
    {!recent.length&&<Empty icon={ReceiptText} title="No transactions yet" detail="Your first entry will appear here." action={<Button onPress={add}>Add a transaction</Button>}/>}
  </Card>;
  const chart=<SpendingChart categories={categories} ledger={ledger} open={setCategoryId}/>;
  return <View style={{gap:16}}>
    <View style={{flexDirection:wide?'row':'column',gap:16,alignItems:'stretch'}}>
      <View style={{flex:wide?1.53:undefined}}><Balance ledger={ledger} masked={masked} toggle={toggle}/></View>
      <Card style={{flex:wide?1:undefined,padding:19,minHeight:216,justifyContent:'space-between',gap:13}}>
        <View style={s.between}><View style={s.row}><View style={[s.iconBox,{width:32,height:32,backgroundColor:c.copper+'1E',borderColor:c.copper+'32',borderWidth:1}]}><TrendingDown size={16} color={c.accent}/></View><Label>Spending overview</Label></View>
          <IconButton icon={CalendarDays} quiet label="Change reporting period" onPress={()=>setSelect(true)}/>
        </View>
        <View style={{gap:5}}><T size={36} weight="display" style={{letterSpacing:-1.1}}>{inr(spending)}</T><T size={12} tone="muted">{refunds?`Spent ${inr(gross)} · Refunds ${inr(refunds)}`:label}</T></View>
        <View style={s.between}><Chip selected label={period} icon={ChevronDown} onPress={()=>setSelect(true)}/>{refunds>0&&<T size={11} tone="muted">{label}</T>}</View>
      </Card>
    </View>
    {wide?<View style={{flexDirection:'row',gap:16,alignItems:'flex-start'}}>
      <View style={{flex:1.53,gap:16}}>{recentList}<CashFlow entries={entries} range={label}/></View>
      <View style={{flex:1}}>{chart}</View>
    </View>:<>{recentList}<CashFlow entries={entries} range={label}/>{chart}</>}
    {select&&<Sheet title="Spending period" onClose={()=>setSelect(false)}>
      <View style={s.wrap}>{periods.filter(p=>p!=='Custom').map(p=><Chip key={p} label={p} selected={p===period} onPress={()=>{setPeriod(p);setSelect(false);}}/>)}</View>
      <Label>Custom range</Label>
      <View style={s.wrap}><DateField label="Start date" value={dates.start} onChange={start=>setDates({...dates,start})}/><DateField label="End date" value={dates.end} onChange={end=>setDates({...dates,end})}/></View>
      {dateError&&<Notice>{dateError}</Notice>}
      <Button kind="primary" onPress={()=>{if(!validDate(dates.start)||!validDate(dates.end)||dates.start>dates.end||dates.end>today()){setDateError('Enter an inclusive date range through today.');return;}setDateError('');setCustom(dates);setPeriod('Custom');setSelect(false);}}>Apply custom range</Button>
    </Sheet>}
    {!!categoryId&&<Sheet title={ledger.categories.find(x=>x.id===categoryId)?.name??'Category details'} onClose={()=>setCategoryId('')}>
      <T tone="muted" size={12}>{label}</T>
      <Label>Merchants and subcategories</Label>
      {Object.entries(subcategories).sort((a,b)=>b[1]-a[1]).map(([name,value])=><View style={s.between} key={name}><T>{name}</T><T weight="bold">{inr(value)}</T></View>)}
      <Label>Transactions</Label>
      <Card style={{overflow:'hidden'}}>{detail.map((entry,i)=><EntryRow key={entry.id} entry={entry} ledger={ledger} onPress={()=>{setCategoryId('');openEntry(entry.id);}} last={i===detail.length-1}/>)}</Card>
    </Sheet>}
  </View>;
}
