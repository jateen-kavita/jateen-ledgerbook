import {createAudioPlayer,setAudioModeAsync,type AudioPlayer} from 'expo-audio';
import type {Kind} from '../shared/ledger';

/**
 * Short, original UI sounds (made for Ledger, see assets/sounds). They follow the iPhone's
 * silent switch and can be turned off in Settings → Sounds.
 */
export type Sound='debit'|'credit'|'transfer'|'edit'|'delete'|'undo'|'done'|'error';
const sources:Record<Sound,number>={
  debit:require('../assets/sounds/debit.wav'),
  credit:require('../assets/sounds/credit.wav'),
  transfer:require('../assets/sounds/transfer.wav'),
  edit:require('../assets/sounds/edit.wav'),
  delete:require('../assets/sounds/delete.wav'),
  undo:require('../assets/sounds/undo.wav'),
  done:require('../assets/sounds/done.wav'),
  error:require('../assets/sounds/error.wav'),
};
let enabled=true;
let ready=false;
const players:Partial<Record<Sound,AudioPlayer>>={};
const player=(name:Sound)=>players[name]??=createAudioPlayer(sources[name]);
export function setSoundsEnabled(value:boolean){enabled=value;if(value)preloadSounds();}
/**
 * Load every sound when the app opens. On iPhone a sound that is still loading when
 * play() is called is skipped, which made the first "logged" sound go missing.
 */
export function preloadSounds(){
  if(ready)return;
  ready=true;
  // Short UI sounds: mix with music instead of stopping it, and respect the silent switch.
  void setAudioModeAsync({playsInSilentMode:false,interruptionMode:'mixWithOthers',allowsRecording:false}).catch(()=>{});
  try{(Object.keys(sources) as Sound[]).forEach(player);}catch{}
}
export function playSound(name:Sound){
  if(!enabled)return;
  try{
    const p=player(name);
    p.volume=1;
    const start=()=>{void p.seekTo(0).catch(()=>{}).finally(()=>p.play());};
    if(p.isLoaded){start();return;}
    // Still loading: play as soon as it is ready (give up after 1.5 s so a late sound never surprises).
    const since=Date.now();
    const sub=p.addListener('playbackStatusUpdate',status=>{
      if(!status.isLoaded)return;
      sub.remove();
      if(Date.now()-since<1500)start();
    });
    setTimeout(()=>sub.remove(),1600);
  }catch{/* a missing sound must never break the action itself */}
}
/** The sound for a newly logged entry: money out, money in, or money moved. */
export const soundForKind=(kind:Kind):Sound=>kind==='credit'||kind==='refund'?'credit':kind==='transfer'||kind==='settlement'?'transfer':'debit';
