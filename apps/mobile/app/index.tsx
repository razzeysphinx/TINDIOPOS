import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { loadActiveMobileDeviceIdentity } from "../src/features/device/device-store";
import { mobileEnvironment } from "../src/lib/env";
import { useSession } from "../src/features/session/session-provider";
import { TindioProgressIndicator } from "../src/ui/tindio-progress-indicator";
export default function IndexScreen() {
  const { loading, accessMode } = useSession();
  const [station, setStation] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void loadActiveMobileDeviceIdentity()
      .then((identity) => { if (active) setStation(Boolean(identity)); })
      .catch(() => { if (active) setStation(false); });
    return () => { active = false; };
  }, []);
  return loading || station === null
    ? <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><TindioProgressIndicator label="Opening TINDIO POS" /></View>
    : <Redirect href={(station && Platform.OS === "android" && mobileEnvironment.stationAccessEnabled ? "/station" : accessMode === "online" || accessMode === "offline" ? "/(app)" : "/sign-in") as never} />;
}
