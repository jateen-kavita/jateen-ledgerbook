import React,{useEffect,useRef,useState} from 'react';
import {Image,Platform,Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import {Delete,Fingerprint,Lock,LockKeyhole,ScanFace,ShieldCheck} from 'lucide-react-native';
import {errorText} from './client';
import {keypadFeedback} from './EntryEditor';
import {biometricAvailable,type LedgerSession} from './session';
import {Busy,Button,Card,Field,Notice,Raised,T,Well,depth,logo,s,useGreeting,useTheme} from './ui';

export function PinPad({label,detail,submit,identity=false,onBiometric}:{label:string;detail:string;submit:(pin:string)=>Promise<void>;identity?:boolean;onBiometric?:()=>void}) {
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
  const BioIcon=Platform.OS==='ios'?ScanFace:Fingerprint;
  const bioLabel=Platform.OS==='ios'?'Face ID':'Biometrics';
  const d=depth(c);
  return <View style={{width:'100%',alignItems:'center',gap:identity?30:17}}>
    <View style={{gap:9,alignItems:'center'}}>
      {identity&&<Raised kind="tactile" style={{width:84,height:84,borderRadius:22,padding:4,marginBottom:8}}>
        <Image source={logo} accessible={false} style={{width:74,height:74,borderRadius:18}}/>
      </Raised>}
      <T size={24} weight="display" style={{textAlign:'center',letterSpacing:-.4}}>{label}</T><T size={13} tone="muted" style={{textAlign:'center'}}>{detail}</T>
      <Well accessibilityLabel={`${digits.length} of four digits entered`} style={{flexDirection:'row',gap:16,paddingHorizontal:20,paddingVertical:13,borderRadius:30,marginTop:9}}>
        {[0,1,2,3].map(i=>i<digits.length?<View key={i} style={{width:14,height:14,borderRadius:7,backgroundColor:c.accent}}/>
          :<Raised key={i} kind="tactile" style={{width:14,height:14,borderRadius:7}}/>)}
      </Well>
      {!!error&&<Notice>{error}</Notice>}
    </View>
    <View style={{width:'100%',maxWidth:identity?330:290,flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:12}}>
      {['1','2','3','4','5','6','7','8','9','bio','0','⌫'].map(k=>k==='bio'&&!onBiometric?<View key={k} style={{width:'31%'}}/>:
        <Pressable key={k} accessibilityRole="button" accessibilityLabel={k==='⌫'?'Backspace':k==='bio'?bioLabel:k}
          disabled={busy} onPress={k==='bio'?onBiometric:()=>void append(k)}
          style={({pressed})=>({width:'31%',height:identity?60:54,borderRadius:18,alignItems:'center',justifyContent:'center',borderWidth:1,
            borderColor:d.tactile.border,backgroundColor:c.raised,boxShadow:pressed?d.wellSm.shadow:d.tactile.shadow,transform:[{translateY:pressed?1:0}]})}>
          {({pressed})=><>
            {!pressed&&<LinearGradient pointerEvents="none" colors={d.tactile.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:17}]}/>}
            {k==='bio'?<BioIcon size={23} color={c.accent}/>:k==='⌫'?<Delete size={21} color={c.muted}/>:<T size={identity?20:18} weight="mono">{k}</T>}
          </>}
        </Pressable>)}
    </View>
  </View>;
}
export function Auth({session,reset,setReset}:{session:LedgerSession;reset:boolean;setReset:(value:boolean)=>void}) {
  const c=useTheme();
  const inset=useSafeAreaInsets();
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
  const [biometricBusy,setBiometricBusy]=useState(false);
  const locked=session.stage==='lock';
  const unlockWithBio=locked&&bio&&session.settings.biometry;
  const automaticPrompt=useRef(false);
  const currentUnlock=useRef(session.unlockBiometric);
  useEffect(()=>{currentUnlock.current=session.unlockBiometric;},[session.unlockBiometric]);
  useEffect(()=>{
    if(session.stage!=='setup'&&session.stage!=='lock')return;
    let active=true;
    void biometricAvailable().then(supported=>{if(active)setBio(supported);});
    return ()=>{active=false;};
  },[session.stage]);
  async function unlockFace(){
    setError('');
    try{await currentUnlock.current();}catch(error){setError(errorText(error));}
  }
  useEffect(()=>{
    if(!unlockWithBio||Platform.OS!=='ios'||automaticPrompt.current)return;
    const timer=setTimeout(()=>{
      automaticPrompt.current=true;
      void unlockFace();
    },260);
    return ()=>clearTimeout(timer);
  },[unlockWithBio]);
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
  const hello=`${useGreeting()}, Jateen`;
  if(session.stage==='lock'||session.stage==='setup'&&!offer) {
    return <View style={{flex:1,backgroundColor:c.bg}}>
      <LinearGradient pointerEvents="none" colors={[c.raised,c.bg]} locations={[0,.6]} style={StyleSheet.absoluteFill}/>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'space-between',paddingTop:16,paddingHorizontal:22,paddingBottom:inset.bottom+14,gap:22}}>
        <View style={[s.between,{width:'100%',maxWidth:390}]}>
          <T size={11} tone="muted" weight="bold" style={{letterSpacing:1.2,textTransform:'uppercase'}}>Jateen’s Ledger</T>
          <Well small style={[s.row,{gap:5,paddingHorizontal:11,paddingVertical:4,borderRadius:20}]}><Lock size={12} color={c.teal}/><T size={12} weight="medium" tone="teal">Secured</T></Well>
        </View>
        <View style={{flex:1,width:'100%',maxWidth:390,justifyContent:'center',alignItems:'center',gap:18}}>
        <PinPad identity label={locked?hello:first?'Confirm your PIN':'Create an app PIN'}
          detail={locked?(unlockWithBio?`Enter your PIN or use ${Platform.OS==='ios'?'Face ID':'biometrics'}`:'Enter your four-digit PIN'):first?'Enter the same four digits again.':'Choose four digits to unlock this phone.'}
          submit={locked?session.unlockPin:create}
          onBiometric={unlockWithBio?()=>void unlockFace():undefined}/>
        {error&&<Notice>{error}</Notice>}
        </View>
        <View style={{alignItems:'center',gap:5}}>
          {unlockWithBio&&<Button kind="ghost" onPress={()=>void unlockFace()}>{`Unlock with ${Platform.OS==='ios'?'Face ID':'biometrics'}`}</Button>}
          {locked&&<Button kind="ghost" onPress={()=>{setReset(true);session.wipe();}}>Forgot PIN?</Button>}
          <View style={[s.row,{gap:6}]}><ShieldCheck size={14} color={c.teal}/><T size={11} tone="muted">PIN encrypted on this device</T></View>
        </View>
      </ScrollView>
    </View>;
  }
  return <ScrollView keyboardShouldPersistTaps="handled" style={{flex:1,backgroundColor:c.bg}} contentContainerStyle={{flexGrow:1,alignItems:'center',justifyContent:'center',padding:22}}>
    <Card raised style={{width:'100%',maxWidth:440,padding:Platform.OS==='web'?28:20,gap:17,borderRadius:24}}>
      <View style={{alignItems:'center',gap:9}}>
        <Raised kind="tactile" style={{width:72,height:72,borderRadius:20,padding:4}}><Image source={logo} accessible={false} style={{width:62,height:62,borderRadius:16}}/></Raised>
        <T size={24} weight="display" style={{textAlign:'center'}}>{hello}</T>
      </View>
      {session.stage==='initial'&&(session.bootError?<Notice onRetry={()=>void session.boot()}>{session.bootError}</Notice>:<Busy/>)}
      {session.stage==='sign-in'&&<>
        <View style={{gap:5}}><T size={22} weight="display">{recover?'Reset password':reset?'Sign in to reset your PIN':'Sign in'}</T><T size={13} tone="muted">{recover?'Use one of your saved recovery codes.':'Use your private Ledgerbook account.'}</T></View>
        <Field label="Username or email" value={username} onChange={setUsername} maxLength={254}/>
        {recover&&<Field label="Recovery code" value={code} onChange={setCode} maxLength={80}/>}
        <Field label={recover?'New password':'Password'} value={password} onChange={setPassword} secret maxLength={128}/>
        {!!(error||session.authError)&&<Notice>{error||session.authError}</Notice>}
        {!!message&&<T tone="teal">{message}</T>}
        <Button kind="primary" icon={LockKeyhole} disabled={session.busy||working} onPress={()=>void submit()}>{session.busy||working?'Please wait…':recover?'Reset password':'Sign in'}</Button>
        <Button kind="ghost" onPress={()=>{setRecover(!recover);setError('');setPassword('');}}>{recover?'Back to sign in':'Use a recovery code'}</Button>
        {session.previewAvailable&&<Button disabled={session.busy} onPress={()=>void session.loadDemo()}>Open sample ledger</Button>}
      </>}
      {session.stage==='setup'&&offer&&<>
        <T size={20} weight="display">Unlock with {Platform.OS==='ios'?'Face ID':'biometrics'}</T>
        <T tone="muted">You can always use your PIN.</T>
        {error&&<Notice>{error}</Notice>}
        <Button kind="primary" icon={icon} disabled={biometricBusy} onPress={()=>{
          setBiometricBusy(true);setError('');
          void session.enrollBiometric().then(enabled=>{if(enabled)return session.finishSetup();})
            .catch(e=>setError(errorText(e))).finally(()=>setBiometricBusy(false));
        }}>Enable {Platform.OS==='ios'?'Face ID':'biometrics'}</Button>
        <Button disabled={biometricBusy} onPress={()=>void session.finishSetup()}>Use PIN only</Button>
      </>}
    </Card>
  </ScrollView>;
}
