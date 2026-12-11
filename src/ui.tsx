import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import type {StyleProp} from 'react-native';
import {AccessibilityInfo,ActivityIndicator,Animated,Easing,KeyboardAvoidingView,Modal,PanResponder,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions,type TextStyle,type ViewProps,type ViewStyle} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import {ArrowDownLeft,ArrowUpRight,ArrowLeftRight,CalendarDays,CheckCircle2,ChevronRight,CircleDollarSign,CreditCard,Fuel,HeartPulse,Plane,ShieldCheck,ShoppingBag,ShoppingBasket,Utensils,X,Zap} from 'lucide-react-native';
import {dateLabel,greeting,isDebitCardName,today,validDate,type Entry,type Method} from '../shared/ledger';

export const dark={bg:'#111315',side:'#151719',surface:'#191C20',raised:'#21252B',border:'#2B3037',edge:'#373B43',
  text:'#F3EFEA',muted:'#A2A7B0',dim:'#858B95',accent:'#FFB596',copper:'#D9825B',teal:'#6FD7D2',coral:'#FFB4AB',netFlow:'#C5B3FF',ink:'#25140D'};
export const light={bg:'#F5F3F0',side:'#F0EDE8',surface:'#FFFEFC',raised:'#F1EFED',border:'#E2DCD5',edge:'#CFC7BE',
  text:'#211C18',muted:'#615B55',dim:'#6C655E',accent:'#8F4224',copper:'#DF9473',teal:'#006E69',coral:'#9D352D',netFlow:'#61429F',ink:'#25140D'};
