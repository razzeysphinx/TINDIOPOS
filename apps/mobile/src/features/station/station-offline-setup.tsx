import {useEffect,useRef,useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import type {MobileDeviceIdentity} from "../device/device-store";
import type {StationBootstrap,StationGrant} from "./station-api";
import {prepareStationOfflineWorkspace,stationOfflinePreparationStatus,type OfflinePreparationStatus} from "./station-offline-workspace";
import {tindioTheme} from "../../ui/theme";
export function StationOfflineSetup({identity,station,grant,onActivity}:{identity:MobileDeviceIdentity;station:StationBootstrap;grant:StationGrant;onActivity:()=>void}){
 const mounted=useRef(true),preparing=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const [open,setOpen]=useState(false),[status,setStatus]=useState<OfflinePreparationStatus|null>(null),[busy,setBusy]=useState(false),[pin,setPin]=useState(""),[confirmation,setConfirmation]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{let active=true;if(open)void stationOfflinePreparationStatus(station).then(v=>{if(active)setStatus(v);}).catch(()=>{if(active)setStatus({ready:false,reason:"Offline readiness could not be checked. Retry online."});});return()=>{active=false;};},[open,station]);
 const style={minHeight:48,minWidth:48,padding:12,borderRadius:8,justifyContent:"center" as const};
 return <View style={{gap:8}}>
  <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>{onActivity();setOpen(v=>!v);setPin("");setConfirmation("");}} style={style}><Text>Offline readiness</Text></Pressable>
  {open?<View style={{gap:10,padding:12,borderWidth:1,borderColor:tindioTheme.color.border.default,borderRadius:12}}>
   <Text accessibilityRole="header" style={{fontSize:18,fontWeight:"600"}}>Offline readiness</Text>
   <Text>{status?.reason??"Checking offline readiness…"}</Text>
   <Text>Saved carts and unfinished payments stay protected. Online selling requires a connection.</Text>
   {status?.ready?<><Text>Prepare cash-only access for eligible items. Stock-tracked items and other payment methods are unavailable in this offline mode.</Text>
    <TextInput accessibilityLabel="Offline PIN" secureTextEntry inputMode="numeric" maxLength={12} value={pin} onChangeText={v=>setPin(v.replace(/\D/g,""))} placeholder={"Offline PIN, "+station.policy.pinMinLength+"–12 digits"} style={[style,{borderWidth:1}]} />
    <TextInput accessibilityLabel="Confirm offline PIN" secureTextEntry inputMode="numeric" maxLength={12} value={confirmation} onChangeText={v=>setConfirmation(v.replace(/\D/g,""))} placeholder="Confirm offline PIN" style={[style,{borderWidth:1}]} />
    <Pressable accessibilityRole="button" disabled={busy||pin!==confirmation||pin.length<station.policy.pinMinLength} style={style} onPress={async()=>{
     if(preparing.current)return;preparing.current=true;
     onActivity();setBusy(true);setMessage("");const value=pin;setPin("");setConfirmation("");
     try{const prepared=await prepareStationOfflineWorkspace(identity,station,grant,value,()=>mounted.current);if(mounted.current)setMessage("Offline cash items prepared: "+prepared.workspace.items.length+". Lock POS before leaving the register.");}
     catch(e){if(mounted.current)setMessage(e instanceof Error?e.message:"Offline preparation was not confirmed. Retry online.");}finally{preparing.current=false;if(mounted.current)setBusy(false);}
    }}><Text>{busy?"Preparing…":"Prepare offline access"}</Text></Pressable>
   </>:null}
   {message?<Text accessibilityLiveRegion="polite">{message}</Text>:null}
  </View>:null}
 </View>;
}
