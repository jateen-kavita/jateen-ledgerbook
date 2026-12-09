import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Easing,PanResponder,Platform,View,type ViewProps,type ViewStyle} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {ChevronsRight} from 'lucide-react-native';
import Svg,{Path} from 'react-native-svg';
import {inr,type Kind} from '../shared/ledger';
import {T,dark,useTheme} from './ui';

const inset=5;
const thumbSize=54;
const threshold=.7;
type PointerEvent=Parameters<NonNullable<ViewProps['onPointerMove']>>[0];
const stars=[
  {at:.06,y:9,size:13,color:'#FFB596'},
  {at:.17,y:26,size:10,color:'#6FD7D2'},
  {at:.29,y:6,size:15,color:'#FBBF24'},
  {at:.46,y:24,size:12,color:'#FFB596'},
  {at:.62,y:10,size:11,color:'#6FD7D2'},
  {at:.76,y:25,size:14,color:'#FBBF24'},
  {at:.89,y:7,size:12,color:'#FFB596'},
];

export function SlideToSave({amount,kind,disabled,busy,retry,editing,onDrag,onSave}:{
  amount:number|null;kind:Kind;disabled:boolean;busy:boolean;retry:boolean;editing:boolean;
  onDrag:(dragging:boolean)=>void;onSave:()=>Promise<void>;
}) {
  const c=useTheme();
  const tint=kind==='credit'||kind==='refund'?dark.teal:kind==='transfer'||kind==='settlement'?dark.accent:dark.coral;
  const [motion]=useState(()=>new Animated.Value(0));
  const [sparkle]=useState(()=>new Animated.Value(0));
  const [width,setWidth]=useState(0);
  const [dragging,setDragging]=useState(false);
  const [finishing,setFinishing]=useState(false);
  const [reducedMotion,setReducedMotion]=useState(false);
  const current=useRef({disabled,onDrag,onSave,reducedMotion});
  const travel=useRef(0);
  const distance=useRef(0);
  const gesture=useRef(false);
  const committed=useRef(false);
  const mounted=useRef(false);
  const pointer=useRef<{id:number;start:number}|null>(null);

  useEffect(()=>{
    current.current={disabled,onDrag,onSave,reducedMotion};
  },[disabled,onDrag,onSave,reducedMotion]);
  useEffect(()=>{
    mounted.current=true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled=>{if(mounted.current)setReducedMotion(enabled);}).catch(()=>{});
    const subscription=AccessibilityInfo.addEventListener('reduceMotionChanged',setReducedMotion);
    return ()=>{mounted.current=false;subscription.remove();motion.stopAnimation();sparkle.stopAnimation();};
  },[motion,sparkle]);
  useEffect(()=>{
    if((!dragging&&!finishing)||reducedMotion){sparkle.setValue(0);return;}
    const animation=Animated.loop(Animated.timing(sparkle,{toValue:1,duration:1450,easing:Easing.linear,useNativeDriver:Platform.OS!=='web',isInteraction:false}));
    animation.start();
    return ()=>animation.stop();
  },[dragging,finishing,reducedMotion,sparkle]);

  function move(delta:number) {
    distance.current=Math.max(0,Math.min(travel.current,delta));
    motion.setValue(distance.current);
  }
  function begin() {
    if(current.current.disabled||committed.current||travel.current<=0)return false;
    motion.stopAnimation();
    move(0);
    gesture.current=true;
    setDragging(true);
    current.current.onDrag(true);
    return true;
  }
  function settle(complete:boolean) {
    if(!gesture.current||committed.current)return;
    gesture.current=false;
    setDragging(false);
    if(complete){
      committed.current=true;
      setFinishing(true);
    }else current.current.onDrag(false);
    const save=current.current.onSave;
    Animated.timing(motion,{
      toValue:complete?travel.current:0,duration:current.current.reducedMotion?0:complete?150:210,
      easing:Easing.out(Easing.cubic),useNativeDriver:false,
    }).start(({finished})=>{
      if(!complete||!finished||!mounted.current)return;
      void save().finally(()=>{
        if(!mounted.current)return;
        committed.current=false;
        setFinishing(false);
        current.current.onDrag(false);
        move(0);
      });
    });
  }
  const [pan]=useState(()=>PanResponder.create({
    onStartShouldSetPanResponder:()=>!current.current.disabled&&!committed.current,
    onPanResponderGrant:begin,
    onPanResponderMove:(_,event)=>{if(gesture.current)move(event.dx);},
    onPanResponderRelease:()=>settle(distance.current>=travel.current*threshold),
    onPanResponderTerminate:()=>settle(false),
    onPanResponderTerminationRequest:()=>!gesture.current,
  }));
  function activate() {if(begin())settle(true);}
  function cancelPointer(event:{nativeEvent:{pointerId:number}}) {
    if(pointer.current?.id!==event.nativeEvent.pointerId)return;
    pointer.current=null;
    settle(false);
  }
  const webEvents=Platform.OS==='web'?{
    onPointerDown:(event:PointerEvent)=>{
      const {button,pointerId,clientX}=event.nativeEvent;
      if(button!==0||pointer.current||!begin())return;
      pointer.current={id:pointerId,start:clientX};
      (event.currentTarget as unknown as HTMLElement).setPointerCapture(pointerId);
    },
    onPointerMove:(event:PointerEvent)=>{
      const {pointerId,clientX}=event.nativeEvent;
      if(pointer.current?.id===pointerId)move(clientX-pointer.current.start);
    },
    onPointerUp:(event:PointerEvent)=>{
      const {pointerId,clientX}=event.nativeEvent;
      if(pointer.current?.id!==pointerId)return;
      move(clientX-pointer.current.start);
      pointer.current=null;
      settle(distance.current>=travel.current*threshold);
    },
    onPointerCancel:cancelPointer,
    onLostPointerCapture:cancelPointer,
    onKeyDown:(event:Parameters<NonNullable<ViewProps['onKeyDown']>>[0])=>{
      const {key,repeat}=event.nativeEvent;
      if(key!=='Enter'&&key!==' ')return;
      event.preventDefault();
      if(!repeat)activate();
    },
  }:pan.panHandlers;
  const label=busy||finishing?'Saving…':retry?'Slide to retry':!amount?'Enter amount':editing?`Save changes · ${inr(amount)}`:`Save ${inr(amount)}`;
  const maxTravel=Math.max(1,width-2*(inset+1)-thumbSize);
  const labelOpacity=motion.interpolate({inputRange:[0,maxTravel*.67,maxTravel],outputRange:[1,0,0],extrapolate:'clamp'});
  const webThumbStyle=Platform.OS==='web'?{touchAction:'none',userSelect:'none',cursor:disabled?'default':dragging?'grabbing':'grab'} as unknown as ViewStyle:undefined;

  return <View onLayout={event=>{
    const next=event.nativeEvent.layout.width;
    travel.current=Math.max(0,next-2*(inset+1)-thumbSize);
    setWidth(next);
  }} style={{height:thumbSize+2*(inset+1),borderRadius:36,backgroundColor:c.surface,borderWidth:1,borderColor:tint+'75',overflow:'hidden',alignItems:'center',justifyContent:'center'}}>
    <Animated.View pointerEvents="none" style={{position:'absolute',left:inset,top:inset,height:thumbSize,
      width:Animated.add(motion,thumbSize),borderRadius:thumbSize/2,overflow:'hidden'}}>
      <LinearGradient colors={[tint+'19',tint+'53',tint+'B8']} start={{x:0,y:.5}} end={{x:1,y:.5}}
        style={{position:'absolute',width:Math.max(thumbSize,width-2*inset),height:thumbSize,left:0,top:0}}/>
      {stars.map((star,index)=>{
        const peak=.15+(index%4)*.18;
        const opacity=sparkle.interpolate({inputRange:[0,peak,peak+.17,1],outputRange:[.48,1,.62,.48]});
        return <Animated.View key={star.at} style={{position:'absolute',left:maxTravel*star.at,top:star.y,opacity:reducedMotion?1:opacity}}>
          <Svg width={star.size} height={star.size} viewBox="0 0 24 24">
            <Path d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8Z" fill={star.color}/>
          </Svg>
        </Animated.View>;
      })}
    </Animated.View>
    <Animated.View pointerEvents="none" style={{opacity:busy||finishing?1:labelOpacity,paddingHorizontal:thumbSize+12}}>
      <T weight="bold" size={14} style={{textAlign:'center'}}>{label}</T>
    </Animated.View>
    <Animated.View {...webEvents}
      focusable={!disabled&&!finishing} accessible accessibilityRole="button"
      accessibilityLabel={`Slide to save. ${label}`} accessibilityHint="Drag the handle to the right or activate to save"
      accessibilityState={{disabled:disabled||finishing,busy}}
      accessibilityActions={[{name:'activate',label:'Save entry'}]}
      onAccessibilityAction={event=>{if(event.nativeEvent.actionName==='activate')activate();}}
      onAccessibilityTap={activate}
      style={[{position:'absolute',left:inset,top:inset,width:thumbSize,height:thumbSize,borderRadius:thumbSize/2,
        backgroundColor:tint,opacity:disabled&&!busy ? .66 : 1,transform:[{translateX:motion}],
        shadowColor:tint,shadowOpacity:.42,shadowRadius:6,shadowOffset:{width:0,height:2}},webThumbStyle]}>
      <LinearGradient pointerEvents="none" colors={['#FFFFFF44','#FFFFFF00']} style={{flex:1,borderRadius:thumbSize/2,alignItems:'center',justifyContent:'center'}}>
        <ChevronsRight size={28} color={c.ink}/>
      </LinearGradient>
    </Animated.View>
  </View>;
}
