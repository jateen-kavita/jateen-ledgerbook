import React,{useState} from 'react';
import {Pressable,View} from 'react-native';
import {ArrowLeft,ArrowRight,CalendarDays,ChevronDown,ChevronUp,Minus,ReceiptText,TrendingDown,TrendingUp} from 'lucide-react-native';
import Svg,{Circle,Path} from 'react-native-svg';
import {dateLabel,entryKindLabel,filterEntries,inr,monthSummary,periods,rangeFor,signedAmount,summarize,today,transactionRowKey,transactionRows,validDate,type Entry,type Ledger,type Period,type TransactionRow} from '../shared/ledger';
import {useSwipeRows} from './SwipeActions';
import type {LedgerClient} from './client';
import {Button,Card,Chip,DateField,Empty,FadeIn,FullScreen,IconButton,IconTile,Label,Notice,PaymentTag,Sheet,T,entryIcon,s,stagger,useMedium,useTheme} from './ui';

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
    style={({hovered,pressed}:{hovered?:boolean;pressed:boolean})=>[s.between,{paddingVertical:9,paddingHorizontal:11,borderBottomWidth:last?0:1,borderBottomColor:c.border,backgroundColor:hovered||pressed?c.raised:'transparent'}]}>
    <View style={[s.row,{flex:1,minWidth:0,gap:12}]}>
      <IconTile icon={Icon} color={color}/>
      <View style={{flex:1,minWidth:0,gap:3}}>
        <View style={[s.row,{gap:5}]}>
          <T size={14} weight="medium" lines={1} style={{flexShrink:1}}>{title}</T>
          {method&&<View style={{maxWidth:'46%'}}><PaymentTag name={method.name}/></View>}
        </View>
        <T size={11} tone="muted" lines={1}>{meta}</T>
      </View>
    </View>
    <View style={{alignItems:'flex-end',gap:4}}><T weight="bold" size={14} tone={amountTone(entry)}>{signedAmount(entry)}</T>
      {showDate&&<T size={10} tone="muted" weight="mono">{dateLabel(entry.date)}</T>}
    </View>
  </Pressable>;
}
export function CashFlow({entries,range,compact=false}:{entries:Entry[];range?:string;compact?:boolean}) {
  const c=useTheme();
  const {income,gross,refunds,net}=summarize(entries);
  const netAmount=(net>0?'+':'')+inr(net);
  return <Card style={{padding:compact?12:16,gap:10}}>
      {!compact&&<View style={[s.between,{alignItems:'flex-start'}]}>
        <View style={{flex:1,gap:3}}><T size={16} weight="bold">Income &amp; spending</T>
          {range&&<T size={11} tone="muted">{range}</T>}</View>
        <View style={{alignItems:'flex-end',maxWidth:'48%'}}><T size={10} tone="netFlow">Net flow</T>
          <T size={16} weight="bold" tone="netFlow">{netAmount}</T></View>
      </View>}
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
        <View style={{flexGrow:1,flexBasis:compact?82:110,gap:4,padding:compact?0:9,borderRadius:7,backgroundColor:compact?'transparent':c.raised}}>
          <T size={11} tone="muted">Money in</T>
          <T size={compact?15:18} weight="bold" tone="teal">{inr(income)}</T>
        </View>
        <View style={{flexGrow:1,flexBasis:compact?82:110,gap:4,padding:compact?0:9,borderRadius:7,backgroundColor:compact?'transparent':c.raised}}>
          <T size={11} tone="muted">Money out</T>
          <T size={compact?15:18} weight="bold" tone="coral">{inr(gross)}</T>
        </View>
        {compact&&<View style={{flexGrow:1,flexBasis:82,gap:4,alignItems:'flex-end'}}>
          <T size={11} tone="netFlow">Net flow</T><T size={15} weight="bold" tone="netFlow">{netAmount}</T>
        </View>}
      </View>
      {refunds>0&&<T size={11} tone="muted">Refunds received {inr(refunds)} · Net spending {inr(gross-refunds)}</T>}
    </Card>;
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
    <View style={[s.between,{paddingHorizontal:16,paddingTop:16}]}>
      <T size={16} weight="bold" style={{flexShrink:1}}>Where your money went</T>
      {total>0&&<T size={12} weight="bold" tone="accent">{inr(total)}</T>}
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
          const arrowBase=stop+(row.right?-4:4);
          return <Path key={row.id} d={`M ${x} ${y} L ${elbow} ${row.y} L ${stop} ${row.y} M ${arrowBase} ${row.y-2.5} L ${stop} ${row.y} L ${arrowBase} ${row.y+2.5}`}
            fill="none" stroke={row.color} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round"/>;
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
  return <Card style={{padding:14,gap:12}}>
    <View style={[s.between,{alignItems:'flex-start'}]}>
      <View style={{flex:1,gap:3}}>
        <T size={16} weight="bold">{month} so far</T>
        <T size={11} tone="muted">{dateLabel(summary.start)} – {dateLabel(summary.end,true)}</T>
      </View>
      <View style={{alignItems:'flex-end',gap:2}}>
        <T size={11} tone="muted">Spent</T>
        <T size={20} weight="display" tone="coral">{inr(summary.spent)}</T>
      </View>
    </View>
    <View style={[s.row,{gap:8,padding:10,borderRadius:10,backgroundColor:changeColor+'1A',borderWidth:1,borderColor:changeColor+'44'}]}>
      <Trend size={18} color={changeColor}/>
      <View style={{flex:1,gap:2}}>
        <T size={13} weight="bold" style={{color:changeColor}}>
          {summary.change===null?'Nothing to compare yet':summary.change===0?'Same as last month':`${Math.abs(summary.change)}% ${up?'more':'less'} than last month`}
        </T>
        <T size={11} tone="muted">
          {summary.change===null?'No spending in the same days last month.':`Same days last month: ${inr(summary.sameDays)}`} · Last month total {inr(summary.lastTotal)}
        </T>
      </View>
    </View>
    <View style={{flexDirection:'row',gap:8}}>
      <View style={{flex:1,gap:4,padding:10,borderRadius:10,backgroundColor:c.raised}}>
        <T size={11} tone="muted">Top category</T>
        {category&&summary.topCategory?<>
          <View style={[s.row,{gap:6}]}><IconTile icon={entryIcon({kind:'debit'} as Entry,category.name)} color={category.color} size={26}/>
            <T size={14} weight="bold" lines={1} style={{flexShrink:1}}>{category.name}</T></View>
          <T size={12} weight="medium" tone="coral">{inr(summary.topCategory.amount)} · {summary.topCategory.share}%</T>
        </>:<T size={12} tone="muted">No spending yet</T>}
      </View>
      <Pressable accessibilityRole="button" disabled={!biggest} onPress={()=>biggest&&openEntry(biggest.id)}
        style={({pressed})=>({flex:1,gap:4,padding:10,borderRadius:10,backgroundColor:pressed?c.edge:c.raised})}>
        <T size={11} tone="muted">Biggest expense</T>
        {biggest?<>
          <T size={14} weight="bold" lines={1}>{biggest.merchant||biggestCategory?.name||'Expense'}</T>
          <T size={12} weight="medium" tone="coral">{inr(biggest.amount)} · {dateLabel(biggest.date)}</T>
        </>:<T size={12} tone="muted">No expenses yet</T>}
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

export function Dashboard({ledger,client,openEntry,openCategory,onActions,onSwipeAction,viewAll,add}:{ledger:Ledger;client:LedgerClient;openEntry:(id:string)=>void;openCategory:(selection:SpendingCategorySelection)=>void;onActions:(id:string)=>void;onSwipeAction:(id:string,action:'notes'|'edit')=>void;viewAll:()=>void;add:()=>void}) {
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
  const {spending,categories}=summarize(entries);
  const recent=transactionRows(ledger).slice(0,5);
  const recentList=<View style={{gap:8}}>
    <View style={s.between}>
      <T size={16} weight="bold">Recent transactions</T>
      <Button onPress={viewAll} icon={ArrowRight} kind="ghost" style={{minHeight:34,paddingVertical:4,paddingHorizontal:3}}>View all</Button>
    </View>
    <Card style={{overflow:'hidden'}}>{recent.map((entry,i)=><FadeIn key={transactionRowKey(entry)} delay={120+stagger(i,60)} offset={8}>
      {swipe.wrap(entry,<EntryRow entry={entry} ledger={ledger} last={i===recent.length-1}
        onPress={()=>openEntry(entry.id)} onLongPress={()=>onActions(entry.id)}/>)}
    </FadeIn>)}
    {!recent.length&&<Empty icon={ReceiptText} title="No transactions yet" detail="Your first entry will appear here." action={<Button onPress={add}>Add a transaction</Button>}/>}</Card>
  </View>;
  const chart=<SpendingChart categories={categories} ledger={ledger} open={id=>openCategory({id,range})}/>;
  return <View style={{gap:16}}>
    {swipe.popup}
    <View style={{gap:8}}>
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
              <Card style={{padding:9,gap:5}}><T size={11} tone="muted">{p}</T><T size={14} weight="bold">{inr(summarize(filterEntries(ledger,other)).spending)}</T>
                <T size={10} tone="muted">{dateLabel(other.start)} – {dateLabel(other.end)}</T></Card>
            </Pressable>;
          })}
        </View>}
    </View>
    {wide?<View style={{flexDirection:'row',gap:16,alignItems:'flex-start'}}>
      <View style={{flex:1.53,gap:16}}>{recentList}<MonthSummary ledger={ledger} openEntry={openEntry}/><CashFlow entries={entries} range={label}/></View>
      <View style={{flex:1}}>{chart}</View>
    </View>:<>{recentList}<FadeIn delay={180}><MonthSummary ledger={ledger} openEntry={openEntry}/></FadeIn><CashFlow entries={entries} range={label}/>{chart}</>}
    {select&&<Sheet title="Spending period" onClose={()=>setSelect(false)}>
      <View style={s.wrap}>{periods.filter(p=>p!=='Custom').map(p=><Chip key={p} label={p} selected={p===period} onPress={()=>{setPeriod(p);setSelect(false);}}/>)}</View>
      <Label>Custom range</Label>
      <View style={s.wrap}><DateField label="Start date" value={dates.start} onChange={start=>setDates({...dates,start})}/><DateField label="End date" value={dates.end} onChange={end=>setDates({...dates,end})}/></View>
      {dateError&&<Notice>{dateError}</Notice>}
      <Button kind="primary" onPress={()=>{if(!validDate(dates.start)||!validDate(dates.end)||dates.start>dates.end||dates.end>today()){setDateError('Enter an inclusive date range through today.');return;}setDateError('');setCustom(dates);setPeriod('Custom');setSelect(false);}}>Apply custom range</Button>
    </Sheet>}
  </View>;
}
