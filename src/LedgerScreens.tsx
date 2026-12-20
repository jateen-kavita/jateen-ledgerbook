import React,{useEffect,useRef,useState} from 'react';
import {Animated,Easing,Pressable,TextInput,View} from 'react-native';
import {ArrowLeftRight,CalendarDays,ChevronDown,ChevronLeft,ChevronRight,ChevronUp,List,CreditCard,Download,FileSpreadsheet,FileText,Eye,EyeOff,Info,Landmark,Plus,ReceiptText,Search,Tags,X} from 'lucide-react-native';
import {accountBalance,cardActivity,dayTotals,cardConsumed,dateLabel,inr,isCreditCardMethod,kinds,parsePaise,today,transactionRowKey,transactionRows,validDate,type Account,type Filters,type Kind,type Ledger,type Method,type TransactionRow} from '../shared/ledger';
import {ApiError,errorText,LedgerClient} from './client';
import {CashFlow,EntryRow} from './Dashboard';
import {useSwipeRows} from './SwipeActions';
import {exportStatement} from './Receipt';
import {monthName,monthRange,recentMonths} from '../shared/statement';
import {playSound} from './sounds';
import {Button,Card,Chip,IconButton,PressScale,Raised,Well,depth,nativeDriver,useReducedMotion,DateField,Empty,FadeIn,Field,IconTile,Label,Notice,PageHeading,PaymentMethodRow,Sheet,T,stagger,font,paymentColor,s,useMedium,useTheme,useToast} from './ui';

