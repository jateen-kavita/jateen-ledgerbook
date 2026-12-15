import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Animated,Easing,Platform,TextInput,View} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {IOSOutputFormat,AudioQuality,requestRecordingPermissionsAsync,setAudioModeAsync,useAudioRecorder,useAudioRecorderState,type RecordingOptions} from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import {LinearGradient} from 'expo-linear-gradient';
import {CalendarDays,Camera,CheckCircle2,ImageIcon,Info,MessageCircleQuestion,Mic,PenLine,Search,ShieldCheck,Sparkles,Square} from 'lucide-react-native';
import type {EntryDraft} from '../shared/ledger';
import type {AskAnswer} from '../shared/ask';
import {ApiError,errorText,type LedgerClient} from './client';
import {playSound} from './sounds';
import {Button,Card,FadeIn,Label,Notice,PressScale,Segments,T,dark,font,s,stagger,useReducedMotion,useTheme} from './ui';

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

// Voice notes: 16 kHz mono WAV on iPhone (small, and a format Gemini reads directly), at most 30 seconds.
const maxSeconds=30;
const voiceOptions:RecordingOptions={
  extension:'.wav',sampleRate:16000,numberOfChannels:1,bitRate:256000,
  ios:{extension:'.wav',outputFormat:IOSOutputFormat.LINEARPCM,audioQuality:AudioQuality.HIGH,linearPCMBitDepth:16,linearPCMIsBigEndian:false,linearPCMIsFloat:false},
  android:{extension:'.m4a',outputFormat:'mpeg4',audioEncoder:'aac'},
  web:{mimeType:'audio/webm'},
};
const voiceType=Platform.OS==='ios'?'audio/wav':Platform.OS==='android'?'audio/mp4':'audio/webm';
async function readBase64(uri:string) {
  if(Platform.OS!=='web')return FileSystem.readAsStringAsync(uri,{encoding:FileSystem.EncodingType.Base64});
  const blob=await (await fetch(uri)).blob();
  return new Promise<string>((done,fail)=>{const reader=new FileReader();reader.onload=()=>done(String(reader.result).split(',')[1]??'');reader.onerror=fail;reader.readAsDataURL(blob);});
}
/** Small mic inside the text box: tap to speak, tap again to stop. The recording is sent to Gemini, which logs what was said. */
function useVoiceNote({onRecorded,onError}:{onRecorded:(audio:{data:string;mimeType:string})=>Promise<void>;onError:(message:string)=>void}) {
  const recorder=useAudioRecorder(voiceOptions);
  const status=useAudioRecorderState(recorder,250);
  const [recording,setRecording]=useState(false);
  const [sending,setSending]=useState(false);
  const limit=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>()=>{if(limit.current)clearTimeout(limit.current);},[]);
  async function start() {
    try{
      const permission=await requestRecordingPermissionsAsync();
      if(!permission.granted){onError('Allow microphone access in iPhone Settings to speak an expense.');return;}
      await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      limit.current=setTimeout(()=>void stop(),maxSeconds*1000);
    }catch(error){onError(errorText(error));setRecording(false);}
  }
  async function stop() {
    if(limit.current){clearTimeout(limit.current);limit.current=null;}
    setRecording(false);setSending(true);
    try{
      await recorder.stop();
      await setAudioModeAsync({allowsRecording:false,playsInSilentMode:false}).catch(()=>{});
      if(!recorder.uri)throw new Error('Nothing was recorded. Try again.');
      await onRecorded({data:await readBase64(recorder.uri),mimeType:voiceType});
    }catch(error){onError(errorText(error));}
    finally{setSending(false);}
  }
  return {recording,sending,seconds:Math.floor((status.durationMillis??0)/1000),toggle:()=>void (recording?stop():start())};
}
function MicButton({recording,sending,disabled,onPress}:{recording:boolean;sending:boolean;disabled:boolean;onPress:()=>void}) {
  const c=useTheme();
  const reduced=useReducedMotion();
  const [pulse]=useState(()=>new Animated.Value(0));
  useEffect(()=>{
    if(!recording||reduced){pulse.setValue(0);return;}
    const loop=Animated.loop(Animated.timing(pulse,{toValue:1,duration:1100,easing:Easing.out(Easing.quad),useNativeDriver:Platform.OS!=='web'}));
    loop.start();
    return ()=>loop.stop();
  },[recording,reduced]);
  const color=recording?c.coral:c.netFlow;
  return <View style={{width:40,height:40,alignItems:'center',justifyContent:'center'}}>
    {recording&&<Animated.View pointerEvents="none" style={{position:'absolute',width:40,height:40,borderRadius:20,backgroundColor:color+'55',
      opacity:pulse.interpolate({inputRange:[0,1],outputRange:[.9,0]}),transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[.8,1.6]})}]}}/>}
    <PressScale accessibilityRole="button" accessibilityLabel={recording?'Stop recording':'Speak an expense'} disabled={disabled||sending} onPress={onPress} scale={.9}
      style={{width:36,height:36,borderRadius:18,alignItems:'center',justifyContent:'center',
        backgroundColor:recording?color:color+'26',borderWidth:1,borderColor:color+'88',opacity:disabled&&!recording?.5:1}}>
      {sending?<ActivityIndicator size="small" color={color}/>:recording?<Square size={13} color={dark.ink} fill={dark.ink}/>:<Mic size={18} color={color} strokeWidth={2.2}/>}
    </PressScale>
  </View>;
}

