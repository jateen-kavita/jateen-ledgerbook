import {useEffect,useRef,useState} from 'react';
import {AppState,Platform} from 'react-native';
import * as Crypto from 'expo-crypto';
import Constants,{ExecutionEnvironment} from 'expo-constants';
import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';
import {browserDemo,errorText,LedgerClient,origin,setWebDemoStorage,readSecure,type Session,writeSecure} from './client';
import {clearLedgerSnapshot,readLedgerSnapshot,writeLedgerSnapshot} from './ledgerSnapshot';
import type {Ledger} from '../shared/ledger';

export type DeviceSettings={theme:'dark'|'light'|'system';mask:boolean;relock:number;biometry:boolean;privacy:boolean;aiSeen?:boolean;sounds?:boolean;photo?:string};
const defaults:DeviceSettings={theme:'dark',mask:true,relock:0,biometry:false,privacy:true};
export type DevicePin={salt:string;hash:string;tries:number;until:number};
export const faceIdRequiresNativeBuild=Platform.OS==='ios'&&Constants.executionEnvironment===ExecutionEnvironment.StoreClient;
type Stage='initial'|'sign-in'|'setup'|'lock'|'active';
const LEGACY_STORAGE='ledgerbook.session.v1';
const STORAGE='ledgerbook.session.v2.'+origin.replace(/[^A-Za-z0-9._-]/g,'_');
type StoredSession={refresh:string;userId:string;demo?:boolean};
const configKey=(id:string)=>'ledgerbook.preferences.'+id;
const pinKey=(id:string)=>'ledgerbook.pin.'+id;
const decode=<T,>(value:string|null,fallback:T):T=>{try{return value?JSON.parse(value):fallback;}catch{return fallback;}};
const salted=(salt:string,pin:string)=>Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,salt+':'+pin);
export async function biometricAvailable() {
  if(Platform.OS==='web'||faceIdRequiresNativeBuild)return false;
  try {
    if(Platform.OS==='ios'){
      const types=await LocalAuthentication.supportedAuthenticationTypesAsync();
      if(!types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION))return false;
    }
    return await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync()
      && (await LocalAuthentication.getEnrolledLevelAsync())>=LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK;
  }catch{return false;}
}
export async function authenticateBiometric() {
  if(!await biometricAvailable())throw new Error('Biometrics are unavailable. Use your PIN on this device.');
  const result=await LocalAuthentication.authenticateAsync({promptMessage:'Unlock Ledgerbook',disableDeviceFallback:true,cancelLabel:'Use PIN',fallbackLabel:'Use PIN'});
  return result.success;
}
export function useLedgerSession(){
  const [client]=useState(()=>new LedgerClient());
  const [stage,setStage]=useState<Stage>('initial');
  const identity=useRef('');
  const [pin,setPinRecord]=useState<DevicePin|null>(null);
  const pinRef=useRef<DevicePin|null>(null);
  const [settings,setSettings]=useState<DeviceSettings>(defaults);
  const [ledger,setLedger]=useState<Ledger|null>(null);
  const lastLedger=useRef<Ledger|null>(null);
  const [loadError,setLoadError]=useState('');
  const [authError,setAuthError]=useState('');
  const [bootError,setBootError]=useState('');
  const [busy,setBusy]=useState(false);
  const [covered,setCovered]=useState(false);
  const [isDemo,setIsDemo]=useState(false);
  const [previewAvailable,setPreviewAvailable]=useState(false);
  const backgroundAt=useRef<number|null>(null);
  const pinBusy=useRef(false);
  const biometricActive=useRef(false);
  const loader=useRef(0);
  const lockVersion=useRef(0);

  client.onSession=async session=>{
    await writeSecure(STORAGE,JSON.stringify({refresh:session.refresh,userId:session.userId,demo:isDemo||browserDemo&&globalThis.sessionStorage?.getItem('ledgerbook.demo')==='1'}));
  };
  client.onExpired=()=>{
    wipe();
    setAuthError('Your session expired. Sign in again.');
  };
  function wipe(){
    const userId=identity.current;
    lockVersion.current++;loader.current++;client.clear();identity.current='';lastLedger.current=null;setLedger(null);setPinRecord(null);pinRef.current=null;
    if(userId)void clearLedgerSnapshot(userId).catch(()=>{});
    setLoadError('');setStage('sign-in');setSettings(defaults);setIsDemo(false);
    if(browserDemo)globalThis.sessionStorage?.removeItem('ledgerbook.demo');
    void writeSecure(STORAGE,null).catch(()=>{});
  }
  async function reload(){
    const sequence=++loader.current;
    setLoadError('');
    try{
      const data=await client.call<Ledger>('ledger');
      if(sequence===loader.current){
        lastLedger.current=data;setLedger(data);
        if(identity.current)void writeLedgerSnapshot(identity.current,data).catch(()=>{});
      }
    } catch(error){
      if(sequence===loader.current)setLoadError(errorText(error));
    }
  }
  async function activate(session:Session,demo:boolean,reset=false){
    client.set(session);identity.current=session.userId;setIsDemo(demo);
    if(browserDemo)globalThis.sessionStorage?.setItem('ledgerbook.demo',demo?'1':'0');
    await writeSecure(STORAGE,JSON.stringify({refresh:session.refresh,userId:session.userId,demo}));
    const prefs=decode(await readSecure(configKey(session.userId)),defaults);
    setSettings(reset?{...prefs,biometry:false}:prefs);
    const savedPin=reset?null:decode<DevicePin|null>(await readSecure(pinKey(session.userId)),null);
    if(reset)await writeSecure(pinKey(session.userId),null);
    setPinRecord(savedPin);pinRef.current=savedPin;
    if(Platform.OS==='web'){
      setStage('active');await reload();
    }else setStage(savedPin?'lock':'setup');
  }
  async function demo(){
    const session=await client.call<Session>('auth/demo','POST',{},false);
    await activate(session,true);
  }
  async function boot(){
    setStage('initial');setAuthError('');setBootError('');
    try{
      if(browserDemo || process.env.EXPO_PUBLIC_SAMPLE_PREVIEW === '1'){
        const health=await client.call<{demo:boolean}>('health','GET',undefined,false);
        setPreviewAvailable(health.demo);setWebDemoStorage(health.demo);
      }
      let saved=decode<StoredSession|null>(await readSecure(STORAGE),null);
      if(!saved&&(browserDemo||process.env.EXPO_PUBLIC_SAMPLE_PREVIEW==='1')){
        const legacy=decode<StoredSession|null>(await readSecure(LEGACY_STORAGE),null);
        if(legacy?.demo){
          saved=legacy;
          await writeSecure(STORAGE,JSON.stringify(legacy));
          await writeSecure(LEGACY_STORAGE,null);
        }
      }
      if(saved?.refresh){
        client.refresh=saved.refresh;identity.current=saved.userId;setIsDemo(!!saved.demo);
        if(Platform.OS!=='web'){
          const [savedPrefs,savedPin]=await Promise.all([readSecure(configKey(saved.userId)),readSecure(pinKey(saved.userId))]);
          const verifier=decode<DevicePin|null>(savedPin,null);
          if(verifier){
            setPinRecord(verifier);pinRef.current=verifier;setSettings(decode(savedPrefs,defaults));setStage('lock');return;
          }
        }
        const session=await client.renew();
        await activate(session,!!saved.demo);
        return;
      }
      if(browserDemo && globalThis.sessionStorage?.getItem('ledgerbook.signedout')!=='1' && (await client.call<{demo:boolean}>('health','GET',undefined,false)).demo){await demo();return;}
      setStage('sign-in');
    }catch(error){
      if((error as {status?:number}).status===401){wipe();setAuthError('Your session expired. Sign in again.');}
      else {setBootError(errorText(error));}
    }
  }
  useEffect(()=>{void boot();},[]);
  useEffect(()=>{
    if(Platform.OS!=='web'||stage!=='active')return;
    let scheduled:ReturnType<typeof setTimeout>|undefined;
    const refreshOnReturn=()=>{
      clearTimeout(scheduled);
      if(document.visibilityState==='visible'){
        scheduled=setTimeout(()=>{if(document.visibilityState==='visible')void reload();},75);
      }
    };
    document.addEventListener('visibilitychange',refreshOnReturn);
    window.addEventListener('focus',refreshOnReturn);
    window.addEventListener('pageshow',refreshOnReturn);
    return ()=>{
      clearTimeout(scheduled);
      document.removeEventListener('visibilitychange',refreshOnReturn);
      window.removeEventListener('focus',refreshOnReturn);
      window.removeEventListener('pageshow',refreshOnReturn);
    };
  },[stage]);
  useEffect(()=>{
    if(Platform.OS==='web')return;
    const subscription=AppState.addEventListener('change',next=>{
      if(next!=='active'){
        if(biometricActive.current)return;
        if(backgroundAt.current===null)backgroundAt.current=Date.now();
        setCovered(settings.privacy||stage==='active'&&settings.relock===0);
      }else{
        if(backgroundAt.current!==null&&stage==='active'){
          if(pinRef.current&&settings.relock>=0&&Date.now()-backgroundAt.current>=settings.relock*1000)lock();
          else if(settings.relock!==0)void reload();
        }
        backgroundAt.current=null;setCovered(false);
      }
    });
    return ()=>subscription.remove();
  },[settings,stage]);
  useEffect(()=>{
    if(Platform.OS==='ios'){
      void (settings.privacy?ScreenCapture.enableAppSwitcherProtectionAsync(.8):ScreenCapture.disableAppSwitcherProtectionAsync()).catch(()=>{});
    } else if(Platform.OS==='android') {
      if(settings.privacy)void ScreenCapture.preventScreenCaptureAsync('ledgerbook-privacy').catch(()=>{});
      else void ScreenCapture.allowScreenCaptureAsync('ledgerbook-privacy').catch(()=>{});
    }
  },[settings.privacy]);
  async function signIn(username:string,password:string,reset=false){
    if(busy)return;
    setBusy(true);setAuthError('');
    try {
      const session=await client.call<Session>('auth/sign-in','POST',{username,password},false);
      await activate(session,false,reset);
    }catch(error){setAuthError(errorText(error));}finally{setBusy(false);}
  }
  async function loadDemo(){
    setBusy(true);setAuthError('');
    try{await demo();}catch(error){setAuthError(errorText(error));}finally{setBusy(false);}
  }
  async function signOut(){
    setBusy(true);
    try{
      if(client.refresh)await client.call('auth/sign-out','POST',{});
      if(browserDemo)globalThis.sessionStorage?.setItem('ledgerbook.signedout','1');
      wipe();
    }catch(error){throw new Error(errorText(error));}
    finally{setBusy(false);}
  }
  async function updateSettings(patch:Partial<DeviceSettings>){
    const next={...settings,...patch};
    await writeSecure(configKey(identity.current),JSON.stringify(next));setSettings(next);
  }
  async function savePin(value:string){
    if(!/^\d{4}$/.test(value))throw new Error('Enter a four-digit PIN.');
    const userId=identity.current;
    if(!userId)throw new Error('Sign in to set your PIN.');
    const salt=Crypto.randomUUID();
    const next={salt,hash:await salted(salt,value),tries:0,until:0};
    await writeSecure(pinKey(userId),JSON.stringify(next));setPinRecord(next);pinRef.current=next;
  }
  async function finishSetup(){
    setStage('active');await reload();
  }
  async function verifyPin(value:string){
    const record=pinRef.current;
    const userId=identity.current;
    if(!record||pinBusy.current)return false;
    if(record.until>Date.now())throw new Error('Too many attempts. Wait 60 seconds or sign in again to reset your PIN.');
    pinBusy.current=true;
    try {
      const matches=(await salted(record.salt,value))===record.hash;
      if(pinRef.current!==record)return false;
      if(matches&&record.tries===0&&record.until===0)return true;
      const tries=matches?0:(record.until?0:record.tries)+1;
      const next={...record,tries,until:tries>=5?Date.now()+60000:0};
      await writeSecure(pinKey(userId),JSON.stringify(next));
      if(pinRef.current!==record)return false;
      setPinRecord(next);pinRef.current=next;
      if(!matches)throw new Error(tries>=5?'Too many attempts. Try again in 60 seconds.':'Incorrect PIN. Try again.');
      return true;
    }finally{pinBusy.current=false;}
  }
  function openLedger(){
    const version=++lockVersion.current;
    setStage('active');
    void reload();
    const userId=identity.current;
    if(!lastLedger.current&&userId){
      void readLedgerSnapshot(userId).then(saved=>{
        if(saved&&version===lockVersion.current&&!lastLedger.current){
          lastLedger.current=saved;setLedger(saved);
        }
      }).catch(()=>{});
    }
  }
  async function unlockPin(value:string){
    const version=lockVersion.current;
    if(await verifyPin(value)&&version===lockVersion.current)openLedger();
  }
  async function useBiometric(){
    if(biometricActive.current)return false;
    biometricActive.current=true;
    try{return await authenticateBiometric();}finally{biometricActive.current=false;}
  }
  async function unlockBiometric(){
    const version=lockVersion.current;
    if(await useBiometric()&&version===lockVersion.current)openLedger();
  }
  async function enrollBiometric(){
    if(await useBiometric()){await updateSettings({biometry:true});return true;}
    return false;
  }
  function lock(){
    if(!pinRef.current)return;
    lockVersion.current++;loader.current++;setLoadError('');setStage('lock');
  }
  return {client,stage,settings,ledger,loadError,authError,bootError,busy,covered,isDemo,previewAvailable,pin,signIn,signOut,loadDemo,wipe,reload,boot,savePin,verifyPin,unlockPin,unlockBiometric,enrollBiometric,finishSetup,updateSettings,lock};
}
export type LedgerSession=ReturnType<typeof useLedgerSession>;
