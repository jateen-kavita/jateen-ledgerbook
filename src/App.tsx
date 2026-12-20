import React,{useEffect,useRef,useState} from 'react';
import {Animated,PanResponder,Platform,Pressable,RefreshControl,ScrollView,StyleSheet,View,useColorScheme} from 'react-native';
import {GlassView,isGlassEffectAPIAvailable,isLiquidGlassAvailable} from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {LinearGradient} from 'expo-linear-gradient';
import {ArrowLeft,CalendarDays,House,IndianRupee,Landmark,Plus,ReceiptText,RefreshCw,Settings as SettingsIcon,Sparkles} from 'lucide-react-native';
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
import {Image} from 'react-native';
import {Avatar,ProfilePhoto,Busy,Button,EdgeBack,FullScreen,IconButton,PressScale,LedgerCovered,Notice,PageHeading,PrivacyCover,Raised,T,FadeIn,ScreenHostModal,Theme,ToastProvider,ToastView,Well,dark,depth,light,logo,s,useReducedMotion,useTheme,useToast,useWide} from './ui';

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
    <Image source={logo} accessible={false} style={{width:38,height:38,borderRadius:11}}/>
    <View style={{gap:3}}><T size={17} weight="display">Ledgerbook</T><T size={10} tone="muted" weight="medium">Jateen’s personal ledger</T></View>
  </View>;
}
function Sidebar({active,go,demo}:{active:Tab;go:(tab:Tab)=>void;demo:boolean}){
  const c=useTheme();
  return <View style={{width:219,backgroundColor:c.side,borderRightColor:c.border,borderRightWidth:1,paddingTop:24,paddingHorizontal:13,paddingBottom:17}}>
    <View style={{paddingHorizontal:9,paddingBottom:24,borderBottomWidth:1,borderBottomColor:c.border}}><Brand/></View>
    <View style={{gap:5,paddingTop:20,flex:1}}>
      {tabs.map(({key,label,icon:Icon})=><Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:active===key}} onPress={()=>go(key)}
        style={({pressed})=>[s.row,{minHeight:46,paddingHorizontal:12,borderRadius:23,borderWidth:1,borderColor:active===key?depth(c).wellSm.border:'transparent',
          backgroundColor:active===key?c.well:pressed?c.raised:'transparent',boxShadow:active===key?depth(c).wellSm.shadow:undefined}]}>
        <Icon size={18} color={active===key?c.copper:c.muted} strokeWidth={1.8}/><T size={13} weight={active===key?'bold':'medium'} style={{color:active===key?c.copper:c.muted}}>{label}</T>
      </Pressable>)}
    </View>
    <View style={{paddingLeft:8,paddingRight:4,paddingTop:14,borderTopWidth:1,borderTopColor:c.border}}>
      <View style={s.row}>
        <Avatar size={36}/>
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
    <Icon size={19} color={active?c.copper:c.muted} strokeWidth={active?2.2:1.8}/>
  </Animated.View>;
}
/** Small "BETA" tag on the AI button; it pulses gently until AI has been opened once. */
function BetaBadge({fresh}:{fresh:boolean}){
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
  return <Animated.View pointerEvents="none" style={{transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[1,1.12]})}]}}>
    <Well small style={{paddingHorizontal:7,paddingVertical:1,borderRadius:8}}>
      <T size={8.5} weight="bold" style={{letterSpacing:.8,color:dark.text}}>BETA</T>
    </Well>
  </Animated.View>;
}
/** Floating burnished-copper "Try AI" pill on Home, bottom right, with a BETA tag. */
function AiFab({onPress,bottom,fresh}:{onPress:()=>void;bottom:number;fresh:boolean}){
  return <FadeIn delay={250} offset={16} style={{position:'absolute',right:16,bottom,zIndex:20}}>
    <PressScale accessibilityRole="button" accessibilityLabel="Try AI" onPress={onPress} scale={.94}>
      <Raised kind="copper" style={{flexDirection:'row',alignItems:'center',gap:7,paddingLeft:15,paddingRight:17,height:46,borderRadius:23}}>
        <Sparkles size={18} color={dark.text} strokeWidth={2.2}/><T size={14} weight="bold" style={{color:dark.text}}>Try AI</T>
      </Raised>
    </PressScale>
    <View pointerEvents="none" style={{position:'absolute',top:-9,left:0,right:0,alignItems:'center'}}><BetaBadge fresh={fresh}/></View>
  </FadeIn>;
}
/** True on iPhones running iOS 26 or later, where the system Liquid Glass material exists. */
const liquidGlass=Platform.OS==='ios'&&isGlassEffectAPIAvailable()&&isLiquidGlassAvailable();
/**
 * Split floating dock: a 4-tab Liquid Glass pill plus a detached brushed-platinum ₹ quick-entry pad.
 * Like the iOS tab bar, the glass lens under the active tab can be dragged across the tabs; letting go
 * opens the tab under it. Tapping a tab still works as before.
 */
