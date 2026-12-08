import React,{useState} from 'react';
import {Pressable,View} from 'react-native';
import {ArrowDownLeft,ArrowRight,ArrowUpRight,CalendarDays,ChevronDown,ChevronUp,Eye,EyeOff,ReceiptText} from 'lucide-react-native';
import Svg,{Path,Text as SvgText} from 'react-native-svg';
import {accountBalance,dateLabel,filterEntries,inr,kinds,periods,rangeFor,signedAmount,summarize,today,validDate,type Entry,type Ledger,type Period} from '../shared/ledger';
import {Button,Card,Chip,DateField,Empty,IconButton,IconTile,Label,Notice,PaymentTag,Sheet,T,entryIcon,s,useMedium,useTheme} from './ui';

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
  const meta=[category?.name??kinds[entry.kind],account?.name].filter(Boolean).join(' · ');
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${signedAmount(entry)}, ${dateLabel(entry.date,true)}`} onPress={onPress} onLongPress={onLongPress}
    style={({hovered,pressed}:{hovered?:boolean;pressed:boolean})=>[s.between,{paddingVertical:9,paddingHorizontal:11,borderBottomWidth:last?0:1,borderBottomColor:c.border,backgroundColor:hovered||pressed?c.raised:'transparent'}]}>
    <View style={[s.row,{flex:1,gap:12}]}>
      <IconTile icon={Icon} color={color}/>
      <View style={{flex:1,gap:3}}><T size={14} weight="medium" lines={1}>{title}</T><T size={11} tone="muted" lines={1}>{meta}</T></View>
    </View>
    <View style={{alignItems:'flex-end',gap:4}}><T weight="bold" size={14} tone={amountTone(entry)}>{signedAmount(entry)}</T>
      {method&&<PaymentTag name={method.name}/>}
      {showDate&&<T size={10} tone="muted" weight="mono">{dateLabel(entry.date)}</T>}
    </View>
  </Pressable>;
}
function Balance({ledger,masked,toggle}:{ledger:Ledger;masked:boolean;toggle:()=>void}) {
  const c=useTheme();
  const [open,setOpen]=useState(false);
  const active=ledger.accounts.filter(account=>!account.archived);
  const total=active.reduce((sum,account)=>sum+accountBalance(account,ledger.entries).balance,0);
  const Chevron=open?ChevronUp:ChevronDown;
  return <Card style={{padding:16,gap:6}}>
    <View style={s.between}>
      <T size={12} tone="muted">Available bank balance</T>
      <IconButton icon={masked?EyeOff:Eye} label={masked?'Show available balance':'Hide available balance'} onPress={toggle}/>
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} accessibilityLabel="Bank balance breakdown" onPress={()=>setOpen(!open)}
      style={[s.between,{minHeight:44,flexWrap:'wrap'}]}>
      <T weight="display" size={34} style={{letterSpacing:-1,fontVariant:['tabular-nums']}}>{masked?'₹ ••••••':inr(total,true)}</T>
      <View style={[s.row,{gap:3}]}><T size={12} tone="accent" weight="medium">{active.length} {active.length===1?'bank':'banks'}</T><Chevron size={14} color={c.accent}/></View>
    </Pressable>
    {open&&<View style={{gap:6}}>
      {active.map(account=><View key={account.id} style={[s.between,{padding:8,borderRadius:7,backgroundColor:c.raised}]}><T size={13}>{account.name}</T><T size={12} weight="mono">{masked?'₹ ••••••':inr(accountBalance(account,ledger.entries).balance,true)}</T></View>)}
      {!active.length&&<T tone="muted">Add a bank to start tracking its balance.</T>}
    </View>}
  </Card>;
}
export function CashFlow({entries,range,compact=false}:{entries:Entry[];range?:string;compact?:boolean}) {
  const c=useTheme();
  const {income,gross,refunds,net}=summarize(entries);
  return <View style={{gap:8}}>
    {!compact&&<View style={s.between}>
      <T size={16} weight="bold">Income &amp; spending</T>
      {range&&<T size={10} tone="muted" weight="mono" style={{textAlign:'right',flexShrink:1}}>{range}</T>}
    </View>}
    <Card style={{padding:compact?12:10,gap:8}}>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
        <View style={{flexGrow:1,flexBasis:compact?82:110,gap:4,padding:compact?0:9,borderRadius:7,backgroundColor:compact?'transparent':c.raised}}>
          <View style={[s.row,{gap:4}]}>{!compact&&<ArrowDownLeft size={14} color={c.teal}/>}<T size={11} tone="muted">{compact?'Money in':'Income'}</T></View>
          <T size={compact?15:18} weight="bold" tone="teal">{inr(income)}</T>
        </View>
        <View style={{flexGrow:1,flexBasis:compact?82:110,gap:4,padding:compact?0:9,borderRadius:7,backgroundColor:compact?'transparent':c.raised}}>
          <View style={[s.row,{gap:4}]}>{!compact&&<ArrowUpRight size={14} color={c.coral}/>}<T size={11} tone="muted">{compact?'Money out':'Spending'}</T></View>
          <T size={compact?15:18} weight="bold" tone="coral">{inr(gross)}</T>
        </View>
        {compact&&<View style={{flexGrow:1,flexBasis:82,gap:4,alignItems:'flex-end'}}>
          <T size={11} tone="muted">Net flow</T><T size={15} weight="bold">{net>0?'+':''}{inr(net)}</T>
        </View>}
      </View>
      {!compact&&<View style={s.between}><T size={11} tone="muted">Net flow</T><T size={12} weight="bold">{net>0?'+':''}{inr(net)}</T></View>}
      {refunds>0&&<T size={11} tone="muted">Refunds received {inr(refunds)} · Net spending {inr(gross-refunds)}</T>}
    </Card>
  </View>;
}
type CategoryTotals=ReturnType<typeof summarize>['categories'];
function SpendingChart({categories,ledger,open}:{categories:CategoryTotals;ledger:Ledger;open:(id:string)=>void}) {
  const c=useTheme();
  const rows=Object.entries(categories).map(([id,value])=>({id,value,category:ledger.categories.find(x=>x.id===id)})).filter(x=>x.value!==0)
    .sort((a,b)=>b.value-a.value);
  const total=rows.reduce((sum,x)=>sum+Math.max(0,x.value),0);
  const centerX=170,centerY=82,radius=56;
  const point=(angle:number,distance:number)=>[centerX+Math.cos(angle)*distance,centerY+Math.sin(angle)*distance] as const;
  let position=-Math.PI/2;
  const wedges=rows.filter(row=>row.value>0).map(row=>{
    const angle=(row.value/total)*2*Math.PI;
    const [x,y]=point(position,radius);
    const [endX,endY]=point(position+Math.min(angle,2*Math.PI-.0001),radius);
    const mid=position+angle/2;
    position+=angle;
    return {...row,share:row.value/total,mid,d:`M ${centerX} ${centerY} L ${x} ${y} A ${radius} ${radius} 0 ${angle>Math.PI?1:0} 1 ${endX} ${endY} Z`};
  });
  const top=wedges.slice(0,5);
  const callouts=[false,true].flatMap(right=>top.filter(row=>(Math.cos(row.mid)>=0)===right)
    .sort((a,b)=>Math.sin(a.mid)-Math.sin(b.mid)).map((row,index,side)=>({...row,right,y:side.length===1?centerY:29+index*106/(side.length-1)})));
  return <Card style={{overflow:'hidden'}}>
    <View style={{paddingHorizontal:18,paddingTop:17,gap:4}}>
      <T size={16} weight="bold">Where your money went</T><T size={11} tone="muted">Net spending by category</T>
    </View>
    {total>0&&<View style={{width:'100%',aspectRatio:2}}>
      <Svg width="100%" height="100%" viewBox="0 0 340 164">
        {wedges.map(row=><Path key={row.id} d={row.d} fill={row.category?.color??c.copper} stroke={c.surface} strokeWidth={1.2} onPress={()=>open(row.id)}/>)}
        {callouts.map(row=>{
          const color=row.category?.color??c.copper;
          const [x,y]=point(row.mid,radius);
          const elbow=row.right?237:103;const stop=row.right?252:88;
          return <React.Fragment key={row.id}>
            <Path d={`M ${x} ${y} L ${elbow} ${row.y} L ${stop} ${row.y}`} fill="none" stroke={color} strokeWidth={1.2}/>
            <SvgText x={row.right?257:83} y={row.y-2} fill={c.text} fontSize={10} textAnchor={row.right?'start':'end'} onPress={()=>open(row.id)}>
              {(row.category?.name??'Other').slice(0,13)}
            </SvgText>
            <SvgText x={row.right?257:83} y={row.y+11} fill={color} fontSize={10} textAnchor={row.right?'start':'end'}>{Math.round(row.share*100)}%</SvgText>
          </React.Fragment>;
        })}
      </Svg>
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
  const [morePeriods,setMorePeriods]=useState(false);
  const [custom,setCustom]=useState(rangeFor('This Month'));
  const [dates,setDates]=useState(custom);
  const [dateError,setDateError]=useState('');
  const [categoryId,setCategoryId]=useState('');
  const range=period==='Custom'?custom:rangeFor(period);
  const label=`${dateLabel(range.start)} – ${dateLabel(range.end,true)}`;
  const entries=filterEntries(ledger,range);
  const {spending,categories}=summarize(entries);
  const recent=ledger.entries.slice(0,5);
  const detail=entries.filter(row=>row.categoryId===categoryId&&(row.kind==='debit'||row.kind==='refund'));
  const subcategories=detail.reduce<Record<string,number>>((sum,row)=>{
    const name=row.merchant||'Unspecified';
    sum[name]=(sum[name]??0)+(row.kind==='refund'?-row.amount:row.amount);
    return sum;
  },{});
  const recentList=<View style={{gap:8}}>
    <View style={s.between}>
      <T size={16} weight="bold">Recent transactions</T>
      <Button onPress={viewAll} icon={ArrowRight} kind="ghost" style={{minHeight:34,paddingVertical:4,paddingHorizontal:3}}>View all</Button>
    </View>
    <Card style={{overflow:'hidden'}}>{recent.map((entry,i)=><EntryRow key={entry.id} entry={entry} ledger={ledger} onPress={()=>openEntry(entry.id)} last={i===recent.length-1}/>)}
    {!recent.length&&<Empty icon={ReceiptText} title="No transactions yet" detail="Your first entry will appear here." action={<Button onPress={add}>Add a transaction</Button>}/>}</Card>
  </View>;
  const chart=<SpendingChart categories={categories} ledger={ledger} open={setCategoryId}/>;
  return <View style={{gap:16}}>
    <View style={{flexDirection:wide?'row':'column',gap:16,alignItems:'stretch'}}>
      <View style={{flex:wide?1.53:undefined}}><Balance ledger={ledger} masked={masked} toggle={toggle}/></View>
      <View style={{flex:wide?1:undefined,gap:8}}>
        <View style={s.between}>
          <T size={16} weight="bold">Spending overview</T>
          <View style={[s.row,{gap:5}]}>
            <Chip label="Periods" icon={morePeriods?ChevronUp:ChevronDown} selected={morePeriods} onPress={()=>setMorePeriods(!morePeriods)}/>
            <IconButton icon={CalendarDays} label="Custom date range" onPress={()=>setSelect(true)}/>
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Change reporting period" onPress={()=>setMorePeriods(!morePeriods)}>
          <Card style={{padding:16,backgroundColor:c.raised,borderColor:c.accent}}>
            <View style={[s.between,{flexWrap:'wrap'}]}>
              <View style={{gap:3}}><T size={12} tone="accent" weight="medium">{period}</T><T size={11} tone="muted">{label}</T></View>
              <T size={24} weight="display">{inr(spending)}</T>
            </View>
          </Card>
        </Pressable>
        {morePeriods&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
          {periods.filter(p=>p!=='Custom').filter(p=>p!==period).map(p=>{
            const other=rangeFor(p);
            return <Pressable accessibilityRole="button" key={p} onPress={()=>setPeriod(p)} style={{flexGrow:1,flexBasis:91}}>
              <Card style={{padding:9,gap:5}}><T size={11} tone="muted">{p}</T><T size={14} weight="bold">{inr(summarize(filterEntries(ledger,other)).spending)}</T></Card>
            </Pressable>;
          })}
        </View>}
      </View>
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
