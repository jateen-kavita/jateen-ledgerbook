import React,{useState} from 'react';
import {ActivityIndicator,Platform,TextInput,View} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import {LinearGradient} from 'expo-linear-gradient';
import {Camera,CheckCircle2,ImageIcon,PenLine,ShieldCheck,Sparkles} from 'lucide-react-native';
import type {EntryDraft} from '../shared/ledger';
import {errorText,type LedgerClient} from './client';
import {Button,Card,FadeIn,Label,Notice,PressScale,T,dark,font,s,stagger,useTheme} from './ui';

export type AiDraft=EntryDraft;

/** Shrinks a photo to at most 1280 px wide as a JPEG so it uploads quickly (HEIC and PNG become JPEG too). */
async function prepare(asset:ImagePicker.ImagePickerAsset) {
  const context=ImageManipulator.manipulate(asset.uri);
  if(asset.width>1280)context.resize({width:1280});
  const image=await context.renderAsync();
  const saved=await image.saveAsync({format:SaveFormat.JPEG,compress:.6,base64:true});
  if(!saved.base64)throw new Error('Could not read that photo.');
  return {data:saved.base64,mimeType:'image/jpeg'};
}

const examples=['450rs Swiggy on HDFC CC for chicken and naan','Salary ₹45,000 credited to HDFC','Moved ₹10,000 from HDFC to ICICI','Paid HDFC CC bill ₹15,000 from HDFC'];
const steps=[
  {icon:PenLine,title:'Describe or scan',detail:'A few words, a bill or a UPI screenshot.'},
  {icon:Sparkles,title:'AI logs it for you',detail:'Amount, merchant, category, payment method, bank and a note.'},
  {icon:CheckCircle2,title:'See it logged',detail:'Anything off? Fix it from Transactions like any entry.'},
];

