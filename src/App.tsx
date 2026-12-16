import React,{useEffect,useRef,useState} from 'react';
import {Animated,Platform,Pressable,RefreshControl,ScrollView,StyleSheet,View,useColorScheme} from 'react-native';
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {GlassView,isGlassEffectAPIAvailable,isLiquidGlassAvailable} from 'expo-glass-effect';
import {BlurView} from 'expo-blur';
import {LinearGradient} from 'expo-linear-gradient';
import {ArrowLeft,BookOpen,CalendarDays,House,Landmark,Plus,ReceiptText,RefreshCw,Settings as SettingsIcon,ShieldCheck,Sparkles} from 'lucide-react-native';
import {dateLabel,entryFromDraft,today,type Entry,type Filters,type Kind} from '../shared/ledger';
import * as Crypto from 'expo-crypto';
import {Auth} from './Auth';
import {Dashboard,SpendingCategory,type SpendingCategorySelection} from './Dashboard';
import {EntryEditor} from './EntryEditor';
import {Accounts,Transactions} from './LedgerScreens';
import {exportCsv,Receipt,Saved} from './Receipt';
import {Settings} from './Settings';
import {AiScreen,type AiDraft} from './AiFill';
import {useLedgerSession} from './session';
import {DeleteProvider,usePendingDeletes} from './pendingDeletes';
import {errorText} from './client';
import {playSound,preloadSounds,setSoundsEnabled,soundForKind} from './sounds';
import {Busy,Button,EdgeBack,FullScreen,IconButton,PressScale,LedgerCovered,Notice,PageHeading,T,FadeIn,ScreenHostModal,Theme,ToastProvider,ToastView,dark,light,s,useReducedMotion,useTheme,useToast,useWide} from './ui';

const tabs=[
  {key:'home',label:'Home',icon:House},
  {key:'accounts',label:'Accounts',icon:Landmark},
  {key:'transactions',label:'Transactions',icon:ReceiptText},
  {key:'settings',label:'Settings',icon:SettingsIcon},
] as const;
type Tab=typeof tabs[number]['key'];
type Overlay={type:'ai'}|{type:'entry';entry?:Entry;initial?:Kind;source?:string;draft?:AiDraft}|{type:'receipt';id:string;actions?:boolean;confirmDelete?:boolean;start?:'notes'}|{type:'saved';entry:Entry}|null;

