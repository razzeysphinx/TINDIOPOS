import {stationPlatformEnabled} from "../src/features/station/station-platform-policy";
import { Redirect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Platform, View, Text, Pressable } from "react-native";
import { startupDestination } from "@tindio/contracts/account-access";
import { inspectActiveMobileDeviceIdentity } from "../src/features/device/device-store";
import { mobileEnvironment } from "../src/lib/env";
import { useSession } from "../src/features/session/session-provider";
import { TindioProgressIndicator } from "../src/ui/tindio-progress-indicator";
import { prepareUpxPreviewStation } from "../src/features/preview/upx-preview";
export default function IndexScreen() {
  const { loading, accessMode } = useSession();
  const [station, setStation] = useState<"NONE"|"PRESENT"|"UNAVAILABLE"|null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => { setStation(null); setAttempt(value=>value+1); },[]);
  useEffect(() => {
    let active = true;
    void prepareUpxPreviewStation().then(() => inspectActiveMobileDeviceIdentity())
      .then(result => { if (active) setStation(result.kind); })
      .catch(() => { if (active) setStation("UNAVAILABLE"); });
    return () => { active = false; };
  }, [attempt]);
  if (loading || station === null) return <View style={{flex:1,alignItems:"center",justifyContent:"center"}}><TindioProgressIndicator label="Opening TINDIO POS" /></View>;
  const next=startupDestination({station,accessMode,stationSupported:stationPlatformEnabled(Platform.OS,mobileEnvironment.stationAccessEnabled,mobileEnvironment.iosStationAccessEnabled),accountOnboarding:mobileEnvironment.accountOnboardingEnabled});
  if(next==="RECOVERY")return <View style={{flex:1,justifyContent:"center",padding:24,gap:16}}>
    <Text accessibilityRole="header" style={{fontSize:24,fontWeight:"700"}}>Saved station needs attention</Text>
    <Text accessibilityRole="alert">TINDIO could not read this device’s station safely. Retry before setting up another station. Saved work has not been cleared.</Text>
    <Pressable accessibilityRole="button" onPress={retry} style={{minHeight:48,justifyContent:"center"}}><Text>Retry opening station</Text></Pressable>
  </View>;
  return <Redirect href={(next==="STATION"?"/station":next==="WORKSPACE"?"/(app)/pos":next==="ACCOUNT"?"/account":"/sign-in") as never} />;
}
