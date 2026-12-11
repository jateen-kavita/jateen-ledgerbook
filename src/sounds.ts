import {createAudioPlayer,type AudioPlayer} from 'expo-audio';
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
const players:Partial<Record<Sound,AudioPlayer>>={};
export function setSoundsEnabled(value:boolean){enabled=value;}
export function playSound(name:Sound){
  if(!enabled)return;
  try{
    const player=players[name]??=createAudioPlayer(sources[name]);
    player.volume=.6;
    void player.seekTo(0);
    player.play();
  }catch{/* a missing sound must never break the action itself */}
}
/** The sound for a newly logged entry: money out, money in, or money moved. */
export const soundForKind=(kind:Kind):Sound=>kind==='credit'||kind==='refund'?'credit':kind==='transfer'||kind==='settlement'?'transfer':'debit';