export const Theme=createContext(dark);
// ---------- Motion ----------
const nativeDriver=Platform.OS!=='web';
/** True when the person has turned on Reduce Motion; animations then jump straight to their end state. */
export function useReducedMotion() {
  const [reduced,setReduced]=useState(false);
  useEffect(()=>{
    let active=true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setReduced(value);}).catch(()=>{});
    const sub=AccessibilityInfo.addEventListener?.('reduceMotionChanged',setReduced);
    return ()=>{active=false;sub?.remove?.();};
  },[]);
  return reduced;
}
/** Fades and slides its content up into place when it first appears. */
export function FadeIn({children,delay=0,offset=12,duration=280,style}:{children:React.ReactNode;delay?:number;offset?:number;duration?:number;style?:StyleProp<ViewStyle>}) {
  const reduced=useReducedMotion();
  const [value]=useState(()=>new Animated.Value(0));
  useEffect(()=>{
    if(reduced){value.setValue(1);return;}
    const animation=Animated.timing(value,{toValue:1,duration,delay,easing:Easing.out(Easing.cubic),useNativeDriver:nativeDriver});
    animation.start();
    return ()=>animation.stop();
  },[reduced]);
  return <Animated.View style={[style,{opacity:value,transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[offset,0]})}]}]}>{children}</Animated.View>;
}
/** Stagger delay for the n-th item in a list, capped so long lists don't wait. */
export const stagger=(index:number,step=45)=>Math.min(index,8)*step;
/** Pressable that gently shrinks while pressed, like native buttons. Layout props stay on the pressable itself. */
const AnimatedPressable=Animated.createAnimatedComponent(Pressable);
export function PressScale({children,style,scale=.96,...props}:React.ComponentProps<typeof Pressable>&{scale?:number}) {
  const [value]=useState(()=>new Animated.Value(1));
  const [state,setState]=useState({pressed:false,hovered:false});
  const to=(toValue:number)=>Animated.spring(value,{toValue,useNativeDriver:nativeDriver,speed:40,bounciness:toValue===1?6:0}).start();
  const resolved=typeof style==='function'?style(state as Parameters<typeof style>[0]):style;
  return <AnimatedPressable {...props}
    onPressIn={event=>{setState(x=>({...x,pressed:true}));to(scale);props.onPressIn?.(event);}}
    onPressOut={event=>{setState(x=>({...x,pressed:false}));to(1);props.onPressOut?.(event);}}
    onHoverIn={event=>{setState(x=>({...x,hovered:true}));props.onHoverIn?.(event);}}
    onHoverOut={event=>{setState(x=>({...x,hovered:false}));props.onHoverOut?.(event);}}
    style={[resolved,{transform:[{scale:value}]}]}>
    {typeof children==='function'?children(state as Parameters<typeof children>[0]):children}
  </AnimatedPressable>;
}
// Short confirmation messages ("Transaction deleted") shown for 3 seconds.
type ToastMessage={id:number;text:string};
const ToastContext=createContext<{toast:ToastMessage|null;show:(text:string)=>void}>({toast:null,show:()=>{}});
export const useToast=()=>useContext(ToastContext).show;
export function ToastProvider({children}:{children:React.ReactNode}) {
  const [toast,setToast]=useState<ToastMessage|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [value]=useState(()=>({show:(text:string)=>{}}));
  value.show=(text:string)=>{
    if(timer.current)clearTimeout(timer.current);
    const id=Date.now();
    setToast({id,text});
    timer.current=setTimeout(()=>setToast(current=>current?.id===id?null:current),3000);
  };
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
  return <ToastContext.Provider value={{toast,show:value.show}}>{children}</ToastContext.Provider>;
}
/** Renders the current toast. Placed on the main screen and inside full-screen views so it shows above them. */
export function ToastView({bottom=118}:{bottom?:number}) {
  const {toast}=useContext(ToastContext);
  const c=useContext(Theme);
  const reduced=useReducedMotion();
  const [shown,setShown]=useState<ToastMessage|null>(toast);
  const [value]=useState(()=>new Animated.Value(0));
  // Rises up from the bottom while fading in; when it ends it fades out and sinks back down.
  useEffect(()=>{
    if(toast){
      setShown(toast);value.setValue(reduced?1:0);
      if(!reduced)Animated.timing(value,{toValue:1,duration:340,easing:Easing.out(Easing.cubic),useNativeDriver:nativeDriver}).start();
      return;
    }
    if(reduced){setShown(null);return;}
    Animated.timing(value,{toValue:0,duration:280,easing:Easing.in(Easing.cubic),useNativeDriver:nativeDriver}).start(({finished})=>{if(finished)setShown(null);});
  },[toast?.id]);
  if(!shown)return null;
  return <Animated.View pointerEvents="none" style={{position:'absolute',left:16,right:16,bottom,alignItems:'center',zIndex:50,opacity:value,
    transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[56,0]})}]}}>
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[s.row,{gap:8,maxWidth:460,paddingHorizontal:14,paddingVertical:10,borderRadius:22,
      borderWidth:1,borderColor:c.teal+'66',backgroundColor:c===dark?'#1C2A2A':'#E3F3F1',shadowColor:'#000',shadowOpacity:.3,shadowRadius:12,shadowOffset:{width:0,height:4},elevation:6}]}>
      <CheckCircle2 size={17} color={c.teal}/><T size={13} weight="medium" style={{flexShrink:1}}>{shown.text}</T>
    </View>
  </Animated.View>;
}
export const LedgerCovered=createContext(false);
export const useTheme=()=>useContext(Theme);
export const useWide=()=>useWindowDimensions().width>=960;
export const useMedium=()=>useWindowDimensions().width>=710;
export const font={regular:'Geist',medium:'GeistMedium',bold:'GeistBold',display:'SpaceBold',mono:'GeistMono'};
type Tone='text'|'muted'|'dim'|'accent'|'teal'|'coral'|'netFlow'|'ink';
export function T({children,size=14,tone='text',weight='regular',style,lines}:{children:React.ReactNode;size?:number;tone?:Tone;weight?:keyof typeof font;style?:TextStyle;lines?:number}) {
  const theme=useTheme();
  return <Text numberOfLines={lines} style={[{color:theme[tone],fontSize:size,fontFamily:font[weight],lineHeight:Math.ceil(size*1.25)},style]}>{children}</Text>;
}
export const Label=({children,tone='muted'}:{children:React.ReactNode;tone?:Tone})=><T tone={tone} size={11} weight="bold" style={{letterSpacing:1.45,textTransform:'uppercase'}}>{children}</T>;
/** Time-of-day greeting that updates itself as the day moves on. */
export function useGreeting() {
  const [text,setText]=useState(()=>greeting());
  useEffect(()=>{
    const timer=setInterval(()=>setText(greeting()),60_000);
    return ()=>clearInterval(timer);
  },[]);
  return text;
}
export function PageHeading({title,action}:{title:string;action?:React.ReactNode}) {
  return <View style={s.between}>
    <View style={{gap:2,flex:1}}><Label>{useGreeting()}, Jateen</Label><T size={24} weight="display" style={{letterSpacing:-.4}}>{title}</T></View>
    {action}
  </View>;
}
export function Card({children,style}:{children:React.ReactNode;style?:ViewStyle}) {
  const c=useTheme();
  return <View style={[{backgroundColor:c.surface,borderColor:c.border,borderWidth:1,borderRadius:12},style]}>{children}</View>;
}
export function IconTile({icon:Icon,color,size=36}:{icon:typeof X;color:string;size?:number}) {
  const c=useTheme();
  return <LinearGradient colors={c===dark?['#373C44',c.raised,'#181A1E']:[c.surface,c.raised,c.border]}
    start={{x:0,y:0}} end={{x:1,y:1}}
    style={{width:size,height:size,borderRadius:size>=50?16:9,borderWidth:1,borderColor:c.edge,alignItems:'center',justifyContent:'center'}}>
    <Icon size={Math.round(size*.5)} color={color} strokeWidth={1.8}/>
  </LinearGradient>;
}
export function Segments<K extends string>({items,value,onChange,rounded=false}:{items:ReadonlyArray<{key:K;label:string;color?:string}>;value:K;onChange:(key:K)=>void;rounded?:boolean}) {
  const c=useTheme();
  const radius=rounded?50:8;
  const reduced=useReducedMotion();
  const index=items.findIndex(item=>item.key===value);
  const [width,setWidth]=useState(0);
  const [position]=useState(()=>new Animated.Value(Math.max(0,index)));
  // The highlighted pill glides to the chosen option and blends into its colour.
  useEffect(()=>{
    if(index<0)return;
    if(reduced){position.setValue(index);return;}
    Animated.spring(position,{toValue:index,useNativeDriver:false,speed:18,bounciness:6}).start();
  },[index,reduced]);
  const gap=4,pad=4;
  const each=width>0?(width-pad*2-gap*(items.length-1))/items.length:0;
  const range=items.map((_,i)=>i);
  return <View accessibilityRole="tablist" onLayout={event=>setWidth(event.nativeEvent.layout.width-2)}
    style={{flex:1,flexDirection:'row',gap,padding:pad,borderRadius:radius,borderWidth:1,borderColor:c.border,backgroundColor:c.raised}}>
    {index>=0&&each>0&&<Animated.View pointerEvents="none" style={{position:'absolute',top:pad,bottom:pad,left:pad,width:each,borderRadius:radius,
      backgroundColor:items.length>1?position.interpolate({inputRange:range,outputRange:items.map(item=>item.color??c.edge)}):(items[0].color??c.edge),
      transform:[{translateX:items.length>1?position.interpolate({inputRange:range,outputRange:range.map(i=>i*(each+gap))}):0}]}}/>}
    {items.map(item=><Pressable key={item.key} accessibilityRole="tab" accessibilityState={{selected:item.key===value}} onPress={()=>onChange(item.key)}
      style={{flex:1,minHeight:34,borderRadius:radius,alignItems:'center',justifyContent:'center',paddingHorizontal:3,
        backgroundColor:item.key===value&&each===0?(item.color??c.edge):'transparent'}}>
      <T size={12} weight="medium" tone={item.key===value?(item.color?'ink':'text'):'muted'} style={{textAlign:'center'}}>{item.label}</T>
    </Pressable>)}
  </View>;
}
export const editColor=(theme:typeof dark)=>theme===dark?'#89AFD4':'#126683';
export function paymentColor(name:string,theme:typeof dark) {
  if(isDebitCardName(name))return theme===dark?'#ABE37E':'#3B671E';
  const palette=theme===dark?['#A78BFA','#FBBF24','#38BDF8',theme.teal]:['#6A43A8','#835700','#126683',theme.teal];
  const index=['upi','onecard','hdfc cc','cash'].indexOf(name.trim().toLowerCase());
  return palette[index]??theme.accent;
}
export function PaymentTag({name}:{name:string}) {
  const color=paymentColor(name,useTheme());
  return <View style={{alignSelf:'flex-end',maxWidth:'100%',paddingHorizontal:7,paddingVertical:2,borderRadius:20,borderWidth:1,borderColor:color+'44',backgroundColor:color+'16'}}>
    <T weight="medium" size={10} lines={1} style={{color}}>{name}</T>
  </View>;
}
export function Button({children,onPress,kind='secondary',disabled=false,icon:Icon,style}:{children:React.ReactNode;onPress:()=>void;kind?:'primary'|'secondary'|'ghost'|'danger';disabled?:boolean;icon?:typeof X;style?:ViewStyle}) {
  const c=useTheme();
  const tone=kind==='primary'?'ink':kind==='danger'?'coral':kind==='ghost'?'accent':'text';
  return <PressScale accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed,hovered}: {pressed:boolean;hovered?:boolean})=>[s.button,{
    opacity:disabled?.48:pressed?.85:1,backgroundColor:kind==='primary'?c.copper:kind==='ghost'?(hovered?c.raised:'transparent'):hovered?c.raised:c.surface,
    borderColor:kind==='primary'?'transparent':kind==='ghost'?'transparent':c.border},style]}>
    {Icon&&<Icon size={16} color={c[tone]} strokeWidth={2}/>}<T size={13} weight="bold" tone={tone}>{children}</T>
  </PressScale>;
}
export function IconButton({icon:Icon,label,onPress,quiet=false,disabled=false}:{icon:typeof X;label:string;onPress:()=>void;quiet?:boolean;disabled?:boolean}) {
  const c=useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({pressed,hovered}: {pressed:boolean;hovered?:boolean})=>({width:42,height:42,borderRadius:11,borderWidth:1,borderColor:quiet?'transparent':c.border,alignItems:'center',justifyContent:'center',backgroundColor:pressed||hovered?c.raised:quiet?'transparent':c.surface,opacity:disabled?.35:1})}>
    <Icon size={17} color={c.muted} strokeWidth={1.7}/>
  </Pressable>;
}
export function Chip({label,selected,onPress,icon:Icon,color,tinted=false,singleLine=false}:{label:string;selected?:boolean;onPress:()=>void;icon?:typeof X;color?:string;tinted?:boolean;singleLine?:boolean}) {
  const c=useTheme();
  const accent=color??c.accent;
  const colored=selected||tinted;
  return <PressScale accessibilityRole="button" accessibilityState={{selected:!!selected}} onPress={onPress} style={({pressed,hovered}: {pressed:boolean;hovered?:boolean})=>[s.chip,{flexShrink:singleLine?0:undefined,opacity:pressed?.85:1,borderColor:selected?accent+(tinted?'B0':'80'):tinted?accent+'60':c.border,backgroundColor:selected?accent+(tinted?'30':'1F'):tinted?accent+'12':hovered?c.edge:c.raised}]}>
    {Icon&&<Icon size={14} color={colored?accent:c.muted}/>}
    <T size={12} lines={singleLine?1:undefined} style={colored?{color:accent}:undefined} tone="muted" weight={selected&&tinted?'bold':'medium'}>{label}</T>
  </PressScale>;
}
export function PaymentMethodRow({methods,value,onChange,label='Payment methods',includeAll=false}:{
  methods:Method[];value:string;onChange:(id:string)=>void;label?:string;includeAll?:boolean;
}) {
  const c=useTheme();
  return <ScrollView horizontal accessibilityLabel={label} keyboardShouldPersistTaps="handled" style={{width:'100%'}}
    contentContainerStyle={{alignItems:'center',gap:6,paddingBottom:3}}>
    {includeAll&&<Chip label="All" singleLine selected={!value} onPress={()=>onChange('')}/>}
    {methods.map(method=><Chip key={method.id} label={method.name} color={paymentColor(method.name,c)} tinted singleLine
      selected={method.id===value} onPress={()=>onChange(method.id)}/>)}
  </ScrollView>;
}
export function EdgeBack({onBack,enabled=true}:{onBack:()=>void;enabled?:boolean}) {
  const action=useRef({onBack,enabled});
  const pointer=useRef<{id:number;x:number;y:number}|null>(null);
  useEffect(()=>{action.current={onBack,enabled};},[onBack,enabled]);
  const finish=(x:number,y:number)=>{
    if(action.current.enabled&&x>=72&&x>Math.abs(y)*1.4)action.current.onBack();
  };
  const [responder]=useState(()=>PanResponder.create({
    onStartShouldSetPanResponder:()=>action.current.enabled,
    onPanResponderRelease:(_,gesture)=>finish(gesture.dx,gesture.dy),
    onPanResponderTerminationRequest:()=>true,
  }));
  if(!enabled)return null;
  type PointerEvent=Parameters<NonNullable<ViewProps['onPointerDown']>>[0];
  const events=Platform.OS==='web'?{
    onPointerDown:(event:PointerEvent)=>{
      const {button,pointerId,clientX,clientY}=event.nativeEvent;
      if(button!==0||pointer.current)return;
      pointer.current={id:pointerId,x:clientX,y:clientY};
      (event.currentTarget as unknown as HTMLElement).setPointerCapture(pointerId);
    },
    onPointerUp:(event:PointerEvent)=>{
      const {pointerId,clientX,clientY}=event.nativeEvent;
      const start=pointer.current;
      if(start?.id!==pointerId)return;
      pointer.current=null;
      finish(clientX-start.x,clientY-start.y);
    },
    onLostPointerCapture:()=>{pointer.current=null;},
    onPointerCancel:()=>{pointer.current=null;},
  }:responder.panHandlers;
  const webStyle=Platform.OS==='web'?{touchAction:'pan-y',userSelect:'none'} as unknown as ViewStyle:undefined;
  return <View {...events} accessible={false} importantForAccessibility="no" style={[
    {position:'absolute',left:0,top:0,bottom:0,width:14,zIndex:5},webStyle,
  ]}/>;
}
export function FullScreen({children,onClose,header,footer,scrollEnabled=true,avoidKeyboard=false,enter='rise',toastBottom}:{children:React.ReactNode;onClose:()=>void;header?:React.ReactNode;footer?:React.ReactNode;scrollEnabled?:boolean;avoidKeyboard?:boolean;enter?:'rise'|'slideUp';toastBottom?:number}) {
  const c=useTheme();
  const covered=useContext(LedgerCovered);
  const inset=useSafeAreaInsets();
  const [webViewport,setWebViewport]=useState<{height:number;top:number}|null>(null);
  useEffect(()=>{
    if(!avoidKeyboard||Platform.OS!=='web'||!window.visualViewport)return;
    const viewport=window.visualViewport;
    const sync=()=>setWebViewport({height:viewport.height,top:viewport.offsetTop});
    sync();
    viewport.addEventListener('resize',sync);
    viewport.addEventListener('scroll',sync);
    return ()=>{
      viewport.removeEventListener('resize',sync);
      viewport.removeEventListener('scroll',sync);
    };
  },[avoidKeyboard]);
  const viewportStyle=avoidKeyboard&&webViewport?{height:webViewport.height,marginTop:webViewport.top,flex:0}:undefined;
  return <Modal visible animationType="fade" onRequestClose={onClose}>
    <SafeAreaView edges={['top','left','right']} style={[{flex:1,backgroundColor:c.bg},viewportStyle]}>
      <FadeIn offset={enter==='slideUp'?160:28} duration={enter==='slideUp'?420:320} style={{flex:1}}><KeyboardAvoidingView enabled={avoidKeyboard&&Platform.OS==='ios'} behavior={Platform.OS==='ios'?'padding':undefined}
        style={{flex:1}} accessibilityElementsHidden={covered} importantForAccessibility={covered?'no-hide-descendants':'auto'}>
        {header&&<View style={{width:'100%',maxWidth:520,alignSelf:'center',paddingHorizontal:16,paddingVertical:8}}>{header}</View>}
        <ScrollView scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,width:'100%',maxWidth:520,alignSelf:'center',paddingHorizontal:16,paddingTop:8,paddingBottom:inset.bottom+(footer?75:16),gap:8}}>{children}</ScrollView>
        {footer}
        <EdgeBack onBack={onClose} enabled={!covered&&scrollEnabled}/>
        <ToastView bottom={inset.bottom+(toastBottom??(footer?96:24))}/>
      </KeyboardAvoidingView></FadeIn>
      {covered&&<View style={[StyleSheet.absoluteFill,{backgroundColor:c.bg,alignItems:'center',justifyContent:'center',gap:12}]}>
        <ShieldCheck size={34} color={c.accent}/><T weight="display" size={22}>Ledgerbook</T>
      </View>}
    </SafeAreaView>
  </Modal>;
}
export function Field({label,value,onChange,placeholder,secret=false,numeric=false,maxLength,style}:{label:string;value:string;onChange:(value:string)=>void;placeholder?:string;secret?:boolean;numeric?:boolean;maxLength?:number;style?:StyleProp<ViewStyle>}) {
  const c=useTheme();
  return <View style={[{gap:7},style]}><T size={12} tone="muted" weight="medium">{label}</T><TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
    placeholder={placeholder} placeholderTextColor={c.dim} secureTextEntry={secret} autoCapitalize="none" autoCorrect={false} keyboardType={numeric?'decimal-pad':'default'}
    maxLength={maxLength} style={{minHeight:44,borderRadius:10,borderWidth:1,borderColor:c.border,backgroundColor:c.raised,color:c.text,paddingHorizontal:12,paddingVertical:10,fontFamily:font.regular,fontSize:14}}/></View>;
}
export function DateField({label,value,onChange,optional=false,onDismiss}:{label:string;value:string;onChange:(s:string)=>void;optional?:boolean;onDismiss?:()=>void}) {
  const [open,setOpen]=useState(!!onDismiss);
  const c=useTheme();
  if(Platform.OS==='web') return <View style={{gap:7,flex:1,minWidth:120}}>
    <T size={12} tone="muted" weight="medium">{label}</T>
    {React.createElement('input',{type:'date','aria-label':label,value,required:!optional,max:today(),onChange:(e:React.ChangeEvent<HTMLInputElement>)=>onChange(e.target.value),
      style:{height:44,minWidth:0,borderRadius:10,border:'1px solid '+c.border,background:c.raised,color:c.text,padding:'0 12px',fontFamily:font.regular,colorScheme:c===dark?'dark':'light'}})}
  </View>;
  return <View style={{gap:7,flex:1}}><T size={12} tone="muted" weight="medium">{label}</T>
    {!onDismiss&&<Button onPress={()=>setOpen(!open)} icon={CalendarDays}>{validDate(value)?dateLabel(value,true):'Select date'}</Button>}
    {open&&<DateTimePicker value={new Date((validDate(value)?value:today())+'T12:00:00')} mode="date" maximumDate={new Date(today()+'T23:59:59')}
      onChange={(_,date)=>{if(date){const day=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');onChange(day);}if(Platform.OS==='android'){setOpen(false);onDismiss?.();}}}/>}
    {open&&Platform.OS==='ios'&&<Button onPress={()=>{setOpen(false);onDismiss?.();}}>Done</Button>}
  </View>;
}
function SheetPanel({children,style}:{children:React.ReactNode;style:ViewStyle}) {
  const reduced=useReducedMotion();
  const [value]=useState(()=>new Animated.Value(0));
  useEffect(()=>{
    if(reduced){value.setValue(1);return;}
    Animated.spring(value,{toValue:1,useNativeDriver:nativeDriver,speed:14,bounciness:4}).start();
  },[reduced]);
  return <Animated.View accessibilityViewIsModal style={[style,{opacity:value.interpolate({inputRange:[0,.4,1],outputRange:[0,1,1]}),
    transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[60,0]})}]}]}>{children}</Animated.View>;
}
export function Sheet({title,children,onClose,wide=false}:{title:string;children:React.ReactNode;onClose:()=>void;wide?:boolean}) {
  const c=useTheme();
  const desktop=useMedium();
  return <Modal visible animationType="fade" transparent onRequestClose={onClose}>
    <View style={{flex:1,backgroundColor:'#000A',justifyContent:desktop?'center':'flex-end',alignItems:'center',padding:desktop?24:0}}>
      <Pressable accessibilityLabel="Dismiss dialog" style={StyleSheet.absoluteFill} onPress={onClose}/>
      <SheetPanel style={{width:'100%',maxWidth:wide?700:510,maxHeight:'94%',backgroundColor:c.bg,borderColor:c.border,borderWidth:1,borderRadius:desktop?20:24,overflow:'hidden'}}>
        <View style={[s.between,{paddingHorizontal:20,paddingTop:13,paddingBottom:13,borderBottomWidth:1,borderBottomColor:c.border}]}>
          <T size={23} weight="display">{title}</T><IconButton icon={X} label="Close" onPress={onClose}/>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,paddingBottom:28,gap:16}}>{children}</ScrollView>
        <EdgeBack onBack={onClose} enabled={!desktop}/>
      </SheetPanel>
    </View>
  </Modal>;
}
export const Empty=({title,detail,icon:Icon=CircleDollarSign,action}:{title:string;detail:string;icon?:typeof X;action?:React.ReactNode})=>{
  const c=useTheme();
  return <View style={{alignItems:'center',padding:32,gap:10}}><View style={[s.iconBox,{backgroundColor:c.raised}]}><Icon color={c.accent} size={20}/></View>
    <T size={18} weight="display" style={{textAlign:'center'}}>{title}</T><T size={13} tone="muted" style={{textAlign:'center'}}>{detail}</T>{action}</View>;
};
export const Busy=()=>{const c=useTheme();return <ActivityIndicator color={c.accent} style={{margin:32}}/>;};
export function Notice({children,onRetry}:{children:string;onRetry?:()=>void}) {
  const c=useTheme();
  return <View accessibilityRole="alert" style={[s.between,{padding:12,borderWidth:1,borderColor:c.coral+'55',backgroundColor:c.coral+'12',borderRadius:10,gap:10}]}>
    <T tone="coral" size={13} style={{flex:1}}>{children}</T>{onRetry&&<Button onPress={onRetry}>Retry</Button>}
  </View>;
}
const categoryIcons:Record<string,typeof X>={food:Utensils,groceries:ShoppingBasket,petrol:Fuel,fuel:Fuel,bills:Zap,health:HeartPulse,travel:Plane,shopping:ShoppingBag};
export const categoryIcon=(name?:string)=>categoryIcons[name?.trim().toLowerCase()??''];
export const entryIcon=(entry:Entry,category?:string)=>entry.kind==='transfer'?ArrowLeftRight:entry.kind==='credit'||entry.kind==='refund'?ArrowDownLeft:entry.kind==='settlement'?CreditCard:categoryIcon(category)??ArrowUpRight;
export const EntryChevron=()=>{const c=useTheme();return <ChevronRight size={16} color={c.dim}/>;};
export const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  wrap:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},
  button:{minHeight:42,paddingVertical:9,paddingHorizontal:14,borderWidth:1,borderRadius:10,justifyContent:'center',alignItems:'center',flexDirection:'row',gap:7},
  chip:{minHeight:34,paddingHorizontal:11,paddingVertical:5,borderRadius:50,borderWidth:1,flexDirection:'row',alignItems:'center',gap:5},
  iconBox:{width:40,height:40,borderRadius:10,alignItems:'center',justifyContent:'center'},
});
