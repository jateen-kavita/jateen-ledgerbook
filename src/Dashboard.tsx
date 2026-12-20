import React,{useState} from 'react';
import {Pressable,View} from 'react-native';
import {ArrowDownLeft,ArrowLeft,ArrowRight,ArrowUpRight,CalendarDays,ChevronDown,ChevronUp,Minus,ReceiptText,TrendingDown,TrendingUp} from 'lucide-react-native';
import Svg,{Circle,Defs,Line,LinearGradient as SvgGradient,Path,Rect,Stop} from 'react-native-svg';
import {dateLabel,dayTotals,entryKindLabel,filterEntries,inr,monthSummary,periods,rangeFor,signedAmount,summarize,today,transactionRowKey,transactionRows,validDate,type Entry,type Ledger,type Period,type TransactionRow} from '../shared/ledger';
import {useSwipeRows} from './SwipeActions';
import type {LedgerClient} from './client';
import {Avatar,Button,Card,dark,Chip,DateField,Empty,FadeIn,FullScreen,IconButton,IconTile,Label,Notice,PageHeading,PaymentTag,PressScale,Raised,Sheet,T,Well,entryIcon,paymentColor,s,stagger,useGreeting,useMedium,useTheme} from './ui';

const amountTone=(entry:Entry)=>entry.kind==='credit'||entry.kind==='refund'?'teal':entry.kind==='transfer'?'muted':'coral';
export function EntryRow({entry,ledger,onPress,onLongPress,showDate=true,last=false}:{entry:TransactionRow;ledger:Ledger;onPress:()=>void;onLongPress?:()=>void;showDate?:boolean;last?:boolean}) {
  const c=useTheme();
  const category=ledger.categories.find(x=>x.id===entry.categoryId);
  const method=ledger.methods.find(x=>x.id===entry.methodId);
  const account=ledger.accounts.find(x=>x.id===entry.accountId);
  const destination=ledger.accounts.find(x=>x.id===entry.destinationId);
  const Icon=entryIcon(entry,category?.name);
  const color=category?.kind==='debit'&&entry.kind==='debit'?category.color:c[amountTone(entry)];
  const type=entryKindLabel(entry.kind,method);
  const title=entry.repaymentSide==='bank'?'CC Repay · Bank debit':entry.repaymentSide==='card'?'CC Repay · Card credit'
    :entry.merchant||(entry.kind==='transfer'?`${account?.name??'Bank'} → ${destination?.name??'Bank'}`:category?.name??type);
  const meta=entry.repaymentSide==='card'?method?.name:[category?.name??type,account?.name].filter(Boolean).join(' · ');
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${signedAmount(entry)}, ${dateLabel(entry.date,true)}`} onPress={onPress} onLongPress={onLongPress}
    style={({hovered,pressed}:{hovered?:boolean;pressed:boolean})=>[s.between,{paddingVertical:12,paddingHorizontal:14,borderBottomWidth:last?0:1,borderBottomColor:c===dark?'#FFFFFF0D':c.border,backgroundColor:hovered||pressed?c.raised+'99':'transparent'}]}>
    <View style={[s.row,{flex:1,minWidth:0,gap:12}]}>
      <IconTile icon={Icon} color={color} size={40}/>
      <View style={{flex:1,minWidth:0,gap:3}}>
        <View style={[s.row,{gap:5}]}>
          <T size={14} weight="medium" lines={1} style={{flexShrink:1}}>{title}</T>
          {method&&<View style={{maxWidth:'46%'}}><PaymentTag name={method.name}/></View>}
        </View>
        <T size={12} tone="muted" lines={1}>{showDate?[meta,dateLabel(entry.date)].filter(Boolean).join(' · '):meta}</T>
      </View>
    </View>
    <Well small style={{paddingHorizontal:9,paddingVertical:4,borderRadius:9}}>
      <T weight="mono" size={13} tone={amountTone(entry)} style={{fontVariant:['tabular-nums']}}>{signedAmount(entry)}</T>
    </Well>
  </Pressable>;
}
/** Net flow is green when more came in than went out, red otherwise. */
const netTone=(net:number)=>net>0?'teal':net<0?'coral':'muted';
const signedInr=(paise:number)=>(paise>0?'+':paise<0?'−':'')+inr(Math.abs(paise));
/** Compact rupee figure for small tiles: ₹7,072 · ₹64.9k · ₹1.48L. */
export function compactInr(paise:number) {
  const r=Math.abs(paise)/100;
  if(r>=1e5)return '₹'+(r/1e5).toFixed(2).replace(/\.?0+$/,'')+'L';
  if(r>=1e4)return '₹'+(r/1e3).toFixed(1).replace(/\.0$/,'')+'k';
  return '₹'+Math.round(r).toLocaleString('en-IN');
}
function StatWell({label,value,tone,align='left'}:{label:string;value:string;tone:'teal'|'coral'|'muted'|'text';align?:'left'|'right'}) {
  return <Well style={{flex:1,minWidth:0,paddingHorizontal:10,paddingVertical:9,gap:3,borderRadius:14,alignItems:align==='right'?'flex-end':'flex-start'}}>
    <T size={12} tone="muted">{label}</T>
    <T size={14} weight="mono" tone={tone} lines={1} style={{fontVariant:['tabular-nums']}}>{value}</T>
  </Well>;
}
export function CashFlow({entries,range,compact=false}:{entries:Entry[];range?:string;compact?:boolean}) {
  const {income,gross,refunds,net}=summarize(entries);
  if(compact)return <Card style={{padding:12,gap:8}}>
    <View style={{flexDirection:'row',gap:8}}>
      <StatWell label="Income" value={inr(income)} tone="teal"/>
      <StatWell label="Expenditure" value={inr(gross)} tone="coral"/>
      <StatWell label="Net flow" value={signedInr(net)} tone={netTone(net)} align="right"/>
    </View>
    {refunds>0&&<T size={11} tone="muted">Refunds received {inr(refunds)} · Net spending {inr(gross-refunds)}</T>}
  </Card>;
  return <Card style={{padding:16,gap:12}}>
    <View style={[s.between,{alignItems:'flex-start'}]}>
      <View style={{flex:1,gap:3}}><T size={16} weight="bold">Income &amp; spending</T>{range&&<T size={12} tone="muted">{range}</T>}</View>
      <Well style={{paddingHorizontal:12,paddingVertical:8,alignItems:'flex-end',borderRadius:14}}>
        <Label>Net flow</Label><T size={16} weight="display" tone={netTone(net)}>{signedInr(net)}</T>
      </Well>
    </View>
    <View style={{flexDirection:'row',gap:8}}><StatWell label="Money in" value={inr(income)} tone="teal"/><StatWell label="Money out" value={inr(gross)} tone="coral"/></View>
    {refunds>0&&<T size={11} tone="muted">Refunds received {inr(refunds)} · Net spending {inr(gross-refunds)}</T>}
  </Card>;
}
type CategoryTotals=ReturnType<typeof summarize>['categories'];
/** Section header used by the report cards: a small eyebrow, a title and a value chip. */
function ReportHeader({eyebrow,title,chip,chipColor}:{eyebrow:string;title:string;chip?:string;chipColor?:string}) {
  return <View style={s.between}>
    <View style={{flex:1,gap:2}}><Label>{eyebrow}</Label><T size={16} weight="bold">{title}</T></View>
    {!!chip&&<Well small style={{paddingHorizontal:11,paddingVertical:4,borderRadius:20}}>
      <T size={12} weight="mono" style={{color:chipColor,fontVariant:['tabular-nums']}}>{chip}</T>
    </Well>}
  </View>;
}
/** Category mix as a half-circle gauge, with a tappable grid that opens each category's transactions. */
function SpendingChart({categories,ledger,open}:{categories:CategoryTotals;ledger:Ledger;open:(id:string)=>void}) {
  const c=useTheme();
  const rows=Object.entries(categories).filter(([,value])=>value>0).sort((a,b)=>b[1]-a[1]);
  const total=rows.reduce((sum,[,value])=>sum+value,0);
  const length=Math.PI*80;
  let offset=0;
  const slices=rows.map(([id,value])=>{
    const category=ledger.categories.find(x=>x.id===id);
    const share=value/total;
    const slice={id,value,share,start:offset,size:share*length,name:category?.name??'Other',color:category?.color??c.copper};
    offset+=slice.size;
    return slice;
  });
  const top=slices[0];
  const arc='M 20 100 A 80 80 0 0 1 180 100';
  return <Card style={{padding:16,gap:12}}>
    <ReportHeader eyebrow="Category mix" title="Where your money went" chip={total>0?inr(total):undefined} chipColor={c.coral}/>
    {total>0?<>
      <Well style={{paddingTop:12,paddingBottom:8,paddingHorizontal:12,alignItems:'center',borderRadius:18}}>
        <View style={{width:220,maxWidth:'100%',aspectRatio:200/110}}>
          <Svg width="100%" height="100%" viewBox="0 0 200 110">
            <Path d={arc} fill="none" stroke={c===dark?'#1A1E26':'#DCDFE5'} strokeWidth={18}/>
            {slices.map(slice=><Path key={slice.id} d={arc} fill="none" stroke={slice.color} strokeWidth={18}
              strokeDasharray={`${Math.max(.01,slice.size-(slices.length>1?1.2:0))} ${length*2}`} strokeDashoffset={-slice.start} onPress={()=>open(slice.id)}/>)}
          </Svg>
          <View pointerEvents="none" style={{position:'absolute',left:0,right:0,bottom:2,alignItems:'center'}}>
            <T size={10} tone="muted" weight="bold" lines={1} style={{letterSpacing:1,textTransform:'uppercase'}}>Top · {top.name}</T>
            <T size={22} weight="display" style={{color:top.color}}>{Math.round(top.share*100)}%</T>
          </View>
        </View>
      </Well>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {slices.map(slice=><PressScale key={slice.id} accessibilityRole="button" scale={.97} onPress={()=>open(slice.id)}
          accessibilityLabel={`${slice.name} (${Math.round(slice.share*100)}%), ${inr(slice.value)}. View transactions`} style={{flexBasis:'47%',flexGrow:1}}>
          <Well small style={[s.between,{paddingHorizontal:12,paddingVertical:9,borderRadius:12,gap:6}]}>
            <View style={[s.row,{gap:6,flex:1,minWidth:0}]}>
              <View style={{width:8,height:8,borderRadius:4,backgroundColor:slice.color}}/>
              <T size={12} weight="medium" lines={1} style={{flexShrink:1}}>{slice.name}</T>
            </View>
            <T size={12} weight="mono" style={{color:slice.color,fontVariant:['tabular-nums']}}>{compactInr(slice.value)}</T>
          </Well>
        </PressScale>)}
      </View>
    </>:<Empty title="No spending to chart" detail="Categories with positive net spending in this period will appear here."/>}
  </Card>;
}
/** Smooth curve through the points (Catmull-Rom turned into cubic Béziers). */
function smoothPath(points:[number,number][]) {
  if(points.length<2)return '';
  let d=`M ${points[0][0]} ${points[0][1]}`;
  for(let i=0;i<points.length-1;i++){
    const p0=points[i-1]??points[i], p1=points[i], p2=points[i+1], p3=points[i+2]??p2;
    const c1=[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6], c2=[p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6];
    d+=` C ${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${p2[0]} ${p2[1]}`;
  }
  return d;
}
const addDays=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*864e5).toISOString().slice(0,10);
/** Spending for each of the last seven days: bars plus a smooth trend line, with the peak day marked. */
function SpendTrend({ledger}:{ledger:Ledger}) {
  const c=useTheme();
  const end=today();
  const days=Array.from({length:7},(_,i)=>addDays(end,i-6));
  const rows=transactionRows(ledger,{start:days[0],end});
  const spent=days.map(day=>dayTotals(rows.filter(row=>row.date===day)).spent);
  const max=Math.max(...spent);
  const peak=spent.indexOf(max);
  const width=300, base=86, top=14, step=width/7;
  const y=(value:number)=>max>0?base-(value/max)*(base-top):base;
  const points=spent.map((value,i)=>[step*i+step/2,y(value)] as [number,number]);
  const line=smoothPath(points);
  const grid=c===dark?'#FFFFFF10':'#14161914';
  return <Card style={{padding:16,gap:12}}>
    <ReportHeader eyebrow="7-day pulse" title="Daily spend & trend" chip={max>0?`Peak ${compactInr(max)}`:undefined} chipColor={c.copper}/>
    <Well style={{padding:12,gap:6,borderRadius:18}}>
      <View style={{width:'100%',aspectRatio:width/100}}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${width} 100`}>
          <Defs><SvgGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.coral} stopOpacity={.25}/><Stop offset="1" stopColor={c.coral} stopOpacity={0}/>
          </SvgGradient></Defs>
          <Line x1={0} y1={22} x2={width} y2={22} stroke={grid} strokeDasharray="3 3"/>
          <Line x1={0} y1={54} x2={width} y2={54} stroke={grid} strokeDasharray="3 3"/>
          <Line x1={0} y1={base} x2={width} y2={base} stroke={grid}/>
          {spent.map((value,i)=>value>0&&<Rect key={days[i]} x={step*i+step/2-8} y={y(value)} width={16} height={Math.max(2,base-y(value))} rx={4}
            fill={i===peak?c.copper:i===6?c.coral:c.accent} fillOpacity={i===peak?.38:i===6?.3:.16}/>)}
          {max>0&&<Path d={`${line} L ${points[6][0]} ${base} L ${points[0][0]} ${base} Z`} fill="url(#trendFill)"/>}
          {max>0&&<Path d={line} fill="none" stroke={c.coral} strokeWidth={2} strokeLinecap="round"/>}
          {max>0&&<Circle cx={points[peak][0]} cy={points[peak][1]} r={4.5} fill={c.copper} stroke={c.well} strokeWidth={2}/>}
        </Svg>
      </View>
      <View style={{flexDirection:'row'}}>{days.map((day,i)=><T key={day} size={10} weight="mono" style={{flex:1,textAlign:'center',color:i===peak&&max>0?c.copper:c.muted}}>{Number(day.slice(8))}</T>)}</View>
    </Well>
    {max===0&&<T size={12} tone="muted">No spending in the last seven days.</T>}
  </Card>;
}
/** Spending in the selected period split by payment method, drawn as pillars. */
function RailPillars({entries,ledger,range}:{entries:TransactionRow[];ledger:Ledger;range:{start:string;end:string}}) {
  const c=useTheme();
  const totals=new Map<string,number>();
  for(const row of entries)if(row.kind==='debit'&&!row.repaymentSide&&row.methodId)totals.set(row.methodId,(totals.get(row.methodId)??0)+row.amount);
  const rails=[...totals].sort((a,b)=>b[1]-a[1]).slice(0,4)
    .map(([id,amount])=>({id,amount,name:ledger.methods.find(method=>method.id===id)?.name??'Other'}));
  const max=Math.max(1,...rails.map(rail=>rail.amount));
  const days=Math.max(1,Math.round((Date.parse(range.end)-Date.parse(range.start))/864e5)+1);
  const spent=[...totals.values()].reduce((sum,value)=>sum+value,0);
  return <Card style={{padding:16,gap:12}}>
    <ReportHeader eyebrow="Rail split" title="Spend by payment method" chip={spent>0?`Avg ${compactInr(spent/days)}/d`:undefined} chipColor={c.teal}/>
    {rails.length?<Well style={{padding:12,flexDirection:'row',justifyContent:'space-around',alignItems:'flex-end',gap:10,borderRadius:18}}>
      {rails.map(rail=>{const color=paymentColor(rail.name,c);
        return <View key={rail.id} accessible accessibilityLabel={`${rail.name}, ${inr(rail.amount)}`} style={{flex:1,alignItems:'center',gap:6,maxWidth:80}}>
          <T size={11} weight="mono" style={{color,fontVariant:['tabular-nums']}}>{compactInr(rail.amount)}</T>
          <Well small style={{width:40,height:96,padding:4,borderRadius:14,justifyContent:'flex-end'}}>
            <View style={{height:`${Math.max(6,rail.amount/max*100)}%`,borderRadius:10,backgroundColor:color}}/>
          </Well>
          <T size={11} weight="medium" lines={1} style={{color}}>{rail.name}</T>
        </View>;})}
    </Well>:<T size={12} tone="muted">No card, UPI or cash spending in this period yet.</T>}
  </Card>;
}
/** This month at a glance: spending vs the same days last month, top category and biggest expense. */
function MonthSummary({ledger,openEntry}:{ledger:Ledger;openEntry:(id:string)=>void}) {
  const c=useTheme();
  const summary=monthSummary(ledger);
  const month=new Intl.DateTimeFormat('en-IN',{month:'long',timeZone:'UTC'}).format(new Date(summary.start+'T00:00:00Z'));
  const category=summary.topCategory?ledger.categories.find(x=>x.id===summary.topCategory!.id):undefined;
  const biggest=summary.biggest;
  const biggestCategory=biggest?ledger.categories.find(x=>x.id===biggest.categoryId):undefined;
  const up=summary.change!==null&&summary.change>0;
  const changeColor=summary.change===null||summary.change===0?c.muted:up?c.coral:c.teal;
  const Trend=summary.change===null||summary.change===0?Minus:up?TrendingUp:TrendingDown;
  return <Card style={{padding:16,gap:12}}>
    <View style={[s.between,{alignItems:'flex-start'}]}>
      <View style={{flex:1,gap:3}}>
        <T size={16} weight="bold">{month} so far</T>
        <T size={12} tone="muted">{dateLabel(summary.start)} – {dateLabel(summary.end,true)}</T>
      </View>
      <View style={{alignItems:'flex-end',gap:2}}>
        <T size={12} tone="muted">Spent</T>
        <T size={20} weight="display" tone="coral">{inr(summary.spent)}</T>
      </View>
    </View>
    <Well style={[s.row,{gap:10,padding:12,alignItems:'flex-start'}]}>
      <Trend size={18} color={changeColor} style={{marginTop:1}}/>
      <View style={{flex:1,gap:2}}>
        <T size={14} weight="medium" style={{color:summary.change===null||summary.change===0?c.text:changeColor}}>
          {summary.change===null?'Nothing to compare yet':summary.change===0?'Same as last month':`${Math.abs(summary.change)}% ${up?'more':'less'} than last month`}
        </T>
        <T size={12} tone="muted">
          {summary.change===null?'No spending in the same days last month.':`Same days last month: ${inr(summary.sameDays)}`} · Last month total {inr(summary.lastTotal)}
        </T>
      </View>
    </Well>
    <View style={{flexDirection:'row',gap:8}}>
      <Well style={{flex:1,gap:6,padding:12}}>
        <T size={12} tone="muted">Top category</T>
        {category&&summary.topCategory?<>
          <View style={[s.row,{gap:6}]}><IconTile icon={entryIcon({kind:'debit'} as Entry,category.name)} color={category.color} size={28}/>
            <T size={15} weight="bold" lines={1} style={{flexShrink:1}}>{category.name}</T></View>
          <T size={12} weight="mono" tone="coral">{inr(summary.topCategory.amount)} · {summary.topCategory.share}%</T>
        </>:<T size={12} tone="muted">No spending yet</T>}
      </Well>
      <Pressable accessibilityRole="button" disabled={!biggest} onPress={()=>biggest&&openEntry(biggest.id)} style={({pressed})=>({flex:1,opacity:pressed?.8:1})}>
        <Well style={{flex:1,gap:6,padding:12}}>
          <T size={12} tone="muted">Biggest expense</T>
          {biggest?<>
            <T size={15} weight="bold" lines={1}>{biggest.merchant||biggestCategory?.name||'Expense'}</T>
            <T size={12} weight="mono" tone="coral">{inr(biggest.amount)} · {dateLabel(biggest.date)}</T>
          </>:<T size={12} tone="muted">No expenses yet</T>}
        </Well>
      </Pressable>
    </View>
  </Card>;
}
export type SpendingCategorySelection={id:string;range:ReturnType<typeof rangeFor>};

