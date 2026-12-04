import {useState} from "react";
import {Platform,Pressable,Text,View} from "react-native";
import {router} from "expo-router";
import {inspectActiveMobileDeviceIdentity} from "../device/device-store";
import {mobileEnvironment} from "../../lib/env";
export function PreparedStationReturn(){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const open=async()=>{if(busy)return;setBusy(true);try{const result=await inspectActiveMobileDeviceIdentity();
    if(result.kind==="PRESENT"&&Platform.OS==="android"&&mobileEnvironment.stationAccessEnabled)router.replace("/station" as never);
    else setMessage(result.kind==="UNAVAILABLE"?"Saved station needs attention. Retry without clearing this device’s saved work.":"This device has no supported prepared station. Sign in for setup or team access.");
  }finally{setBusy(false);}};
  return <View style={{gap:8}}><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void open()} style={{minHeight:48,justifyContent:"center"}}><Text>Open prepared station instead</Text></Pressable>{message?<Text accessibilityRole="alert">{message}</Text>:null}</View>;
}
