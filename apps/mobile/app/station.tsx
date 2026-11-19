import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { PosEligibleOperator } from "@tindio/contracts/station-operator";
import { loadActiveMobileDeviceIdentity, type MobileDeviceIdentity } from "../src/features/device/device-store";
import { canReleaseTransactionCustody } from "../src/features/offline/transaction-custody";
import {
  bootstrapStation, listStationOperators, lockStationGrant, refreshStationGrant,
  unlockStation, type StationBootstrap, type StationGrant,
} from "../src/features/station/station-api";
import { clearStationGrant, readStationGrant, writeStationGrant } from "../src/features/station/station-grant-store";
import { stationLockReason } from "../src/features/station/station-lock-policy";
import { useTindioResponsiveLayout } from "../src/ui/tindio-responsive";
import { TindioProgressIndicator } from "../src/ui/tindio-progress-indicator";
import { tindioTheme } from "../src/ui/theme";
import { mobileEnvironment } from "../src/lib/env";
import { useSession } from "../src/features/session/session-provider";
import { StationCashier } from "../src/features/station/station-cashier";
import { getBusinessContextSnapshot } from "../src/db/business-context-cache";

const buttonStyle = { minHeight: 48, borderRadius: 12, padding: 12, justifyContent: "center" as const };
export default function StationScreen() {
  const { allowsColumns } = useTindioResponsiveLayout();
  const { leaveManagerAccess } = useSession();
  const [identity, setIdentity] = useState<MobileDeviceIdentity | null>(null);
  const [station, setStation] = useState<StationBootstrap | null>(null);
  const [stationLabel, setStationLabel] = useState<string | null>(null);
  const [operators, setOperators] = useState<PosEligibleOperator[]>([]);
  const [grant, setGrant] = useState<StationGrant | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastActivity = useRef(0);
  const latest = useRef({ identity, station, grant });
  const lockInFlight = useRef<Promise<void> | null>(null);
  const lastRefresh = useRef(0);
  useEffect(() => { latest.current = { identity, station, grant }; }, [identity, station, grant]);

  const lockCurrent = useCallback((device: MobileDeviceIdentity, currentGrant: StationGrant) => {
    if (lockInFlight.current) return lockInFlight.current;
    setGrant(null);
    setPin("");
    const operation = (async () => {
      const results = await Promise.allSettled([
        clearStationGrant(device.credential.deviceId),
        lockStationGrant(device, currentGrant.grant),
      ]);
      if (results.some((result) => result.status === "rejected")) throw new Error("Station lock did not fully synchronize.");
    })();
    lockInFlight.current = operation;
    void operation.finally(() => { lockInFlight.current = null; }).catch(() => undefined);
    return operation;
  }, []);

  const check = useCallback(async () => {
    if (!mobileEnvironment.stationAccessEnabled) { router.replace("/"); return; }
    leaveManagerAccess();
    setBusy(true);
    setError(null);
    try {
      await lockInFlight.current?.catch(() => undefined);
      const device = await loadActiveMobileDeviceIdentity();
      if (!device) { router.replace("/"); return; }
      setIdentity(device);
      const nextStation = await bootstrapStation(device);
      setStation(nextStation);
      const snapshot = await getBusinessContextSnapshot(device.organizationId).catch(() => null);
      const storeName = snapshot?.core.stores.find((store) => store.id === nextStation.storeId)?.name;
      const registerName = snapshot?.core.registers.find((register) => register.id === nextStation.registerId)?.name;
      setStationLabel(`${snapshot?.core.organization.name ?? device.organizationId} · ${storeName ?? nextStation.storeId} · ${registerName ?? nextStation.registerId}`);
      const activeGrant = latest.current.grant;
      const saved = activeGrant ? await readStationGrant(device.credential.deviceId) : null;
      if (!activeGrant || !saved || saved.sessionId !== activeGrant.sessionId) {
        // Process restart and any local lock require a new PIN, even if a grant
        // survived in SecureStore after a failed deletion.
        await clearStationGrant(device.credential.deviceId);
        setGrant(null);
      } else {
        try {
          const refreshed = await refreshStationGrant(device, saved.grant);
          if (refreshed.policyVersion !== nextStation.policy.version
            || refreshed.sessionId !== saved.sessionId
            || refreshed.operator.kind !== saved.operator.kind
            || refreshed.operator.employeeId !== saved.operator.employeeId) throw new Error("Operator state changed");
          await writeStationGrant(device.credential.deviceId, refreshed);
          setGrant(refreshed);
          if (lastActivity.current === 0) lastActivity.current = Date.now();
          lastRefresh.current = Date.now();
        } catch {
          await clearStationGrant(device.credential.deviceId);
          setGrant(null);
          setError("Operator access changed or expired. Unlock again.");
        }
      }
      if (nextStation.policy.mode === "INDIVIDUAL_OPERATOR_PIN") {
        setOperators(await listStationOperators(device));
      } else { setOperators([]); }
    } catch (cause) {
      setGrant(null);
      setStation(null);
      setStationLabel(null);
      setError(cause instanceof Error ? cause.message : "Station access is unavailable.");
    } finally { setBusy(false); }
  }, [leaveManagerAccess]);

  useEffect(() => { const timer = setTimeout(() => void check(), 0); return () => clearTimeout(timer); }, [check]);
  useEffect(() => {
    const change = AppState.addEventListener("change", (state) => {
      const current = latest.current;
      if (state !== "active") {
        if (current.station?.policy.lockOnBackground && current.grant && current.identity) {
          void lockCurrent(current.identity, current.grant).catch(() => undefined);
        }
      } else { void check(); }
    });
    const blur = AppState.addEventListener("blur", () => {
      const current = latest.current;
      if (current.station?.policy.lockOnBackground && current.grant && current.identity) {
        void lockCurrent(current.identity, current.grant).catch(() => undefined);
      }
    });
    const timer = setInterval(() => {
      const current = latest.current;
      if (current.grant && current.station) {
        const nowMs = Date.now();
        const reason = stationLockReason({ nowMs, lastActivityMs: lastActivity.current,
          autoLockSeconds: current.station.policy.autoLockSeconds, grantExpiresAt: current.grant.expiresAt });
        if (reason && current.identity) {
          void lockCurrent(current.identity, current.grant).catch(() => undefined);
        } else if (nowMs - lastRefresh.current >= 60_000) {
          lastRefresh.current = nowMs;
          void check();
        }
      }
    }, 5_000);
    return () => { change.remove(); blur.remove(); clearInterval(timer); };
  }, [check, lockCurrent]);

  const unlock = async () => {
    if (!identity || !station || busy || pin.length < station.policy.pinMinLength) return;
    if (station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" && !selected) return;
    setBusy(true); setError(null);
    try {
      const next = await unlockStation(identity, pin, station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" ? selected ?? undefined : undefined);
      if (next.policyVersion !== station.policy.version) throw new Error("Access policy changed. Refresh this station.");
      await writeStationGrant(identity.credential.deviceId, next);
      setGrant(next); setPin(""); lastActivity.current = Date.now();
      lastRefresh.current = Date.now();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to unlock."); setPin(""); }
    finally { setBusy(false); }
  };
  const lock = async (switching: boolean) => {
    if (!identity || !grant) return;
    if (switching) {
      const custody = await canReleaseTransactionCustody(identity.organizationId);
      if (!custody.ok) { setError(custody.message); return; }
    }
    const currentGrant = grant;
    setError(null);
    try { await lockCurrent(identity, currentGrant); }
    catch { setError("The station is locked here. Connect to TINDIO before another operator unlocks."); }
  };
  const searchOperators = async (value: string) => {
    setSearch(value);
    if (!identity || !station || station.policy.mode !== "INDIVIDUAL_OPERATOR_PIN") return;
    try { setOperators(await listStationOperators(identity, value)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load operators."); }
  };

  return <SafeAreaView style={{ flex: 1, backgroundColor: tindioTheme.color.surface.app }}>
    <ScrollView keyboardShouldPersistTaps="handled" onScroll={() => { if (latest.current.grant) lastActivity.current = Date.now(); }} scrollEventThrottle={500}
      contentContainerStyle={{ flexGrow: 1, alignItems: "center", padding: 20, gap: 16 }}>
      <View style={{ width: "100%", maxWidth: allowsColumns ? 900 : 540, gap: 16 }}>
        <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "800", color: tindioTheme.color.content.primary }}>TINDIO station</Text>
        {station ? <Text>{station.deviceName} · {stationLabel ?? station.registerId}</Text> : null}
        {busy ? <TindioProgressIndicator label="Checking station access" /> : null}
        {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: "#A32D2D" }}>{error}</Text> : null}
        {grant ? <View style={{ gap: 14 }}>
          <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: "700" }}>
            {grant.operator.kind === "SHARED_LOCATION_OPERATOR" ? "Shared access" : grant.operator.displayName}
          </Text>
          <Text>Operator session active on this station.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Lock register" onPress={() => void lock(false)} style={[buttonStyle, { backgroundColor: "#173D35" }]}><Text style={{ color: "white", fontSize: 18 }}>Lock register</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Switch employee" onPress={() => void lock(true)} style={[buttonStyle, { backgroundColor: "#E6EAE7" }]}><Text style={{ fontSize: 18 }}>Switch employee</Text></Pressable>
          {identity && station ? <StationCashier key={grant.sessionId} identity={identity} station={station} grant={grant}
            onActivity={() => { lastActivity.current = Date.now(); }}
            onSaleCompleted={() => {
              if (station.policy.lockAfterCheckout) void lockCurrent(identity, grant).catch(() => undefined);
            }} /> : null}
        </View> : station ? <View style={{ gap: 14 }}>
          <Text accessibilityRole="header" style={{ fontSize: 23, fontWeight: "700" }}>{station.policy.mode === "SHARED_LOCATION_PIN" ? "Shared location access" : "Choose your employee"}</Text>
          {station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" ? <>
            <TextInput accessibilityLabel="Search employees" value={search} onChangeText={(value) => void searchOperators(value)} placeholder="Search name or employee number" placeholderTextColor="#5C6963" style={{ minHeight: 48, borderWidth: 1, borderRadius: 8, padding: 10 }} />
            {operators.map((operator) => <Pressable key={operator.employeeId} accessibilityRole="radio" accessibilityState={{ selected: selected === operator.employeeId, disabled: !operator.pinReady }} onPress={() => { setSelected(operator.employeeId); setPin(""); lastActivity.current = Date.now(); }} disabled={!operator.pinReady} style={[buttonStyle, { borderWidth: 1, borderColor: selected === operator.employeeId ? "#173D35" : "#AAB4AE" }]}><Text>{operator.displayName} · {operator.employeeNumber}{operator.pinReady ? "" : " · PIN setup required"}</Text></Pressable>)}
          </> : <Text>This PIN is shared at this location. Transactions are attributed to shared access.</Text>}
          <TextInput accessibilityLabel="Operator PIN" value={pin} onChangeText={(value) => { setPin(value.replace(/\D/g, "").slice(0, 12)); lastActivity.current = Date.now(); }} placeholder="PIN" placeholderTextColor="#5C6963" keyboardType="number-pad" secureTextEntry maxLength={12} style={{ minHeight: 52, borderWidth: 1, borderRadius: 8, padding: 10, fontSize: 22 }} />
          <Pressable accessibilityRole="button" accessibilityLabel="Unlock register" accessibilityState={{ disabled: busy || pin.length < station.policy.pinMinLength || (station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" && !selected) }} disabled={busy || pin.length < station.policy.pinMinLength || (station.policy.mode === "INDIVIDUAL_OPERATOR_PIN" && !selected)} onPress={() => void unlock()} style={[buttonStyle, { backgroundColor: "#173D35" }]}><Text style={{ color: "white", fontSize: 18 }}>Unlock register</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => void check()} style={buttonStyle}><Text>Refresh station</Text></Pressable>
        </View> : null}
        {!grant && error ? <Pressable accessibilityRole="button" onPress={() => router.replace("/sign-in")} style={buttonStyle}><Text>Manager sign in to repair this station</Text></Pressable> : null}
      </View>
    </ScrollView>
  </SafeAreaView>;
}
