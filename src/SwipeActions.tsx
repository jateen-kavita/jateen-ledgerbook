import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Easing,PanResponder,Platform,Pressable,View,type ViewProps,type ViewStyle} from 'react-native';
import * as Haptics from 'expo-haptics';
import {Download,Edit3,Share2,StickyNote,Trash2} from 'lucide-react-native';
import {T,editColor,useTheme} from './ui';
import {QuickReceiptAction} from './Receipt';
import {useDeleteWithUndo} from './pendingDeletes';
import type {LedgerClient} from './client';
import {transactionRowKey,type Ledger,type TransactionRow} from '../shared/ledger';

export type SwipeAction='share'|'download'|'notes'|'edit'|'delete';
const order:SwipeAction[]=['share','download','notes','edit','delete'];
const labels:Record<SwipeAction,string>={share:'Share',download:'Download',notes:'Notes',edit:'Edit',delete:'Delete'};
const icons={share:Share2,download:Download,notes:StickyNote,edit:Edit3,delete:Trash2};
// The tray covers the whole row, and the five buttons share its width equally,
// so they never spill off narrow phones.

type PointerEvent=Parameters<NonNullable<ViewProps['onPointerDown']>>[0];

export function SwipeRow({children,open,onOpen,onClose,onAction,hasNote,disabled=false}:{children:React.ReactNode;open:boolean;onOpen:()=>void;onClose:()=>void;
  onAction:(action:SwipeAction)=>void;hasNote:boolean;disabled?:boolean}) {
  const c=useTheme();
  const [width,setWidth]=useState(0);
  const tray=Math.max(0,width);
  const offset=useRef(new Animated.Value(0)).current;
  const position=useRef(0);
  const dragging=useRef(false);
  const latest=useRef({tray,open,onOpen,onClose,disabled});
  const reduced=useRef(false);
  latest.current={tray,open,onOpen,onClose,disabled};
  useEffect(()=>{void AccessibilityInfo.isReduceMotionEnabled().then(value=>{reduced.current=value;}).catch(()=>{});},[]);

  function animate(toValue:number) {
    position.current=toValue;
    Animated.timing(offset,{toValue,duration:reduced.current?0:200,easing:Easing.out(Easing.cubic),useNativeDriver:Platform.OS!=='web'}).start();
  }
  // Another row opened, or the parent closed this one.
  useEffect(()=>{if(!dragging.current)animate(open?-tray:0);},[open,tray]);

  function move(dx:number) {
    const start=latest.current.open?-latest.current.tray:0;
    const raw=start+dx;
    const next=raw>0?Math.min(28,raw*.25):Math.max(-latest.current.tray-24,raw);
    position.current=next;
    offset.setValue(next);
  }
  function release(vx:number) {
    dragging.current=false;
    const {tray}=latest.current;
    const wasOpen=latest.current.open;
    const shouldOpen=vx<-.35||(vx<.35&&(wasOpen?position.current<-tray*.75:position.current<-tray*.4));
    animate(shouldOpen?-tray:0);
    if(shouldOpen&&!latest.current.open){
      if(Platform.OS!=='web')void Haptics.selectionAsync().catch(()=>{});
      latest.current.onOpen();
    }
    if(!shouldOpen&&latest.current.open)latest.current.onClose();
  }
  const horizontal=(dx:number,dy:number)=>!latest.current.disabled&&Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy)*1.5;
  const [responder]=useState(()=>PanResponder.create({
    onMoveShouldSetPanResponder:(_,g)=>horizontal(g.dx,g.dy),
    onMoveShouldSetPanResponderCapture:(_,g)=>horizontal(g.dx,g.dy),
    onPanResponderGrant:()=>{dragging.current=true;offset.stopAnimation();},
    onPanResponderMove:(_,g)=>move(g.dx),
    onPanResponderRelease:(_,g)=>release(g.vx),
    onPanResponderTerminate:(_,g)=>release(g.vx),
    onPanResponderTerminationRequest:()=>false,
  }));
  // On web, mouse and touch both arrive as pointer events.
  const pointer=useRef<{id:number;x:number;y:number;t:number;active:boolean}|null>(null);
  const suppressPress=useRef(false);
  const webEvents=Platform.OS==='web'?{
    onPointerDown:(event:PointerEvent)=>{
      const {button,pointerId,clientX,clientY}=event.nativeEvent;
      if(button!==0||latest.current.disabled)return;
      pointer.current={id:pointerId,x:clientX,y:clientY,t:Date.now(),active:false};
    },
    onPointerMove:(event:PointerEvent)=>{
      const p=pointer.current;const {pointerId,clientX,clientY}=event.nativeEvent;
      if(!p||p.id!==pointerId)return;
      if(!p.active&&horizontal(clientX-p.x,clientY-p.y)){
        p.active=true;dragging.current=true;suppressPress.current=true;
        (event.currentTarget as unknown as HTMLElement).setPointerCapture(pointerId);
      }
      if(p.active)move(clientX-p.x);
    },
    onPointerUp:(event:PointerEvent)=>{
      const p=pointer.current;pointer.current=null;
      if(!p?.active)return;
      const dx=event.nativeEvent.clientX-p.x;
      release(dx/Math.max(1,Date.now()-p.t));
      setTimeout(()=>{suppressPress.current=false;},0);
    },
    onPointerCancel:()=>{if(pointer.current?.active)release(0);pointer.current=null;},
  }:responder.panHandlers;
  const webStyle=Platform.OS==='web'?{touchAction:'pan-y',userSelect:'none'} as unknown as ViewStyle:undefined;

  const colors:Record<SwipeAction,string>={share:c.accent,download:c.teal,notes:c.netFlow,edit:editColor(c),delete:c.coral};
  const each=tray/order.length;
  return <View {...webEvents} onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={[{overflow:'hidden'},webStyle]}>
    <View accessibilityElementsHidden={!open} importantForAccessibility={open?'auto':'no-hide-descendants'}
      style={{position:'absolute',top:0,bottom:0,right:0,width:tray,flexDirection:'row',backgroundColor:c.raised}}>
      {order.map((action,index)=>{
        const Icon=icons[action];const color=colors[action];
        return <Pressable key={action} accessibilityRole="button" accessibilityLabel={action==='notes'&&hasNote?'Edit notes':labels[action]}
          onPress={()=>{if(suppressPress.current)return;latest.current.onClose();onAction(action);}}
          style={({pressed})=>({width:each,alignItems:'center',justifyContent:'center',gap:5,
            borderLeftWidth:index?1:0,borderLeftColor:c.border,backgroundColor:pressed?color+'33':action==='delete'?color+'1F':'transparent'})}>
          <View style={{width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:color+'24',borderWidth:1,borderColor:color+'55'}}>
            <Icon size={15} color={color} strokeWidth={2}/>
          </View>
          <T size={9} weight="medium" lines={1} style={{color}}>{labels[action]}</T>
        </Pressable>;
      })}
    </View>
    <Animated.View style={{transform:[{translateX:offset}],backgroundColor:c.surface}}>
      <View pointerEvents={open?'box-only':'auto'} onStartShouldSetResponderCapture={()=>{
        if(suppressPress.current)return true;
        if(latest.current.open){latest.current.onClose();return true;}
        return false;
      }}>{children}</View>
    </Animated.View>
  </View>;
}

