import React,{useEffect,useRef,useState} from 'react';
import {Animated,Easing,Pressable,TextInput,View} from 'react-native';
import {ArrowLeftRight,CalendarDays,ChevronDown,ChevronLeft,ChevronRight,List,CreditCard,Download,FileText,Eye,EyeOff,Info,Landmark,Plus,ReceiptText,Search,Tags} from 'lucide-react-native';
import {accountBalance,cardActivity,dayTotals,cardConsumed,dateLabel,inr,isCreditCardMethod,kinds,parsePaise,today,transactionRowKey,transactionRows,validDate,type Account,type Filters,type Kind,type Ledger,type Method,type TransactionRow} from '../shared/ledger';
import {ApiError,errorText,LedgerClient} from './client';
import {CashFlow,EntryRow} from './Dashboard';
import {useSwipeRows} from './SwipeActions';
import {exportStatement} from './Receipt';
import {monthName,monthRange,recentMonths} from '../shared/statement';
import {playSound} from './sounds';
import {Button,Card,Chip,Segments,nativeDriver,useReducedMotion,DateField,Empty,FadeIn,Field,IconTile,Label,Notice,PageHeading,PaymentMethodRow,Sheet,T,stagger,font,paymentColor,s,useMedium,useTheme,useToast} from './ui';