export function SpendingCategory({ledger,selection,openEntry,onClose}:{ledger:Ledger;selection:SpendingCategorySelection;openEntry:(id:string)=>void;onClose:()=>void}) {
  const c=useTheme();
  const {id,range}=selection;
  const detail=filterEntries(ledger,range).filter(row=>row.categoryId===id&&(row.kind==='debit'||row.kind==='refund'));
  const total=summarize(detail).categories[id]??0;
  return <FullScreen onClose={onClose} header={<View style={[s.between,{gap:8,paddingVertical:4}]}>
    <View style={[s.row,{flex:1,gap:8}]}><IconButton icon={ArrowLeft} label="Back to spending chart" onPress={onClose} quiet/>
      <T size={24} weight="display" style={{flexShrink:1}}>{ledger.categories.find(x=>x.id===id)?.name??'Category details'}</T>
    </View>
    <T size={22} weight="display" tone="netFlow" style={{textAlign:'right',flexShrink:1}}>{inr(total,true)}</T>
  </View>}>
    <View style={[s.row,{gap:7,paddingVertical:6}]}><CalendarDays size={15} color={c.muted}/><T tone="muted" size={12} weight="mono">{`${dateLabel(range.start)} – ${dateLabel(range.end,true)}`}</T></View>
    <Label>Transactions</Label>
    <Card style={{overflow:'hidden'}}>{detail.map((entry,i)=><EntryRow key={entry.id} entry={entry} ledger={ledger} onPress={()=>openEntry(entry.id)} last={i===detail.length-1}/>)}</Card>
  </FullScreen>;
}