/** The "Log with AI" tab: a note or a photo of a bill / UPI screenshot becomes a pre-filled entry to review. */
export function AiScreen({client,onDraft}:{client:LedgerClient;onDraft:(draft:AiDraft)=>Promise<void>}) {
  const c=useTheme();
  const [text,setText]=useState('');
  const [busy,setBusy]=useState<'text'|'photo'|null>(null);
  const [error,setError]=useState('');
  async function send(payload:{text?:string;image?:{data:string;mimeType:string}},kind:'text'|'photo') {
    setBusy(kind);setError('');
    try{
      const draft=await client.call<AiDraft>('ai/draft','POST',payload);
      await onDraft(draft);setText('');
    }catch(error){setError(errorText(error));}
    finally{setBusy(null);}
  }
  async function pick(camera:boolean) {
    if(busy)return;
    setError('');
    try{
      if(camera){
        const permission=await ImagePicker.requestCameraPermissionsAsync();
        if(!permission.granted){setError('Allow camera access in iPhone Settings to photograph a bill.');return;}
      }
      const options:ImagePicker.ImagePickerOptions={mediaTypes:['images'],quality:1,allowsEditing:false};
      const result=camera?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options);
      if(result.canceled||!result.assets[0])return;
      setBusy('photo');
      const image=await prepare(result.assets[0]);
      await send({image,...(text.trim()?{text:text.trim()}:{})},'photo');
    }catch(error){setError(errorText(error));setBusy(null);}
  }
  const scan=(icon:typeof Camera,label:string,detail:string,onPress:()=>void,color:string)=>{
    const Icon=icon;
    return <PressScale accessibilityRole="button" disabled={!!busy} onPress={onPress}
      style={({pressed}:{pressed:boolean})=>[{flex:1,gap:10,padding:14,minHeight:112,borderRadius:16,borderWidth:1,borderColor:color+'66',
        backgroundColor:color+(pressed?'30':'16'),opacity:busy&&busy!=='photo'?.5:1}]}>
      <View style={{width:40,height:40,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:color+'26',borderWidth:1,borderColor:color+'55'}}>
        <Icon size={20} color={color}/>
      </View>
      <View style={{gap:2}}><T size={14} weight="bold" style={{color}}>{label}</T><T size={11} tone="muted">{detail}</T></View>
    </PressScale>;
  };
  return <View style={{gap:16}}>
    <FadeIn><LinearGradient colors={c===dark?['#2B2240','#1E1B26',c.surface]:['#EEE6FF','#F6F1FF',c.surface]} start={{x:0,y:0}} end={{x:1,y:1}}
      style={{borderRadius:18,borderWidth:1,borderColor:c.netFlow+'55',padding:18,gap:10}}>
      <View style={[s.row,{gap:8}]}>
        <View style={{width:36,height:36,borderRadius:11,alignItems:'center',justifyContent:'center',backgroundColor:c.netFlow+'2E',borderWidth:1,borderColor:c.netFlow+'66'}}>
          <Sparkles size={19} color={c.netFlow}/>
        </View>
        <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:10,backgroundColor:c.netFlow}}><T size={10} weight="bold" tone="ink">POWERED BY GEMINI</T></View>
        <View style={{paddingHorizontal:7,paddingVertical:2,borderRadius:10,borderWidth:1,borderColor:c.netFlow}}><T size={10} weight="bold" tone="netFlow">BETA</T></View>
      </View>
      <T size={24} weight="display" style={{letterSpacing:-.5}}>Log expenses in seconds</T>
      <T size={13} tone="muted">Describe a payment in your own words or scan a bill. AI logs it straight to your ledger and shows you the confirmation.</T>
    </LinearGradient></FadeIn>

    <FadeIn delay={stagger(1,70)}><Card style={{padding:14,gap:12}}>
      <Label>Describe it</Label>
      <TextInput accessibilityLabel="Describe the transaction" value={text} onChangeText={setText} editable={!busy} multiline maxLength={500}
        placeholder="e.g. 450rs paid for Swiggy using HDFC CC for chicken and naan" placeholderTextColor={c.dim} textAlignVertical="top"
        style={{minHeight:92,padding:12,borderRadius:12,borderWidth:1,borderColor:text?c.netFlow+'88':c.border,backgroundColor:c.raised,color:c.text,fontFamily:font.regular,fontSize:15}}/>
      <View style={[s.wrap,{gap:6}]}>{examples.map(example=><PressScale key={example} accessibilityRole="button" disabled={!!busy} onPress={()=>setText(example)}
        style={{paddingHorizontal:10,paddingVertical:6,borderRadius:16,borderWidth:1,borderColor:c.border,backgroundColor:c.raised}}>
        <T size={11} tone="muted">{example}</T>
      </PressScale>)}</View>
      <Button kind="primary" icon={Sparkles} disabled={!!busy||!text.trim()} onPress={()=>void send({text:text.trim()},'text')}>
        {busy==='text'?'Logging…':'Log it'}
      </Button>
    </Card></FadeIn>

    <FadeIn delay={stagger(2,70)} style={{gap:10}}>
      <View style={[s.row,{gap:8}]}>
        <View style={{flex:1,height:1,backgroundColor:c.border}}/><T size={11} tone="muted">or scan a receipt</T><View style={{flex:1,height:1,backgroundColor:c.border}}/>
      </View>
      <View style={{flexDirection:'row',gap:10}}>
        {Platform.OS!=='web'&&scan(Camera,'Take photo','Bill or receipt',()=>void pick(true),c.teal)}
        {scan(ImageIcon,'Choose from Photos','UPI screenshot or bill',()=>void pick(false),c.accent)}
      </View>
      {busy==='photo'&&<View style={[s.row,{gap:8,justifyContent:'center',paddingVertical:4}]}><ActivityIndicator color={c.accent}/><T size={13} tone="muted">Reading the photo and logging it…</T></View>}
      {error&&<Notice>{error}</Notice>}
    </FadeIn>

    <FadeIn delay={stagger(3,70)}><Card style={{padding:14,gap:12}}>
      <Label>How it works</Label>
      {steps.map(({icon:Icon,title,detail},index)=><View key={title} style={[s.row,{gap:12,alignItems:'flex-start'}]}>
        <View style={{width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:c.raised,borderWidth:1,borderColor:c.border}}>
          <T size={12} weight="bold" tone="accent">{index+1}</T>
        </View>
        <View style={{flex:1,gap:2}}><View style={[s.row,{gap:6}]}><Icon size={14} color={c.muted}/><T size={13} weight="bold">{title}</T></View><T size={12} tone="muted">{detail}</T></View>
      </View>)}
    </Card></FadeIn>

    <View style={[s.row,{gap:8,alignItems:'flex-start',paddingHorizontal:2}]}>
      <ShieldCheck size={14} color={c.dim}/>
      <T size={11} tone="dim" style={{flex:1}}>AI is in beta and can make mistakes, so check your entries now and then. Your note or photo, plus the names of your categories, payment methods and banks, are sent to Google Gemini to read it. Your transactions stay on your own server.</T>
    </View>
  </View>;
}
