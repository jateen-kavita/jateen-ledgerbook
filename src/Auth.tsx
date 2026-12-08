import React,{useEffect,useRef,useState} from 'react';
import {Image,Platform,Pressable,ScrollView,View} from 'react-native';
import {Delete,Fingerprint,LockKeyhole,ScanFace,ShieldCheck} from 'lucide-react-native';
import {errorText} from './client';
import {keypadFeedback} from './EntryEditor';
import {biometricAvailable,type LedgerSession} from './session';
import {Busy,Button,Card,Field,Notice,T,s,useTheme} from './ui';

export function PinPad({label,detail,submit,extra}:{label:string;detail:string;submit:(pin:string)=>Promise<void>;extra?:React.ReactNode}) {
  const c=useTheme();
  const [digits,setDigits]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const enabled=useRef(true);
  async function append(digit:string) {
    if(!enabled.current)return;
    keypadFeedback();
    const next=digit==='⌫'?digits.slice(0,-1):digits+digit;
    setDigits(next);setError('');
    if(next.length!==4)return;
    enabled.current=false;setBusy(true);
    try{await submit(next);}catch(error){setError(errorText(error));}
    finally {setDigits('');setBusy(false);enabled.current=true;}
  }
  return <View style={{alignItems:'center',gap:18}}>
    <View style={{gap:6,alignItems:'center'}}><T size={25} weight="display" style={{textAlign:'center'}}>{label}</T><T size={13} tone="muted" style={{textAlign:'center'}}>{detail}</T></View>
    <View accessibilityLabel={`${digits.length} of four digits entered`} style={{flexDirection:'row',gap:13,paddingVertical:5}}>{[0,1,2,3].map(i=><View key={i} style={{width:13,height:13,borderRadius:7,borderWidth:1,borderColor:c.copper,backgroundColor:i<digits.length?c.copper:'transparent'}}/>)}</View>
    {!!error&&<Notice>{error}</Notice>}
    <View style={{width:'100%',maxWidth:252,flexDirection:'row',flexWrap:'wrap',justifyContent:'center',gap:9}}>
      {['1','2','3','4','5','6','7','8','9','','0','⌫'].map((k,i)=>k?<Pressable key={k} accessibilityRole="button" accessibilityLabel={k==='⌫'?'Backspace':k} disabled={busy} onPress={()=>void append(k)}
        style={({pressed})=>({width:67,height:67,borderRadius:35,alignItems:'center',justifyContent:'center',backgroundColor:pressed?c.copper+'35':c.raised,borderWidth:1,borderColor:c.border})}>
        {k==='⌫'?<Delete size={21} color={c.muted}/>:<T size={24} weight="display">{k}</T>}
      </Pressable>:<View key={i} style={{width:67}}/>)}
    </View>
    {extra}
  </View>;
}
export function Auth({session,reset,setReset}:{session:LedgerSession;reset:boolean;setReset:(value:boolean)=>void}) {
  const c=useTheme();
  const [username,setUsername]=useState('');
  const [password,setPassword]=useState('');
  const [code,setCode]=useState('');
  const [recover,setRecover]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [working,setWorking]=useState(false);
  const [first,setFirst]=useState('');
  const [offer,setOffer]=useState(false);
  const [bio,setBio]=useState(false);
  useEffect(()=>{if(session.stage==='setup'||session.stage==='lock')void biometricAvailable().then(setBio);},[session.stage]);
  async function submit(){
    if(!username.trim()||!password){setError('Enter your username and password.');return;}
    setError('');setMessage('');
    if(!recover){await session.signIn(username,password,reset);setPassword('');return;}
    if(!code.trim()){setError('Enter a recovery code.');return;}
    setWorking(true);
    try{
      await session.client.call('auth/recover','POST',{username,password,code},false);
      setRecover(false);setPassword('');setCode('');setMessage('Password reset. Sign in with the new password.');
    }catch(error){setError(errorText(error));}finally{setWorking(false);}
  }
  async function create(value:string) {
    if(!first){setFirst(value);return;}
    if(first!==value){setFirst('');throw new Error('The PINs did not match. Choose your PIN again.');}
    await session.savePin(value);
    if(bio)setOffer(true);
    else await session.finishSetup();
  }
  const icon=Platform.OS==='ios'?ScanFace:Fingerprint;
  return <ScrollView keyboardShouldPersistTaps="handled" style={{flex:1,backgroundColor:c.bg}} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'center',padding:22}}>
    <Card style={{width:'100%',maxWidth:440,padding:Platform.OS==='web'?28:20,gap:17}}>
      <View style={{alignItems:'center',gap:9}}>
        <Image source={require('../assets/rupee.png')} accessible={false} style={{width:58,height:58,borderRadius:17}}/>
        <T size={24} weight="display" style={{textAlign:'center'}}>Jateen’s Ledgerbook</T>
      </View>
      {session.stage==='initial'&&(session.bootError?<Notice onRetry={()=>void session.boot()}>{session.bootError}</Notice>:<Busy/>)}
      {session.stage==='sign-in'&&<>
        <View style={{gap:5}}><T size={22} weight="display">{recover?'Reset password':reset?'Sign in to reset your PIN':'Sign in'}</T><T size={13} tone="muted">{recover?'Use one of your saved recovery codes.':'Use your private Ledgerbook account.'}</T></View>
        <Field label="Username" value={username} onChange={setUsername} maxLength={40}/>
        {recover&&<Field label="Recovery code" value={code} onChange={setCode} maxLength={80}/>}
        <Field label={recover?'New password':'Password'} value={password} onChange={setPassword} secret maxLength={128}/>
        {!!(error||session.authError)&&<Notice>{error||session.authError}</Notice>}
        {!!message&&<T tone="teal">{message}</T>}
        <Button kind="primary" icon={LockKeyhole} disabled={session.busy||working} onPress={()=>void submit()}>{session.busy||working?'Please wait…':recover?'Reset password':'Sign in'}</Button>
        <Button kind="ghost" onPress={()=>{setRecover(!recover);setError('');setPassword('');}}>{recover?'Back to sign in':'Use a recovery code'}</Button>
        {session.previewAvailable&&<Button disabled={session.busy} onPress={()=>void session.loadDemo()}>Open sample ledger</Button>}
      </>}
      {session.stage==='setup'&&!offer&&<PinPad label={first?'Confirm your PIN':'Create an app PIN'} detail={first?'Enter the same four digits again.':'Choose four digits to unlock this phone.'} submit={create}/>}
      {session.stage==='setup'&&offer&&<>
        <T size={20} weight="display">Unlock with {Platform.OS==='ios'?'Face ID':'biometrics'}</T>
        <T tone="muted">You can always use your PIN.</T>
        {error&&<Notice>{error}</Notice>}
        <Button kind="primary" icon={icon} onPress={()=>{void session.enrollBiometric().then(enabled=>{if(enabled)return session.finishSetup();}).catch(e=>setError(errorText(e)));}}>Enable {Platform.OS==='ios'?'Face ID':'biometrics'}</Button>
        <Button onPress={()=>void session.finishSetup()}>Use PIN only</Button>
      </>}
      {session.stage==='lock'&&<>
        <PinPad label="Unlock Ledgerbook" detail="Enter your four-digit app PIN." submit={session.unlockPin}
          extra={<View style={{gap:8,alignItems:'center'}}>
            {session.settings.biometry&&<Button icon={icon} onPress={()=>{void session.unlockBiometric().catch(error=>setError(errorText(error)));}}>Use {Platform.OS==='ios'?'Face ID':'biometrics'}</Button>}
            <Button kind="ghost" onPress={()=>{setReset(true);session.wipe();}}>Forgot PIN?</Button>
          </View>}/>
        {error&&<Notice>{error}</Notice>}
      </>}
    </Card>
  </ScrollView>;
}