const shortPeriod:Record<Exclude<Period,'Custom'>,string>={'This Month':'Month','This Quarter':'Quarter','Last 6 Months':'6M','This Year':'Year'};
export function Dashboard({ledger,client,openEntry,openCategory,onActions,onSwipeAction,viewAll,add,heading=false,demo=false}:{ledger:Ledger;client:LedgerClient;openEntry:(id:string)=>void;openCategory:(selection:SpendingCategorySelection)=>void;onActions:(id:string)=>void;onSwipeAction:(id:string,action:'notes'|'edit')=>void;viewAll:()=>void;add:()=>void;heading?:boolean;demo?:boolean}) {
  const c=useTheme();
  const wide=useMedium();
  const [period,setPeriod]=useState<Period>('This Month');
  const [select,setSelect]=useState(false);
  const [morePeriods,setMorePeriods]=useState(false);
  const [custom,setCustom]=useState(rangeFor('This Month'));
  const [dates,setDates]=useState(custom);
  const [dateError,setDateError]=useState('');
  const swipe=useSwipeRows({ledger,client,onSwipeAction});
  const range=period==='Custom'?custom:rangeFor(period);
  const label=`${dateLabel(range.start)} – ${dateLabel(range.end,true)}`;
  const entries=filterEntries(ledger,range);
  const {spending,categories,income,gross,net}=summarize(entries);
  const recent=transactionRows(ledger).slice(0,5);
  const controls=<View style={[s.row,{gap:6}]}>
    {demo&&<T size={10} tone="teal" weight="medium">Sample data</T>}
    <PressScale accessibilityRole="button" accessibilityState={{expanded:morePeriods}} accessibilityLabel="Periods" onPress={()=>setMorePeriods(!morePeriods)} scale={.95}>
      <Raised kind={morePeriods?'active':'tactile'} style={[s.row,{gap:4,paddingHorizontal:12,height:34,borderRadius:17}]}>
        <T size={11} weight="bold" style={{letterSpacing:1,textTransform:'uppercase',color:c.accent}}>Periods</T>
        {morePeriods?<ChevronUp size={14} color={c.muted}/>:<ChevronDown size={14} color={c.muted}/>}
      </Raised>
    </PressScale>
    <IconButton icon={CalendarDays} label="Custom date range" onPress={()=>setSelect(true)}/>
  </View>;
  const hero=<Card raised style={{padding:16,gap:12,borderRadius:24}}>
    <Pressable accessibilityRole="button" accessibilityLabel="Change reporting period" onPress={()=>setMorePeriods(!morePeriods)} style={[s.between,{alignItems:'center',gap:12}]}>
      <View style={{flex:1,minWidth:0,gap:3}}>
        <T size={11} weight="bold" style={{letterSpacing:1.2,textTransform:'uppercase',color:c.accent}}>{period}</T>
        <T size={32} weight="display" lines={1} style={{letterSpacing:-.75,fontVariant:['tabular-nums']}}>{inr(spending)}</T>
        <T size={12} tone="muted">{label}</T>
      </View>
      <Well style={{paddingHorizontal:12,paddingVertical:8,alignItems:'flex-end',borderRadius:16}}>
        <Label>Net flow</Label>
        <T size={16} weight="display" tone={netTone(net)} style={{fontVariant:['tabular-nums']}}>{signedInr(net)}</T>
      </Well>
    </Pressable>
    {morePeriods&&<FadeIn offset={6} duration={200} style={{flexDirection:'row',gap:6}}>
      {periods.filter((p):p is Exclude<Period,'Custom'>=>p!=='Custom').map(p=>{
        const selected=p===period;
        const amount=compactInr(summarize(filterEntries(ledger,rangeFor(p))).spending);
        const inner=<><T size={10} weight="bold" style={{letterSpacing:1,textTransform:'uppercase',color:selected?c.accent:c.muted}}>{shortPeriod[p]}</T>
          <T size={11} weight="mono" style={{fontVariant:['tabular-nums']}}>{amount}</T></>;
        return <Pressable key={p} accessibilityRole="button" accessibilityState={{selected}} accessibilityLabel={`${p}, ${amount}`} onPress={()=>setPeriod(p)} style={{flex:1}}>
          {selected?<Raised kind="active" style={{alignItems:'center',gap:2,paddingVertical:8,borderRadius:14}}>{inner}</Raised>
            :<Well small style={{alignItems:'center',gap:2,paddingVertical:8,borderRadius:14}}>{inner}</Well>}
        </Pressable>;
      })}
    </FadeIn>}
    <View style={{flexDirection:'row',gap:8}}>
      {[{label:'Money in',value:income,tone:'teal' as const,icon:ArrowDownLeft},{label:'Money out',value:gross,tone:'coral' as const,icon:ArrowUpRight}].map(item=>
        <Well key={item.label} style={[s.between,{flex:1,minWidth:0,paddingHorizontal:12,paddingVertical:12,gap:4}]}>
          <View style={{flex:1,minWidth:0,gap:2}}>
            <Label>{item.label}</Label>
            <T size={19} weight="display" tone={item.tone} lines={1} style={{fontVariant:['tabular-nums']}}>{inr(item.value)}</T>
          </View>
          <Raised kind="pad" style={{width:28,height:28,borderRadius:14,alignItems:'center',justifyContent:'center'}}><item.icon size={15} color={c.accent}/></Raised>
        </Well>)}
    </View>
  </Card>;
  const recentList=<View style={{gap:10}}>
    <View style={s.between}>
      <T size={16} weight="bold">Recent transactions</T>
      <PressScale accessibilityRole="button" onPress={viewAll} scale={.95}>
        <Raised kind="tactile" style={[s.row,{gap:4,paddingHorizontal:12,height:32,borderRadius:16}]}>
          <T size={12} weight="medium" style={{color:c.accent}}>View all</T><ArrowRight size={14} color={c.accent}/>
        </Raised>
      </PressScale>
    </View>
    <Card style={{overflow:'hidden'}}>{recent.map((entry,i)=><FadeIn key={transactionRowKey(entry)} delay={120+stagger(i,60)} offset={8}>
      {swipe.wrap(entry,<EntryRow entry={entry} ledger={ledger} last={i===recent.length-1}
        onPress={()=>openEntry(entry.id)} onLongPress={()=>onActions(entry.id)}/>)}
    </FadeIn>)}
    {!recent.length&&<Empty icon={ReceiptText} title="No transactions yet" detail="Your first entry will appear here." action={<Button onPress={add}>Add a transaction</Button>}/>}</Card>
  </View>;
  const reports=<View style={{gap:12}}>
    <View style={s.between}>
      <T size={16} weight="bold">Reports &amp; insights</T>
      <Well small style={{paddingHorizontal:10,paddingVertical:3,borderRadius:12}}><T size={11} tone="muted" weight="medium">3 visuals</T></Well>
    </View>
    <SpendingChart categories={categories} ledger={ledger} open={id=>openCategory({id,range})}/>
    <SpendTrend ledger={ledger}/>
    <RailPillars entries={entries} ledger={ledger} range={range}/>
  </View>;
  return <View style={{gap:wide?16:20}}>
    {swipe.popup}
    {heading?<PageHeading avatar title="Home" action={controls}/>:<View style={[s.row,{justifyContent:'flex-end'}]}>{controls}</View>}
    {wide?<View style={{flexDirection:'row',gap:16,alignItems:'flex-start'}}>
      <View style={{flex:1.53,gap:16}}>{hero}{recentList}<MonthSummary ledger={ledger} openEntry={openEntry}/></View>
      <View style={{flex:1}}>{reports}</View>
    </View>:<>{hero}{recentList}<FadeIn delay={180}><MonthSummary ledger={ledger} openEntry={openEntry}/></FadeIn>{reports}</>}
    {select&&<Sheet title="Spending period" onClose={()=>setSelect(false)}>
      <View style={s.wrap}>{periods.filter(p=>p!=='Custom').map(p=><Chip key={p} label={p} selected={p===period} onPress={()=>{setPeriod(p);setSelect(false);}}/>)}</View>
      <Label>Custom range</Label>
      <View style={s.wrap}><DateField label="Start date" value={dates.start} onChange={start=>setDates({...dates,start})}/><DateField label="End date" value={dates.end} onChange={end=>setDates({...dates,end})}/></View>
      {dateError&&<Notice>{dateError}</Notice>}
      <Button kind="primary" onPress={()=>{if(!validDate(dates.start)||!validDate(dates.end)||dates.start>dates.end||dates.end>today()){setDateError('Enter an inclusive date range through today.');return;}setDateError('');setCustom(dates);setPeriod('Custom');setSelect(false);}}>Apply custom range</Button>
    </Sheet>}
  </View>;
}
