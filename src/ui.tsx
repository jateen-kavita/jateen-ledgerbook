import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import type {StyleProp} from 'react-native';
import {AccessibilityInfo,ActivityIndicator,Animated,Easing,Image,Keyboard,KeyboardAvoidingView,Modal,PanResponder,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions,type TextStyle,type ViewProps,type ViewStyle} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import {AlertCircle,ArrowDownLeft,ArrowUpRight,ArrowLeftRight,CalendarDays,CheckCircle2,Trash2,ChevronRight,CircleDollarSign,CreditCard,Fuel,HeartPulse,Plane,ShieldCheck,ShoppingBag,ShoppingBasket,Utensils,X,Zap} from 'lucide-react-native';
import {playSound} from './sounds';
import {dateLabel,greeting,isDebitCardName,today,validDate,type Entry,type Method} from '../shared/ledger';

// "Rupee Ledger" design system: matte obsidian surfaces, brushed platinum actions, burnished copper highlights.
export const dark={bg:'#0E1014',side:'#0B0D11',surface:'#14171E',raised:'#191D25',border:'#232833',edge:'#2E3440',well:'#0B0D11',
  text:'#F8FAFC',muted:'#94A3B8',dim:'#7C8BA1',accent:'#E2E8F0',copper:'#D97E4A',teal:'#34D399',coral:'#F66A78',netFlow:'#E39A6E',ink:'#0B0D11'};
export const light={bg:'#F3F4F6',side:'#EBECEF',surface:'#FFFFFF',raised:'#EFEFF2',border:'#D5D8DF',edge:'#C3C7CF',well:'#E9EAEE',
  text:'#141619',muted:'#575B64',dim:'#686D77',accent:'#1E232D',copper:'#B4592A',teal:'#0F7A6C',coral:'#D3203F',netFlow:'#A4521F',ink:'#FFFFFF'};
export type Palette=typeof dark;
export const Theme=createContext<Palette>(dark);
/**
 * Neumorphic depth: raised "vault" plates, softer cards, pressed-in wells and tactile keycaps.
 * Each is a gradient (top-left → bottom-right) plus a layered box shadow.
 */