function BottomBar({active,go,add,disabled}:{active:Tab;go:(tab:Tab)=>void;add:()=>void;disabled:boolean}){
  const c=useTheme();
  const d=depth(c);
  const inset=useSafeAreaInsets();
  const reduced=useReducedMotion();
  const [layouts,setLayouts]=useState<Partial<Record<Tab,{x:number;width:number}>>>({});
  const [pillX]=useState(()=>new Animated.Value(0));
  const [pillW]=useState(()=>new Animated.Value(0));
  const [lift]=useState(()=>new Animated.Value(0));
  const [hover,setHover]=useState<Tab|null>(null);
  const placed=useRef(false);
  const target=layouts[active];
  const live=useRef({layouts,active,go,hover:null as Tab|null,startX:0,x:0});
  live.current.layouts=layouts;live.current.active=active;live.current.go=go;
  useEffect(()=>{
    if(!target)return;
    if(!placed.current||reduced){pillX.setValue(target.x);pillW.setValue(target.width);placed.current=true;return;}
    Animated.parallel([
      Animated.spring(pillX,{toValue:target.x,useNativeDriver:false,speed:16,bounciness:7}),
      Animated.spring(pillW,{toValue:target.width,useNativeDriver:false,speed:16,bounciness:7}),
    ]).start();
  },[active,target?.x,target?.width,reduced]);
  /** The tab whose area contains the lens's centre. */
  const tabAt=(center:number)=>{
    const entries=Object.entries(live.current.layouts) as [Tab,{x:number;width:number}][];
    return entries.reduce<[Tab,number]|null>((best,[key,box])=>{
      const distance=Math.abs(box.x+box.width/2-center);
      return !best||distance<best[1]?[key,distance]:best;
    },null)?.[0]??live.current.active;
  };
  const [pan]=useState(()=>PanResponder.create({
    // Only a sideways drag becomes a lens drag; taps fall through to the tabs.
    onMoveShouldSetPanResponderCapture:(_,g)=>Math.abs(g.dx)>8&&Math.abs(g.dx)>Math.abs(g.dy),
    onPanResponderGrant:()=>{
      const box=live.current.layouts[live.current.active];
      live.current.startX=box?.x??0;
      pillX.stopAnimation();
      Animated.spring(lift,{toValue:1,useNativeDriver:false,speed:30,bounciness:6}).start();
    },
    onPanResponderMove:(_,g)=>{
      const boxes=Object.values(live.current.layouts) as {x:number;width:number}[];
      const width=live.current.layouts[live.current.active]?.width??60;
      const min=Math.min(...boxes.map(box=>box.x)), max=Math.max(...boxes.map(box=>box.x+box.width))-width;
      const x=Math.max(min-6,Math.min(max+6,live.current.startX+g.dx));
      live.current.x=x;pillX.setValue(x);
      const under=tabAt(x+width/2);
      if(under!==live.current.hover){
        live.current.hover=under;setHover(under);
        if(Platform.OS!=='web')void Haptics.selectionAsync().catch(()=>{});
      }
    },
    onPanResponderRelease:()=>finish(true),
    onPanResponderTerminate:()=>finish(false),
    onPanResponderTerminationRequest:()=>false,
  }));
  function finish(commit:boolean){
    const next=live.current.hover;
    live.current.hover=null;setHover(null);
    Animated.spring(lift,{toValue:0,useNativeDriver:false,speed:24,bounciness:8}).start();
    if(commit&&next&&next!==live.current.active){live.current.go(next);return;}
    const box=live.current.layouts[live.current.active];
    if(box)Animated.spring(pillX,{toValue:box.x,useNativeDriver:false,speed:16,bounciness:7}).start();
  }
  const shown=hover??active;
  const glassScheme=c===dark?'dark':'light';
  return <View pointerEvents="box-none" style={{position:'absolute',left:0,right:0,bottom:0,alignItems:'center',paddingHorizontal:8,paddingBottom:Math.max(10,inset.bottom-8)}}>
    <View style={{width:'100%',maxWidth:460,flexDirection:'row',alignItems:'center',gap:8}}>
      <View {...pan.panHandlers} style={{flex:1,flexDirection:'row',alignItems:'center',padding:6,gap:2,borderRadius:34,
        borderWidth:1,borderColor:d.dock.border,boxShadow:d.dock.shadow}}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill,{borderRadius:34,overflow:'hidden'}]}>
          {/* Same dark-metal dock colours as before; on iOS 26 they're laid into Liquid Glass. */}
          {liquidGlass?<GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" colorScheme={glassScheme} tintColor={c===dark?'#14171EE6':'#F1F2F5E6'}/>
            :<LinearGradient colors={d.dock.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/>}
        </View>
        {!!target&&<Animated.View pointerEvents="none" style={{position:'absolute',top:6,bottom:6,left:pillX,width:pillW,
          transform:[{scale:lift.interpolate({inputRange:[0,1],outputRange:[1,1.14]})}]}}>
          {liquidGlass?<GlassView style={{flex:1,borderRadius:26}} glassEffectStyle="clear" isInteractive tintColor={c.well+'CC'} colorScheme={glassScheme}/>
            :<Well small style={{flex:1,borderRadius:26}}/>}
        </Animated.View>}
        {tabs.map(({key,label,icon:Icon})=><Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:active===key}} onPress={()=>go(key)}
          onLayout={event=>{const {x,width}=event.nativeEvent.layout;setLayouts(current=>({...current,[key]:{x,width}}));}}
          style={{flex:key==='transactions'?1.3:1,minHeight:50,borderRadius:26,alignItems:'center',justifyContent:'center',gap:3,
            backgroundColor:active===key&&!target?c.well:'transparent'}}>
          <TabIcon icon={Icon} active={shown===key}/>
          <T size={10} weight="bold" lines={1} style={{color:shown===key?c.copper:c.muted}}>{label}</T>
        </Pressable>)}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Add transaction" disabled={disabled} onPress={add}
        style={({pressed})=>({width:62,height:62,borderRadius:31,opacity:disabled?.45:1,transform:[{scale:pressed?.94:1}],boxShadow:d.fab.shadow})}>
        <LinearGradient colors={d.fab.colors} start={{x:0,y:0}} end={{x:1,y:1}} style={{flex:1,borderRadius:31,alignItems:'center',justifyContent:'center'}}>
          <IndianRupee size={26} color={c.ink} strokeWidth={2.4}/>
        </LinearGradient>
      </Pressable>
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
  return <DeleteProvider value={deletes.remove}><Theme.Provider value={c}><LedgerCovered.Provider value={session.covered}><ProfilePhoto.Provider value={session.settings.photo}><StatusBar style={c===dark?'light':'dark'}/>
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
            </View>:(actual!=='accounts'||!ledger)&&!(actual==='home'&&ledger)&&<PageHeading title={headlines[actual]} action={(session.isDemo||Platform.OS==='web'&&actual==='transactions')&&<View style={s.row}>
              {session.isDemo&&<T size={10} tone="teal" weight="medium">Sample data</T>}
              {Platform.OS==='web'&&actual==='transactions'&&<Button kind="ghost" icon={RefreshCw} disabled={refreshing} onPress={()=>void refresh()}>
                {refreshing?'Refreshing…':'Refresh'}
              </Button>}
            </View>}/>}
            {exportError&&<Notice>{exportError}</Notice>}
            {session.loadError&&<Notice onRetry={()=>void refresh()}>{ledger?`Showing saved data. ${session.loadError}`:session.loadError}</Notice>}
            {ledger?<>
              {actual==='home'&&<Dashboard heading={!wide} demo={session.isDemo} ledger={ledger} client={session.client} openEntry={openEntry} openCategory={setCategory} onActions={id=>openEntry(id,true)}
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
                <Well small style={{paddingHorizontal:8,paddingVertical:2,borderRadius:10}}><T size={10} weight="bold" style={{letterSpacing:.8,color:c.copper}}>BETA</T></Well></View>}>
              <AiScreen client={session.client} ledger={ledger} onDraft={logDraft} onOpenEntry={id=>setOverlay({type:'receipt',id})}/>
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
      {session.covered&&<PrivacyCover/>}
    </SafeAreaView>
  </ProfilePhoto.Provider></LedgerCovered.Provider></Theme.Provider></DeleteProvider>;
}
