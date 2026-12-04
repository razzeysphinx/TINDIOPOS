import {stationEntryRoute} from "@tindio/contracts/station-operator";
import {StationOverlay,StationOverlayProvider} from "../src/features/station/station-overlay";
import {CashierRegisterHeader,CashierCartSummary} from "../src/features/cashier/cashier-pos-frame";
import {POS_STATION_SECTIONS} from "@tindio/contracts/station-shift";
import {Platform} from "react-native";
import {Redirect} from "expo-router";
import {stationPlatformEnabled} from "../src/features/station/station-platform-policy";
import {StationOfflineSetup} from "../src/features/station/station-offline-setup";
import {StationOfflineCashier} from "../src/features/station/station-offline-cashier";
import {inspectPreparedOfflineEntry,unlockOfflineWorkspace} from "../src/features/station/station-offline-workspace";
import type {PreparedOfflineWorkspace} from "../src/features/station/station-offline-workspace-store";
import {assertOfflineCheckoutPayload,readOfflineCart,readOfflineCheckout,type OfflineSellingContext} from "../src/features/station/station-offline-checkout-store";
import {STATION_CONNECTION_COPY,isStationAccessDenial} from "@tindio/contracts/station-connectivity";
import {stationConnection} from "../src/features/station/station-connection";
import {invalidateStationOutagePermit} from "../modules/tindio-offline-verifier";
import {reconcilePreparedStationOfflineAccess,invalidatePreparedStationOfflineAccess} from "../src/features/station/station-offline-reconnect";
import {StationPinPad} from "../src/features/station/station-pin-pad";
import { router, useLocalSearchParams, useFocusEffect, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { isNamedStationAccess, POS_ACCESS_PRESENTATION, POS_CASHIER_COPY as copy, OWNER_PIN_ACCESS_HELP, type PosEligibleOperator } from "@tindio/contracts/station-operator";
import { loadActiveMobileDeviceIdentity, type MobileDeviceIdentity } from "../src/features/device/device-store";
import { canReleaseTransactionCustody,getTransactionCustodySummary } from "../src/features/offline/transaction-custody";
import {
  StationApiError, bootstrapStation, listStationOperators, lockStationGrant, refreshStationGrant,
  unlockStation, unlockStationPin, type StationBootstrap, type StationGrant,
} from "../src/features/station/station-api";
import { clearStationGrant, readStationGrant, writeStationGrant } from "../src/features/station/station-grant-store";
import { stationLockReason } from "../src/features/station/station-lock-policy";
import { useTindioResponsiveLayout } from "../src/ui/tindio-responsive";
import { TindioProgressIndicator } from "../src/ui/tindio-progress-indicator";
import { tindioTheme } from "../src/ui/theme";
import { mobileEnvironment } from "../src/lib/env";
import { useSession } from "../src/features/session/session-provider";
import { StationCashier } from "../src/features/station/station-cashier";
import { assertStationCartAccess, loadStationCart } from "../src/features/station/station-cash-custody";
import { getBusinessContextSnapshot } from "../src/db/business-context-cache";
import { isUpxPreview } from "../src/features/preview/upx-preview";

const buttonStyle = { minHeight: 48, borderRadius: 12, padding: 12, justifyContent: "center" as const };
export default function StationScreen() {
  if(!stationPlatformEnabled(Platform.OS,mobileEnvironment.stationAccessEnabled,mobileEnvironment.iosStationAccessEnabled))return <Redirect href="/" />;
  return <StationOverlayProvider><SupportedStationScreen /></StationOverlayProvider>;
}
function SupportedStationScreen() {
  const routeActive=useIsFocused(),routeActiveRef=useRef(routeActive);routeActiveRef.current=routeActive;
  const isRouteActive=useCallback(()=>routeActiveRef.current,[]);
  const insets = useSafeAreaInsets();
  const { allowsColumns } = useTindioResponsiveLayout();
  const { leaveManagerAccess,enterAccountWorkspace } = useSession();
  const [identity, setIdentity] = useState<MobileDeviceIdentity | null>(null);
  const [station, setStation] = useState<StationBootstrap | null>(null);
  const [stationLabel, setStationLabel] = useState<string | null>(null);
  const [operators, setOperators] = useState<PosEligibleOperator[]>([]);
  const [grant, setGrant] = useState<StationGrant | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(true);
  const [connectionLost,setConnectionLost]=useState(false);
  const checking=useRef(false);
  const [accountEntryError,setAccountEntryError]=useState<string|null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paymentOpen,setPaymentOpen]=useState(false);
  const [cashierShiftOpen,setCashierShiftOpen]=useState(false);
  const [showActions, setShowActions] = useState(false);
  const [offlineEntry,setOfflineEntry]=useState<PreparedOfflineWorkspace|null>(null);
  const [offlineContext,setOfflineContext]=useState<OfflineSellingContext|null>(null);
  const [pinHelp, setPinHelp] = useState(false);
  const [pane, setPane] = useState<"products" | "cart">("products");
  const [cartSummary, setCartSummary] = useState<{ quantity: number; total: string; visible: boolean; canCharge:boolean } | null>(null);
  const scroll = useRef<ScrollView>(null);
  const { section } = useLocalSearchParams<{ section?: string }>();
  const scrollPositions = useRef<Record<string, number>>({});
  const restoringScroll = useRef(false);
  const scrollKey = (section ?? "sell") + ":" + pane;
  useEffect(() => {
    restoringScroll.current = true;
    let finish = 0;
    const frame = requestAnimationFrame(() => {
      scroll.current?.scrollTo({ y: scrollPositions.current[scrollKey] ?? 0, animated: false });
      finish = requestAnimationFrame(() => { restoringScroll.current = false; });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(finish); };
  }, [scrollKey]);
  const updateCartSummary = useCallback((summary: { quantity: number; total: string; visible: boolean; canCharge:boolean }) => setCartSummary(summary), []);
  const lastActivity = useRef(0);
  const latest = useRef({ identity, station, grant });
  const lockInFlight = useRef<Promise<void> | null>(null);
  const lockingSession = useRef<string | null>(null);
  const lastRefresh = useRef(0);
  const accessGeneration = useRef(0);
  const foreground = useRef(AppState.currentState === "active");
  const outageHandler=useRef<(()=>boolean)|null>(null),shortOutageActiveRef=useRef(false);
  const [shortOutageActive,setShortOutageActive]=useState(false);
  const registerOutage=useCallback((handler:(()=>boolean)|null)=>{outageHandler.current=handler;},[]);
  useEffect(() => { latest.current = { identity, station, grant }; }, [identity, station, grant]);

  const lockCurrent = useCallback(function lockCaptured(device: MobileDeviceIdentity, currentGrant: StationGrant): Promise<void> {
    shortOutageActiveRef.current=false;setShortOutageActive(false);outageHandler.current=null;
    accessGeneration.current += 1;
    latest.current = { ...latest.current, grant: null };
    setBusy(false);
    setGrant(null);
    setPin("");
    if (lockInFlight.current) {
      if (lockingSession.current === currentGrant.sessionId) return lockInFlight.current;
      return lockInFlight.current.catch(() => undefined).then(() => lockCaptured(device, currentGrant));
    }
    const operation = (async () => {
      const results = await Promise.allSettled([
        clearStationGrant(device.credential.deviceId),
        lockStationGrant(device, currentGrant.grant),
      ]);
      if (results.some((result) => result.status === "rejected")) throw new Error("Station lock did not fully synchronize.");
    })();
    lockInFlight.current = operation;
    lockingSession.current = currentGrant.sessionId;
    void operation.finally(() => { lockInFlight.current = null; lockingSession.current = null; }).catch(() => undefined);
    return operation;
  }, []);

  useEffect(()=>stationConnection.subscribe(event=>{
    const current=latest.current;
    if(current.identity?.organizationId!==event.organizationId||current.identity.credential.deviceId!==event.deviceId)return;
    if(event.kind==='CONNECTION_LOST'&&current.grant&&outageHandler.current?.()){
      accessGeneration.current++;shortOutageActiveRef.current=true;setShortOutageActive(true);setBusy(false);setPin('');setError(null);return;
    }
    accessGeneration.current+=1;setPin("");setPinHelp(false);setStation(null);setGrant(null);setBusy(false);
    setConnectionLost(event.kind==="CONNECTION_LOST");
    setError(event.kind==="ACCESS_CHANGED"?STATION_CONNECTION_COPY.changed:STATION_CONNECTION_COPY.reconnect);
    latest.current={...current,station:null,grant:null};
    if(event.kind==="ACCESS_CHANGED"){setOfflineContext(null);setOfflineEntry(null);}
    if(event.kind==="ACCESS_CHANGED")void invalidatePreparedStationOfflineAccess(current.identity,"ACCESS_CHANGED").catch(()=>undefined);
    if(current.grant)void lockCurrent(current.identity,current.grant).catch(()=>undefined);
  }),[lockCurrent]);

  const check = useCallback(async () => {
    if(checking.current||!foreground.current||!routeActiveRef.current)return;
    if(shortOutageActiveRef.current){invalidateStationOutagePermit();setGrant(null);latest.current={...latest.current,grant:null};}
    shortOutageActiveRef.current=false;setShortOutageActive(false);
    checking.current=true;setOfflineContext(null);setOfflineEntry(null);
    let checkedDevice:MobileDeviceIdentity|null=null;
    if (!mobileEnvironment.stationAccessEnabled) { checking.current=false;router.replace("/"); return; }
    leaveManagerAccess();
    const generation = ++accessGeneration.current;
    const current = () => generation === accessGeneration.current && foreground.current;
    setBusy(true);
    setError(null);setAccountEntryError(null);
    try {
      await lockInFlight.current?.catch(() => undefined);
      const device = await loadActiveMobileDeviceIdentity();
      if (!current()) return;
      if (!device) { router.replace("/"); return; }
      checkedDevice=device;setIdentity(device);
      const nextStation = await bootstrapStation(device);
      if (!current()) return;
      await reconcilePreparedStationOfflineAccess(device,nextStation.policy);
      if(!current())return;
      setConnectionLost(false);
      setStation(nextStation);
      if(stationEntryRoute(nextStation.policy,false)==="ACCOUNT"){
        const custody=await getTransactionCustodySummary();
        if(!current())return;
        if(!custody.stationCashDrafts&&!custody.stationCheckoutIntents&&!custody.stationCashPayInIntents){
          await clearStationGrant(device.credential.deviceId);setGrant(null);
          const access=await enterAccountWorkspace(device.organizationId,{resumePos:true,deviceId:device.credential.deviceId});
          if(!current())return;
          if(access.ok){router.replace("/(app)/pos");return;}
          setAccountEntryError(access.message);return;
        }
        setError("Resolve saved station work with its original PIN before opening account POS. Saved transactions have not been cleared.");
      }
      const snapshot = await getBusinessContextSnapshot(device.organizationId).catch(() => null);
      if (!current()) return;
      const storeName = snapshot?.core.stores.find((store) => store.id === nextStation.storeId)?.name;
      const registerName = snapshot?.core.registers.find((register) => register.id === nextStation.registerId)?.name;
      setStationLabel([snapshot?.core.organization.name, storeName, registerName].filter(Boolean).join(" · ") || null);
      const activeGrant = latest.current.grant;
      const saved = activeGrant ? await readStationGrant(device.credential.deviceId) : null;
      if (!current()) return;
      if (!activeGrant || !saved || saved.sessionId !== activeGrant.sessionId) {
        // Process restart and any local lock require a new PIN, even if a grant
        // survived in SecureStore after a failed deletion.
        await clearStationGrant(device.credential.deviceId);
        setGrant(null);
      } else {
        try {
          const refreshed = await refreshStationGrant(device, saved.grant);
          if (!current()) return;
          if (refreshed.policyVersion !== nextStation.policy.version
            || refreshed.sessionId !== saved.sessionId
            || refreshed.operator.kind !== saved.operator.kind
            || refreshed.operator.employeeId !== saved.operator.employeeId) throw new Error("Operator state changed");
          await writeStationGrant(device.credential.deviceId, refreshed);
          if (!current()) { await lockCurrent(device, refreshed); return; }
          setGrant(refreshed);
          if (lastActivity.current === 0) lastActivity.current = Date.now();
          lastRefresh.current = Date.now();
        } catch {
          if (!current()) return;
          await clearStationGrant(device.credential.deviceId);
          setGrant(null);
          setError("Operator access changed or expired. Unlock again.");
        }
      }
      if (isNamedStationAccess(nextStation.policy.mode)) {
        const eligible=await listStationOperators(device);
        if (!current()) return;
        setOperators(eligible);
        setSelected(previous=>eligible.some(item=>item.employeeId===previous) ? previous
          : eligible.length===1&&eligible[0].pinReady ? eligible[0].employeeId : null);
      } else { setOperators([]); }
    } catch (cause) {
      if(checkedDevice&&cause instanceof StationApiError&&isStationAccessDenial(cause.reason)){
        await invalidatePreparedStationOfflineAccess(checkedDevice,cause.reason).catch(()=>undefined);
      }
      if (!current()) return;
      setConnectionLost(cause instanceof StationApiError&&cause.reason==="NETWORK_UNAVAILABLE");
      setGrant(null);
      setStation(null);
      setStationLabel(null);
      setError(cause instanceof Error ? cause.message : "Station access is unavailable.");
    } finally { checking.current=false;if (generation === accessGeneration.current) setBusy(false); }
  }, [leaveManagerAccess, lockCurrent,enterAccountWorkspace]);

  useFocusEffect(useCallback(()=>{
    routeActiveRef.current=true;void check();
    return()=>{
      routeActiveRef.current=false;accessGeneration.current++;invalidateStationOutagePermit();outageHandler.current=null;
      const value=latest.current;latest.current={...value,grant:null};setGrant(null);
      if(shortOutageActiveRef.current&&value.identity&&value.grant)void lockCurrent(value.identity,value.grant).catch(()=>undefined);
    };
  },[check,lockCurrent]));
  const previousSection=useRef(section??'sell');
  useEffect(()=>{
    if(previousSection.current===(section??'sell'))return;
    previousSection.current=section??'sell';invalidateStationOutagePermit();
    const value=latest.current;if(shortOutageActiveRef.current&&value.identity&&value.grant)void lockCurrent(value.identity,value.grant).catch(()=>undefined);
  },[section,lockCurrent]);
  useEffect(()=>{
    if(!connectionLost||offlineEntry||offlineContext)return;
    const timer=setInterval(()=>{if(foreground.current&&!checking.current)void check();},10_000);
    return ()=>clearInterval(timer);
  },[connectionLost,check,offlineEntry,offlineContext]);
  useEffect(() => { const timer = setTimeout(() => void check(), 0); return () => clearTimeout(timer); }, [check]);
  useEffect(() => {
    const change = AppState.addEventListener("change", (state) => {
      const current = latest.current;
      if (state !== "active") {
        invalidateStationOutagePermit();
        foreground.current = false; accessGeneration.current += 1; setPin(""); setBusy(false);
        if ((shortOutageActiveRef.current||current.station?.policy.lockOnBackground) && current.grant && current.identity) {
          void lockCurrent(current.identity, current.grant).catch(() => undefined);
        }
      } else { foreground.current = true; void check(); }
    });
    const blur = AppState.addEventListener("blur", () => {
      invalidateStationOutagePermit();
      foreground.current = false; accessGeneration.current += 1; setPin(""); setBusy(false);
      const current = latest.current;
      if ((shortOutageActiveRef.current||current.station?.policy.lockOnBackground) && current.grant && current.identity) {
        void lockCurrent(current.identity, current.grant).catch(() => undefined);
      }
    });
    const focus = AppState.addEventListener("focus", () => {
      foreground.current = AppState.currentState === "active";
      if (foreground.current) void check();
    });
    const timer = setInterval(() => {
      const current = latest.current;
      if (current.grant && current.station) {
        const nowMs = Date.now();
        const reason = stationLockReason({ nowMs, lastActivityMs: lastActivity.current,
          autoLockSeconds: current.station.policy.autoLockSeconds, grantExpiresAt: current.grant.expiresAt });
        if (reason && current.identity) {
          void lockCurrent(current.identity, current.grant).catch(() => undefined);
        } else if (!shortOutageActiveRef.current&&nowMs - lastRefresh.current >= 60_000) {
          lastRefresh.current = nowMs;
          void check();
        }
      }
    }, 5_000);
    return () => { accessGeneration.current += 1; change.remove(); blur.remove(); focus.remove(); clearInterval(timer); };
  }, [check, lockCurrent]);

  useEffect(()=>{
    if(!connectionLost||!identity||station||busy||offlineContext)return;
    let active=true;const generation=accessGeneration.current;
    void inspectPreparedOfflineEntry(identity).then(entry=>{if(active&&generation===accessGeneration.current)setOfflineEntry(entry);}).catch(()=>{if(active)setOfflineEntry(null);});
    return()=>{active=false;};
  },[connectionLost,identity,station,busy,offlineContext]);
  const lockOffline=useCallback((reason?:string)=>{accessGeneration.current+=1;setOfflineContext(null);setPin("");setBusy(false);if(reason){setError(reason);setOfflineEntry(null);}},[]);
  const pinAttempt = useRef(false);
  const unlockOffline=async(submittedPin:string)=>{
    if(!identity||!offlineEntry||busy||pinAttempt.current||!foreground.current)return;
    const generation=accessGeneration.current;pinAttempt.current=true;setBusy(true);setPin("");setError(null);
    try{
      const context=await unlockOfflineWorkspace(identity,submittedPin);
      await readOfflineCart(context.workspace);const saved=await readOfflineCheckout(context.workspace.organizationId,context.workspace.deviceId);if(saved)assertOfflineCheckoutPayload(context,saved.payload);
      if(generation===accessGeneration.current&&foreground.current){setOfflineContext(context);setPinHelp(false);}
    }catch(e){if(generation===accessGeneration.current)setError(e instanceof Error?e.message:"Offline access is unavailable.");}
    finally{pinAttempt.current=false;if(generation===accessGeneration.current)setBusy(false);}
  };
  const unlock = async (submittedPin = pin) => {
    if (!identity || !station || busy || !foreground.current || pinAttempt.current || submittedPin.length < station.policy.pinMinLength) return;
    const pinOnly = station.policy.pinOnlyEntry === true && !pinHelp;
    if (!pinOnly && isNamedStationAccess(station.policy.mode) && !selected) return;
    const generation = accessGeneration.current;
    pinAttempt.current = true;
    const current = () => generation === accessGeneration.current && foreground.current;
    setBusy(true); setError(null); setPin("");
    try {
      if (!pinOnly) await assertStationCartAccess(identity, station, {
        kind: isNamedStationAccess(station.policy.mode) ? "INDIVIDUAL_OPERATOR" : "SHARED_LOCATION_OPERATOR",
        employeeId: isNamedStationAccess(station.policy.mode) ? selected : null,
      });
      if (!current()) return;
      const next = pinOnly ? await unlockStationPin(identity, submittedPin) : await unlockStation(identity, submittedPin, isNamedStationAccess(station.policy.mode) ? selected ?? undefined : undefined);
      try { await assertStationCartAccess(identity, station, next.operator); }
      catch (cause) { await lockCurrent(identity,next); throw cause; }
      if (!current()) { await lockCurrent(identity, next); return; }
      if (next.policyVersion !== station.policy.version) {
        setError("Access policy changed. Refresh this station.");
        await lockCurrent(identity, next); return;
      }
      await writeStationGrant(identity.credential.deviceId, next);
      if (!current()) { await lockCurrent(identity, next); return; }
      setGrant(next); setPaymentOpen(false); setShowActions(false); setPinHelp(false); setPin(""); lastActivity.current = Date.now();
      lastRefresh.current = Date.now();
    } catch (cause) { if (current()) {setError(cause instanceof Error ? cause.message : "Unable to unlock."); setPin("");} }
    finally { pinAttempt.current = false; if (current()) setBusy(false); }
  };
  const lock = async (switching: boolean) => {
    if (!identity || !grant) return;
    if (switching) {
      try {
        if (station && (await loadStationCart(identity, grant, station)).length) {
          setError("Explicitly discard the saved unsent cart before switching employees. Lock register keeps it for the original operator.");
          return;
        }
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Saved cart access could not be verified."); return; }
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
    if (!identity || !station || !isNamedStationAccess(station.policy.mode)) return;
    try { setOperators(await listStationOperators(identity, value)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load operators."); }
  };

  if(accountEntryError&&station?.policy.pinRequired===false&&!grant)return <SafeAreaView style={{flex:1,justifyContent:"center",padding:24,gap:16,backgroundColor:tindioTheme.color.surface.app}}>
    <Text accessibilityRole="header" style={{fontSize:24,fontWeight:"700"}}>Sign in to open POS</Text>
    <Text accessibilityRole="alert">{accountEntryError}</Text>
    <Pressable accessibilityRole="button" style={buttonStyle} onPress={()=>router.replace("/sign-in")}><Text>Sign in</Text></Pressable>
    <Pressable accessibilityRole="button" style={buttonStyle} onPress={()=>void check()}><Text>Retry POS access</Text></Pressable>
  </SafeAreaView>;
  if(offlineContext&&identity&&!grant)return <StationOfflineCashier context={offlineContext} onLock={lockOffline} onReconnect={()=>void check()}/>;
  if (!grant && !pinHelp && (identity || station || busy)) return <SafeAreaView style={{flex:1,backgroundColor:"#FFFFFF",borderTopWidth:3,borderTopColor:tindioTheme.color.brand.primary}}>
    <View style={{flex:1,width:"100%",maxWidth:560,alignSelf:"center",paddingHorizontal:24,paddingTop:32,gap:32}}>
      <Text accessibilityRole="header" style={{fontSize:28,fontWeight:"800",letterSpacing:2,color:tindioTheme.color.brand.primary,textAlign:"center"}}>TINDIO</Text>
      <View style={{flex:1,justifyContent:"center"}}>
        {!station&&offlineEntry?<><Text style={{textAlign:"center",marginBottom:12}}>Offline cash · enter your prepared PIN</Text><StationPinPad clean value={pin} minimum={6} length={offlineEntry.pointer.pinLength} label="PIN" disabled={busy} onChange={setPin} onComplete={value=>void unlockOffline(value)}/></>:station?<StationPinPad clean value={pin} minimum={station.policy.pinMinLength}
          length={(station.policy.pinOnlyEntry && station.policy.mode==="INDIVIDUAL_OPERATOR_PIN" && station.policy.pinMinLength===4 ? 4 : isNamedStationAccess(station.policy.mode)?operators.find(item=>item.employeeId===selected)?.pinLength:station.policy.pinLength)??null}
          label="PIN" disabled={busy||(!station.policy.pinOnlyEntry&&isNamedStationAccess(station.policy.mode)&&!selected)}
          onChange={value=>{setPin(value);lastActivity.current=Date.now();}} onComplete={value=>void unlock(value)} />
          :busy?<TindioProgressIndicator label="Opening POS" />:null}
        {!station&&!offlineEntry&&!busy?<><Text style={{textAlign:"center",marginTop:12}}>{STATION_CONNECTION_COPY.offline}</Text><Pressable accessibilityRole="button" onPress={()=>void check()} style={buttonStyle}><Text style={{textAlign:"center"}}>{STATION_CONNECTION_COPY.retry}</Text></Pressable></>:null}
        {error?<Text accessibilityRole="alert" style={{marginTop:16,textAlign:"center",color:tindioTheme.color.status.danger.content}}>{error}</Text>:null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="PIN help" onPress={()=>setPinHelp(true)} style={{minHeight:48,minWidth:48,alignSelf:"flex-end",justifyContent:"center"}}><Text style={{fontSize:24,color:tindioTheme.color.content.secondary}}>⋯</Text></Pressable>
    </View>
  </SafeAreaView>;
  if(grant&&identity&&station)return <SafeAreaView style={{flex:1,backgroundColor:tindioTheme.color.surface.app}}>
    <StatusBar style="dark"/>
    <CashierRegisterHeader employeeName={grant.operator.displayName} organizationName={stationLabel??station.deviceName}
      itemCount={cartSummary?.quantity??0} mode={shortOutageActive?'offline':'online'} shiftOpen={cashierShiftOpen} onMenu={()=>{setShowActions(true);lastActivity.current=Date.now();}}/>
    {isUpxPreview?<Text style={{paddingHorizontal:16,paddingVertical:4,backgroundColor:tindioTheme.color.status.warning.surface}}>PREVIEW · sample data · no real payments</Text>:null}
    {error?<Text accessibilityRole="alert" style={{padding:12,color:tindioTheme.color.status.danger.content}}>{error}</Text>:null}
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" onScroll={event=>{lastActivity.current=Date.now();if(!restoringScroll.current)scrollPositions.current[scrollKey]=event.nativeEvent.contentOffset.y;}} scrollEventThrottle={100}
      contentContainerStyle={{padding:12,paddingBottom:cartSummary?.visible&&!allowsColumns?112:24,flexGrow:1}}>
      <StationCashier key={grant.sessionId} identity={identity} station={station} grant={grant} pane={pane} onPaneChange={setPane}
        onOutageHandler={registerOutage} onReconnect={()=>void check()}
        routeActive={routeActive}
        isRouteActive={isRouteActive}
        paymentOpen={paymentOpen} onPaymentOpenChange={setPaymentOpen} onCartSummary={updateCartSummary} onShiftState={setCashierShiftOpen} onActivity={()=>{lastActivity.current=Date.now();}}
        onSaleCompleted={()=>{if(station.policy.lockAfterCheckout)void lockCurrent(identity,grant).catch(()=>undefined);}}/>
    </ScrollView>
    {cartSummary?.visible&&!allowsColumns?<CashierCartSummary quantity={cartSummary.quantity} total={cartSummary.total} cartOpen={pane==='cart'} canCharge={cartSummary.canCharge}
      onViewCart={()=>{setPane(pane==='cart'?'products':'cart');lastActivity.current=Date.now();}} onCharge={()=>{setPaymentOpen(true);lastActivity.current=Date.now();}}/>:null}
    <StationOverlay visible={showActions} onRequestClose={()=>setShowActions(false)}><SafeAreaView style={{flex:1,backgroundColor:tindioTheme.color.surface.app}}>
      <ScrollView contentContainerStyle={{padding:16,gap:12}}><Text accessibilityRole="header" style={{fontSize:24,fontWeight:"700"}}>POS menu</Text>
        {POS_STATION_SECTIONS.map(item=><Pressable key={item.id} accessibilityRole="button" style={buttonStyle} onPress={()=>{router.setParams({section:item.id});setShowActions(false);lastActivity.current=Date.now();}}><Text>{item.label}</Text></Pressable>)}
        <Pressable accessibilityRole="button" style={buttonStyle} onPress={()=>{setShowActions(false);void lock(false);}}><Text>{copy.lock}</Text></Pressable>
        <Pressable accessibilityRole="button" style={buttonStyle} onPress={()=>{setShowActions(false);void lock(true);}}><Text>{copy.switchOperator}</Text></Pressable>
        <StationOfflineSetup identity={identity} station={station} grant={grant} onActivity={()=>{lastActivity.current=Date.now();}}/>
        {mobileEnvironment.ownerAccessEnabled?<Pressable accessibilityRole="button" style={buttonStyle} onPress={()=>{setShowActions(false);router.push("/owner-approval");}}><Text>Review owner approvals</Text></Pressable>:null}
        <Pressable accessibilityRole="button" style={buttonStyle} onPress={()=>setShowActions(false)}><Text>Back to POS</Text></Pressable>
      </ScrollView></SafeAreaView></StationOverlay>
  </SafeAreaView>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: tindioTheme.color.surface.app }}>
    <StatusBar style="dark" />
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" onScroll={event => { if (latest.current.grant) lastActivity.current = Date.now(); if (!restoringScroll.current) scrollPositions.current[scrollKey] = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={100}
      contentContainerStyle={{ flexGrow: 1, alignItems: "center", padding: 16, paddingBottom: grant && cartSummary?.visible ? 112 : 24, gap: 12 }}>
      <View style={{ width: "100%", maxWidth: allowsColumns ? 1200 : 540, gap: 12 }}>
        {isUpxPreview ? <Text style={{padding:8,borderRadius:8,backgroundColor:tindioTheme.color.status.warning.surface,color:tindioTheme.color.status.warning.content}}>PREVIEW · sample data · no real payments</Text> : null}
        <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "700", color: tindioTheme.color.content.primary }}>{station?.deviceName || "TINDIO POS"}</Text>
        {stationLabel ? <Text style={{ color: tindioTheme.color.content.secondary }}>{stationLabel}</Text> : null}
        {busy ? <TindioProgressIndicator label="Checking station access" /> : null}
        {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: "#A32D2D" }}>{error}</Text> : null}
        {station ? <View style={{ gap: 14 }}>
          <Text accessibilityRole="header" style={{ fontSize: 23, fontWeight: "700" }}>{operators.length===1&&operators[0].pinReady ? operators[0].displayName : POS_ACCESS_PRESENTATION[station.policy.mode].heading}</Text>
          {station.policy.mode==="OWNER_QUICK_ACCESS"?<Text>{OWNER_PIN_ACCESS_HELP}</Text>:null}
          {isNamedStationAccess(station.policy.mode) ? <>
            {operators.length>1 || search.length>0 ? <TextInput accessibilityLabel={station.policy.mode==="OWNER_QUICK_ACCESS"?"Find owner":"Search employees"} value={search} onChangeText={(value) => void searchOperators(value)} placeholder="Search name or employee number" placeholderTextColor="#5C6963" style={{ minHeight: 48, borderWidth: 1, borderRadius: 8, padding: 10 }} /> : null}
            {operators.length===0?<Text>{station.policy.mode==="OWNER_QUICK_ACCESS"?"No eligible owner is assigned to this location. Ask an owner to review station access.":"No matching employees."}</Text>:null}
            {operators.length===1&&!search ? null : operators.map((operator) => <Pressable key={operator.employeeId} accessibilityRole="radio" accessibilityState={{ selected: selected === operator.employeeId, disabled: !operator.pinReady }} onPress={() => { setSelected(operator.employeeId); setPin(""); lastActivity.current = Date.now(); }} disabled={!operator.pinReady} style={[buttonStyle, { borderWidth: 1, borderColor: selected === operator.employeeId ? "#173D35" : "#AAB4AE" }]}><Text>{operator.displayName} · {operator.employeeNumber}{operator.pinReady ? "" : " · PIN setup required"}</Text></Pressable>)}
          </> : <Text>This PIN is shared at this location. Transactions are attributed to shared access.</Text>}
          <StationPinPad value={pin} minimum={station.policy.pinMinLength} length={(isNamedStationAccess(station.policy.mode) ? operators.find(item => item.employeeId === selected)?.pinLength : station.policy.pinLength) ?? null} label={POS_ACCESS_PRESENTATION[station.policy.mode].pinLabel} disabled={busy || (isNamedStationAccess(station.policy.mode) && !operators.some(item => item.employeeId === selected && item.pinReady))} onChange={value => { setPin(value); lastActivity.current = Date.now(); }} onComplete={value => void unlock(value)} />
          <Pressable accessibilityRole="button" onPress={() => void check()} style={buttonStyle}><Text>Refresh station</Text></Pressable>
        </View> : null}
        {!grant&&pinHelp?<Text>{STATION_CONNECTION_COPY.offline}</Text>:null}
        {!grant && error ? <Pressable accessibilityRole="button" onPress={() => router.replace("/sign-in")} style={buttonStyle}><Text>Manager sign in to repair this station</Text></Pressable> : null}
      </View>
    </ScrollView>
    {grant && cartSummary?.visible && !allowsColumns ? <View style={{ position: "absolute", bottom: 16 + insets.bottom, left: 16, right: 16, padding: 12, borderRadius: 12, backgroundColor: tindioTheme.color.brand.primary }}>
      <Pressable accessibilityRole="button" onPress={() => { setPane(pane === "cart" ? "products" : "cart"); }} style={{ minHeight: 48, justifyContent: "center" }}>
        <Text style={{ color: tindioTheme.color.content.inverse, fontSize: 16, fontWeight: "700" }}>{cartSummary.quantity} items · {cartSummary.total} · {pane === "cart" ? "Back to products" : "Review cart"}</Text>
      </Pressable>
    </View> : null}
  </SafeAreaView>;
}
