import React,{useState} from 'react';
import {Pressable,TextInput,View} from 'react-native';
import {ArrowLeftRight,CalendarDays,ChevronDown,Download,Landmark,Plus,ReceiptText,Search,Tags} from 'lucide-react-native';
import {accountBalance,dateLabel,filterEntries,inr,kinds,parsePaise,today,validDate,type Account,type Filters,type Kind,type Ledger} from '../shared/ledger';
import {errorText,LedgerClient} from './client';
import {CashFlow,EntryRow} from './Dashboard';
import {Button,Card,Chip,DateField,Empty,Field,IconTile,Label,Notice,PageHeading,Sheet,T,font,paymentColor,s,useMedium,useTheme} from './ui';

export function Transactions({ledger,openEntry,onActions,add,onExport}:{ledger:Ledger;openEntry:(id:string)=>void;onActions:(id:string)=>void;add:()=>void;onExport:(filters:Filters)=>void}) {
  const c=useTheme();
  const [filters,setFilters]=useState<Filters>({});
  const [draft,setDraft]=useState<Filters>({});
  const [panel,setPanel]=useState<'date'|'accountId'|'categoryId'|'kind'|null>(null);
  const [error,setError]=useState('');
  const [limit,setLimit]=useState(50);
  const matches=filterEntries(ledger,filters);
  const groups=new Map<string,typeof matches>();
  for(const row of matches.slice(0,limit)) groups.set(row.date,[...(groups.get(row.date)??[]),row]);
  const count=Object.entries(filters).filter(([key,value])=>key!=='search'&&value).length;
  const choices=[
    {label:'Type',field:'kind',items:Object.entries(kinds).map(([id,name])=>({id,name}))},
    {label:'Bank account',field:'accountId',items:ledger.accounts},
    {label:'Category',field:'categoryId',items:ledger.categories},
  ] as const;
  const open=(field:NonNullable<typeof panel>)=>{setDraft(filters);setError('');setPanel(field);};
  return <View style={{gap:15}}>
    <CashFlow entries={matches} compact/>
    <View style={[s.row,{minHeight:44,paddingHorizontal:11,borderRadius:8,borderWidth:1,borderColor:c.border,backgroundColor:c.raised}]}>
        <Search size={17} color={c.muted}/><TextInput accessibilityLabel="Search transactions" value={filters.search??''} onChangeText={search=>{setLimit(50);setFilters({...filters,search});}}
          placeholder="Search Swiggy, card, or notes…" placeholderTextColor={c.dim} style={{flex:1,color:c.text,fontFamily:font.regular,fontSize:14,minHeight:42}}/>
    </View>
    <View style={{gap:6}}>
      <View style={[s.wrap,{gap:4}]}>
        <Chip label="Date" selected={!!(filters.start||filters.end)} icon={CalendarDays} onPress={()=>open('date')}/>
        <Chip label={ledger.accounts.find(bank=>bank.id===filters.accountId)?.name??'All accounts'} selected={!!filters.accountId} icon={Landmark} onPress={()=>open('accountId')}/>
        <Chip label={ledger.categories.find(category=>category.id===filters.categoryId)?.name??'Category'} selected={!!filters.categoryId} icon={Tags} onPress={()=>open('categoryId')}/>
        <Chip label={filters.kind?kinds[filters.kind as Kind]:'Type'} selected={!!filters.kind} icon={ChevronDown} onPress={()=>open('kind')}/>
      </View>
      <View style={[s.wrap,{gap:5}]}>
        <Chip label="All methods" selected={!filters.methodId} onPress={()=>{setLimit(50);setFilters({...filters,methodId:''});}}/>
        {ledger.methods.filter(method=>!method.archived||ledger.entries.some(row=>row.methodId===method.id)).map(method=><Chip key={method.id} label={method.name}
          color={paymentColor(method.name,c)} selected={filters.methodId===method.id} onPress={()=>{setLimit(50);setFilters({...filters,methodId:method.id});}}/>)}
      </View>
    </View>
    <View style={[s.between,{flexWrap:'wrap'}]}>
      <Label>{matches.length} {matches.length===1?'transaction':'transactions'}</Label>
      <View style={[s.wrap,{gap:4}]}>
        {!!count&&<Button kind="ghost" style={{minHeight:34,paddingHorizontal:7}} onPress={()=>setFilters({search:filters.search})}>Clear</Button>}
        <Button kind="ghost" style={{minHeight:34,paddingHorizontal:7}} icon={Download} onPress={()=>onExport(filters)}>Export CSV</Button>
      </View>
    </View>
    {[...groups].map(([date,rows])=><View key={date} style={{gap:8}}>
      <T size={12} tone="muted" weight="mono">{dateLabel(date,true)}</T>
      <Card style={{overflow:'hidden'}}>{rows.map((row,i)=><EntryRow key={row.id} entry={row} ledger={ledger} showDate={false} last={i===rows.length-1} onPress={()=>openEntry(row.id)} onLongPress={()=>onActions(row.id)}/>)}</Card>
    </View>)}
    {matches.length>limit&&<Button onPress={()=>setLimit(limit+50)}>Load more transactions</Button>}
    {!matches.length&&<Card><Empty icon={ReceiptText} title={ledger.entries.length?'No matching transactions':'No transactions yet'}
      detail={ledger.entries.length?'Try a different search or remove a filter.':'Add a debit, credit, or transfer to begin.'}
      action={<Button onPress={ledger.entries.length?()=>setFilters({}):add}>{ledger.entries.length?'Clear search and filters':'Add a transaction'}</Button>}/></Card>}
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
export function Accounts({ledger,client,masked,refresh,transfer,first=false,showHeading=false}:{ledger:Ledger;client:LedgerClient;masked:boolean;refresh:()=>Promise<void>;transfer:(id?:string)=>void;first?:boolean;showHeading?:boolean}) {
  const c=useTheme();
  const wide=useMedium();
  const [editor,setEditor]=useState<Account|'new'|null>(null);
  const [error,setError]=useState('');
  const [showArchived,setArchived]=useState(false);
  const [busy,setBusy]=useState(false);
  const active=ledger.accounts.filter(x=>!x.archived);
  const archived=ledger.accounts.filter(x=>x.archived);
  const total=active.reduce((sum,account)=>sum+accountBalance(account,ledger.entries).balance,0);
  const money=(value:number)=>masked?'₹ ••••••':inr(value,true);
  const addAccount=<Button icon={Plus} onPress={()=>setEditor('new')} style={{borderRadius:24}}>Add account</Button>;
  async function makeDefault(id:string) {
    if(busy)return;
    setBusy(true);setError('');
    try{await client.call('preferences/default','POST',{id});await refresh();}catch(error){setError(errorText(error));}finally{setBusy(false);}
  }
  return <View style={{gap:16}}>
    {showHeading&&<PageHeading title="Accounts" action={addAccount}/>}
    {!first&&<Card style={{padding:16,gap:8}}>
      <T size={12} tone="muted">Combined tracked balance</T>
      <T size={34} weight="display" style={{letterSpacing:-1}}>{money(total)}</T>
      {active.length>1&&<Button icon={ArrowLeftRight} kind="primary" onPress={()=>transfer()} style={{alignSelf:'flex-start',borderRadius:24}}>Transfer between banks</Button>}
    </Card>}
    <View style={s.between}><T weight="bold" size={16}>Bank accounts</T>{!showHeading&&addAccount}</View>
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
    {editor&&<AccountEditor account={editor==='new'?undefined:editor} client={client} close={()=>setEditor(null)} refresh={refresh}/>}
  </View>;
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
      await refresh();close();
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