/** Swipe state for a list of transaction rows: one open row at a time, plus in-place Share/Download/Delete. */
export function useSwipeRows({ledger,client,onSwipeAction}:{ledger:Ledger;client:LedgerClient;onSwipeAction:(id:string,action:'notes'|'edit')=>void}) {
  const remove=useDeleteWithUndo();
  const [swiped,setSwiped]=useState<string|null>(null);
  const [quick,setQuick]=useState<{id:string;action:'share'|'download'}|null>(null);
  const quickEntry=quick?ledger.entries.find(row=>row.id===quick.id):undefined;
  const wrap=(row:TransactionRow,children:React.ReactNode)=>{
    const key=transactionRowKey(row);
    return <SwipeRow key={key} open={swiped===key} onOpen={()=>setSwiped(key)} onClose={()=>setSwiped(current=>current===key?null:current)}
      hasNote={!!row.note} onAction={action=>{
        if(action==='notes'||action==='edit')onSwipeAction(row.id,action);
        else if(action==='delete'){const entry=ledger.entries.find(item=>item.id===row.id);if(entry)remove(entry);}
        else setQuick({id:row.id,action});
      }}>
      {children}
    </SwipeRow>;
  };
  const popup=quick&&quickEntry?<QuickReceiptAction key={quick.id+quick.action} entry={quickEntry} ledger={ledger} client={client} action={quick.action}
    onDone={()=>setQuick(null)}/>:null;
  return {wrap,popup};
}