export function Transactions({ledger,client,openEntry,onActions,add,onExport,onSwipeAction}:{ledger:Ledger;client:LedgerClient;openEntry:(id:string)=>void;onActions:(id:string)=>void;add:()=>void;onExport:(filters:Filters)=>void;onSwipeAction:(id:string,action:'notes'|'edit')=>void}) {
  const c=useTheme();
  const [filters,setFilters]=useState<Filters>({});
  const [draft,setDraft]=useState<Filters>({});
  const [panel,setPanel]=useState<'date'|'accountId'|'categoryId'|'kind'|'methodId'|null>(null);
  const [error,setError]=useState('');
  const [limit,setLimit]=useState(50);
  const swipe=useSwipeRows({ledger,client,onSwipeAction});
  const [statement,setStatement]=useState(false);
  const [exportOpen,setExportOpen]=useState(false);
  const [format,setFormat]=useState<'csv'|'pdf'>('csv');
  const [month,setMonth]=useState(()=>today().slice(0,7));
  const [picked,setPicked]=useState(()=>today());
  const matches=transactionRows(ledger,filters);
  const groups=new Map<string,typeof matches>();
  for(const row of matches.slice(0,limit)) groups.set(row.date,[...(groups.get(row.date)??[]),row]);
  // Totals use every matching row for the day, even rows still hidden behind "Load more".
  const daily=new Map<string,typeof matches>();
  for(const row of matches) daily.set(row.date,[...(daily.get(row.date)??[]),row]);
  const count=Object.entries(filters).filter(([key,value])=>key!=='search'&&value).length;
  const choices=[
    {label:'Type',field:'kind',items:Object.entries(kinds).filter(([id])=>id!=='settlement').map(([id,name])=>({id,name}))},
    {label:'Bank account',field:'accountId',items:ledger.accounts},
    {label:'Payment method',field:'methodId',items:ledger.methods.filter(method=>!method.archived||ledger.entries.some(row=>row.methodId===method.id))},
    {label:'Category',field:'categoryId',items:ledger.categories},
  ] as const;
  const open=(field:NonNullable<typeof panel>)=>{setDraft(filters);setError('');setPanel(field);};
  return <View style={{gap:15}}>
    <CashFlow entries={matches} compact/>
    <ViewSwitch
      search={<Well style={[s.row,{flex:1,minWidth:0,minHeight:44,paddingHorizontal:12,borderRadius:16}]}>
        <Search size={17} color={c.muted}/><TextInput accessibilityLabel="Search transactions" value={filters.search??''} onChangeText={search=>{setLimit(50);setFilters({...filters,search});}}
          placeholder="Search Swiggy, card, or notes…" placeholderTextColor={c.dim} style={{flex:1,color:c.text,fontFamily:font.regular,fontSize:14,minHeight:42}}/>
        {!!filters.search&&<Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={()=>setFilters({...filters,search:''})}><X size={15} color={c.muted}/></Pressable>}
      </Well>}
      top={<>
    <View style={{gap:8}}>
      <View style={[s.wrap,{gap:6}]}>
        <Chip label="Date" selected={!!(filters.start||filters.end)} icon={CalendarDays} onPress={()=>open('date')}/>
        <Chip label={ledger.accounts.find(bank=>bank.id===filters.accountId)?.name??'Accounts'} selected={!!filters.accountId} icon={Landmark} onPress={()=>open('accountId')}/>
        <Chip label={ledger.methods.find(m=>m.id===filters.methodId)?.name??'Payment'} selected={!!filters.methodId} icon={CreditCard} onPress={()=>open('methodId')}/>
        <Chip label={ledger.categories.find(category=>category.id===filters.categoryId)?.name??'Category'} selected={!!filters.categoryId} icon={Tags} onPress={()=>open('categoryId')}/>
        <Chip label={filters.kind?kinds[filters.kind as Kind]:'Type'} selected={!!filters.kind} icon={ChevronDown} onPress={()=>open('kind')}/>
      </View>
    </View>
    <View style={{gap:6}}>
      <View style={[s.between,{gap:6}]}>
        <View style={{flexShrink:1}}><Label>{matches.length} {matches.length===1?'transaction':'transactions'}</Label></View>
        <View style={[s.row,{gap:6}]}>
          {!!count&&<Button kind="ghost" style={{minHeight:34,paddingHorizontal:7}} onPress={()=>setFilters({search:filters.search})}>Clear</Button>}
          <IconButton icon={Download} label="Export transactions" color={c.accent} onPress={()=>{setFormat('csv');setExportOpen(true);}}/>
        </View>
      </View>
    </View>
      </>}
      calendar={<CalendarMonth month={month} setMonth={setMonth} picked={picked} pick={setPicked} daily={daily}>
      {(daily.get(picked)??[]).length?<FadeIn key={picked} offset={8} duration={220} style={{gap:8}}>
        <DayHeader date={picked} rows={daily.get(picked)??[]}/>
        <Card style={{overflow:'hidden'}}>{(daily.get(picked)??[]).map((row,i,rows)=>swipe.wrap(row,<EntryRow entry={row} ledger={ledger} showDate={false} last={i===rows.length-1}
          onPress={()=>openEntry(row.id)} onLongPress={()=>onActions(row.id)}/>))}</Card>
      </FadeIn>:<Card><Empty icon={CalendarDays} title={`Nothing on ${dateLabel(picked)}`} detail="Tap another day, or add a transaction."
        action={<Button onPress={add}>Add a transaction</Button>}/></Card>}
    </CalendarMonth>}
      list={<FadeIn key={JSON.stringify(filters)} offset={8} duration={220} style={{gap:15}}>
    {[...groups].map(([date,rows],index)=><FadeIn key={date} delay={stagger(index,40)} offset={10} duration={240} style={{gap:8}}>
      <DayHeader date={date} rows={daily.get(date)??rows}/>
      <Card style={{overflow:'hidden'}}>{rows.map((row,i)=>swipe.wrap(row,<EntryRow entry={row} ledger={ledger} showDate={false} last={i===rows.length-1}
        onPress={()=>openEntry(row.id)} onLongPress={()=>onActions(row.id)}/>))}</Card>
    </FadeIn>)}
    {matches.length>limit&&<Button onPress={()=>setLimit(limit+50)}>Load more transactions</Button>}
    {!matches.length&&<Card><Empty icon={ReceiptText} title={ledger.entries.length?'No matching transactions':'No transactions yet'}
      detail={ledger.entries.length?'Try a different search or remove a filter.':'Add a debit, credit, or transfer to begin.'}
      action={<Button onPress={ledger.entries.length?()=>setFilters({}):add}>{ledger.entries.length?'Clear search and filters':'Add a transaction'}</Button>}/></Card>}
    </FadeIn>}/>
    {swipe.popup}
    {exportOpen&&<Sheet title="Export" onClose={()=>setExportOpen(false)}>
      <View style={s.wrap}>
        <Chip label="CSV" icon={FileSpreadsheet} selected={format==='csv'} onPress={()=>setFormat('csv')}/>
        <Chip label="PDF statement" icon={FileText} selected={format==='pdf'} onPress={()=>setFormat('pdf')}/>
      </View>
      <T size={12} tone="muted">{format==='csv'?`Exports the ${matches.length} ${matches.length===1?'transaction':'transactions'} matching your current search and filters, with notes.`:'Choose a month next. The PDF lists every transaction with totals, spending by category and bank balances.'}</T>
      <Button kind="primary" icon={Download} onPress={()=>{setExportOpen(false);if(format==='csv')onExport(filters);else setStatement(true);}}>{format==='csv'?'Export CSV':'Choose month'}</Button>
    </Sheet>}
    {statement&&<StatementSheet ledger={ledger} close={()=>setStatement(false)}/>}
    {panel&&<Sheet title={choices.find(choice=>choice.field===panel)?.label??'Date range'} onClose={()=>setPanel(null)}>
      {panel==='date'&&<View style={s.wrap}><DateField label="From date" optional value={draft.start??''} onChange={start=>setDraft({...draft,start})}/><DateField label="Through date" optional value={draft.end??''} onChange={end=>setDraft({...draft,end})}/></View>}
      {choices.filter(choice=>choice.field===panel).map(({field,items})=><View key={field} style={s.wrap}>
        <Chip label="All" selected={!draft[field]} onPress={()=>setDraft({...draft,[field]:''})}/>
        {items.map(item=><Chip key={item.id} label={item.name} selected={draft[field]===item.id} onPress={()=>setDraft({...draft,[field]:item.id})}/>)}
      </View>)}
      {error&&<Notice>{error}</Notice>}
      <View style={s.wrap}><Button kind="primary" onPress={()=>{if((draft.start&&!validDate(draft.start))||(draft.end&&!validDate(draft.end))||(draft.start&&draft.end&&draft.start>draft.end)){setError('Choose a valid date range.');return;}setFilters(draft);setLimit(50);setPanel(null);}}>Apply filter</Button>
      {panel==='date'&&<Button onPress={()=>setDraft({...draft,start:'',end:''})}>Clear dates</Button>}</View>
    </Sheet>}
  </View>;
}
/**
 * The List / Calendar switch owns its own state, so tapping it re-renders only the pill and the
 * two panes. The list rows and calendar cells arrive as ready-made elements and are not redrawn,
 * which keeps the slide smooth in both directions.
 */