const steps=[
  {icon:PenLine,title:'Speak, type or scan',detail:'Say it, write a few words, or use a bill or UPI screenshot.'},
  {icon:Sparkles,title:'AI logs it for you',detail:'Amount, merchant, category, payment method, bank and a note.'},
  {icon:CheckCircle2,title:'See it logged',detail:'Anything off? Fix it from Transactions like any entry.'},
];

/** The "Log with AI" tab: a note or a photo of a bill / UPI screenshot becomes a pre-filled entry to review. */
type Answer=AskAnswer&{question?:string};
/** The answer to an "Ask" question: what was asked, the exact answer, the period and the matching entries. */
function AnswerCard({answer,onOpenEntry}:{answer:Answer;onOpenEntry:(id:string)=>void}) {
  const c=useTheme();
  const color=answer.understood?c.netFlow:c.muted;
  return <FadeIn offset={10}><Card style={{padding:14,gap:10,borderColor:color+'66'}}>
    {!!answer.question&&<View style={[s.row,{gap:6,alignItems:'flex-start'}]}><MessageCircleQuestion size={14} color={c.dim} style={{marginTop:2}}/>
      <T size={12} tone="muted" style={{flex:1,fontStyle:'italic'}}>“{answer.question}”</T></View>}
    <View style={[s.row,{gap:10,alignItems:'flex-start'}]}>
      <View style={{width:32,height:32,borderRadius:10,alignItems:'center',justifyContent:'center',backgroundColor:color+'22',borderWidth:1,borderColor:color+'55'}}>
        {answer.understood?<Sparkles size={16} color={color}/>:<Info size={16} color={color}/>}
      </View>
      <View style={{flex:1,gap:4}}>
        <T size={16} weight="bold">{answer.answer}</T>
        {!!answer.detail&&<T size={12} tone="muted">{answer.detail}</T>}
      </View>
    </View>
    {!!answer.period&&<View style={[s.row,{gap:5,alignSelf:'flex-start',paddingHorizontal:8,paddingVertical:3,borderRadius:12,backgroundColor:c.raised,borderWidth:1,borderColor:c.border}]}>
      <CalendarDays size={12} color={c.muted}/><T size={11} tone="muted">{answer.period}</T></View>}
    {answer.items.length>0&&<View style={{borderTopWidth:1,borderTopColor:c.border,paddingTop:4}}>
      {answer.items.map(item=><PressScale key={item.id+item.amount} accessibilityRole="button" onPress={()=>onOpenEntry(item.id)} scale={.98}
        style={({pressed}:{pressed:boolean})=>[s.between,{paddingVertical:8,paddingHorizontal:4,borderRadius:8,backgroundColor:pressed?c.raised:'transparent'}]}>
        <View style={{flex:1,gap:1}}><T size={13} weight="medium" lines={1}>{item.title}</T><T size={11} tone="muted" weight="mono">{item.date}</T></View>
        <T size={13} weight="bold" tone={item.tone==='in'?'teal':item.tone==='out'?'coral':'muted'}>{item.amount}</T>
      </PressScale>)}
    </View>}
  </Card></FadeIn>;
}

