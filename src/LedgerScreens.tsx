import React,{useState} from 'react';
import {Pressable,TextInput,View} from 'react-native';
import {ArrowLeftRight,Check,Landmark,Plus,Search,SlidersHorizontal,Download,ChevronRight,ReceiptText} from 'lucide-react-native';
import {accountBalance,dateLabel,filterEntries,inr,kinds,parsePaise,today,validDate,type Account,type Filters,type Kind,type Ledger} from '../shared/ledger';
import {errorText,LedgerClient} from './client';
import {Balance,CashFlow,EntryRow} from './Dashboard';
import {Button,Card,Chip,DateField,Empty,Field,Label,Notice,Sheet,T,font,s,useMedium,useTheme} from './ui';

export function Transactions({ledger,openEntry,onActions,add,onExport}:{ledger:Ledger;openEntry:(id:string)=>void;onActions:(id:string)=>void;add:()=>void;onExport:(filters:Filters)=>void}) {
  const c=useTheme();
  const [filters,setFilters]=useState<Filters>({});
  const [draft,setDraft]=useState<Filters>({});
  const [open,setOpen]=useState(false);
  const [error,setError]=useState('');
  const [limit,setLimit]=useState(50);
  const matches=filterEntries(ledger,filters);
  const groups=new Map<string,typeof matches>();
  for(const row of matches.slice(0,limit)) groups.set(row.date,[...(groups.get(row.date)??[]),row]);
  const count=Object.entries(filters).filter(([key,value])=>key!=='search'&&value).length;
  return <View style={{gap:15}}>
    <View style={[s.wrap,{justifyContent:'space-between'}]}>
      <View style={[s.row,{flex:1,minWidth:180,minHeight:44,paddingHorizontal:13,borderRadius:10,borderWidth:1,borderColor:c.border,backgroundColor:c.surface}]}>
        <Search size={17} color={c.muted}/><TextInput accessibilityLabel="Search transactions" value={filters.search??''} onChangeText={search=>{setLimit(50);setFilters({...filters,search});}}
          placeholder="Search transactions" placeholderTextColor={c.dim} style={{flex:1,color:c.text,fontFamily:font.regular,fontSize:14,minHeight:42}}/>
      </View>
      <Button icon={SlidersHorizontal} onPress={()=>{setDraft(filters);setError('');setOpen(true);}}>{count?`Filters (${count})`:'Filters'}</Button>
      <Button icon={Download} onPress={()=>onExport(filters)}>Export CSV</Button>
    </View>
    <CashFlow entries={matches} compact/>
    <View style={s.between}><Label>{matches.length} {matches.length===1?'transaction':'transactions'}</Label>{!!count&&<Button kind="ghost" onPress={()=>setFilters({search:filters.search})}>Clear filters</Button>}</View>
    {[...groups].map(([date,rows])=><View key={date} style={{gap:8}}>
      <T size={12} tone="muted" weight="mono">{dateLabel(date,true)}</T>
      <Card style={{overflow:'hidden'}}>{rows.map((row,i)=><EntryRow key={row.id} entry={row} ledger={ledger} showDate last={i===rows.length-1} onPress={()=>openEntry(row.id)} onLongPress={()=>onActions(row.id)}/>)}</Card>
    </View>)}
    {matches.length>limit&&<Button onPress={()=>setLimit(limit+50)}>Load more transactions</Button>}
    {!matches.length&&<Card><Empty icon={ReceiptText} title={ledger.entries.length?'No matching transactions':'No transactions yet'}
      detail={ledger.entries.length?'Try a different search or remove a filter.':'Add a debit, credit, or transfer to begin.'}
      action={<Button onPress={ledger.entries.length?()=>setFilters({}):add}>{ledger.entries.length?'Clear search and filters':'Add a transaction'}</Button>}/></Card>}
    {open&&<Sheet title="Filter transactions" onClose={()=>setOpen(false)}>
      <View style={s.wrap}><DateField label="From date" optional value={draft.start??''} onChange={start=>setDraft({...draft,start})}/><DateField label="Through date" optional value={draft.end??''} onChange={end=>setDraft({...draft,end})}/></View>
      {([
        ['Type','kind',Object.entries(kinds).map(([id,name])=>({id,name}))],
        ['Bank account','accountId',ledger.accounts],
        ['Category','categoryId',ledger.categories],
        ['Payment method','methodId',ledger.methods],
      ] as const).map(([label,field,items])=><View key={field} style={{gap:7}}><Label>{label}</Label><View style={s.wrap}>
        <Chip label="All" selected={!draft[field]} onPress={()=>setDraft({...draft,[field]:''})}/>
        {items.map(item=><Chip key={item.id} label={item.name} selected={draft[field]===item.id} onPress={()=>setDraft({...draft,[field]:item.id})}/>)}
      </View></View>)}
      {error&&<Notice>{error}</Notice>}
      <View style={s.wrap}><Button kind="primary" onPress={()=>{if((draft.start&&!validDate(draft.start))||(draft.end&&!validDate(draft.end))||(draft.start&&draft.end&&draft.start>draft.end)){setError('Choose a valid date range.');return;}setFilters(draft);setLimit(50);setOpen(false);}}>Apply filters</Button>
      <Button onPress={()=>setDraft({search:filters.search})}>Reset filters</Button></View>
    </Sheet>}
  </View>;
}
export function Accounts({ledger,client,masked,toggle,refresh,transfer,first=false}:{ledger:Ledger;client:LedgerClient;masked:boolean;toggle:()=>void;refresh:()=>Promise<void>;transfer:(id?:string)=>void;first?:boolean}) {
  const c=useTheme();
  const wide=useMedium();
  const [editor,setEditor]=useState<Account|'new'|null>(null);
  const [error,setError]=useState('');
  const [showArchived,setArchived]=useState(false);
  const [busy,setBusy]=useState(false);
  const active=ledger.accounts.filter(x=>!x.archived);
  const archived=ledger.accounts.filter(x=>x.archived);
  async function makeDefault(id:string) {
    if(busy)return;
    setBusy(true);setError('');
    try{await client.call('preferences/default','POST',{id});await refresh();}catch(error){setError(errorText(error));}finally{setBusy(false);}
  }
  return <View style={{gap:16}}>
    {!first&&<Balance ledger={ledger} masked={masked} toggle={toggle} art={false}/>}
    <View style={s.between}><T weight="display" size={19}>Bank accounts</T><View style={[s.wrap,{justifyContent:'flex-end'}]}>
      {active.length>1&&<Button icon={ArrowLeftRight} onPress={()=>transfer()}>Transfer</Button>}
      <Button icon={Plus} kind="primary" onPress={()=>setEditor('new')}>Add bank</Button>
    </View></View>
    {error&&<Notice>{error}</Notice>}
    {!active.length&&<Card><Empty icon={Landmark} title="Add your first bank account" detail="Enter the opening balance and the date you started tracking it." action={<Button kind="primary" onPress={()=>setEditor('new')}>Add bank account</Button>}/></Card>}
    <View style={{flexDirection:wide?'row':'column',flexWrap:wide?'wrap':'nowrap',gap:13}}>
      {[...active,...(showArchived?archived:[])].map(account=>{
        const {balance,review}=accountBalance(account,ledger.entries);
        return <Card key={account.id} style={{padding:17,gap:14,flexBasis:wide?'48%':'auto',flexGrow:wide?1:0}}>
          <View style={s.between}><View style={s.row}><View style={[s.iconBox,{backgroundColor:c.copper+'24'}]}><Landmark size={18} color={c.accent}/></View>
            <View style={{gap:3}}><T size={15} weight="bold">{account.name}</T><T size={11} tone="muted" weight="mono">{account.suffix?`•••• ${account.suffix}`:'Bank account'}</T></View></View>
            <T size={11} weight="bold" tone="accent">{account.archived?'Archived':account.id===ledger.defaultId?'Default':''}</T></View>
          <T weight="display" size={29}>{masked?'₹ ••••••':inr(balance,true)}</T>
          <T size={12} tone="muted">Opening {masked?'₹ ••••••':inr(account.opening,true)} · {dateLabel(account.opened,true)}</T>
          {review>0&&<Notice>{`${review} ${review===1?'entry needs':'entries need'} review before the opening date. Change the opening date or correct the affected transactions.`}</Notice>}
          <View style={s.wrap}>
            <Button onPress={()=>{setError('');setEditor(account);}}>Edit</Button>
            {!account.archived&&account.id!==ledger.defaultId&&<Button disabled={busy} onPress={()=>void makeDefault(account.id)}>Set default</Button>}
            {!account.archived&&active.length>1&&<Button onPress={()=>transfer(account.id)}>Transfer</Button>}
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
