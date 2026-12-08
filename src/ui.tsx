import React,{createContext,useContext,useState} from 'react';
import type {StyleProp} from 'react-native';
import {ActivityIndicator,Modal,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions,type TextStyle,type ViewStyle} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import {ArrowDownLeft,ArrowUpRight,ArrowLeftRight,CalendarDays,ChevronRight,CircleDollarSign,CreditCard,Fuel,HeartPulse,Plane,ShoppingBag,ShoppingBasket,Utensils,X,Zap} from 'lucide-react-native';
import {dateLabel,today,validDate,type Entry} from '../shared/ledger';

export const dark={bg:'#111315',side:'#151719',surface:'#191C20',raised:'#21252B',border:'#2B3037',edge:'#373B43',
  text:'#F3EFEA',muted:'#A2A7B0',dim:'#858B95',accent:'#FFB596',copper:'#D9825B',teal:'#6FD7D2',coral:'#FFB4AB',ink:'#25140D'};
export const light={bg:'#F5F3F0',side:'#F0EDE8',surface:'#FFFEFC',raised:'#F1EFED',border:'#E2DCD5',edge:'#CFC7BE',
  text:'#211C18',muted:'#615B55',dim:'#6C655E',accent:'#8F4224',copper:'#DF9473',teal:'#006E69',coral:'#9D352D',ink:'#25140D'};
