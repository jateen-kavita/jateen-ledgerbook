import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import type {Entry} from '../shared/ledger';
import {errorText,type LedgerClient} from './client';
import {playSound} from './sounds';
import {useToast} from './ui';

/**
 * Delete-with-Undo: the entry disappears at once and a toast offers Undo for a few seconds.
 * The server delete is only sent when that time is up (or straight away if the app goes to
 * the background), so Undo restores the exact same entry with nothing to rebuild.
 */
const undoWindow=5000;
const DeleteContext=createContext<(entry:Entry)=>void>(()=>{});
export const useDeleteWithUndo=()=>useContext(DeleteContext);
export const DeleteProvider=DeleteContext.Provider;

export function usePendingDeletes(client:LedgerClient,reload:()=>Promise<void>) {
  const toast=useToast();
  const [hidden,setHidden]=useState<ReadonlySet<string>>(new Set());
  const pending=useRef(new Map<string,{entry:Entry;timer:ReturnType<typeof setTimeout>}>());
  const latest=useRef({client,reload,toast});
  latest.current={client,reload,toast};
  const unhide=(id:string)=>setHidden(current=>{const next=new Set(current);next.delete(id);return next;});

  async function commit(id:string) {
    const item=pending.current.get(id);
    if(!item)return;
    clearTimeout(item.timer);
    pending.current.delete(id);
    try {
      await latest.current.client.call('entries/'+id,'DELETE',{version:item.entry.version});
      await latest.current.reload().catch(()=>{});
    } catch(error) {
      const status=(error as {status?:number}).status;
      latest.current.toast(status===409?'Couldn’t delete: this entry changed. Review it and try again.':errorText(error),{tone:'error',duration:4500});
      await latest.current.reload().catch(()=>{});
    } finally {unhide(id);}
  }
  function undo(id:string) {
    const item=pending.current.get(id);
    if(!item)return;
    clearTimeout(item.timer);
    pending.current.delete(id);
    unhide(id);
    playSound('undo');
    latest.current.toast('Transaction restored');
  }
  function remove(entry:Entry) {
    if(pending.current.has(entry.id))return;
    playSound('delete');
    const timer=setTimeout(()=>void commit(entry.id),undoWindow);
    pending.current.set(entry.id,{entry,timer});
    setHidden(current=>new Set(current).add(entry.id));
    latest.current.toast('Transaction deleted',{tone:'deleted',duration:undoWindow,action:{label:'Undo',onPress:()=>undo(entry.id)}});
  }
  const flush=()=>{for(const id of [...pending.current.keys()])void commit(id);};
  // Never leave a delete half-done: send pending deletes when the app leaves the screen.
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>{if(state!=='active')flush();});
    return ()=>{sub.remove();flush();};
  },[]);
  return {hidden,remove,flush};
}
