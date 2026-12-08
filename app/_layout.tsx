import {Stack} from 'expo-router';
import {useFonts} from 'expo-font';
import {Geist_400Regular} from '@expo-google-fonts/geist/400Regular';
import {Geist_500Medium} from '@expo-google-fonts/geist/500Medium';
import {Geist_600SemiBold} from '@expo-google-fonts/geist/600SemiBold';
import {GeistMono_500Medium} from '@expo-google-fonts/geist-mono/500Medium';
import {SpaceGrotesk_700Bold} from '@expo-google-fonts/space-grotesk/700Bold';
import {View} from 'react-native';
export default function Layout(){
  const [loaded,error]=useFonts({Geist:Geist_400Regular,GeistMedium:Geist_500Medium,GeistBold:Geist_600SemiBold,GeistMono:GeistMono_500Medium,SpaceBold:SpaceGrotesk_700Bold});
  if(!loaded&&!error)return <View style={{flex:1,backgroundColor:'#111315'}}/>;
  return <Stack screenOptions={{headerShown:false,animation:'none',contentStyle:{backgroundColor:'#111315'}}}/>;
}