export const Theme=createContext(dark);
export const useTheme=()=>useContext(Theme);
export const useWide=()=>useWindowDimensions().width>=960;
export const useMedium=()=>useWindowDimensions().width>=710;
export const font={regular:'Geist',medium:'GeistMedium',bold:'GeistBold',display:'SpaceBold',mono:'GeistMono'};
type Tone='text'|'muted'|'dim'|'accent'|'teal'|'coral'|'ink';
export function T({children,size=14,tone='text',weight='regular',style,lines}:{children:React.ReactNode;size?:number;tone?:Tone;weight?:keyof typeof font;style?:TextStyle;lines?:number}) {
  const theme=useTheme();
  return <Text numberOfLines={lines} style={[{color:theme[tone],fontSize:size,fontFamily:font[weight],lineHeight:Math.ceil(size*1.25)},style]}>{children}</Text>;
}
export const Label=({children,tone='muted'}:{children:React.ReactNode;tone?:Tone})=><T tone={tone} size={11} weight="bold" style={{letterSpacing:1.45,textTransform:'uppercase'}}>{children}</T>;
export function Card({children,style}:{children:React.ReactNode;style?:ViewStyle}) {
  const c=useTheme();
  return <View style={[{backgroundColor:c.surface,borderColor:c.border,borderWidth:1,borderRadius:16},style]}>{children}</View>;
}
export function Button({children,onPress,kind='secondary',disabled=false,icon:Icon,style}:{children:React.ReactNode;onPress:()=>void;kind?:'primary'|'secondary'|'ghost'|'danger';disabled?:boolean;icon?:typeof X;style?:ViewStyle}) {
  const c=useTheme();
  const tone=kind==='primary'?'ink':kind==='danger'?'coral':kind==='ghost'?'accent':'text';
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed,hovered}: {pressed:boolean;hovered?:boolean})=>[s.button,{
    opacity:disabled?.48:pressed?.72:1,backgroundColor:kind==='primary'?c.copper:kind==='ghost'?(hovered?c.raised:'transparent'):hovered?c.raised:c.surface,
    borderColor:kind==='primary'?'transparent':kind==='ghost'?'transparent':c.border},style]}>
    {Icon&&<Icon size={16} color={c[tone]} strokeWidth={2}/>}<T size={13} weight="bold" tone={tone}>{children}</T>
  </Pressable>;
}
export function IconButton({icon:Icon,label,onPress,quiet=false}:{icon:typeof X;label:string;onPress:()=>void;quiet?:boolean}) {
  const c=useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({pressed,hovered}: {pressed:boolean;hovered?:boolean})=>({width:42,height:42,borderRadius:11,borderWidth:1,borderColor:quiet?'transparent':c.border,alignItems:'center',justifyContent:'center',backgroundColor:pressed||hovered?c.raised:quiet?'transparent':c.surface})}>
    <Icon size={17} color={c.muted} strokeWidth={1.7}/>
  </Pressable>;
}
export function Chip({label,selected,onPress,icon:Icon}:{label:string;selected?:boolean;onPress:()=>void;icon?:typeof X}) {
  const c=useTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{selected:!!selected}} onPress={onPress} style={({pressed,hovered}: {pressed:boolean;hovered?:boolean})=>[s.chip,{opacity:pressed?.7:1,borderColor:selected?c.copper:c.border,backgroundColor:selected?c.copper+'20':hovered?c.raised:c.surface}]}>
    {Icon&&<Icon size={14} color={selected?c.accent:c.muted}/>}<T size={12} tone={selected?'accent':'muted'} weight="medium">{label}</T>
  </Pressable>;
}
export function Field({label,value,onChange,placeholder,secret=false,numeric=false,maxLength,style}:{label:string;value:string;onChange:(value:string)=>void;placeholder?:string;secret?:boolean;numeric?:boolean;maxLength?:number;style?:StyleProp<ViewStyle>}) {
  const c=useTheme();
  return <View style={[{gap:7},style]}><T size={12} tone="muted" weight="medium">{label}</T><TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
    placeholder={placeholder} placeholderTextColor={c.dim} secureTextEntry={secret} autoCapitalize="none" autoCorrect={false} keyboardType={numeric?'decimal-pad':'default'}
    maxLength={maxLength} style={{minHeight:44,borderRadius:10,borderWidth:1,borderColor:c.border,backgroundColor:c.raised,color:c.text,paddingHorizontal:12,paddingVertical:10,fontFamily:font.regular,fontSize:14}}/></View>;
}
export function DateField({label,value,onChange,optional=false}:{label:string;value:string;onChange:(s:string)=>void;optional?:boolean}) {
  const [open,setOpen]=useState(false);
  const c=useTheme();
  if(Platform.OS==='web') return <View style={{gap:7,flex:1,minWidth:120}}>
    <T size={12} tone="muted" weight="medium">{label}</T>
    {React.createElement('input',{type:'date','aria-label':label,value,required:!optional,max:today(),onChange:(e:React.ChangeEvent<HTMLInputElement>)=>onChange(e.target.value),
      style:{height:44,minWidth:0,borderRadius:10,border:'1px solid '+c.border,background:c.raised,color:c.text,padding:'0 12px',fontFamily:font.regular,colorScheme:c===dark?'dark':'light'}})}
  </View>;
  return <View style={{gap:7,flex:1}}><T size={12} tone="muted" weight="medium">{label}</T>
    <Button onPress={()=>setOpen(!open)} icon={CalendarDays}>{validDate(value)?dateLabel(value,true):'Select date'}</Button>
    {open&&<DateTimePicker value={new Date((validDate(value)?value:today())+'T12:00:00')} mode="date" maximumDate={new Date(today()+'T23:59:59')}
      onChange={(_,date)=>{if(Platform.OS==='android')setOpen(false);if(date){const day=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');onChange(day);}}}/>}
    {open&&Platform.OS==='ios'&&<Button onPress={()=>setOpen(false)}>Done</Button>}
  </View>;
}
export function Sheet({title,children,onClose,wide=false}:{title:string;children:React.ReactNode;onClose:()=>void;wide?:boolean}) {
  const c=useTheme();
  const desktop=useMedium();
  return <Modal visible animationType="none" transparent onRequestClose={onClose}>
    <View style={{flex:1,backgroundColor:'#000A',justifyContent:desktop?'center':'flex-end',alignItems:'center',padding:desktop?24:0}}>
      <Pressable accessibilityLabel="Dismiss dialog" style={StyleSheet.absoluteFill} onPress={onClose}/>
      <View accessibilityViewIsModal style={{width:'100%',maxWidth:wide?700:510,maxHeight:desktop?'94%':'94%',backgroundColor:c.bg,borderColor:c.border,borderWidth:1,borderRadius:desktop?20:24,overflow:'hidden'}}>
        <View style={[s.between,{paddingHorizontal:20,paddingTop:13,paddingBottom:13,borderBottomWidth:1,borderBottomColor:c.border}]}>
          <T size={23} weight="display">{title}</T><IconButton icon={X} label="Close" onPress={onClose}/>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,paddingBottom:28,gap:16}}>{children}</ScrollView>
      </View>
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
export const categoryIcons:Record<string,typeof X>={Food:Utensils,Groceries:ShoppingBasket,Petrol:Fuel,Bills:Zap,Health:HeartPulse,Travel:Plane,Shopping:ShoppingBag};
export const entryIcon=(entry:Entry,category?:string)=>entry.kind==='transfer'?ArrowLeftRight:entry.kind==='credit'||entry.kind==='refund'?ArrowDownLeft:entry.kind==='settlement'?CreditCard:categoryIcons[category??'']??ArrowUpRight;
export const EntryChevron=()=>{const c=useTheme();return <ChevronRight size={16} color={c.dim}/>;};
export const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  wrap:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},
  button:{minHeight:42,paddingVertical:9,paddingHorizontal:14,borderWidth:1,borderRadius:10,justifyContent:'center',alignItems:'center',flexDirection:'row',gap:7},
  chip:{minHeight:34,paddingHorizontal:11,paddingVertical:6,borderRadius:8,borderWidth:1,flexDirection:'row',alignItems:'center',gap:6},
  iconBox:{width:40,height:40,borderRadius:10,alignItems:'center',justifyContent:'center'},
});
