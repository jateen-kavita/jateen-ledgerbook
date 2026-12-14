import {Platform} from 'react-native';
import * as SecureStore from 'expo-secure-store';

export const origin=(process.env.EXPO_PUBLIC_API_URL??'').replace(/\/$/,'');
export const browserDemo=Platform.OS==='web' && !origin;
let storedWebDemo=false;
export function setWebDemoStorage(enabled:boolean){storedWebDemo=enabled;}
const secureOptions={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
export async function readSecure(key:string) {
  if(Platform.OS==='web') return storedWebDemo?globalThis.sessionStorage?.getItem(key)??null:null;
  return SecureStore.getItemAsync(key,secureOptions);
}
export async function writeSecure(key:string,value:string|null) {
  if(Platform.OS==='web') {
    if(!storedWebDemo)return;
    if(value===null)globalThis.sessionStorage?.removeItem(key);
    else globalThis.sessionStorage?.setItem(key,value);
    return;
  }
  if(value===null)await SecureStore.deleteItemAsync(key,secureOptions);
  else await SecureStore.setItemAsync(key,value,secureOptions);
}
export class ApiError extends Error {constructor(message:string,public status=0){super(message);}}
export type Session={access:string;refresh:string;userId:string};
export class LedgerClient {
  access='';
  refresh='';
  refreshInFlight:Promise<Session>|null=null;
  onSession:(session:Session)=>Promise<void>=async()=>{};
  onExpired:()=>void=()=>{};
  generation=0;
  set(session:Session) {this.access=session.access;this.refresh=session.refresh;}
  clear(){this.generation++;this.access='';this.refresh='';this.refreshInFlight=null;}
  async request(path:string,method='GET',body?:object,authorized=true):Promise<Response> {
    if(!origin&&Platform.OS!=='web')throw new ApiError('Set EXPO_PUBLIC_API_URL to your HTTPS Ledgerbook API.');
    const generation=this.generation;
    const send=async()=>{
      try {
        return await fetch(origin+'/v1/'+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(authorized&&this.access?{Authorization:'Bearer '+this.access}:{})},
          // AI requests wait longer: Gemini can take a while, especially for photos and voice notes.
          body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(path.startsWith('ai/')?45000:12000)});
      } catch {throw new ApiError('Couldn’t reach Ledgerbook. Check your connection and try again.');}
    };
    if(authorized&&!this.access&&this.refresh)await this.renew();
    if(generation!==this.generation)throw new ApiError('The session ended.',401);
    const access=this.access;
    let res=await send();
    if(res.status===401&&authorized&&this.refresh&&generation===this.generation){
      if(this.access===access)await this.renew();
      if(generation!==this.generation)throw new ApiError('The session ended.',401);
      res=await send();
    }
    if(generation!==this.generation)throw new ApiError('The session ended.',401);
    if(!res.ok){
      const data=await res.json().catch(()=>({}));
      if(res.status===401&&authorized&&generation===this.generation)this.onExpired();
      throw new ApiError(data.error||'Something went wrong. Try again.',res.status);
    }
    return res;
  }
  async call<T>(path:string,method='GET',body?:object,authorized=true):Promise<T> {
    return (await this.request(path,method,body,authorized)).json();
  }
  async renew(){
    if(this.refreshInFlight) return this.refreshInFlight;
    const generation=this.generation;
    const promise=this.call<Session>('auth/refresh','POST',{refresh:this.refresh},false)
      .then(async(session)=>{if(generation!==this.generation)throw new ApiError('The session ended.',401);this.set(session);await this.onSession(session);return session;})
      .catch(error=>{if(error.status===401&&generation===this.generation)this.onExpired();throw error;});
    this.refreshInFlight=promise;
    try{return await promise;}finally{if(this.refreshInFlight===promise)this.refreshInFlight=null;}
  }
}
export const errorText=(error:unknown)=>error instanceof Error?error.message:'Something went wrong. Try again.';