export function depth(c:Palette) {
  if(c===dark)return {
    vault:{colors:['#1E232D','#14171E','#0F1217'] as const,shadow:'-6px -6px 16px rgba(255,255,255,0.045), 12px 14px 28px rgba(0,0,0,0.9), inset 0 1px 0 rgba(255,255,255,0.11)',border:'#FFFFFF0F'},
    card:{colors:['#191D25','#12151B'] as const,shadow:'-5px -5px 12px rgba(255,255,255,0.038), 8px 10px 22px rgba(0,0,0,0.86), inset 0 1px 0 rgba(255,255,255,0.07)',border:'#FFFFFF0B'},
    tactile:{colors:['#212631','#151820'] as const,shadow:'-3px -3px 8px rgba(255,255,255,0.045), 5px 6px 14px rgba(0,0,0,0.88), inset 0 1px 0 rgba(255,255,255,0.1)',border:'#FFFFFF0F'},
    active:{colors:['#272B34','#181B22'] as const,shadow:'-3px -3px 8px rgba(226,232,240,0.08), 5px 6px 14px rgba(0,0,0,0.88), inset 0 1px 0 rgba(226,232,240,0.28)',border:'#E2E8F052'},
    pad:{colors:['#2A2F3B','#171A21','#111318'] as const,shadow:'-2px -2px 6px rgba(255,255,255,0.055), 4px 5px 10px rgba(0,0,0,0.88), inset 0 1px 1px rgba(248,250,252,0.22)',border:'#E2E8F024'},
    well:{shadow:'inset 4px 4px 10px rgba(0,0,0,0.92), inset -3px -3px 8px rgba(255,255,255,0.04)',border:'#FFFFFF09'},
    wellSm:{shadow:'inset 2px 2px 6px rgba(0,0,0,0.9), inset -2px -2px 5px rgba(255,255,255,0.04)',border:'#FFFFFF09'},
    dock:{colors:['#1C2029F5','#101318FA'] as const,shadow:'0 -4px 20px rgba(0,0,0,0.55), 0 12px 28px rgba(0,0,0,0.92), inset 0 1px 0 rgba(255,255,255,0.09)',border:'#FFFFFF0F'},
    fab:{colors:['#F8FAFC','#CBD5E1','#64748B'] as const,shadow:'0 -2px 10px rgba(226,232,240,0.16), 0 10px 22px rgba(0,0,0,0.65), inset 0 2px 3px rgba(255,255,255,0.65)'},
    copper:{colors:['#C2410C','#7C2D12'] as const,shadow:'0 8px 22px rgba(124,45,18,0.55), inset 0 1px 2px rgba(217,126,74,0.35)',border:'#FB923C66'},
  };
  return {
    vault:{colors:['#FFFFFF','#F7F7F9','#EEEFF2'] as const,shadow:'-6px -6px 14px rgba(255,255,255,0.95), 10px 12px 24px rgba(20,22,25,0.13), inset 0 1px 0 rgba(255,255,255,1)',border:'#FFFFFF'},
    card:{colors:['#FFFFFF','#F6F6F8'] as const,shadow:'-5px -5px 12px rgba(255,255,255,0.9), 7px 8px 18px rgba(20,22,25,0.1), inset 0 1px 0 rgba(255,255,255,1)',border:'#E4E6EB'},
    tactile:{colors:['#FFFFFF','#ECEDF0'] as const,shadow:'-3px -3px 7px rgba(255,255,255,0.95), 4px 5px 11px rgba(20,22,25,0.12), inset 0 1px 0 rgba(255,255,255,1)',border:'#DADDE3'},
    active:{colors:['#FFFFFF','#F1F2F5'] as const,shadow:'-3px -3px 7px rgba(255,255,255,0.95), 4px 5px 11px rgba(20,22,25,0.14), inset 0 1px 0 rgba(255,255,255,1)',border:'#1E232D55'},
    pad:{colors:['#FFFFFF','#EEEFF2','#E4E6EA'] as const,shadow:'-2px -2px 5px rgba(255,255,255,0.95), 3px 4px 9px rgba(20,22,25,0.12)',border:'#DADDE3'},
    well:{shadow:'inset 3px 3px 8px rgba(20,22,25,0.13), inset -3px -3px 7px rgba(255,255,255,0.9)',border:'#DDE0E5'},
    wellSm:{shadow:'inset 2px 2px 5px rgba(20,22,25,0.12), inset -2px -2px 4px rgba(255,255,255,0.9)',border:'#DDE0E5'},
    dock:{colors:['#FFFFFFF2','#F1F2F5FA'] as const,shadow:'0 -2px 14px rgba(20,22,25,0.06), 0 10px 24px rgba(20,22,25,0.16), inset 0 1px 0 rgba(255,255,255,1)',border:'#DADDE3'},
    fab:{colors:['#3A4150','#1E232D','#0B0D11'] as const,shadow:'0 10px 20px rgba(20,22,25,0.3), inset 0 2px 3px rgba(255,255,255,0.22)'},
    copper:{colors:['#C2410C','#8A3413'] as const,shadow:'0 8px 18px rgba(124,45,18,0.35), inset 0 1px 2px rgba(255,190,150,0.4)',border:'#FB923C66'},
  };
}
export const useDepth=()=>depth(useContext(Theme));
type Surface='vault'|'card'|'tactile'|'active'|'pad'|'dock'|'copper';
/** A raised neumorphic plate (vault, card, keycap…) with its gradient face and shadows. Layout styles go on `style`. */
export function Raised({kind='card',style,children,pointerEvents,...props}:{kind?:Surface;style?:StyleProp<ViewStyle>;children?:React.ReactNode}&ViewProps) {
  const d=useDepth()[kind];
  const radius=StyleSheet.flatten(style)?.borderRadius??18;
  return <View {...props} pointerEvents={pointerEvents} style={[{borderRadius:radius,borderWidth:1,borderColor:d.border,boxShadow:d.shadow},style]}>
    <LinearGradient pointerEvents="none" colors={d.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:radius}]}/>
    {children}
  </View>;
}
/** A pressed-in recess for amounts, stats and inputs. */
export function Well({small=false,style,children,...props}:{small?:boolean;style?:StyleProp<ViewStyle>;children?:React.ReactNode}&ViewProps) {
  const c=useTheme();
  const d=depth(c)[small?'wellSm':'well'];
  return <View {...props} style={[{backgroundColor:c.well,borderRadius:small?12:14,borderWidth:1,borderColor:d.border,boxShadow:d.shadow},style]}>{children}</View>;
}
// ---------- Motion ----------
export const nativeDriver=Platform.OS!=='web';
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
export function FadeIn({children,delay=0,offset=12,slideX=0,duration=280,style}:{children:React.ReactNode;delay?:number;offset?:number;slideX?:number;duration?:number;style?:StyleProp<ViewStyle>}) {
  const reduced=useReducedMotion();
  const [value]=useState(()=>new Animated.Value(0));
  useEffect(()=>{
    if(reduced){value.setValue(1);return;}
    const animation=Animated.timing(value,{toValue:1,duration,delay,easing:Easing.out(Easing.cubic),useNativeDriver:nativeDriver});
    animation.start();
    return ()=>animation.stop();
  },[reduced]);
  return <Animated.View style={[style,{opacity:value,transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[offset,0]})},{translateX:value.interpolate({inputRange:[0,1],outputRange:[slideX,0]})}]}]}>{children}</Animated.View>;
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
// Short messages ("Transaction deleted") shown for 3 seconds, optionally with an action such as Undo.
type ToastOptions={tone?:'success'|'error'|'deleted';action?:{label:string;onPress:()=>void};duration?:number};
type ToastMessage={id:number;text:string}&ToastOptions;
const ToastContext=createContext<{toast:ToastMessage|null;show:(text:string,options?:ToastOptions)=>void;hide:()=>void}>({toast:null,show:()=>{},hide:()=>{}});
export const useToast=()=>useContext(ToastContext).show;
export function ToastProvider({children}:{children:React.ReactNode}) {
  const [toast,setToast]=useState<ToastMessage|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [value]=useState(()=>({
    show:(text:string,options:ToastOptions={})=>{
      if(options.tone==='error')playSound('error');
      if(timer.current)clearTimeout(timer.current);
      const id=Date.now()+Math.random();
      setToast({id,text,...options});
      timer.current=setTimeout(()=>setToast(current=>current?.id===id?null:current),options.duration??3000);
    },
    hide:()=>{if(timer.current)clearTimeout(timer.current);setToast(null);},
  }));
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
  return <ToastContext.Provider value={{toast,show:value.show,hide:value.hide}}>{children}</ToastContext.Provider>;
}
export function ToastView({bottom=118}:{bottom?:number}) {
  const {toast,hide}=useContext(ToastContext);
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
  const tone=shown.tone==='error'||shown.tone==='deleted'?c.coral:c.teal;
  const Icon=shown.tone==='error'?AlertCircle:shown.tone==='deleted'?Trash2:CheckCircle2;
  const action=shown.action;
  return <Animated.View pointerEvents="box-none" style={{position:'absolute',left:16,right:16,bottom,alignItems:'center',zIndex:50,opacity:value,
    transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[56,0]})}]}}>
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" pointerEvents={action?'auto':'none'} style={[s.row,{gap:8,maxWidth:460,paddingLeft:14,paddingRight:action?6:14,paddingVertical:action?6:10,borderRadius:22,
      borderWidth:1,borderColor:tone+'66',backgroundColor:c===dark?(tone===c.teal?'#132620':'#2A1719'):(tone===c.teal?'#E3F3F1':'#F8E6E3'),boxShadow:depth(c).tactile.shadow}]}>
      <Icon size={17} color={tone}/><T size={13} weight="medium" style={{flexShrink:1}}>{shown.text}</T>
      {action&&<Pressable accessibilityRole="button" onPress={()=>{hide();action.onPress();}}
        style={({pressed})=>({marginLeft:6,paddingHorizontal:12,paddingVertical:6,borderRadius:16,backgroundColor:pressed?c.accent+'40':c.accent+'26',borderWidth:1,borderColor:c.accent+'66'})}>
        <T size={12} weight="bold" tone="accent">{action.label}</T>
      </Pressable>}
    </View>
  </Animated.View>;
}
export const LedgerCovered=createContext(false);
export const useTheme=()=>useContext(Theme);
export const useWide=()=>useWindowDimensions().width>=960;
export const useMedium=()=>useWindowDimensions().width>=710;
export const font={regular:'Geist',medium:'GeistMedium',bold:'GeistBold',display:'SpaceBold',mono:'GeistMono'};
type Tone='text'|'muted'|'dim'|'accent'|'copper'|'teal'|'coral'|'netFlow'|'ink';
export function T({children,size=14,tone='text',weight='regular',style,lines,fit=false}:{children:React.ReactNode;size?:number;tone?:Tone;weight?:keyof typeof font;style?:TextStyle;lines?:number;fit?:boolean}) {
  const theme=useTheme();
  return <Text numberOfLines={lines} adjustsFontSizeToFit={fit} minimumFontScale={fit?.75:undefined} style={[{color:theme[tone],fontSize:size,fontFamily:font[weight],lineHeight:Math.ceil(size*1.25)},style]}>{children}</Text>;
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
/** File address of the profile photo chosen in Settings (kept on this phone only). */
export const ProfilePhoto=createContext<string|undefined>(undefined);
/** Jateen's round profile photo set in a tactile bezel. */
export function Avatar({size=40}:{size?:number}) {
  const photo=useContext(ProfilePhoto);
  const c=useTheme();
  return <Raised kind="tactile" style={{width:size,height:size,borderRadius:size/2,padding:2}}>
    {photo?<Image source={{uri:photo}} accessibilityLabel="Jateen profile photo" style={{width:size-6,height:size-6,borderRadius:(size-6)/2}}/>
      :<Well small accessibilityLabel="Jateen" style={{flex:1,borderRadius:size/2,alignItems:'center',justifyContent:'center'}}>
        <Text style={{fontFamily:font.display,fontSize:Math.round(size*.42),color:c.copper}}>J</Text>
      </Well>}
  </Raised>;
}
export function PageHeading({title,action,avatar:showAvatar=false}:{title:string;action?:React.ReactNode;avatar?:boolean}) {
  return <View style={s.between}>
    <View style={[s.row,{gap:12,flex:1}]}>
      {showAvatar&&<Avatar/>}
      <View style={{gap:2,flex:1,minWidth:0}}><T tone="muted" size={11} weight="bold" lines={1} fit style={{letterSpacing:1.1,textTransform:'uppercase'}}>{`${useGreeting()}, Jateen`}</T><T size={24} weight="display" style={{letterSpacing:-.4}}>{title}</T></View>
    </View>
    {action}
  </View>;
}
/** Content card: a softly raised metallic slate. `raised` uses the deeper hero "vault" plate. */
export function Card({children,style,raised=false}:{children:React.ReactNode;style?:ViewStyle;raised?:boolean}) {
  const c=useTheme();
  const flat=StyleSheet.flatten(style)??{};
  // A card given its own background keeps it (no gradient face).
  if(flat.backgroundColor){
    return <View style={[{borderColor:depth(c).card.border,borderWidth:1,borderRadius:20,boxShadow:depth(c).card.shadow},style]}>{children}</View>;
  }
  return <Raised kind={raised?'vault':'card'} style={[{borderRadius:20},style]}>{children}</Raised>;
}
export function IconTile({icon:Icon,color,size=36}:{icon:typeof X;color:string;size?:number}) {
  return <Raised kind="pad" style={{width:size,height:size,borderRadius:size>=50?16:12,alignItems:'center',justifyContent:'center'}}>
    <Icon size={Math.round(size*.5)} color={color} strokeWidth={1.9}/>
  </Raised>;
}
export function Segments<K extends string>({items,value,onChange,rounded=false}:{items:ReadonlyArray<{key:K;label:string;color?:string}>;value:K;onChange:(key:K)=>void;rounded?:boolean}) {
  const c=useTheme();
  const radius=rounded?50:8;
  const reduced=useReducedMotion();
  const index=items.findIndex(item=>item.key===value);
  const [width,setWidth]=useState(0);
  const [position]=useState(()=>new Animated.Value(Math.max(0,index)));
  // Same colour for every option → nothing to blend, so the slide can run on the native thread and stay smooth.
  const oneColor=items.every(item=>(item.color??c.edge)===(items[0].color??c.edge));
  // The highlighted pill glides to the chosen option and blends into its colour.
  useEffect(()=>{
    if(index<0)return;
    if(reduced){position.setValue(index);return;}
    Animated.spring(position,{toValue:index,useNativeDriver:nativeDriver&&oneColor,speed:20,bounciness:5}).start();
  },[index,reduced]);
  const gap=4,pad=4;
  const each=width>0?(width-pad*2-gap*(items.length-1))/items.length:0;
  const range=items.map((_,i)=>i);
  return <Well onLayout={event=>setWidth(event.nativeEvent.layout.width-2)} accessibilityRole="tablist"
    style={{flex:1,flexDirection:'row',gap,padding:pad,borderRadius:radius}}>
    {index>=0&&each>0&&<Animated.View pointerEvents="none" style={{position:'absolute',top:pad,bottom:pad,left:pad,width:each,borderRadius:radius,
      transform:[{translateX:items.length>1?position.interpolate({inputRange:range,outputRange:range.map(i=>i*(each+gap))}):0}]}}>
      <Raised kind="active" style={{flex:1,borderRadius:radius}}/>
    </Animated.View>}
    {items.map(item=><Pressable key={item.key} accessibilityRole="tab" accessibilityState={{selected:item.key===value}} onPress={()=>onChange(item.key)}
      style={{flex:1,minHeight:34,borderRadius:radius,alignItems:'center',justifyContent:'center',paddingHorizontal:3,
        backgroundColor:item.key===value&&each===0?c.raised:'transparent'}}>
      <T size={12} weight={item.key===value?'bold':'medium'} tone="muted" style={{textAlign:'center',...(item.key===value?{color:item.color??c.text}:null)}}>{item.label}</T>
    </Pressable>)}
  </Well>;
}
export const editColor=(theme:typeof dark)=>theme===dark?'#9DB4D0':'#2F5E86';
/** Payment rail accents: platinum UPI, cool slate OneCard, burnished copper HDFC CC. */
export function paymentColor(name:string,theme:typeof dark) {
  if(isDebitCardName(name))return theme===dark?'#A7D88B':'#3B671E';
  const palette=theme===dark?['#CBD5E1','#94A3B8','#D97E4A',theme.teal]:['#3A4150','#56627A','#B4592A',theme.teal];
  const index=['upi','onecard','hdfc cc','cash'].indexOf(name.trim().toLowerCase());
  return palette[index]??(theme===dark?'#B9C4D6':'#46505F');
}
export function PaymentTag({name}:{name:string}) {
  const color=paymentColor(name,useTheme());
  return <Well small style={{alignSelf:'flex-end',maxWidth:'100%',paddingHorizontal:8,paddingVertical:2,borderRadius:20}}>
    <T weight="medium" size={10} lines={1} style={{color}}>{name}</T>
  </Well>;
}
export function Button({children,onPress,kind='secondary',disabled=false,icon:Icon,style}:{children:React.ReactNode;onPress:()=>void;kind?:'primary'|'secondary'|'ghost'|'danger';disabled?:boolean;icon?:typeof X;style?:ViewStyle}) {
  const c=useTheme();
  const d=depth(c);
  const tone=kind==='primary'?'ink':kind==='danger'?'coral':kind==='ghost'?'accent':'text';
  const flat=StyleSheet.flatten(style)??{};
  const radius=flat.borderRadius??14;
  // Primary is brushed platinum; secondary and danger are tactile keycaps; ghost is plain text.
  const face=kind==='primary'?(flat.backgroundColor?null:d.fab.colors):kind==='ghost'?null:d.tactile.colors;
  return <PressScale accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed,hovered}: {pressed:boolean;hovered?:boolean})=>[s.button,{
    opacity:disabled?.48:pressed?.85:1,borderRadius:radius,backgroundColor:kind==='ghost'?(hovered?c.raised:'transparent'):'transparent',
    borderColor:kind==='ghost'?'transparent':kind==='danger'?c.coral+'55':kind==='primary'?'transparent':d.tactile.border,
    boxShadow:kind==='ghost'?undefined:kind==='primary'?d.fab.shadow:d.tactile.shadow},style]}>
    {face&&<LinearGradient pointerEvents="none" colors={face} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:radius}]}/>}
    {Icon&&<Icon size={16} color={c[tone]} strokeWidth={2}/>}<T size={13} weight="bold" tone={tone}>{children}</T>
  </PressScale>;
}
export function IconButton({icon:Icon,label,onPress,quiet=false,disabled=false,color}:{icon:typeof X;label:string;onPress:()=>void;quiet?:boolean;disabled?:boolean;color?:string}) {
  const c=useTheme();
  const d=depth(c).tactile;
  // A round tactile keycap; a colour tints its icon and edge.
  return <PressScale accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} scale={.92} style={({pressed}: {pressed:boolean})=>({width:42,height:42,borderRadius:21,borderWidth:1,
    borderColor:color?color+'55':quiet?'transparent':d.border,alignItems:'center',justifyContent:'center',
    boxShadow:quiet?undefined:pressed?depth(c).wellSm.shadow:d.shadow,backgroundColor:quiet?(pressed?c.raised:'transparent'):c.raised,opacity:disabled?.35:1})}>
    {!quiet&&<LinearGradient pointerEvents="none" colors={d.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:21}]}/>}
    <Icon size={17} color={color??c.muted} strokeWidth={color?2.1:1.8}/>
  </PressScale>;
}
export function Chip({label,selected,onPress,icon:Icon,color,tinted=false,singleLine=false}:{label:string;selected?:boolean;onPress:()=>void;icon?:typeof X;color?:string;tinted?:boolean;singleLine?:boolean}) {
  const c=useTheme();
  const d=depth(c);
  const accent=color??c.accent;
  const colored=selected||tinted;
  // Unselected chips are raised keycaps; the selected chip lights up with its accent edge.
  const face=selected?d.active:d.tactile;
  return <PressScale accessibilityRole="button" accessibilityState={{selected:!!selected}} onPress={onPress} style={({pressed}: {pressed:boolean})=>[s.chip,{flexShrink:singleLine?0:undefined,
    borderColor:selected?accent+'99':face.border,backgroundColor:c.raised,boxShadow:pressed?d.wellSm.shadow:face.shadow}]}>
    <LinearGradient pointerEvents="none" colors={face.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:50}]}/>
    {Icon&&<Icon size={14} color={colored?accent:c.muted}/>}
    <T size={12} lines={singleLine?1:undefined} style={colored?{color:accent}:undefined} tone="muted" weight={selected?'bold':'medium'}>{label}</T>
  </PressScale>;
}
export function PaymentMethodRow({methods,value,onChange,label='Payment methods',includeAll=false,tinted=true}:{
  methods:Method[];value:string;onChange:(id:string)=>void;label?:string;includeAll?:boolean;tinted?:boolean;
}) {
  const c=useTheme();
  return <ScrollView horizontal accessibilityLabel={label} keyboardShouldPersistTaps="handled" style={{width:'100%'}}
    contentContainerStyle={{alignItems:'center',gap:6,paddingBottom:3}}>
    {includeAll&&<Chip label="All" singleLine selected={!value} onPress={()=>onChange('')}/>}
    {methods.map(method=><Chip key={method.id} label={method.name} color={paymentColor(method.name,c)} tinted={tinted} singleLine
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
// Tracks open full screens so a screen that replaces another (Add → All logged, receipt → edit)
// appears at once instead of fading in over the Home screen.
let openScreens=0, lastScreenClosed=0;
/**
 * One native window that stays open while the app moves between its full screens (Add, All logged,
 * receipt, edit). On iPhone each separate window has to close before the next opens, which let the
 * Home screen flash in between; inside the host, screens just swap in place.
 */
const ScreenHost=createContext<((onClose:()=>void)=>void)|null>(null);
export function ScreenHostModal({children}:{children:React.ReactNode}) {
  const c=useTheme();
  const close=useRef<()=>void>(()=>{});
  const last=useRef<React.ReactNode>(null);
  if(children)last.current=children;
  const [register]=useState(()=>(onClose:()=>void)=>{close.current=onClose;});
  return <Modal visible={!!children} animationType="fade" onRequestClose={()=>close.current()} onDismiss={()=>{last.current=null;}}>
    <View style={{flex:1,backgroundColor:c.bg}}>
      <ScreenHost.Provider value={register}>{children??last.current}</ScreenHost.Provider>
    </View>
  </Modal>;
}
export const logo=require('../assets/logo.png');
/** Shown over the ledger when the app is in the app switcher. */
export function PrivacyCover() {
  const c=useTheme();
  return <View style={[StyleSheet.absoluteFill,{backgroundColor:c.bg,alignItems:'center',justifyContent:'center',gap:14}]}>
    <Image source={logo} accessible={false} style={{width:88,height:88,borderRadius:22}}/><T weight="display" size={22}>Ledgerbook</T>
  </View>;
}
export function FullScreen({children,onClose,header,footer,scrollEnabled=true,avoidKeyboard=false,enter='rise',toastBottom}:{children:React.ReactNode;onClose:()=>void;header?:React.ReactNode;footer?:React.ReactNode;scrollEnabled?:boolean;avoidKeyboard?:boolean;enter?:'rise'|'slideUp';toastBottom?:number}) {
  const c=useTheme();
  const covered=useContext(LedgerCovered);
  const inset=useSafeAreaInsets();
  const host=useContext(ScreenHost);
  const [replacing]=useState(()=>openScreens>0||Date.now()-lastScreenClosed<250);
  useEffect(()=>{if(host)return;openScreens++;return ()=>{openScreens--;lastScreenClosed=Date.now();};},[]);
  useEffect(()=>{host?.(onClose);},[host,onClose]);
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
  const screen=<SafeAreaView edges={['top','left','right']} style={[{flex:1,backgroundColor:c.bg},viewportStyle]}>
      <FadeIn offset={enter==='slideUp'?160:28} duration={enter==='slideUp'?420:320} style={{flex:1}}><KeyboardAvoidingView enabled={avoidKeyboard&&Platform.OS==='ios'} behavior={Platform.OS==='ios'?'padding':undefined}
        style={{flex:1}} accessibilityElementsHidden={covered} importantForAccessibility={covered?'no-hide-descendants':'auto'}>
        {header&&<View style={{width:'100%',maxWidth:520,alignSelf:'center',paddingHorizontal:16,paddingVertical:8}}>{header}</View>}
        <ScrollView scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={Platform.OS==='ios'&&!avoidKeyboard} contentContainerStyle={{flexGrow:1,width:'100%',maxWidth:520,alignSelf:'center',paddingHorizontal:16,paddingTop:8,paddingBottom:inset.bottom+(footer?75:16),gap:8}}>{children}</ScrollView>
        {footer}
        <EdgeBack onBack={onClose} enabled={!covered&&scrollEnabled}/>
        <ToastView bottom={inset.bottom+(toastBottom??(footer?96:24))}/>
      </KeyboardAvoidingView></FadeIn>
      {covered&&<PrivacyCover/>}
    </SafeAreaView>;
  if(host)return screen;
  return <Modal visible animationType={replacing?'none':'fade'} onRequestClose={onClose}>{screen}</Modal>;
}
export function Field({label,value,onChange,placeholder,secret=false,numeric=false,maxLength,style}:{label:string;value:string;onChange:(value:string)=>void;placeholder?:string;secret?:boolean;numeric?:boolean;maxLength?:number;style?:StyleProp<ViewStyle>}) {
  const c=useTheme();
  return <View style={[{gap:7},style]}><T size={12} tone="muted" weight="medium">{label}</T><TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
    placeholder={placeholder} placeholderTextColor={c.dim} secureTextEntry={secret} autoCapitalize="none" autoCorrect={false} keyboardType={numeric?'decimal-pad':'default'}
    maxLength={maxLength} style={{minHeight:46,borderRadius:14,borderWidth:1,borderColor:depth(c).well.border,backgroundColor:c.well,boxShadow:depth(c).well.shadow,color:c.text,paddingHorizontal:14,paddingVertical:10,fontFamily:font.regular,fontSize:14}}/></View>;
}
export function DateField({label,value,onChange,optional=false,onDismiss}:{label:string;value:string;onChange:(s:string)=>void;optional?:boolean;onDismiss?:()=>void}) {
  const [open,setOpen]=useState(!!onDismiss);
  const c=useTheme();
  const reveal=useContext(RevealContext);
  const toggle=()=>{
    if(!open){Keyboard.dismiss();reveal();}
    setOpen(!open);
  };
  if(Platform.OS==='web') return <View style={{gap:7,flex:1,minWidth:120}}>
    <T size={12} tone="muted" weight="medium">{label}</T>
    {React.createElement('input',{type:'date','aria-label':label,value,required:!optional,max:today(),onChange:(e:React.ChangeEvent<HTMLInputElement>)=>onChange(e.target.value),
      style:{height:46,minWidth:0,borderRadius:14,border:'1px solid '+depth(c).well.border,background:c.well,boxShadow:depth(c).well.shadow,color:c.text,padding:'0 12px',fontFamily:font.regular,colorScheme:c===dark?'dark':'light'}})}
  </View>;
  return <View style={{gap:7,flex:1}}><T size={12} tone="muted" weight="medium">{label}</T>
    {!onDismiss&&<Button onPress={toggle} icon={CalendarDays}>{validDate(value)?dateLabel(value,true):'Select date'}</Button>}
    {open&&<DateTimePicker value={new Date((validDate(value)?value:today())+'T12:00:00')} mode="date" maximumDate={new Date(today()+'T23:59:59')}
      display={Platform.OS==='ios'?'inline':'default'} themeVariant={c===dark?'dark':'light'} accentColor={c.copper}
      onLayout={()=>{if(!onDismiss)reveal();}}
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
/** Lets a field inside a scrolling sheet or screen ask to be brought into view (used by the date picker). */
const RevealContext=createContext<()=>void>(()=>{});
export function Sheet({title,children,onClose,wide=false}:{title:string;children:React.ReactNode;onClose:()=>void;wide?:boolean}) {
  const c=useTheme();
  const desktop=useMedium();
  const inset=useSafeAreaInsets();
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [reveal]=useState(()=>()=>setTimeout(()=>scroll.current?.scrollToEnd({animated:true}),80));
  return <Modal visible animationType="fade" transparent onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
    <View style={{flex:1,backgroundColor:'#000A',justifyContent:desktop?'center':'flex-end',alignItems:'center',padding:desktop?24:0,paddingTop:desktop?24:inset.top+8}}>
      <Pressable accessibilityLabel="Dismiss dialog" style={StyleSheet.absoluteFill} onPress={onClose}/>
      <SheetPanel style={{width:'100%',maxWidth:wide?700:510,maxHeight:'94%',backgroundColor:c.bg,borderColor:depth(c).vault.border,borderWidth:1,borderRadius:24,overflow:'hidden'}}>
        <LinearGradient pointerEvents="none" colors={depth(c).vault.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/>
        {!desktop&&<View style={{alignSelf:'center',width:38,height:5,borderRadius:3,marginTop:8,backgroundColor:c.edge}}/>}
        <View style={[s.between,{paddingHorizontal:20,paddingTop:desktop?13:6,paddingBottom:13,borderBottomWidth:1,borderBottomColor:c.border}]}>
          <T size={23} weight="display">{title}</T><IconButton icon={X} label="Close" onPress={onClose}/>
        </View>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          contentContainerStyle={{padding:20,paddingBottom:28,gap:16}}><RevealContext.Provider value={reveal}>{children}</RevealContext.Provider></ScrollView>
        <EdgeBack onBack={onClose} enabled={!desktop}/>
      </SheetPanel>
    </View>
    </KeyboardAvoidingView>
  </Modal>;
}
export const Empty=({title,detail,icon:Icon=CircleDollarSign,action}:{title:string;detail:string;icon?:typeof X;action?:React.ReactNode})=>{
  const c=useTheme();
  return <View style={{alignItems:'center',padding:32,gap:10}}><Well style={[s.iconBox,{width:48,height:48,borderRadius:16}]}><Icon color={c.copper} size={20}/></Well>
    <T size={18} weight="display" style={{textAlign:'center'}}>{title}</T><T size={13} tone="muted" style={{textAlign:'center'}}>{detail}</T>{action}</View>;
};
export const Busy=()=>{const c=useTheme();return <ActivityIndicator color={c.accent} style={{margin:32}}/>;};
export function Notice({children,onRetry}:{children:string;onRetry?:()=>void}) {
  const c=useTheme();
  return <View accessibilityRole="alert" style={[s.between,{padding:12,borderWidth:1,borderColor:c.coral+'55',backgroundColor:c.coral+'12',borderRadius:14,gap:10}]}>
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
