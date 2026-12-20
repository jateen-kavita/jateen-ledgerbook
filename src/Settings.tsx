import React,{useEffect,useState} from 'react';
import {Platform,Pressable,Switch,Text,View} from 'react-native';
import {ArrowDown,ArrowLeft,ArrowUp,ChevronRight,Download,Plus} from 'lucide-react-native';
import {isDebitCardName,parsePaise,today,validDate,type Account,type Category,type Filters,type Ledger,type Method} from '../shared/ledger';
import {PinPad} from './Auth';
import {ApiError,errorText} from './client';
import {biometricAvailable,faceIdRequiresNativeBuild,type LedgerSession} from './session';
import {playSound} from './sounds';
import {Avatar,Button,Card,Chip,DateField,Field,FullScreen,IconButton,Label,Notice,Segments,Sheet,T,Well,depth,s,useTheme} from './ui';
import * as ImagePicker from 'expo-image-picker';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';

type Dialog='relock'|'default'|'categories'|'methods'|'accounts'|'password'|'codes'|'export'|'signout'|'pin'|'siri'|null;
const relockTimes=[{value:0,label:'Immediately'},{value:30,label:'After 30 seconds'},{value:60,label:'After 1 minute'},{value:300,label:'After 5 minutes'},{value:-1,label:'Manual only'}];
const categoryGroups=[{label:'Spending',kind:'debit'},{label:'Income',kind:'credit'}] as const;
function Setting({title,detail,onPress,toggle,disabled=false}:{title:string;detail:string;onPress:()=>void;toggle?:boolean;disabled?:boolean}){
  const c=useTheme();
  return <Pressable accessibilityRole={toggle===undefined?'button':'switch'} accessibilityState={{disabled,...(toggle===undefined?{}:{checked:toggle})}} accessibilityLabel={title}
    onPress={onPress} disabled={disabled} style={({pressed})=>[s.between,{paddingHorizontal:16,paddingVertical:12,minHeight:62,backgroundColor:pressed?c.raised+'99':'transparent',opacity:disabled?.65:1,borderBottomWidth:1,borderBottomColor:depth(c).card.border}]}>
    <View style={{flex:1,gap:3}}><T weight="medium" size={14}>{title}</T><T size={12} tone="muted">{detail}</T></View>
    {toggle===undefined?<Well small style={{width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center'}}><ChevronRight size={15} color={c.muted}/></Well>
      :<View pointerEvents="none"><Switch accessible={false} value={toggle} trackColor={{true:c.copper,false:c.edge}} thumbColor={toggle?'#F8FAFC':undefined} ios_backgroundColor={c.edge}/></View>}
  </Pressable>;
}
export function Settings({session,ledger,onExport}:{session:LedgerSession;ledger:Ledger;onExport:(filters:Filters)=>Promise<void>}){
  const c=useTheme();
  const [dialog,setDialog]=useState<Dialog>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [bio,setBio]=useState(false);
  const [current,setCurrent]=useState('');
  const [password,setPassword]=useState('');
  const [codes,setCodes]=useState<string[]>([]);
  const [shortcutEnabled,setShortcutEnabled]=useState<boolean|null>(null);
  const [shortcutKey,setShortcutKey]=useState('');
  const [dates,setDates]=useState({start:'',end:''});
  const [step,setStep]=useState<'verify'|'new'|'confirm'>('verify');
  const [firstPin,setFirstPin]=useState('');
  const [item,setItem]=useState<Category|Method|null>(null);
  const [name,setName]=useState('');
  const [type,setType]=useState('debit');
  // Details for a new credit card, saved together with the card.
  const [cardLimit,setCardLimit]=useState('');
  const [cardUsed,setCardUsed]=useState('');
  const [cardBilling,setCardBilling]=useState('');
  useEffect(()=>{void biometricAvailable().then(setBio);},[]);
  const active=ledger.accounts.filter(a=>!a.archived);
  const selected=active.find(a=>a.id===ledger.defaultId);
  const biometryName=Platform.OS==='ios'?'Face ID':'Biometrics';
  function open(next:Dialog){
    setError('');setMessage('');setCurrent('');setPassword('');setCodes([]);setStep('verify');setFirstPin('');
    setShortcutKey('');setShortcutEnabled(null);
    setDates({start:'',end:''});setItem(null);setName('');setType(next==='methods'?'bank':'debit');setCardLimit('');setCardUsed('');setCardBilling('');setDialog(next);
  }
  async function siriSettings(){
    open('siri');
    await run(async()=>setShortcutEnabled((await session.client.call<{enabled:boolean}>('siri/key')).enabled));
  }
  function setSiriAccess(enabled:boolean){
    void run(async()=>{
      const result=await session.client.call<{enabled:boolean;key?:string}>('siri/key','POST',{enabled,current});
      setShortcutEnabled(result.enabled);setShortcutKey(result.key??'');setCurrent('');
    },enabled?'Your new key is ready to copy.':'Shortcut access revoked.');
  }
  async function run(work:()=>Promise<void>,note?:string,close=false){
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try{await work();if(note)setMessage(note);if(close)setDialog(null);}catch(error){setError(errorText(error));}finally{setBusy(false);}
  }
  const section=(title:string,content:React.ReactNode)=><View style={{gap:10}}><Label>{title}</Label><Card style={{overflow:'hidden'}}>{content}</Card></View>;
  const choices:Record<Exclude<Dialog,null>,string>={relock:'Automatic relock',default:'Default bank',categories:'Categories',methods:'Payment methods',accounts:'Bank accounts',password:'Change password',codes:'Recovery codes',export:'Export ledger',signout:'Sign out',pin:'Change app PIN',siri:'Siri Quick Add'};
  type Row=Category|Method|Account;
  const list:Row[]=dialog==='categories'?ledger.categories:dialog==='accounts'?ledger.accounts:ledger.methods;
  const isOrderDialog=dialog==='categories'||dialog==='methods'||dialog==='accounts';
  const groups:{label:string;rows:Row[]}[]=dialog==='categories'
    ?categoryGroups.map(group=>({label:group.label,rows:ledger.categories.filter(row=>!row.archived&&row.kind===group.kind)}))
    :dialog==='accounts'?[{label:'Display order',rows:ledger.accounts.filter(row=>!row.archived)}]
    :[{label:'Display order',rows:ledger.methods.filter(row=>!row.archived)}];
  const newCreditCard=dialog==='methods'&&!item&&type==='card'&&!isDebitCardName(name);
  const native=Platform.OS!=='web';
  const closeDialog=()=>{if(!busy)open(null);};
  function move(row:Row,neighbor:Row|undefined,direction:-1|1){
    if(!neighbor)return;
    void run(async()=>{
      try{
        await session.client.call('preferences/order','POST',{list:dialog,kind:'kind' in row?row.kind:undefined,id:row.id,neighborId:neighbor.id,direction});
      }catch(error){
        if(error instanceof ApiError&&error.status===409)await session.reload();
        throw error;
      }
      await session.reload();
    });
  }
  function preferenceRow(row:Row,previous?:Row,next?:Row){
    const typeLabel=!('kind' in row)?(row.suffix?`Bank account ••${row.suffix}`:'Bank account')
      :row.kind==='debit'?'Spending':row.kind==='credit'?'Income':isDebitCardName(row.name)?'Debit card'
      :row.kind==='card'?('card' in row&&row.card?'Credit card · limit set':'Credit card'):row.kind==='bank'?'Bank':'Cash';
    return <View key={row.id} style={[s.between,{gap:4,paddingVertical:6,borderBottomWidth:1,borderBottomColor:depth(c).card.border}]}>
      <View style={{flex:1,gap:3}}><T size={13} weight="bold">{row.name}</T><T size={11} tone="muted">{typeLabel}{row.archived?' · Archived':''}</T></View>
      {!row.archived&&<>
        <IconButton icon={ArrowUp} label={'Move '+row.name+' up'} onPress={()=>move(row,previous,-1)} disabled={busy||!previous} quiet/>
        <IconButton icon={ArrowDown} label={'Move '+row.name+' down'} onPress={()=>move(row,next,1)} disabled={busy||!next} quiet/>
      </>}
      {'kind' in row&&<Button kind="ghost" disabled={busy} onPress={()=>{setItem(row);setName(row.name);setType(row.kind);}}>Edit</Button>}
    </View>;
  }
  const dialogContent=<>
      {dialog==='relock'&&<View style={s.wrap}>{relockTimes.map(time=><Chip key={time.value} label={time.label} selected={session.settings.relock===time.value} onPress={()=>void run(()=>session.updateSettings({relock:time.value}),undefined,true)}/>)}</View>}
      {dialog==='default'&&<View style={s.wrap}>{active.length?active.map(account=><Chip key={account.id} label={account.name} selected={selected?.id===account.id}
        onPress={()=>void run(async()=>{await session.client.call('preferences/default','POST',{id:account.id});await session.reload();},undefined,true)}/>):<T tone="muted">Add an active bank account first.</T>}</View>}
      {isOrderDialog&&<>
        {error&&<Notice>{error}</Notice>}
        <T size={12} tone="muted">Use the arrows to change the display order.</T>
        {groups.map(group=><View key={group.label} style={{gap:4}}>
          <Label>{group.label}</Label>
          {group.rows.map((row,index)=>preferenceRow(row,group.rows[index-1],group.rows[index+1]))}
        </View>)}
        {list.some(row=>row.archived)&&<View style={{gap:4}}>
          <Label>Archived</Label>{list.filter(row=>row.archived).map(row=>preferenceRow(row))}
        </View>}
        {dialog==='accounts'&&<T size={12} tone="muted">Add, rename or archive banks from the Accounts tab.</T>}
        {dialog!=='accounts'&&<>
        <Label>{item?'Edit item':dialog==='methods'?'Add payment method':'Add item'}</Label>
        {!item&&<View style={s.wrap}>{(dialog==='categories'?[['debit','Spending'],['credit','Income']]:[['bank','Bank / debit card'],['card','Credit card'],['cash','Cash']]).map(([key,label])=><Chip key={key} label={label} selected={type===key} onPress={()=>setType(key)}/>)}</View>}
        <Field label={newCreditCard?'Card name':'Name'} value={name} onChange={setName} maxLength={36} placeholder={dialog==='categories'?'e.g. Education':newCreditCard?'e.g. SBI Cashback':'e.g. Debit card'}/>
        {newCreditCard&&<Card style={{padding:12,gap:10,borderColor:c.accent+'55'}}>
          <T size={13} weight="bold">Credit card details</T>
          <Field label="Total limit (₹)" value={cardLimit} onChange={setCardLimit} placeholder="e.g. 150000"/>
          <Field label="Amount already used (₹, optional)" value={cardUsed} onChange={setCardUsed} placeholder="0"/>
          <Field label="Billing day (optional)" value={cardBilling} onChange={setCardBilling} numeric maxLength={2} placeholder="e.g. 18"/>
          <T size={11} tone="muted">Purchases and repayments you log on this card update the amount used automatically.</T>
        </Card>}
        <View style={s.wrap}><Button icon={Plus} kind="primary" disabled={busy||!name.trim()||(newCreditCard&&!cardLimit.trim())} onPress={()=>void run(async()=>{
          let card:{limit:number;consumed:number;billingDay:number|null}|undefined;
          if(newCreditCard){
            const limit=parsePaise(cardLimit.trim()), consumed=cardUsed.trim()?parsePaise(cardUsed.trim()):0, day=cardBilling.trim();
            if(!limit||consumed===null||(day&&!/^(?:0?[1-9]|[12][0-9]|3[01])$/.test(day)))throw new Error('Enter a positive limit, a valid amount used and an optional billing day from 1 to 31.');
            card={limit,consumed,billingDay:day?Number(day):null};
          }
          await session.client.call('preferences/'+dialog,'POST',{id:item?.id,name,kind:type,archived:item?.archived,card});
          await session.reload();setName('');setItem(null);setCardLimit('');setCardUsed('');setCardBilling('');
        },newCreditCard?'Credit card added.':'Saved.')}>{item?'Save changes':newCreditCard?'Add credit card':'Add item'}</Button>
          {item&&<Button disabled={busy} kind="ghost" onPress={()=>void run(async()=>{await session.client.call('preferences/'+dialog,'POST',{id:item.id,name:item.name,archived:!item.archived});await session.reload();setItem(null);setName('');},'Saved.')}>{item.archived?'Restore':'Archive'}</Button>}
          {item&&<Button onPress={()=>{setItem(null);setName('');setType(dialog==='methods'?'bank':'debit');}}>Cancel edit</Button>}
        </View>
        </>}
      </>}
      {(dialog==='password'||dialog==='codes')&&!codes.length&&<>
        <Field label="Current password" value={current} onChange={setCurrent} maxLength={128} secret/>
        {dialog==='password'&&<Field label="New password" value={password} onChange={setPassword} maxLength={128} secret placeholder="At least 12 characters"/>}
        {dialog==='codes'&&<T tone="muted" size={13}>Generating a new set replaces any previous recovery codes. Save each code in a secure place.</T>}
        <Button disabled={busy||!current||(dialog==='password'&&password.length<12)} kind="primary" onPress={()=>void run(async()=>{
          const result=await session.client.call<{codes?:string[]}>('auth/'+dialog,'POST',{current,password});
          setCurrent('');setPassword('');if(result.codes)setCodes(result.codes);
        },dialog==='password'?'Password updated. Other sessions were signed out.':undefined)}>{dialog==='password'?'Update password':'Generate recovery codes'}</Button>
      </>}
      {!!codes.length&&<><T size={13} tone="muted">Save these codes now. Each can reset your password once.</T><Well style={{padding:15,gap:8}}>
        {codes.map(code=><T key={code} weight="mono">{code}</T>)}</Well><Button onPress={()=>open(null)}>Done</Button></>}
      {dialog==='siri'&&<>
        <T size={13} tone="muted">Apple Shortcuts can log expenses, income, transfers, refunds and card repayments. For bank entries, use the account name or a unique abbreviation. Keep your key private.</T>
        <T size={13} tone="muted">For plain-text Shortcuts, use the /v1/siri/expense-text URL and send the expense text as the File request body.</T>
        {shortcutEnabled===null?<Button disabled={busy} onPress={()=>void siriSettings()}>{busy?'Checking access…':'Check access'}</Button>:shortcutKey?<>
          <T size={13}>Paste this key after Bearer in the Shortcut’s Authorization header. You can copy it while this screen is open.</T>
          <Text selectable style={{color:c.text,fontFamily:'monospace',fontSize:13}}>{shortcutKey}</Text>
          <Button onPress={()=>void run(async()=>navigator.clipboard.writeText(shortcutKey),'Shortcut key copied.')}>Copy key</Button>
        </>:<>
          {shortcutEnabled&&<T size={13} tone="muted">Creating a replacement key revokes the previous one.</T>}
          <Field label="Current password" value={current} onChange={setCurrent} maxLength={128} secret/>
          <View style={s.wrap}>
            <Button kind="primary" disabled={busy||!current} onPress={()=>setSiriAccess(true)}>{shortcutEnabled?'Replace key':'Create Shortcut key'}</Button>
            {shortcutEnabled&&<Button kind="danger" disabled={busy||!current} onPress={()=>setSiriAccess(false)}>Revoke key</Button>}
          </View>
        </>}
      </>}
      {dialog==='export'&&<>
        <T size={13} tone="muted">Leave both dates empty to export all transactions. CSV includes transaction notes.</T>
        <View style={s.wrap}><DateField label="From date" optional value={dates.start} onChange={start=>setDates({...dates,start})}/><DateField label="Through date" optional value={dates.end} onChange={end=>setDates({...dates,end})}/></View>
        <Button kind="primary" icon={Download} disabled={busy} onPress={()=>void run(async()=>{
          if((dates.start&&!validDate(dates.start))||(dates.end&&!validDate(dates.end))||(dates.start&&dates.end&&dates.start>dates.end)||dates.end>today())throw new Error('Choose a valid date range.');
          await onExport(dates);
        },undefined,true)}>Export CSV</Button>
      </>}
      {dialog==='signout'&&<><T tone="muted">End this Ledgerbook session?</T><View style={s.wrap}>
        <Button kind="danger" disabled={busy} onPress={()=>void run(session.signOut)}>{busy?'Signing out…':'Sign out'}</Button><Button onPress={()=>open(null)}>Cancel</Button>
      </View></>}
      {dialog==='pin'&&<PinPad key={step} label={step==='verify'?'Current PIN':step==='new'?'New PIN':'Confirm PIN'} detail="Enter four digits." submit={async value=>{
        if(step==='verify'){if(await session.verifyPin(value))setStep('new');}
        else if(step==='new'){setFirstPin(value);setStep('confirm');}
        else {if(firstPin!==value){setStep('new');throw new Error('The PINs did not match.');}await session.savePin(value);open(null);setMessage('PIN changed.');}
      }}/>}
      {!isOrderDialog&&error&&<Notice>{error}</Notice>}
      {message&&<T tone="teal" size={13}>{message}</T>}
  </>;
  /** Lets Jateen pick a photo, crops it square, shrinks it and keeps it in the app's own folder on this phone. */
  async function choosePhoto(){
    const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:1});
    if(result.canceled||!result.assets[0])return;
    if(!FileSystem.documentDirectory)throw new Error('Saving a photo is unavailable on this device.');
    const context=ImageManipulator.manipulate(result.assets[0].uri);
    context.resize({width:320,height:320});
    const image=await (await context.renderAsync()).saveAsync({format:SaveFormat.JPEG,compress:.8});
    const target=`${FileSystem.documentDirectory}profile-photo-${Date.now()}.jpg`;
    await FileSystem.copyAsync({from:image.uri,to:target});
    const previous=session.settings.photo;
    await session.updateSettings({photo:target});
    if(previous)await FileSystem.deleteAsync(previous,{idempotent:true}).catch(()=>{});
  }
  async function removePhoto(){
    const previous=session.settings.photo;
    await session.updateSettings({photo:undefined});
    if(previous)await FileSystem.deleteAsync(previous,{idempotent:true}).catch(()=>{});
  }
  return <View style={{gap:17}}>
    {!dialog&&error&&<Notice>{error}</Notice>}
    {!dialog&&message&&<T tone="teal" size={13}>{message}</T>}
    {native&&section('Profile',<>
      <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" disabled={busy} onPress={()=>void run(choosePhoto,'Profile photo updated.')}
        style={({pressed})=>[s.between,{paddingHorizontal:16,paddingVertical:12,minHeight:72,backgroundColor:pressed?c.raised+'99':'transparent',borderBottomWidth:session.settings.photo?1:0,borderBottomColor:depth(c).card.border}]}>
        <View style={[s.row,{gap:12,flex:1}]}>
          <Avatar size={48}/>
          <View style={{flex:1,gap:3}}><T weight="medium" size={14}>Profile photo</T><T size={12} tone="muted">Choose a photo from your library · kept on this iPhone</T></View>
        </View>
        <Well small style={{width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center'}}><ChevronRight size={15} color={c.muted}/></Well>
      </Pressable>
      {!!session.settings.photo&&<Setting title="Remove photo" detail="Go back to the default picture" disabled={busy} onPress={()=>void run(removePhoto,'Profile photo removed.')}/>}
    </>)}
    {section('Appearance',<View style={{padding:10,flexDirection:'row'}}>
      <Segments items={[{key:'dark',label:'Dark'},{key:'light',label:'Light'},{key:'system',label:'System'}]} value={session.settings.theme}
        onChange={theme=>void run(()=>session.updateSettings({theme}))}/>
    </View>)}
    {section('Security',<>
      <Setting title="Change 4-digit PIN" detail={native?'Local verifier with retry delay':'Available in the installed app'} disabled={!native} onPress={()=>open('pin')}/>
      <Setting title={`${biometryName} unlock`} detail={faceIdRequiresNativeBuild?'Requires an installed Ledgerbook build':bio?'Unlock using device biometrics':'Unavailable on this device'} toggle={session.settings.biometry} disabled={!bio||busy}
        onPress={()=>void run(async()=>{if(session.settings.biometry)await session.updateSettings({biometry:false});else await session.enrollBiometric();})}/>
      <Setting title="Relock timing" detail={native?relockTimes.find(x=>x.value===session.settings.relock)?.label??'Immediately':'Available in the installed app'} disabled={!native} onPress={()=>open('relock')}/>
      {native&&<Setting title="Lock now" detail="Return to the unlock screen" onPress={session.lock}/>}
      <Setting title="Change password" detail="Update your Ledgerbook account password" disabled={session.isDemo} onPress={()=>open('password')}/>
      <Setting title="Recovery codes" detail="Generate one-time codes for password recovery" disabled={session.isDemo} onPress={()=>open('codes')}/>
      {!native&&!session.isDemo&&<Setting title="Siri Quick Add" detail="Manage access for the Log an Expense shortcut" onPress={()=>void siriSettings()}/>}
    </>)}
    {section('Privacy',<>
      <Setting title="Hide bank balances" detail="Open Accounts with bank balances hidden" toggle={session.settings.mask} disabled={busy} onPress={()=>void run(()=>session.updateSettings({mask:!session.settings.mask}))}/>
      <Setting title="App switcher privacy" detail={native?'Cover ledger details when the app backgrounds':'Available in the installed app'} toggle={session.settings.privacy} disabled={!native||busy} onPress={()=>void run(()=>session.updateSettings({privacy:!session.settings.privacy}))}/>
    </>)}
    {section('Sounds',<>
      <Setting title="Sounds" detail="A short sound when you log, edit, delete or share. Follows your iPhone’s silent switch." toggle={session.settings.sounds!==false} disabled={busy}
        onPress={()=>void run(async()=>{const next=session.settings.sounds===false;await session.updateSettings({sounds:next});if(next)playSound('done');})}/>
    </>)}
    {section('Preferences',<>
      <Setting title="Default bank" detail={selected?.name??'Choose a bank for Quick Entry'} onPress={()=>open('default')}/>
      <Setting title="Bank accounts" detail="Arrange the order of your banks" onPress={()=>open('accounts')}/>
      <Setting title="Payment methods & cards" detail="Add credit cards, manage methods and their order" onPress={()=>open('methods')}/>
      <Setting title="Categories" detail="Manage spending and income categories and their order" onPress={()=>open('categories')}/>
    </>)}
    {section('Data & backup',<>
      <Setting title="Export CSV" detail="Download transactions for a selected date range" onPress={()=>open('export')}/>
      <Setting title="Sign out" detail="End your session on this device" onPress={()=>open('signout')}/>
    </>)}
    {isOrderDialog?<FullScreen onClose={closeDialog} avoidKeyboard={Platform.OS!=='web'} header={
      <View style={s.row}><IconButton icon={ArrowLeft} label="Back to Settings" onPress={closeDialog} quiet/>
        <T size={24} weight="display">{choices[dialog]}</T></View>
    }>{dialogContent}</FullScreen>:dialog&&<Sheet title={choices[dialog]} onClose={closeDialog}>{dialogContent}</Sheet>}
  </View>;
}