export function Transactions({ledger,client,openEntry,onActions,add,onExport,onSwipeAction}:{ledger:Ledger;client:LedgerClient;openEntry:(id:string)=>void;onActions:(id:string)=>void;add:()=>void;onExport:(filters:Filters)=>void;onSwipeAction:(id:string,action:'notes'|'edit')=>void}) {
  const c=useTheme();
  const [filters,setFilters]=useState<Filters>({});
  const [draft,setDraft]=useState<Filters>({});
  const [panel,setPanel]=useState<'date'|'accountId'|'categoryId'|'kind'|null>(null);
  const [error,setError]=useState('');
  const [limit,setLimit]=useState(50);
  const swipe=useSwipeRows({ledger,client,onSwipeAction});
  const [statement,setStatement]=useState(false);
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
    {label:'Category',field:'categoryId',items:ledger.categories},
  ] as const;
  const exportStyle={minHeight:32,paddingVertical:5,paddingHorizontal:9,gap:5,borderRadius:20,backgroundColor:c.accent+'1A',borderColor:c.accent+'45',borderWidth:1};
  const open=(field:NonNullable<typeof panel>)=>{setDraft(filters);setError('');setPanel(field);};
  return <View style={{gap:15}}>
    <CashFlow entries={matches} compact/>
    <View style={[s.row,{minHeight:44,paddingHorizontal:11,borderRadius:8,borderWidth:1,borderColor:c.border,backgroundColor:c.raised}]}>
        <Search size={17} color={c.muted}/><TextInput accessibilityLabel="Search transactions" value={filters.search??''} onChangeText={search=>{setLimit(50);setFilters({...filters,search});}}
          placeholder="Search Swiggy, card, or notes…" placeholderTextColor={c.dim} style={{flex:1,color:c.text,fontFamily:font.regular,fontSize:14,minHeight:42}}/>
    </View>
    <ViewSwitch
      top={<>
    <View style={{gap:6}}>
      <View style={[s.wrap,{gap:4}]}>
        <Chip label="Date" selected={!!(filters.start||filters.end)} icon={CalendarDays} onPress={()=>open('date')}/>
        <Chip label={ledger.accounts.find(bank=>bank.id===filters.accountId)?.name??'All accounts'} selected={!!filters.accountId} icon={Landmark} onPress={()=>open('accountId')}/>
        <Chip label={ledger.categories.find(category=>category.id===filters.categoryId)?.name??'Category'} selected={!!filters.categoryId} icon={Tags} onPress={()=>open('categoryId')}/>
        <Chip label={filters.kind?kinds[filters.kind as Kind]:'Type'} selected={!!filters.kind} icon={ChevronDown} onPress={()=>open('kind')}/>
      </View>
      <PaymentMethodRow includeAll label="Filter by payment method" value={filters.methodId??''}
        methods={ledger.methods.filter(method=>!method.archived||ledger.entries.some(row=>row.methodId===method.id))}
        onChange={methodId=>{setLimit(50);setFilters({...filters,methodId});}}/>
    </View>
    <View style={[s.between,{gap:6}]}>
      <View style={{flexShrink:1}}><Label>{matches.length} {matches.length===1?'transaction':'transactions'}</Label></View>
      <View style={[s.row,{gap:5}]}>
        {!!count&&<Button kind="ghost" style={{minHeight:34,paddingHorizontal:7}} onPress={()=>setFilters({search:filters.search})}>Clear</Button>}
        <Button kind="ghost" style={exportStyle} icon={Download} onPress={()=>onExport(filters)}>Export CSV</Button>
        <Button kind="ghost" style={exportStyle} icon={FileText} onPress={()=>setStatement(true)}>Export PDF</Button>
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
function ViewSwitch({top,list,calendar}:{top:React.ReactNode;list:React.ReactNode;calendar:React.ReactNode}) {
  const c=useTheme();
  const [view,setView]=useState<'list'|'calendar'>('list');
  return <>
    <View style={s.row}><Segments rounded value={view} onChange={setView} items={[{key:'list',label:'List',color:c.accent},{key:'calendar',label:'Calendar',color:c.accent}]}/></View>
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
const weekdays=['M','T','W','T','F','S','S'];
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
  const label=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
  return <View style={{gap:15}}>
    <Card style={{padding:12,gap:10}}>
      <View style={s.between}>
        <Pressable accessibilityLabel="Previous month" onPress={()=>shift(-1)} hitSlop={10} style={{padding:6}}><ChevronLeft size={20} color={c.muted}/></Pressable>
        <View style={{alignItems:'center',gap:2}}>
          <T size={16} weight="bold">{label}</T>
          <View style={[s.row,{gap:10}]}>
            <T size={11} weight="medium" style={{color:c.coral}}>Spent {monthSpent?"−":""}{inr(monthSpent)}</T>
            {monthIn>0&&<T size={11} weight="medium" style={{color:c.teal}}>In +{inr(monthIn)}</T>}
          </View>
        </View>
        <Pressable accessibilityLabel="Next month" onPress={()=>shift(1)} hitSlop={10} style={{padding:6}}><ChevronRight size={20} color={c.muted}/></Pressable>
      </View>
      <View style={{flexDirection:'row'}}>{weekdays.map((d,i)=><T key={i} size={10} tone="dim" weight="bold" style={{flex:1,textAlign:'center',letterSpacing:1}}>{d}</T>)}</View>
      <FadeIn key={month} slideX={dir*36} offset={0} duration={300} style={{gap:4}}>{Array.from({length:cells.length/7},(_,w)=><View key={w} style={{flexDirection:'row',gap:4}}>
        {cells.slice(w*7,w*7+7).map((date,i)=>{
          if(!date)return <View key={i} style={{flex:1}}/>;
          const t=totals.get(date)!;
          const selected=date===picked, isToday=date===now, future=date>now;
          const heat=t.spent?0.08+0.32*(t.spent/max):0;
          const alpha=Math.round(heat*255).toString(16).padStart(2,'0');
          return <Pressable key={date} accessibilityLabel={`${dateLabel(date)}, spent ${inr(t.spent)}`} onPress={()=>pick(date)}
            style={{flex:1,minHeight:58,borderRadius:10,paddingTop:5,paddingBottom:4,alignItems:'center',gap:1,
              backgroundColor:selected?c.accent:t.spent?c.coral+alpha:'transparent',
              borderWidth:1,borderColor:selected?c.accent:isToday?c.accent:'transparent',opacity:future?.45:1}}>
            <T size={13} weight={selected||isToday?'bold':'medium'} style={{color:selected?c.ink:c.text}}>{Number(date.slice(8))}</T>
            {t.spent>0&&<T size={9.5} weight="bold" style={{color:selected?c.ink:c.coral}}>−₹{shortInr(t.spent)}</T>}
            {t.received>0&&<T size={9.5} weight="bold" style={{color:selected?c.ink:c.teal}}>+₹{shortInr(t.received)}</T>}
          </Pressable>;})}
      </View>)}</FadeIn>
      <View style={[s.row,{gap:12,justifyContent:'center'}]}>
        <View style={[s.row,{gap:5}]}><View style={{width:10,height:10,borderRadius:3,backgroundColor:c.coral+'66'}}/><T size={10} tone="muted">Darker = spent more</T></View>
        <T size={10} weight="bold" style={{color:c.coral}}>−Spent</T><T size={10} weight="bold" style={{color:c.teal}}>+Money in</T>
      </View>
    </Card>
    {children}
  </View>;
}
function DayPill({label,amount,color}:{label:string;amount:string;color:string}) {
  return <View accessibilityLabel={`${label} ${amount}`} style={[s.row,{gap:4,paddingHorizontal:8,paddingVertical:3,borderRadius:20,borderWidth:1,borderColor:color+'55',backgroundColor:color+'1F'}]}>
    <T size={10} weight="medium" style={{color,opacity:.85}}>{label}</T>
    <T size={12} weight="bold" style={{color}}>{amount}</T>
  </View>;
}
function DayHeader({date,rows}:{date:string;rows:TransactionRow[]}) {
  const c=useTheme();
  const {spent,received,count}=dayTotals(rows);
  return <View style={{flexDirection:'row',alignItems:'flex-start',gap:6}}>
    <View style={[s.wrap,{gap:6,flex:1}]}>
      <T size={12} weight="mono" style={{color:c.text}}>{dateLabel(date)}</T>
      <DayPill label="Spent" amount={'−'+inr(spent)} color={c.coral}/>
      {received>0&&<DayPill label="Credit" amount={'+'+inr(received)} color={c.teal}/>}
    </View>
    <View style={{paddingHorizontal:7,paddingVertical:3,borderRadius:20,backgroundColor:c.raised,borderWidth:1,borderColor:c.border}}>
      <T size={11} tone="muted" weight="mono">{count} {count===1?'entry':'entries'}</T>
    </View>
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
  return <Pressable accessibilityRole="switch" accessibilityLabel={`Show ${section}`} accessibilityState={{checked:visible}} onPress={toggle}
    style={[s.row,{minHeight:36,gap:6,paddingHorizontal:12,borderRadius:20,borderWidth:1,borderColor:c.border,backgroundColor:c.raised}]}>
    <Icon size={15} color={c.muted}/><T size={11} tone="muted" weight="medium">{visible?'Visible':'Hidden'}</T>
  </Pressable>;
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
    {!first&&<Card style={{padding:16,gap:8}}>
      <View style={s.between}><T size={12} tone="muted" style={{flexShrink:1}}>Combined tracked balance</T>
        <BalanceVisibility section="combined tracked balance" visible={combinedVisible} toggle={()=>setCombinedVisible(!combinedVisible)}/></View>
      <T size={34} weight="display" style={{letterSpacing:-1}}>{combinedVisible?inr(total,true):hiddenBalance}</T>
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
        return <Card key={account.id} style={{padding:17,gap:14,flexBasis:wide?'48%':'auto',flexGrow:wide?1:0}}>
          <View style={[s.between,{alignItems:'flex-start',flexWrap:'wrap'}]}><View style={[s.row,{flexShrink:1}]}>
            <IconTile icon={Landmark} color={c.accent} size={40}/>
            <View style={{gap:4,flexShrink:1}}><T size={15} weight="bold">{account.name}</T>
              <View style={[s.wrap,{gap:4}]}><T size={11} tone="muted" weight="mono">{account.suffix?`••${account.suffix}`:'Bank account'}</T>
                {(account.archived||account.id===ledger.defaultId)&&<T size={10} weight="bold" tone="accent" style={{backgroundColor:c.raised,paddingHorizontal:5,paddingVertical:2,borderRadius:4}}>{account.archived?'Archived':'Default'}</T>}</View></View></View>
            <T weight="display" size={20}>{money(balance)}</T></View>
          <View style={[s.between,{flexWrap:'wrap',borderRadius:7,backgroundColor:c.raised,padding:9}]}>
            <T size={11} tone="muted">Opening balance ({dateLabel(account.opened,true)})</T><T size={12} weight="medium">{money(account.opening)}</T>
          </View>
          {review>0&&<Notice>{`${review} ${review===1?'entry needs':'entries need'} review before the opening date. Change the opening date or correct the affected transactions.`}</Notice>}
          <View style={[s.wrap,{borderTopWidth:1,borderTopColor:c.border,paddingTop:7}]}>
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
      <Card style={{padding:12}}><View style={[s.row,{alignItems:'flex-start'}]}><Info size={16} color={c.muted}/>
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
  return <Card style={{padding:16,gap:12,borderColor:color+'55',width:wide?undefined:'100%',flexBasis:wide?'48%':'auto',flexGrow:wide?1:0}}>
    <View style={[s.between,{alignItems:'flex-start'}]}>
      <View style={[s.row,{flex:1}]}><IconTile icon={CreditCard} color={color} size={40}/>
        <View style={{flex:1,gap:2}}><T weight="bold" size={15}>{method.name}</T>
          <T tone="muted" size={11} weight="mono">{card?.billingDay?`Bills on day ${card.billingDay}`:'Billing day unset'}</T></View>
      </View>
      <View style={{alignItems:'flex-end',flexShrink:1}}><T tone="muted" size={11}>Total limit</T><T size={14} weight="bold">{amount(card?.limit)}</T></View>
    </View>
    <View style={{height:8,borderRadius:8,backgroundColor:c.raised,overflow:'hidden'}}>
      {visible&&!!card&&<View style={{width:`${Math.min(utilization,100)}%`,height:'100%',backgroundColor:color,borderRadius:8}}/>}
    </View>
    <View style={{flexDirection:'row',gap:8}}>
      <View style={{flex:1,padding:9,borderRadius:8,backgroundColor:c.raised}}><T tone="muted" size={11}>Consumed</T><T tone="coral" size={15} weight="bold">{amount(consumed)}</T></View>
      <View style={{flex:1,padding:9,borderRadius:8,backgroundColor:c.raised}}><T tone="muted" size={11}>Available limit</T><T tone="teal" size={15} weight="bold">{amount(card?card.limit-consumed:undefined)}</T></View>
    </View>
    <View style={[s.between,{borderTopWidth:1,borderTopColor:c.border,paddingTop:9}]}>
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