function ViewSwitch({search,top,list,calendar}:{search:React.ReactNode;top:React.ReactNode;list:React.ReactNode;calendar:React.ReactNode}) {
  const c=useTheme();
  const [view,setView]=useState<'list'|'calendar'>('list');
  return <>
    <View style={[s.row,{gap:8}]}>
      {search}
      <Well accessibilityRole="tablist" style={[s.row,{gap:4,padding:4,borderRadius:16}]}>
        {([{key:'list',label:'List view',icon:List},{key:'calendar',label:'Calendar view',icon:CalendarDays}] as const).map(item=>{
          const selected=view===item.key;
          return <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{selected}} onPress={()=>setView(item.key)}>
            {selected?<Raised kind="active" style={{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center'}}><item.icon size={17} color={c.accent}/></Raised>
              :<View style={{width:36,height:36,alignItems:'center',justifyContent:'center'}}><item.icon size={17} color={c.muted}/></View>}
          </Pressable>;
        })}
      </Well>
    </View>
    {top}
    <View>
      <Pane active={view==='list'} from={-24}>{list}</Pane>
      <Pane active={view==='calendar'} from={24} prebuild>{calendar}</Pane>
    </View>
  </>;
}
/**
 * One of the List / Calendar views. It is built the first time it is shown and then kept, so
 * switching back and forth only slides and fades (on the native thread) instead of rebuilding.
 */
function Pane({active,from,prebuild=false,children}:{active:boolean;from:number;prebuild?:boolean;children:React.ReactNode}) {
  const reduced=useReducedMotion();
  const [built,setBuilt]=useState(active);
  const value=useRef(new Animated.Value(1)).current;
  // Build a hidden pane quietly once the screen has settled, so even the first switch is instant.
  useEffect(()=>{
    if(!prebuild||built)return;
    const timer=setTimeout(()=>setBuilt(true),450);
    return ()=>clearTimeout(timer);
  },[]);
  useEffect(()=>{
    if(!active)return;
    setBuilt(true);
    if(reduced){value.setValue(1);return;}
    value.setValue(0);
    const run=Animated.timing(value,{toValue:1,duration:240,easing:Easing.out(Easing.cubic),useNativeDriver:nativeDriver});
    run.start();
    return ()=>run.stop();
  },[active]);
  if(!built&&!active)return null;
  // Hidden panes stay laid out (just zero height), so showing one again doesn't re-lay-out every row.
  return <Animated.View pointerEvents={active?'auto':'none'} aria-hidden={!active} style={{gap:15,opacity:value,
    ...(active?null:{height:0,overflow:'hidden'}),
    transform:[{translateX:value.interpolate({inputRange:[0,1],outputRange:[from,0]})}]}}>{children}</Animated.View>;
}
/** Short amount for a calendar cell: 849, 1.2k, 45k, 1.5L. */
export function shortInr(paise:number) {
  const r=paise/100;
  if(r>=1e5)return (r/1e5).toFixed(r>=1e6?0:1).replace(/\.0$/,'')+'L';
  if(r>=1e3)return (r/1e3).toFixed(r>=1e4?0:1).replace(/\.0$/,'')+'k';
  return String(Math.round(r));
}
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
/** Month grid (weeks start Monday). Each day shows what was spent, a teal dot for money in, and a warmer tint on bigger days. */
function CalendarMonth({month,setMonth,picked,pick,daily,children}:{month:string;setMonth:(m:string)=>void;picked:string;pick:(d:string)=>void;daily:Map<string,TransactionRow[]>;children:React.ReactNode}) {
  const c=useTheme();
  const now=today();
  const [y,m]=month.split('-').map(Number);
  const first=new Date(Date.UTC(y,m-1,1));
  const days=new Date(Date.UTC(y,m,0)).getUTCDate();
  const lead=(first.getUTCDay()+6)%7;
  const [dir,setDir]=useState(0);
  const shift=(by:number)=>{setDir(by);const d=new Date(Date.UTC(y,m-1+by,1));const next=d.toISOString().slice(0,7);setMonth(next);
    pick(next===now.slice(0,7)?now:next+'-01');};
  const cells:(string|null)[]=[...Array(lead).fill(null),...Array.from({length:days},(_,i)=>`${month}-${String(i+1).padStart(2,'0')}`)];
  while(cells.length%7)cells.push(null);
  const totals=new Map(cells.filter((d):d is string=>!!d).map(d=>[d,dayTotals(daily.get(d)??[])] as const));
  const max=Math.max(1,...[...totals.values()].map(t=>t.spent));
  const monthSpent=[...totals.values()].reduce((a,t)=>a+t.spent,0);
  const monthIn=[...totals.values()].reduce((a,t)=>a+t.received,0);
  const monthCount=[...totals.values()].reduce((a,t)=>a+t.count,0);
  const label=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
  return <View style={{gap:15}}>
    <Card style={{padding:12,gap:12}}>
      <View style={s.between}>
        <IconButton icon={ChevronLeft} label="Previous month" onPress={()=>shift(-1)}/>
        <View style={{alignItems:'center',gap:3,flexShrink:1}}>
          <T size={16} weight="bold">{label}</T>
          <View style={[s.wrap,{gap:8,justifyContent:'center'}]}>
            <T size={11} weight="mono" style={{color:c.coral}}>{inr(monthSpent)} spent · {monthCount} {monthCount===1?'entry':'entries'}</T>
            {monthIn>0&&<T size={11} weight="mono" style={{color:c.teal}}>In +{inr(monthIn)}</T>}
          </View>
        </View>
        <IconButton icon={ChevronRight} label="Next month" onPress={()=>shift(1)}/>
      </View>
      <View style={{flexDirection:'row',gap:5}}>{weekdays.map((d,i)=><T key={i} size={9.5} tone="muted" weight="bold" style={{flex:1,textAlign:'center',letterSpacing:.6,textTransform:'uppercase'}}>{d}</T>)}</View>
      <FadeIn key={month} slideX={dir*36} offset={0} duration={300} style={{gap:5}}>{Array.from({length:cells.length/7},(_,w)=><View key={w} style={{flexDirection:'row',gap:5}}>
        {cells.slice(w*7,w*7+7).map((date,i)=>{
          if(!date)return <View key={i} style={{flex:1}}/>;
          const t=totals.get(date)!;
          const selected=date===picked, isToday=date===now, future=date>now;
          const heat=t.spent?0.06+0.22*(t.spent/max):0;
          const alpha=Math.round(heat*255).toString(16).padStart(2,'0');
          const active=t.spent>0||t.received>0;
          const d=depth(c);
          const face=selected?d.active:null;
          return <Pressable key={date} accessibilityLabel={`${dateLabel(date)}, spent ${inr(t.spent)}`} accessibilityState={{selected}} onPress={()=>pick(date)}
            style={{flex:1,minHeight:54,borderRadius:12,paddingTop:5,paddingBottom:4,alignItems:'center',justifyContent:'center',gap:1,
              backgroundColor:selected?c.raised:active?c.well:'transparent',
              boxShadow:selected?face!.shadow:active?d.wellSm.shadow:undefined,
              borderWidth:1,borderColor:selected?c.accent+'66':isToday?c.copper+'99':active?d.wellSm.border:'transparent',opacity:future?.45:1}}>
            {t.spent>0&&!selected&&<View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0,borderRadius:11,backgroundColor:c.coral+alpha}}/>}
            <T size={12} weight="mono" style={{color:selected||active||isToday?c.text:c.muted}}>{Number(date.slice(8))}</T>
            {t.spent>0&&<T size={9} weight="mono" style={{color:c.coral}}>−{shortInr(t.spent)}</T>}
            {t.received>0&&<T size={9} weight="mono" style={{color:c.teal}}>+{shortInr(t.received)}</T>}
          </Pressable>;})}
      </View>)}</FadeIn>
      <View style={[s.row,{gap:12,justifyContent:'center'}]}>
        <View style={[s.row,{gap:5}]}><View style={{width:10,height:10,borderRadius:3,backgroundColor:c.coral+'66'}}/><T size={10} tone="muted">Redder = spent more</T></View>
        <T size={10} weight="bold" style={{color:c.coral}}>−Spent</T><T size={10} weight="bold" style={{color:c.teal}}>+Money in</T>
      </View>
    </Card>
    {children}
  </View>;
}
function DayPill({label,amount,color}:{label:string;amount:string;color:string}) {
  return <Well small accessibilityLabel={`${label} ${amount}`} style={[s.row,{gap:4,paddingHorizontal:9,paddingVertical:3,borderRadius:20}]}>
    <T size={11} weight="mono" style={{color}}>{label} {amount}</T>
  </Well>;
}
function DayHeader({date,rows}:{date:string;rows:TransactionRow[]}) {
  const c=useTheme();
  const {spent,received,count}=dayTotals(rows);
  return <View style={{flexDirection:'row',alignItems:'flex-start',gap:6}}>
    <View style={[s.wrap,{gap:6,flex:1}]}>
      <T size={14} weight="bold" style={{color:c.text}}>{dateLabel(date)} · {new Intl.DateTimeFormat('en-IN',{weekday:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'))}</T>
      <DayPill label="Spent" amount={'−'+inr(spent)} color={c.coral}/>
      {received>0&&<DayPill label="Credit" amount={'+'+inr(received)} color={c.teal}/>}
    </View>
    <Well small style={{paddingHorizontal:9,paddingVertical:3,borderRadius:20}}>
      <T size={11} tone="muted" weight="medium">{count} {count===1?'entry':'entries'}</T>
    </Well>
  </View>;
}
/** Pick a month and export its statement as a PDF. */
function StatementSheet({ledger,close}:{ledger:Ledger;close:()=>void}) {
  const c=useTheme();
  const toast=useToast();
  const months=recentMonths(today());
  const counts=new Map(months.map(month=>{const {start,end}=monthRange(month);return [month,transactionRows(ledger,{start,end}).length] as const;}));
  const [month,setMonth]=useState(months.find(item=>(counts.get(item)??0)>0)??months[0]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function create() {
    if(busy)return;
    setBusy(true);setError('');
    try{await exportStatement(ledger,month);playSound('done');toast(`Statement for ${monthName(month)} ready`);close();}
    catch(error){if(!(error instanceof Error&&error.name==='AbortError'))setError(errorText(error));}
    finally{setBusy(false);}
  }
  return <Sheet title="Monthly statement" onClose={()=>{if(!busy)close();}}>
    <T size={13} tone="muted">Choose a month. The PDF lists every transaction with totals, spending by category and bank balances.</T>
    <View style={s.wrap}>{months.map(item=>{const count=counts.get(item)??0;
      return <Chip key={item} label={`${monthName(item)}${count?` · ${count}`:''}`} selected={item===month} tinted={count>0} color={c.accent} onPress={()=>setMonth(item)}/>;})}</View>
    {error&&<Notice>{error}</Notice>}
    <Button kind="primary" icon={FileText} disabled={busy} onPress={()=>void create()}>{busy?'Creating PDF…':`Create PDF for ${monthName(month)}`}</Button>
  </Sheet>;
}
const hiddenBalance='₹ ••••••';
function BalanceVisibility({section,visible,toggle}:{section:string;visible:boolean;toggle:()=>void}) {
  const c=useTheme();
  const Icon=visible?Eye:EyeOff;
  return <PressScale accessibilityRole="switch" accessibilityLabel={`Show ${section}`} accessibilityState={{checked:visible}} onPress={toggle} scale={.95}>
    <Raised kind="tactile" style={[s.row,{minHeight:34,gap:6,paddingHorizontal:12,borderRadius:17}]}>
      <Icon size={15} color={visible?c.accent:c.muted}/><T size={11} tone="muted" weight="medium">{visible?'Visible':'Hidden'}</T>
    </Raised>
  </PressScale>;
}
export function Accounts({ledger,client,masked,refresh,transfer,first=false,showHeading=false}:{ledger:Ledger;client:LedgerClient;masked:boolean;refresh:()=>Promise<void>;transfer:(id?:string)=>void;first?:boolean;showHeading?:boolean}) {
  const c=useTheme();
  const wide=useMedium();
  const [editor,setEditor]=useState<Account|'new'|null>(null);
  const [error,setError]=useState('');
  const [showArchived,setArchived]=useState(false);
  const [busy,setBusy]=useState(false);
  const [combinedVisible,setCombinedVisible]=useState(!masked);
  const [banksVisible,setBanksVisible]=useState(!masked);
  const [cardsVisible,setCardsVisible]=useState(false);
  const [cardEditor,setCardEditor]=useState<{method:Method;activity:number}|null>(null);
  const active=ledger.accounts.filter(x=>!x.archived);
  const archived=ledger.accounts.filter(x=>x.archived);
  const cards=ledger.methods.filter(method=>!method.archived&&isCreditCardMethod(method));
  const total=active.reduce((sum,account)=>sum+accountBalance(account,ledger.entries).balance,0);
  const money=(value:number)=>banksVisible?inr(value,true):hiddenBalance;
  const addAccount=<Button icon={Plus} onPress={()=>setEditor('new')} style={{borderRadius:24}}>Add account</Button>;
  async function makeDefault(id:string) {
    if(busy)return;
    setBusy(true);setError('');
    try{await client.call('preferences/default','POST',{id});await refresh();}catch(error){setError(errorText(error));}finally{setBusy(false);}
  }
  return <View style={{gap:16}}>
    {showHeading&&<PageHeading title="Accounts" action={addAccount}/>}
    {!first&&<Card raised style={{padding:18,gap:10,borderRadius:24}}>
      <View style={s.between}><Label>Combined tracked balance</Label>
        <BalanceVisibility section="combined tracked balance" visible={combinedVisible} toggle={()=>setCombinedVisible(!combinedVisible)}/></View>
      <Well style={{paddingHorizontal:14,paddingVertical:10,borderRadius:18}}>
        <T size={32} weight="display" lines={1} style={{letterSpacing:-.75,fontVariant:['tabular-nums']}}>{combinedVisible?inr(total,true):hiddenBalance}</T>
      </Well>
    </Card>}
    <View style={[s.between,{flexWrap:'wrap'}]}><T weight="bold" size={16}>Bank accounts</T>
      <View style={[s.wrap,{gap:7}]}>{!showHeading&&addAccount}
        {!first&&<BalanceVisibility section="bank account balances" visible={banksVisible} toggle={()=>setBanksVisible(!banksVisible)}/>}</View>
    </View>
    {error&&<Notice>{error}</Notice>}
    {!active.length&&<Card><Empty icon={Landmark} title="Add your first bank account" detail="Enter the opening balance and the date you started tracking it." action={<Button kind="primary" onPress={()=>setEditor('new')}>Add bank account</Button>}/></Card>}
    <View style={{flexDirection:wide?'row':'column',flexWrap:wide?'wrap':'nowrap',gap:13}}>
      {[...active,...(showArchived?archived:[])].map(account=>{
        const {balance,review}=accountBalance(account,ledger.entries);
        return <Card key={account.id} style={{padding:16,gap:12,flexBasis:wide?'48%':'auto',flexGrow:wide?1:0}}>
          <View style={[s.between,{alignItems:'flex-start',flexWrap:'wrap'}]}><View style={[s.row,{flexShrink:1}]}>
            <IconTile icon={Landmark} color={c.accent} size={40}/>
            <View style={{gap:4,flexShrink:1}}><T size={15} weight="bold">{account.name}</T>
              <View style={[s.wrap,{gap:4}]}><T size={11} tone="muted" weight="mono">{account.suffix?`••${account.suffix}`:'Bank account'}</T>
                {(account.archived||account.id===ledger.defaultId)&&<Well small style={{paddingHorizontal:7,paddingVertical:1,borderRadius:8}}><T size={10} weight="bold" style={{color:c.copper}}>{account.archived?'Archived':'Default'}</T></Well>}</View></View></View>
            <T weight="display" size={20} style={{fontVariant:['tabular-nums']}}>{money(balance)}</T></View>
          <Well style={[s.between,{flexWrap:'wrap',padding:11,borderRadius:14}]}>
            <T size={12} tone="muted">Opening balance ({dateLabel(account.opened,true)})</T><T size={12} weight="mono">{money(account.opening)}</T>
          </Well>
          {review>0&&<Notice>{`${review} ${review===1?'entry needs':'entries need'} review before the opening date. Change the opening date or correct the affected transactions.`}</Notice>}
          <View style={[s.wrap,{borderTopWidth:1,borderTopColor:depth(c).card.border,paddingTop:10}]}>
            {review===0&&<T size={11} tone="muted" style={{flexGrow:1}}>0 flagged pre-opening entries</T>}
            <Button onPress={()=>{setError('');setEditor(account);}} style={{minHeight:35,borderRadius:20}}>Edit opening</Button>
            {!account.archived&&account.id!==ledger.defaultId&&<Button disabled={busy} onPress={()=>void makeDefault(account.id)}>Set default</Button>}
          </View>
        </Card>;
      })}
    </View>
    {archived.length>0&&<Button onPress={()=>setArchived(!showArchived)}>{showArchived?'Hide archived banks':'Show archived banks'}</Button>}
    {!first&&<>
      <View style={s.between}><T weight="bold" size={16}>Credit cards</T>
        <BalanceVisibility section="credit card limits" visible={cardsVisible} toggle={()=>setCardsVisible(!cardsVisible)}/></View>
      {cards.length>0?<View style={{flexDirection:wide?'row':'column',flexWrap:wide?'wrap':'nowrap',gap:13}}>
        {cards.map(method=>{
          const activity=cardActivity(ledger.entries,method.id);
          return <CreditCardSummary key={method.id} method={method} consumed={cardConsumed(method,activity)} visible={cardsVisible}
            wide={wide} edit={()=>setCardEditor({method,activity})}/>;
        })}
      </View>:<Card><Empty icon={CreditCard} title="No credit cards" detail="Add a card payment method in Settings to track its limit here."/></Card>}
      <Card style={{padding:14,gap:10}}><View style={[s.row,{alignItems:'flex-start'}]}><Info size={16} color={c.copper}/>
        <T size={12} tone="muted" style={{flex:1}}>Transfers update both bank balances and are excluded from income and spending.</T>
      </View>{active.length>1&&<Button icon={ArrowLeftRight} kind="ghost" onPress={()=>transfer()} style={{alignSelf:'flex-start'}}>Transfer between banks</Button>}</Card>
    </>}
    {editor&&<AccountEditor account={editor==='new'?undefined:editor} client={client} close={()=>setEditor(null)} refresh={refresh}/>}
    {cardEditor&&<CardTrackingEditor {...cardEditor} client={client} close={()=>setCardEditor(null)} refresh={refresh}/>}
  </View>;
}
function CreditCardSummary({method,consumed,visible,wide,edit}:{method:Method;consumed:number;visible:boolean;wide:boolean;edit:()=>void}) {
  const c=useTheme();
  const color=paymentColor(method.name,c);
  const card=method.card;
  const utilization=card?Math.round(consumed/card.limit*100):0;
  const amount=(value:number|undefined)=>!visible?hiddenBalance:value===undefined?'—':inr(value);
  return <Card style={{padding:16,gap:12,width:wide?undefined:'100%',flexBasis:wide?'48%':'auto',flexGrow:wide?1:0}}>
    <View style={[s.between,{alignItems:'flex-start'}]}>
      <View style={[s.row,{flex:1}]}><IconTile icon={CreditCard} color={color} size={40}/>
        <View style={{flex:1,gap:2}}><T weight="bold" size={15}>{method.name}</T>
          <T tone="muted" size={11} weight="mono">{card?.billingDay?`Bills on day ${card.billingDay}`:'Billing day unset'}</T></View>
      </View>
      <View style={{alignItems:'flex-end',flexShrink:1}}><T tone="muted" size={11}>Total limit</T><T size={14} weight="mono">{amount(card?.limit)}</T></View>
    </View>
    <Well small style={{height:12,borderRadius:6,padding:2}}>
      {visible&&!!card&&<View style={{width:`${Math.min(utilization,100)}%`,height:'100%',backgroundColor:color,borderRadius:4}}/>}
    </Well>
    <View style={{flexDirection:'row',gap:8}}>
      <Well style={{flex:1,padding:11,gap:3}}><T tone="muted" size={12}>Consumed</T><T tone="coral" size={15} weight="mono">{amount(consumed)}</T></Well>
      <Well style={{flex:1,padding:11,gap:3}}><T tone="muted" size={12}>Available limit</T><T tone="teal" size={15} weight="mono">{amount(card?card.limit-consumed:undefined)}</T></Well>
    </View>
    <View style={[s.between,{borderTopWidth:1,borderTopColor:depth(c).card.border,paddingTop:10}]}>
      <T tone="muted" size={11}>{card?(visible?`${utilization}% utilized`:'Utilization hidden'):'Limit tracking is unset'}</T>
      <Button onPress={edit} style={{minHeight:36,borderRadius:20}}>Edit card</Button>
    </View>
  </Card>;
}
function CardTrackingEditor({method,activity,client,close,refresh}:{method:Method;activity:number;client:LedgerClient;close:()=>void;refresh:()=>Promise<void>}) {
  const [limit,setLimit]=useState(method.card?String(method.card.limit/100):'');
  const [consumed,setConsumed]=useState(String(cardConsumed(method,activity)/100));
  const [billing,setBilling]=useState(method.card?.billingDay?String(method.card.billingDay):'');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=React.useRef(false);
  async function save() {
    if(saving.current)return;
    const total=parsePaise(limit.trim()), used=parsePaise(consumed.trim());
    const day=billing.trim();
    if(!total||used===null||(day&&!/^(?:0?[1-9]|[12][0-9]|3[01])$/.test(day))){
      setError('Enter a positive limit, a consumed amount and an optional billing day from 1 to 31.');return;
    }
    saving.current=true;setBusy(true);setError('');
    try{
      await client.call('preferences/card','POST',{id:method.id,limit:total,consumed:used,billingDay:day?Number(day):null,
        version:method.card?.version??0,activitySnapshot:activity});
      await refresh();playSound('edit');close();
    }catch(error){
      setError(errorText(error));
      if(error instanceof ApiError&&error.status===409)await refresh();
    }finally{saving.current=false;setBusy(false);}
  }
  return <Sheet title={`Edit ${method.name}`} onClose={()=>{if(!busy)close();}}>
    <Field label="Total limit (₹)" value={limit} onChange={setLimit}/>
    <Field label="Consumed amount (₹)" value={consumed} onChange={setConsumed}/>
    <T size={12} tone="muted">Adjust this to match your statement. Purchases and refunds update it automatically.</T>
    <Field label="Billing day (optional)" value={billing} onChange={setBilling} numeric maxLength={2}/>
    {error&&<Notice>{error}</Notice>}
    <Button kind="primary" disabled={busy} onPress={()=>void save()}>{busy?'Saving…':'Save changes'}</Button>
  </Sheet>;
}
function AccountEditor({account,client,close,refresh}:{account?:Account;client:LedgerClient;close:()=>void;refresh:()=>Promise<void>}) {
  const [name,setName]=useState(account?.name??'');
  const [suffix,setSuffix]=useState(account?.suffix??'');
  const [opening,setOpening]=useState(account?String(account.opening/100):'');
  const [opened,setOpened]=useState(account?.opened??today());
  const [archived,setArchived]=useState(account?.archived??false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const guard=React.useRef(false);
  async function save() {
    if(guard.current)return;
    const paise=parsePaise(opening,true);
    if(!name.trim()||paise===null||!validDate(opened)){setError('Enter a name, an opening balance and a valid date.');return;}
    guard.current=true;setBusy(true);setError('');
    try {
      await client.call(account?'accounts/'+account.id:'accounts',account?'PATCH':'POST',{name,suffix,opening:paise,opened,archived,version:account?.version});
      await refresh();playSound('edit');close();
    } catch(error) {setError(errorText(error));}
    finally {guard.current=false;setBusy(false);}
  }
  return <Sheet title={account?'Edit bank account':'Add bank account'} onClose={()=>{if(!busy)close();}}>
    <Field label="Bank name" value={name} onChange={setName} maxLength={50}/>
    <Field label="Last four digits (optional)" value={suffix} onChange={setSuffix} maxLength={4} numeric/>
    <Field label="Opening balance (₹)" value={opening} onChange={setOpening}/>
    <DateField label="Opening date" value={opened} onChange={setOpened}/>
    {account&&<Chip label={archived?'Archived':'Archive this bank'} selected={archived} onPress={()=>setArchived(!archived)}/>}
    {error&&<Notice>{error}</Notice>}
    <Button kind="primary" disabled={busy} onPress={()=>void save()}>{busy?'Saving…':'Save account'}</Button>
  </Sheet>;
}