function Brand(){
  const c=useTheme();
  return <View style={[s.row,{gap:10}]}>
    <View style={[s.iconBox,{width:37,height:37,backgroundColor:c.copper+'22',borderWidth:1,borderColor:c.copper+'44'}]}><BookOpen size={19} color={c.accent} strokeWidth={1.8}/></View>
    <View style={{gap:3}}><T size={17} weight="display">Ledgerbook</T><T size={10} tone="muted" weight="medium">Jateen’s personal ledger</T></View>
  </View>;
}
function Sidebar({active,go,demo}:{active:Tab;go:(tab:Tab)=>void;demo:boolean}){
  const c=useTheme();
  return <View style={{width:219,backgroundColor:c.side,borderRightColor:c.border,borderRightWidth:1,paddingTop:24,paddingHorizontal:13,paddingBottom:17}}>
    <View style={{paddingHorizontal:9,paddingBottom:24,borderBottomWidth:1,borderBottomColor:c.border}}><Brand/></View>
    <View style={{gap:5,paddingTop:20,flex:1}}>
      {tabs.map(({key,label,icon:Icon})=><Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:active===key}} onPress={()=>go(key)}
        style={({pressed})=>[s.row,{minHeight:46,paddingHorizontal:12,borderRadius:10,borderWidth:1,borderColor:active===key?c.copper+'45':'transparent',backgroundColor:active===key?c.copper+'1A':pressed?c.raised:'transparent'}]}>
        <Icon size={18} color={active===key?c.accent:c.muted} strokeWidth={1.7}/><T size={13} weight={active===key?'bold':'medium'} tone={active===key?'accent':'muted'}>{label}</T>
      </Pressable>)}
    </View>
    <View style={{paddingLeft:8,paddingRight:4,paddingTop:14,borderTopWidth:1,borderTopColor:c.border}}>
      <View style={s.row}>
        <View style={[s.iconBox,{width:34,height:34,borderRadius:18,backgroundColor:c.copper+'20',borderColor:c.copper+'44',borderWidth:1}]}><T tone="accent" weight="display" size={16}>J</T></View>
        <View style={{gap:4}}><T size={13} weight="bold">Jateen</T><T size={10} tone="muted">{demo?'Sample ledger':'Private account'}</T></View>
      </View>
    </View>
  </View>;
}
/** Tab icon that gives a small lift when its tab becomes active. */
function TabIcon({icon:Icon,active}:{icon:typeof House;active:boolean}){
  const c=useTheme();
  const reduced=useReducedMotion();
  const [lift]=useState(()=>new Animated.Value(active?1:0));
  useEffect(()=>{
    if(reduced){lift.setValue(active?1:0);return;}
    Animated.spring(lift,{toValue:active?1:0,useNativeDriver:Platform.OS!=='web',speed:18,bounciness:12}).start();
  },[active,reduced]);
  return <Animated.View style={{transform:[{translateY:lift.interpolate({inputRange:[0,1],outputRange:[0,-2]})},{scale:lift.interpolate({inputRange:[0,1],outputRange:[1,1.12]})}]}}>
    <Icon size={18} color={active?c.accent:c.muted}/>
  </Animated.View>;
}
/** Small "BETA" tag on the AI tab; it pulses gently until AI has been opened once. */
function BetaBadge({fresh}:{fresh:boolean}){
  const c=useTheme();
  const reduced=useReducedMotion();
  const [pulse]=useState(()=>new Animated.Value(0));
  useEffect(()=>{
    if(reduced||!fresh){pulse.setValue(0);return;}
    const loop=Animated.loop(Animated.sequence([
      Animated.timing(pulse,{toValue:1,duration:700,useNativeDriver:Platform.OS!=='web'}),
      Animated.timing(pulse,{toValue:0,duration:700,useNativeDriver:Platform.OS!=='web'}),
    ]));
    loop.start();
    return ()=>loop.stop();
  },[reduced,fresh]);
  return <Animated.View pointerEvents="none" style={{paddingHorizontal:5,paddingVertical:1,borderRadius:7,backgroundColor:c.bg,borderWidth:1,borderColor:dark.netFlow,
    transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[1,1.12]})}]}}>
    <T size={8} weight="bold" style={{letterSpacing:.4,color:dark.netFlow}}>BETA</T>
  </Animated.View>;
}
/** Floating "AI" button on Home, bottom right, with a BETA tag. */
function AiFab({onPress,bottom,fresh}:{onPress:()=>void;bottom:number;fresh:boolean}){
  const c=useTheme();
  return <FadeIn delay={250} offset={16} style={{position:'absolute',right:16,bottom,zIndex:20}}>
    <PressScale accessibilityRole="button" accessibilityLabel="Try AI" onPress={onPress} scale={.92}>
      <LinearGradient colors={['#C5B3FF','#9C82F0']} start={{x:0,y:0}} end={{x:1,y:1}}
        style={{flexDirection:'row',alignItems:'center',gap:7,paddingLeft:14,paddingRight:16,height:48,borderRadius:24,
          borderWidth:1,borderColor:'#E3D9FF',shadowColor:'#9C82F0',shadowOpacity:.55,shadowRadius:14,shadowOffset:{width:0,height:5},elevation:8}}>
        <Sparkles size={19} color={c.ink} strokeWidth={2.2}/><T size={14} weight="bold" tone="ink">Try AI</T>
      </LinearGradient>
    </PressScale>
    <View pointerEvents="none" style={{position:'absolute',top:-8,left:0,right:0,alignItems:'center'}}><BetaBadge fresh={fresh}/></View>
  </FadeIn>;
}
function BottomBar({active,go,add,disabled}:{active:Tab;go:(tab:Tab)=>void;add:()=>void;disabled:boolean}){
  const c=useTheme();
  const inset=useSafeAreaInsets();
  const glass=Platform.OS==='ios'&&isGlassEffectAPIAvailable()&&isLiquidGlassAvailable();
  // The active-tab highlight slides between tabs instead of jumping.
  const reduced=useReducedMotion();
  const [layouts,setLayouts]=useState<Partial<Record<Tab,{x:number;width:number}>>>({});
  const [pillX]=useState(()=>new Animated.Value(0));
  const [pillW]=useState(()=>new Animated.Value(0));
  const placed=useRef(false);
  const target=layouts[active];
  useEffect(()=>{
    if(!target)return;
    if(!placed.current||reduced){pillX.setValue(target.x);pillW.setValue(target.width);placed.current=true;return;}
    Animated.parallel([
      Animated.spring(pillX,{toValue:target.x,useNativeDriver:false,speed:16,bounciness:7}),
      Animated.spring(pillW,{toValue:target.width,useNativeDriver:false,speed:16,bounciness:7}),
    ]).start();
  },[active,target?.x,target?.width,reduced]);
  return <View pointerEvents="box-none" style={{position:'absolute',left:0,right:0,bottom:0,alignItems:'center',paddingHorizontal:10,paddingBottom:Math.max(8,inset.bottom-6)}}>
    <View style={{width:'100%',maxWidth:460,minHeight:81,flexDirection:'row',alignItems:'flex-end',paddingHorizontal:7,paddingVertical:6,gap:2}}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill,{top:22,borderRadius:17,borderWidth:1,borderColor:c.accent+'58',overflow:'hidden',backgroundColor:glass?'transparent':c.raised+'EB'}]}>
        {glass?<GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" colorScheme={c===dark?'dark':'light'}/>:Platform.OS==='ios'?<BlurView style={StyleSheet.absoluteFill} intensity={32} tint={c===dark?'dark':'light'}/>:null}
      </View>
      {!!target&&<Animated.View pointerEvents="none" style={{position:'absolute',bottom:6,height:45,left:pillX,width:pillW,borderRadius:12,backgroundColor:c.copper+'22'}}/>}
      {tabs.map(({key,label,icon:Icon},index)=><React.Fragment key={key}>
        {index===2&&<Pressable accessibilityRole="button" accessibilityLabel="Add transaction" disabled={disabled} onPress={add}
          style={({pressed})=>({width:62,height:62,alignSelf:'flex-start',borderWidth:4,borderColor:c.bg,borderRadius:32,opacity:disabled?.45:pressed?.78:1,shadowColor:c.copper,shadowOpacity:.45,shadowRadius:10,shadowOffset:{width:0,height:5}})}>
          <LinearGradient colors={[dark.accent,dark.copper]} style={{flex:1,borderRadius:28,alignItems:'center',justifyContent:'center',gap:1}}>
            <Plus size={24} color={c.ink}/><T size={9} weight="bold" tone="ink">Add</T>
          </LinearGradient>
        </Pressable>}
        <Pressable accessibilityRole="tab" accessibilityState={{selected:active===key}} onPress={()=>go(key)}
          onLayout={event=>{const {x,width}=event.nativeEvent.layout;setLayouts(current=>({...current,[key]:{x,width}}));}}
          style={{flex:key==='transactions'?1.33:1,minHeight:45,borderRadius:12,alignItems:'center',justifyContent:'center',gap:3,backgroundColor:active===key&&!target?c.copper+'22':'transparent'}}>
          <TabIcon icon={Icon} active={active===key}/>
          <T size={9} weight="medium" tone={active===key?'accent':'muted'} lines={1}>{label}</T>
        </Pressable>
      </React.Fragment>)}
    </View>
  </View>;
}
const headlines:Record<Tab,string>={home:'Home',accounts:'Accounts',transactions:'Transactions',settings:'Settings'};
export default function Root(){
  return <ToastProvider><App/></ToastProvider>;
}
function App(){
  const session=useLedgerSession();
  const toast=useToast();
  const system=useColorScheme();
  const c=session.settings.theme==='light'||session.settings.theme==='system'&&system==='light'?light:dark;
  const router=useRouter();
  const params=useLocalSearchParams<{tab?:Tab}>();
  const tab=tabs.some(x=>x.key===params.tab)?params.tab!:'home';
  const [overlay,setOverlay]=useState<Overlay>(null);
  const [category,setCategory]=useState<SpendingCategorySelection|null>(null);
  const [resetPin,setResetPin]=useState(false);
  const [exportError,setExportError]=useState('');
  const [refreshing,setRefreshing]=useState(false);
  const history=useRef<Tab[]>([]);
  const first=!!session.ledger&&!session.ledger.accounts.length&&!session.isDemo;
  const actual=first&&tab==='home'?'accounts':tab;
  const wide=useWide();
  const now=today();
  const dateFull=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(now+'T00:00:00Z'));

  useEffect(()=>{
    if(session.stage!=='active'){setOverlay(null);setCategory(null);setExportError('');}
    if(session.stage==='active')setResetPin(false);
  },[session.stage]);
  const go=(next:Tab)=>{
    setCategory(null);
    if(next==='transactions')void refresh();
    if(next===tab)return;
    history.current.push(tab);
    setExportError('');router.setParams({tab:next});
  };
  const goBack=()=>{
    const previous=history.current.pop()??'home';
    setExportError('');
    router.setParams({tab:previous});
  };
  async function refresh(){
    if(refreshing)return;
    setRefreshing(true);
    try{await session.reload();}finally{setRefreshing(false);}
  }
  const add=()=>{if(session.ledger)setOverlay({type:'entry'});};
  const openEntry=(id:string,actions=false)=>setOverlay({type:'receipt',id,actions});
  const home=()=>{setOverlay(null);go('home');};
  const doExport=async(filters:Filters)=>{await exportCsv(session.client,filters);};
  /** Saves an AI draft straight away and shows the confirmation; opens the Add screen only if something is missing. */
  async function logDraft(draft:AiDraft) {
    const current=session.ledger;
    if(!current)return;
    const result=entryFromDraft(draft,current);
    if('missing' in result){
      setOverlay({type:'entry',draft,initial:draft.kind});
      toast(`AI couldn’t find ${result.missing}. Add it, then slide to save.`,{tone:'error',duration:4000});
      return;
    }
    try{
      const entry=await session.client.call<Entry>('entries','POST',{...result.input,requestId:Crypto.randomUUID()});
      void session.reload();
      playSound(soundForKind(entry.kind));
      setOverlay({type:'saved',entry});
      toast(draft.heard?`Logged: “${draft.heard}”`:'Logged by AI',{duration:draft.heard?4500:3000});
    }catch(error){
      setOverlay({type:'entry',draft,initial:draft.kind});
      toast(errorText(error),{tone:'error',duration:4500});
    }
  }
  const swipeAction=(id:string,action:'notes'|'edit')=>{
    if(action==='edit'){const entry=session.ledger?.entries.find(row=>row.id===id);if(entry)setOverlay({type:'entry',entry});}
    else setOverlay({type:'receipt',id,start:'notes'});
  };
  const deletes=usePendingDeletes(session.client,session.reload);
  useEffect(()=>{setSoundsEnabled(session.settings.sounds!==false);},[session.settings.sounds]);
  useEffect(()=>{preloadSounds();},[]);
  const ledger=React.useMemo(()=>session.ledger&&deletes.hidden.size
    ?{...session.ledger,entries:session.ledger.entries.filter(row=>!deletes.hidden.has(row.id))}:session.ledger,[session.ledger,deletes.hidden]);
  return <DeleteProvider value={deletes.remove}><Theme.Provider value={c}><LedgerCovered.Provider value={session.covered}><StatusBar style={c===dark?'light':'dark'}/>
    <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:c.bg}}>
      {session.stage!=='active'?<Auth session={session} reset={resetPin} setReset={setResetPin}/>:<View style={{flex:1,flexDirection:'row'}}>
        {wide&&<Sidebar active={actual} go={go} demo={session.isDemo}/>}
        <View style={{flex:1,minWidth:0}}>
          {wide&&<View style={{borderBottomWidth:1,borderBottomColor:c.border,backgroundColor:c.bg}}>
            <View style={[s.between,{minHeight:wide?66:58,width:'100%',maxWidth:1234,alignSelf:'center',paddingHorizontal:wide?30:16}]}>
              <View style={s.row}><CalendarDays size={16} color={c.dim}/><T size={12} tone="muted" weight="medium">{dateFull}</T></View>
              <View style={s.row}>
                {session.isDemo&&<View style={[s.row,{gap:6,backgroundColor:c.teal+'12',borderColor:c.teal+'33',borderWidth:1,paddingHorizontal:9,paddingVertical:6,borderRadius:8}]}>
                  <View style={{width:6,height:6,borderRadius:3,backgroundColor:c.teal}}/><T size={10} weight="bold" tone="teal">Sample data</T>
                </View>}
                <IconButton icon={RefreshCw} label="Refresh ledger" onPress={()=>void refresh()} quiet/>
              </View>
            </View>
          </View>}
          <ScrollView key={actual} keyboardShouldPersistTaps="handled" style={{flex:1}}
            refreshControl={Platform.OS==='web'?undefined:<RefreshControl refreshing={refreshing} onRefresh={()=>void refresh()} tintColor={c.accent}/>}
            contentContainerStyle={{width:'100%',maxWidth:1234,alignSelf:'center',paddingTop:wide?24:13,paddingHorizontal:wide?30:16,paddingBottom:wide?28:108,gap:wide?18:12}}>
            <FadeIn key={actual} offset={10} duration={260} style={{gap:wide?18:12}}>
            {wide?<View style={s.between}>
              <View style={{gap:5,flex:1}}>
                <T size={wide?34:28} weight="display" style={{letterSpacing:-.9}}>{headlines[actual]}</T>
                {actual==='home'&&<T size={13} tone="muted">{wide?'A snapshot of your personal finances':dateFull}</T>}
                {actual==='accounts'&&<T size={13} tone="muted">Manage the banks tracked in your ledger</T>}
              </View>
              {wide&&!first&&<Button kind="primary" icon={Plus} disabled={!ledger} onPress={add}>Add transaction</Button>}
            </View>:(actual!=='accounts'||!ledger)&&<PageHeading title={headlines[actual]} action={(session.isDemo||Platform.OS==='web'&&actual==='transactions')&&<View style={s.row}>
              {session.isDemo&&<T size={10} tone="teal" weight="medium">Sample data</T>}
              {Platform.OS==='web'&&actual==='transactions'&&<Button kind="ghost" icon={RefreshCw} disabled={refreshing} onPress={()=>void refresh()}>
                {refreshing?'Refreshing…':'Refresh'}
              </Button>}
            </View>}/>}
            {exportError&&<Notice>{exportError}</Notice>}
            {session.loadError&&<Notice onRetry={()=>void refresh()}>{ledger?`Showing saved data. ${session.loadError}`:session.loadError}</Notice>}
            {ledger?<>
              {actual==='home'&&<Dashboard ledger={ledger} client={session.client} openEntry={openEntry} openCategory={setCategory} onActions={id=>openEntry(id,true)}
                onSwipeAction={swipeAction} viewAll={()=>go('transactions')} add={add}/>}
              {actual==='accounts'&&<Accounts ledger={ledger} client={session.client} masked={session.settings.mask} refresh={session.reload} first={first} showHeading={!wide}
                transfer={source=>setOverlay({type:'entry',initial:'transfer',source})}/>}
              {actual==='transactions'&&<Transactions ledger={ledger} client={session.client} openEntry={openEntry} onActions={id=>openEntry(id,true)} add={add}
                onSwipeAction={swipeAction}
                onExport={filters=>{setExportError('');void doExport(filters).catch(error=>setExportError(errorText(error)));}}/>}
              {actual==='settings'&&<Settings session={session} ledger={ledger} onExport={doExport}/>}
            </>:!session.loadError&&<Busy/>}
            </FadeIn>
          </ScrollView>
          {actual==='home'&&!!ledger&&!overlay&&!category&&<AiFab bottom={wide?28:110} fresh={!session.settings.aiSeen}
            onPress={()=>{if(!session.settings.aiSeen)void session.updateSettings({aiSeen:true}).catch(()=>{});setOverlay({type:'ai'});}}/>}
          {!wide&&(!first||actual!=='accounts')&&<BottomBar active={actual} go={go} add={add} disabled={!ledger}/>}
          <ScreenHostModal>{ledger&&(overlay||category)?<>
            {!overlay&&category&&<SpendingCategory ledger={ledger} selection={category} openEntry={openEntry} onClose={()=>setCategory(null)}/>}
            {overlay?.type==='ai'&&<FullScreen onClose={()=>setOverlay(null)} avoidKeyboard={Platform.OS!=='web'}
              header={<View style={s.row}><IconButton icon={ArrowLeft} label="Back to Home" onPress={()=>setOverlay(null)}/>
                <T weight="display" size={22}>Ledger AI</T>
                <View style={{paddingHorizontal:7,paddingVertical:2,borderRadius:10,borderWidth:1,borderColor:c.netFlow}}><T size={10} weight="bold" tone="netFlow">BETA</T></View></View>}>
              <AiScreen client={session.client} onDraft={logDraft} onOpenEntry={id=>setOverlay({type:'receipt',id})}/>
            </FullScreen>}
          {overlay?.type==='entry'&&<EntryEditor ledger={ledger} client={session.client} entry={overlay.entry} initial={overlay.initial} source={overlay.source} draft={overlay.draft}
            onClose={()=>overlay.entry?openEntry(overlay.entry.id):setOverlay(null)}
            onSaved={(entry,updated)=>{void session.reload();playSound(updated?'edit':soundForKind(entry.kind));toast(updated?'Transaction updated':'Transaction logged successfully');setOverlay(updated?{type:'receipt',id:entry.id}:{type:'saved',entry});}}
            onStale={id=>{void session.reload();openEntry(id);}}/>}
          {overlay?.type==='saved'&&<Saved row={overlay.entry} ledger={ledger} client={session.client} onHome={home} onReceipt={()=>openEntry(overlay.entry.id)}
            onEdit={entry=>setOverlay({type:'entry',entry})} onNotes={()=>setOverlay({type:'receipt',id:overlay.entry.id,start:'notes'})}/>}
          {overlay?.type==='receipt'&&<Receipt key={overlay.id+(overlay.start??'')} id={overlay.id} actions={overlay.actions} confirmDelete={overlay.confirmDelete} start={overlay.start} client={session.client} ledger={ledger}
            navigation={!wide?<BottomBar active={actual} go={next=>{setOverlay(null);go(next);}} add={add} disabled={false}/>:undefined}
            onClose={()=>setOverlay(null)} onEdit={entry=>setOverlay({type:'entry',entry})} onNoteSaved={()=>void session.reload()}
            onDelete={()=>setOverlay(null)}/>}
          </>:null}</ScreenHostModal>
          <EdgeBack onBack={goBack} enabled={!wide&&!overlay&&!category&&!session.covered&&(tab!=='home'||history.current.length>0)}/>
        </View>
      </View>}
      <ToastView bottom={wide?28:118}/>
      {session.covered&&<View style={[StyleSheet.absoluteFill,{backgroundColor:c.bg,alignItems:'center',justifyContent:'center',gap:12}]}>
        <ShieldCheck size={34} color={c.accent}/><T weight="display" size={22}>Ledgerbook</T>
      </View>}
    </SafeAreaView>
  </LedgerCovered.Provider></Theme.Provider></DeleteProvider>;
}
