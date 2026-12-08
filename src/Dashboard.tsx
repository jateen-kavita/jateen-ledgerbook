import React,{useState} from 'react';
import {Pressable,View} from 'react-native';
import {ArrowDownLeft,ArrowLeft,ArrowRight,ArrowUpRight,CalendarDays,ChevronDown,ChevronUp,Eye,EyeOff,ReceiptText} from 'lucide-react-native';
import Svg,{Circle,Path} from 'react-native-svg';
import {accountBalance,dateLabel,filterEntries,inr,kinds,periods,rangeFor,signedAmount,summarize,today,validDate,type Entry,type Ledger,type Period} from '../shared/ledger';
import {Button,Card,Chip,DateField,Empty,FullScreen,IconButton,IconTile,Label,Notice,PaymentTag,Sheet,T,entryIcon,s,useMedium,useTheme} from './ui';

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
  const netAmount=(net>0?'+':'')+inr(net);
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
          <T size={11} tone="netFlow">Net flow</T><T size={15} weight="bold" tone="netFlow">{netAmount}</T>
        </View>}
      </View>
      {!compact&&<View style={[s.between,{paddingHorizontal:10,paddingVertical:8,borderRadius:8,backgroundColor:c.netFlow+'18',borderColor:c.netFlow+'45',borderWidth:1}]}>
        <T size={12} tone="netFlow" weight="medium">Net flow</T><T size={17} weight="bold" tone="netFlow">{netAmount}</T>
      </View>}
      {refunds>0&&<T size={11} tone="muted">Refunds received {inr(refunds)} · Net spending {inr(gross-refunds)}</T>}
    </Card>
  </View>;
}
type CategoryTotals=ReturnType<typeof summarize>['categories'];
function SpendingChart({categories,ledger,open}:{categories:CategoryTotals;ledger:Ledger;open:(id:string)=>void}) {
  const c=useTheme();
  const rows=Object.entries(categories).filter(([,value])=>value>0).sort((a,b)=>b[1]-a[1]);
  const total=rows.reduce((sum,[,value])=>sum+value,0);
  const width=360;
  const centerX=width/2;
  const radius=51;
  let position=-Math.PI/2;
  const slices=rows.map(([id,value])=>{
    const share=value/total;
    const angle=share*2*Math.PI;
    const start=position;
    position+=angle;
    const mid=start+angle/2;
    const category=ledger.categories.find(x=>x.id===id);
    return {id,value,share,start,angle,mid,name:category?.name??'Other',color:category?.color??c.copper};
  });
  const sides=[false,true].map(right=>slices.filter(row=>(Math.cos(row.mid)>=0)===right)
    .sort((a,b)=>Math.sin(a.mid)-Math.sin(b.mid)));
  const height=Math.max(170,Math.max(...sides.map(side=>side.length))*30+26);
  const centerY=height/2;
  const point=(angle:number)=>[centerX+Math.cos(angle)*radius,centerY+Math.sin(angle)*radius] as const;
  const callouts=sides.flatMap((side,sideIndex)=>side.map((row,index)=>({
    ...row,right:sideIndex===1,y:side.length===1?centerY:24+index*(height-48)/(side.length-1),
  })));
  return <Card style={{overflow:'hidden'}}>
    <View style={{paddingHorizontal:18,paddingTop:17}}>
      <T size={16} weight="bold">Where your money went</T>
    </View>
    {total>0?<View style={{width:'100%',maxWidth:460,alignSelf:'center',aspectRatio:width/height}}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}>
        {slices.map(row=>{
          if(slices.length===1)return <Circle key={row.id} cx={centerX} cy={centerY} r={radius} fill={row.color} onPress={()=>open(row.id)}/>;
          const [x,y]=point(row.start);
          const [endX,endY]=point(row.start+row.angle);
          return <Path key={row.id} d={`M ${centerX} ${centerY} L ${x} ${y} A ${radius} ${radius} 0 ${row.angle>Math.PI?1:0} 1 ${endX} ${endY} Z`}
            fill={row.color} stroke={c.surface} strokeWidth={1.2} onPress={()=>open(row.id)}/>;
        })}
        {callouts.map(row=>{
          const [x,y]=point(row.mid);
          const elbow=row.right?236:124;
          const stop=row.right?249:111;
          return <Path key={row.id} d={`M ${x} ${y} L ${elbow} ${row.y} L ${stop} ${row.y}`} fill="none" stroke={row.color} strokeWidth={1.2}/>;
        })}
      </Svg>
      {callouts.map(row=>{
        const percentage=Math.round(row.share*100);
        const amount=inr(row.value);
        return <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`${row.name} (${percentage}%), ${amount}. View transactions`} onPress={()=>open(row.id)}
          style={{position:'absolute',top:`${row.y/height*100}%`,left:row.right?'70.6%':'1%',width:'28.4%',minHeight:31,paddingHorizontal:1,
            transform:[{translateY:-16}],alignItems:row.right?'flex-start':'flex-end',justifyContent:'center'}}>
          <View style={{flexDirection:'row',gap:3,maxWidth:'100%'}}>
            <T size={10} lines={1} style={{flexShrink:1}}>{row.name}</T><T size={10}>({percentage}%)</T>
          </View>
          <T size={12} weight="bold">{amount}</T>
        </Pressable>;
      })}
    </View>:<Empty title="No spending to chart" detail="Categories with positive net spending in this period will appear here."/>}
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
  const closeCategory=()=>setCategoryId('');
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
    {!!categoryId&&<FullScreen onClose={closeCategory} header={<View style={[s.between,{gap:8,paddingVertical:4}]}>
      <View style={[s.row,{flex:1,gap:8}]}><IconButton icon={ArrowLeft} label="Back to spending chart" onPress={closeCategory} quiet/>
        <T size={24} weight="display" style={{flexShrink:1}}>{ledger.categories.find(x=>x.id===categoryId)?.name??'Category details'}</T>
      </View>
      <T size={22} weight="display" tone="netFlow" style={{textAlign:'right',flexShrink:1}}>{inr(categories[categoryId]??0,true)}</T>
    </View>}>
      <View style={[s.row,{gap:7,paddingVertical:6}]}><CalendarDays size={15} color={c.muted}/><T tone="muted" size={12} weight="mono">{label}</T></View>
      <Label>Transactions</Label>
      <Card style={{overflow:'hidden'}}>{detail.map((entry,i)=><EntryRow key={entry.id} entry={entry} ledger={ledger} onPress={()=>{closeCategory();openEntry(entry.id);}} last={i===detail.length-1}/>)}</Card>
    </FullScreen>}
  </View>;
}
