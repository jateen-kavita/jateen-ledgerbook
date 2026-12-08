import React,{useEffect,useState} from 'react';
import {Platform,Pressable,Switch,View} from 'react-native';
import {ChevronRight,Database,Download,Eye,Fingerprint,KeyRound,Landmark,LockKeyhole,LogOut,Monitor,Palette,Plus,ScanFace,ShieldCheck,Tags,WalletCards} from 'lucide-react-native';
import {today,validDate,type Category,type Filters,type Ledger,type Method} from '../shared/ledger';
import {PinPad} from './Auth';
import {errorText} from './client';
import {biometricAvailable,type LedgerSession} from './session';
import {Button,Card,Chip,DateField,Field,Label,Notice,Sheet,T,s,useTheme} from './ui';

type Dialog='theme'|'relock'|'default'|'categories'|'methods'|'password'|'codes'|'export'|'signout'|'pin'|null;
const relockTimes=[{value:0,label:'Immediately'},{value:30,label:'After 30 seconds'},{value:60,label:'After 1 minute'},{value:300,label:'After 5 minutes'},{value:-1,label:'Manual only'}];
function Setting({title,detail,icon:Icon,onPress,toggle,disabled=false}:{title:string;detail:string;icon:typeof Plus;onPress:()=>void;toggle?:boolean;disabled?:boolean}){
  const c=useTheme();
  return <Pressable accessibilityRole={toggle===undefined?'button':'switch'} accessibilityState={{disabled,...(toggle===undefined?{}:{checked:toggle})}} accessibilityLabel={title}
    onPress={onPress} disabled={disabled} style={({pressed})=>[s.between,{paddingHorizontal:15,paddingVertical:11,minHeight:64,backgroundColor:pressed?c.raised:'transparent',opacity:disabled?.65:1,borderBottomWidth:1,borderBottomColor:c.border}]}>
    <View style={[s.row,{flex:1}]}><View style={[s.iconBox,{width:35,height:35,backgroundColor:c.raised}]}><Icon size={16} color={c.accent}/></View>
      <View style={{flex:1,gap:4}}><T weight="bold" size={13}>{title}</T><T size={11} tone="muted">{detail}</T></View></View>
    {toggle===undefined?<ChevronRight size={16} color={c.dim}/>:<View pointerEvents="none"><Switch accessible={false} value={toggle} trackColor={{true:c.copper,false:c.edge}}/></View>}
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
  const [dates,setDates]=useState({start:'',end:''});
  const [step,setStep]=useState<'verify'|'new'|'confirm'>('verify');
  const [firstPin,setFirstPin]=useState('');
  const [item,setItem]=useState<Category|Method|null>(null);
  const [name,setName]=useState('');
  const [type,setType]=useState('debit');
  useEffect(()=>{void biometricAvailable().then(setBio);},[]);
  const active=ledger.accounts.filter(a=>!a.archived);
  const selected=active.find(a=>a.id===ledger.defaultId);
  const biometryName=Platform.OS==='ios'?'Face ID':'Biometrics';
  function open(next:Dialog){
    setError('');setMessage('');setCurrent('');setPassword('');setCodes([]);setStep('verify');setFirstPin('');
    setDates({start:'',end:''});setItem(null);setName('');setType(next==='methods'?'bank':'debit');setDialog(next);
  }
  async function run(work:()=>Promise<void>,note?:string,close=false){
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try{await work();if(note)setMessage(note);if(close)setDialog(null);}catch(error){setError(errorText(error));}finally{setBusy(false);}
  }
  const section=(title:string,content:React.ReactNode)=><View style={{gap:8}}><Label>{title}</Label><Card style={{overflow:'hidden'}}>{content}</Card></View>;
  const choices:Record<Exclude<Dialog,null>,string>={theme:'Theme',relock:'Automatic relock',default:'Default bank',categories:'Categories',methods:'Payment methods',password:'Change password',codes:'Recovery codes',export:'Export ledger',signout:'Sign out',pin:'Change app PIN'};
  const list=dialog==='categories'?ledger.categories:ledger.methods;
  const native=Platform.OS!=='web';
  return <View style={{gap:17}}>
    {!dialog&&error&&<Notice>{error}</Notice>}
    {!dialog&&message&&<T tone="teal" size={13}>{message}</T>}
    {section('Appearance',<Setting title="Theme" detail={session.settings.theme==='system'?'Follow system':session.settings.theme==='dark'?'Dark':'Light'} icon={Palette} onPress={()=>open('theme')}/>)}
    {section('Security',<>
      <Setting title="Change app PIN" detail={native?'Change the four-digit PIN on this device':'Available in the installed app'} disabled={!native} icon={LockKeyhole} onPress={()=>open('pin')}/>
      <Setting title={biometryName} detail={bio?'Unlock using device biometrics':'Unavailable on this device'} toggle={session.settings.biometry} disabled={!bio||busy} icon={Platform.OS==='ios'?ScanFace:Fingerprint}
        onPress={()=>void run(async()=>{if(session.settings.biometry)await session.updateSettings({biometry:false});else await session.enrollBiometric();})}/>
      <Setting title="Automatic relock" detail={native?relockTimes.find(x=>x.value===session.settings.relock)?.label??'Immediately':'Available in the installed app'} icon={ShieldCheck} disabled={!native} onPress={()=>open('relock')}/>
      {native&&<Setting title="Lock now" detail="Return to the unlock screen" icon={LockKeyhole} onPress={session.lock}/>}
      <Setting title="Change password" detail="Update your Ledgerbook account password" icon={KeyRound} disabled={session.isDemo} onPress={()=>open('password')}/>
      <Setting title="Recovery codes" detail="Generate one-time codes for password recovery" icon={KeyRound} disabled={session.isDemo} onPress={()=>open('codes')}/>
    </>)}
    {section('Privacy',<>
      <Setting title="Hide bank balances" detail="Mask balance amounts on Home and Accounts" toggle={session.settings.mask} icon={Eye} disabled={busy} onPress={()=>void run(()=>session.updateSettings({mask:!session.settings.mask}))}/>
      <Setting title="App switcher privacy" detail={native?'Cover ledger details when the app backgrounds':'Available in the installed app'} toggle={session.settings.privacy} disabled={!native||busy} icon={Monitor} onPress={()=>void run(()=>session.updateSettings({privacy:!session.settings.privacy}))}/>
    </>)}
    {section('Preferences',<>
      <Setting title="Default bank" detail={selected?.name??'Choose a bank for Quick Entry'} icon={Landmark} onPress={()=>open('default')}/>
      <Setting title="Categories" detail="Manage spending and income categories" icon={Tags} onPress={()=>open('categories')}/>
      <Setting title="Payment methods" detail="Manage bank, card, and cash methods" icon={WalletCards} onPress={()=>open('methods')}/>
    </>)}
    {section('Data and account',<>
      <Setting title="Export CSV" detail="Download transactions for a selected date range" icon={Download} onPress={()=>open('export')}/>
      <Setting title="Sign out" detail="End your session on this device" icon={LogOut} onPress={()=>open('signout')}/>
    </>)}
    {dialog&&<Sheet title={choices[dialog]} onClose={()=>{if(!busy)open(null);}}>
      {dialog==='theme'&&<View style={s.wrap}>{(['dark','light','system'] as const).map(theme=><Chip key={theme} label={theme[0].toUpperCase()+theme.slice(1)} selected={session.settings.theme===theme} onPress={()=>void run(()=>session.updateSettings({theme}),undefined,true)}/>)}</View>}
      {dialog==='relock'&&<View style={s.wrap}>{relockTimes.map(time=><Chip key={time.value} label={time.label} selected={session.settings.relock===time.value} onPress={()=>void run(()=>session.updateSettings({relock:time.value}),undefined,true)}/>)}</View>}
      {dialog==='default'&&<View style={s.wrap}>{active.length?active.map(account=><Chip key={account.id} label={account.name} selected={selected?.id===account.id}
        onPress={()=>void run(async()=>{await session.client.call('preferences/default','POST',{id:account.id});await session.reload();},undefined,true)}/>):<T tone="muted">Add an active bank account first.</T>}</View>}
      {(dialog==='categories'||dialog==='methods')&&<>
        <View style={{gap:7}}>
          {list.map(row=><View key={row.id} style={[s.between,{paddingVertical:5,borderBottomWidth:1,borderBottomColor:c.border}]}>
            <View style={{flex:1,gap:4}}><T size={13} weight="bold">{row.name}</T><T size={11} tone="muted">{row.kind}{row.archived?' · Archived':''}</T></View>
            <Button kind="ghost" onPress={()=>{setItem(row);setName(row.name);setType(row.kind);}}>Edit</Button>
          </View>)}
        </View>
        <Label>{item?'Edit item':'Add item'}</Label>
        <Field label="Name" value={name} onChange={setName} maxLength={36} placeholder={dialog==='categories'?'e.g. Education':'e.g. Debit card'}/>
        {!item&&<View style={s.wrap}>{(dialog==='categories'?[['debit','Spending'],['credit','Income']]:[['bank','Bank'],['card','Card'],['cash','Cash']]).map(([key,label])=><Chip key={key} label={label} selected={type===key} onPress={()=>setType(key)}/>)}</View>}
        <View style={s.wrap}><Button icon={Plus} kind="primary" disabled={busy||!name.trim()} onPress={()=>void run(async()=>{
          await session.client.call('preferences/'+dialog,'POST',{id:item?.id,name,kind:type,archived:item?.archived});
          await session.reload();setName('');setItem(null);
        },'Saved.')}>{item?'Save changes':'Add item'}</Button>
          {item&&<Button disabled={busy} kind="ghost" onPress={()=>void run(async()=>{await session.client.call('preferences/'+dialog,'POST',{id:item.id,name:item.name,archived:!item.archived});await session.reload();setItem(null);setName('');},'Saved.')}>{item.archived?'Restore':'Archive'}</Button>}
          {item&&<Button onPress={()=>{setItem(null);setName('');setType(dialog==='methods'?'bank':'debit');}}>Cancel edit</Button>}
        </View>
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
      {!!codes.length&&<><T size={13} tone="muted">Save these codes now. Each can reset your password once.</T><Card style={{padding:15,gap:8}}>
        {codes.map(code=><T key={code} weight="mono">{code}</T>)}</Card><Button onPress={()=>open(null)}>Done</Button></>}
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
      {error&&<Notice>{error}</Notice>}
      {message&&<T tone="teal" size={13}>{message}</T>}
    </Sheet>}
  </View>;
}