export function AiScreen({client,onDraft,onOpenEntry}:{client:LedgerClient;onDraft:(draft:AiDraft)=>Promise<void>;onOpenEntry:(id:string)=>void}) {
  const c=useTheme();
  const [text,setText]=useState('');
  const [busy,setBusy]=useState<'text'|'photo'|'voice'|null>(null);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState<(()=>void)|null>(null);
  const [mode,setMode]=useState<'log'|'ask'>('log');
  const [answer,setAnswer]=useState<Answer|null>(null);
  const modeRef=useRef(mode);modeRef.current=mode;
  const voice=useVoiceNote({onError:setError,onRecorded:audio=>modeRef.current==='ask'?ask({audio}):send({audio},'voice')});
  function showError(error:unknown,tryAgain?:()=>void) {
    setError(errorText(error));
    if(tryAgain&&error instanceof ApiError&&[0,429,500,502,503,504].includes(error.status))setRetry(()=>tryAgain);
    playSound('error');
  }
  async function ask(payload:{text?:string;audio?:{data:string;mimeType:string}}) {
    setBusy(payload.audio?'voice':'text');setError('');setRetry(null);
    try{setAnswer(await client.call<Answer>('ai/ask','POST',payload));setText('');playSound('done');}
    catch(error){showError(error,()=>void ask(payload));}
    finally{setBusy(null);}
  }
  async function send(payload:{text?:string;image?:{data:string;mimeType:string};audio?:{data:string;mimeType:string}},kind:'text'|'photo'|'voice') {
    setBusy(kind);setError('');setRetry(null);
    try{
      const draft=await client.call<AiDraft>('ai/draft','POST',payload).catch(error=>{
        showError(error,()=>void send(payload,kind));
        return null;
      });
      if(draft){await onDraft(draft);setText('');}
    }catch(error){showError(error);}
    finally{setBusy(null);}
  }
  async function pick(camera:boolean) {
    if(busy)return;
    setError('');setRetry(null);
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
      <T size={24} weight="display" style={{letterSpacing:-.5}}>{mode==='log'?'Log expenses in seconds':'Ask about your money'}</T>
      <T size={13} tone="muted">{mode==='log'
        ?'Speak or type a payment in your own words, or scan a bill. AI logs it straight to your ledger and shows you the confirmation.'
        :'Ask about your spending, income, balances or cards. Numbers are calculated from your own ledger, so they’re always exact.'}</T>
    </LinearGradient></FadeIn>

    <FadeIn delay={stagger(1,70)}><Card style={{padding:14,gap:12}}>
      <View style={{flexDirection:'row'}}>
        <Segments rounded value={mode} onChange={next=>{if(busy||voice.recording)return;setMode(next);setError('');setRetry(null);}}
          items={[{key:'log',label:'Log an expense',color:c.netFlow},{key:'ask',label:'Ask a question',color:c.netFlow}]}/>
      </View>
      <View>
        <TextInput accessibilityLabel={mode==='log'?'Describe the transaction':'Ask a question'} value={voice.recording||voice.sending?'':text}
          onChangeText={next=>{setText(next);setError('');setRetry(null);}} editable={!busy&&!voice.recording} multiline maxLength={500}
          placeholder={voice.recording||voice.sending?'':mode==='log'?'Describe the payment, or tap the mic to speak':'e.g. How much did I spend in December?'} placeholderTextColor={c.dim} textAlignVertical="top"
          style={{minHeight:92,padding:12,paddingRight:52,borderRadius:12,borderWidth:1,borderColor:voice.recording?c.coral+'99':text?c.netFlow+'88':c.border,
            backgroundColor:c.raised,color:c.text,fontFamily:font.regular,fontSize:15}}/>
        {(voice.recording||voice.sending)&&<View pointerEvents="none" style={{position:'absolute',left:14,top:12,right:56,gap:3}}>
          <T size={14} weight="bold" style={{color:voice.recording?c.coral:c.text}}>{voice.recording?`Listening… 0:${String(voice.seconds).padStart(2,'0')}`:mode==='log'?'Logging what you said…':'Working out the answer…'}</T>
          {voice.recording&&<T size={12} tone="muted">Speak naturally, then tap ■ to stop.</T>}
        </View>}
        <View style={{position:'absolute',right:6,bottom:6}}>
          <MicButton recording={voice.recording} sending={voice.sending} disabled={!!busy&&busy!=='voice'}
            onPress={()=>{setError('');setRetry(null);voice.toggle();}}/>
        </View>
      </View>
      <Button kind="primary" icon={mode==='log'?Sparkles:Search} disabled={!!busy||voice.recording||!text.trim()}
        onPress={()=>void (mode==='log'?send({text:text.trim()},'text'):ask({text:text.trim()}))}>
        {busy==='text'?(mode==='log'?'Logging…':'Working it out…'):mode==='log'?'Log it':'Ask'}
      </Button>
      {mode==='ask'&&<T size={11} tone="dim">Ask about totals, merchants, categories, bank balances or credit cards, for any period.</T>}
    </Card></FadeIn>

    {mode==='ask'&&error&&<Notice onRetry={busy||voice.recording?undefined:retry??undefined}>{error}</Notice>}
    {mode==='ask'&&answer&&<AnswerCard answer={answer} onOpenEntry={onOpenEntry}/>}
    {mode==='log'&&<FadeIn delay={stagger(2,70)} style={{gap:10}}>
      <View style={[s.row,{gap:8}]}>
        <View style={{flex:1,height:1,backgroundColor:c.border}}/><T size={11} tone="muted">or scan a receipt</T><View style={{flex:1,height:1,backgroundColor:c.border}}/>
      </View>
      <View style={{flexDirection:'row',gap:10}}>
        {Platform.OS!=='web'&&scan(Camera,'Take photo','Bill or receipt',()=>void pick(true),c.teal)}
        {scan(ImageIcon,'Choose from Photos','UPI screenshot or bill',()=>void pick(false),c.accent)}
      </View>
      {busy==='photo'&&<View style={[s.row,{gap:8,justifyContent:'center',paddingVertical:4}]}><ActivityIndicator color={c.accent}/><T size={13} tone="muted">Reading the photo and logging it…</T></View>}
      {error&&<Notice onRetry={busy||voice.recording?undefined:retry??undefined}>{error}</Notice>}
    </FadeIn>}

    {mode==='log'&&<FadeIn delay={stagger(3,70)}><Card style={{padding:14,gap:12}}>
      <Label>How it works</Label>
      {steps.map(({icon:Icon,title,detail},index)=><View key={title} style={[s.row,{gap:12,alignItems:'flex-start'}]}>
        <View style={{width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:c.raised,borderWidth:1,borderColor:c.border}}>
          <T size={12} weight="bold" tone="accent">{index+1}</T>
        </View>
        <View style={{flex:1,gap:2}}><View style={[s.row,{gap:6}]}><Icon size={14} color={c.muted}/><T size={13} weight="bold">{title}</T></View><T size={12} tone="muted">{detail}</T></View>
      </View>)}
    </Card></FadeIn>}

    <View style={[s.row,{gap:8,alignItems:'flex-start',paddingHorizontal:2}]}>
      <ShieldCheck size={14} color={c.dim}/>
      <T size={11} tone="dim" style={{flex:1}}>AI is in beta and can make mistakes, so check your entries now and then. Your voice note, text or photo, plus the names of your categories, payment methods and banks, are sent to Google Gemini to read it. Your transactions stay on your own server.</T>
    </View>
  </View>;
}
