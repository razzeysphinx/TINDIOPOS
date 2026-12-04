import {useCallback,useEffect,useRef,useState} from "react";
import {AppState,Pressable,ScrollView,Text,TextInput,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {type StationCatalogBrowse,type PosStationCashCatalog,initialStationCatalogBrowse} from "@tindio/contracts/station-cash-catalog";
import {getOfflineVerifierCapabilities,consumeOfflineTrustedTimeProof} from "../../../modules/tindio-offline-verifier";
import {readPreparedStationOfflineManifest} from "./station-offline-store";
import {StationProductBrowser} from "./station-product-browser";
import {createStationCashierOperationGate} from "./station-cashier-operation";
import {stationCashAmountMinor} from "./station-cash-amount";
import {tindioTheme} from "../../ui/theme";
import {assertOfflineCheckoutPayload,acknowledgeOfflineCheckout,acceptPreparedOfflineCheckout,prepareOfflineCheckout,readOfflineCart,readOfflineCheckout,saveOfflineCart,type OfflineSellingContext,type OfflineStationCartItem,type OfflineCheckout} from "./station-offline-checkout-store";
import {readOutboxEventForKey} from "../../db/outbox";
import type {DurableOutboxEvent} from "../outbox/outbox-types";
export function StationOfflineCashier({context,onLock,onReconnect}:{context:OfflineSellingContext;onLock:(reason?:string)=>void;onReconnect:()=>void}){
 const {workspace:w,session}=context;
 const [cart,setCart]=useState<OfflineStationCartItem[]>([]),[pending,setPending]=useState<OfflineCheckout|null>(null),[receipt,setReceipt]=useState<DurableOutboxEvent|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true),[pane,setPane]=useState<"products"|"cart">("products"),[tendered,setTendered]=useState(""),[discard,setDiscard]=useState(false);
 const [gate]=useState(createStationCashierOperationGate),activity=useRef(0);
 const touch=()=>{activity.current=performance.now();};
 const money=(n:number)=>w.currencyCode+" "+(n/100).toFixed(2);
 const total=cart.reduce((s,i)=>s+i.priceMinor*i.quantity,0),cash=stationCashAmountMinor(tendered);
 const load=useCallback(async()=>{try{const p=await readOfflineCheckout(w.organizationId,w.deviceId);if(p)assertOfflineCheckoutPayload(context,p.payload);
 const saved=p?.state==="ACCEPTED"?await readOutboxEventForKey(w.organizationId,p.payload.idempotencyKey):null;
 if(p?.state==="ACCEPTED"&&(!saved||saved.eventId!==p.payload.eventId||saved.snapshot.employeeId!==w.employeeId||saved.snapshot.totalMinor!==p.payload.totalMinor||saved.snapshot.currencyCode!==w.currencyCode))throw Error("The saved local receipt needs review. Connect to TINDIO.");
 setPending(p);setReceipt(saved);setCart(await readOfflineCart(w));}catch(e){setError(e instanceof Error?e.message:"Saved work could not be read.");}finally{setBusy(false);}},[w,context]);
 useEffect(()=>{const timer=setTimeout(()=>{void load();},0);return()=>clearTimeout(timer);},[load]);
 useEffect(()=>{
  activity.current=performance.now();
  const change=AppState.addEventListener("change",s=>{if(s!=="active")onLock();}),blur=AppState.addEventListener("blur",()=>onLock());
  let active=true,checking=false;
  const timer=setInterval(async()=>{
   if(checking)return;checking=true;
   try{
    if(performance.now()-activity.current>=5*60_000){if(active)onLock();return;}
    const caps=await getOfflineVerifierCapabilities(),prepared=await readPreparedStationOfflineManifest(w.deviceId);
    if(!caps.offlineUnlockAvailable||!prepared||prepared.scope.verifierId!==context.pointer.verifierId)throw Error("Offline access changed. Connect to TINDIO.");
    const proof=await consumeOfflineTrustedTimeProof(prepared.scope);
    if(proof.attestationId!==prepared.scope.trustedTimeAttestationId||proof.trustedTimeSec>=session.expiresAtSec)throw Error("Offline access expired. Connect to TINDIO.");
   }catch(e){if(active)onLock(e instanceof Error?e.message:"Offline access expired. Connect to TINDIO.");}finally{checking=false;}
  },5000);
  return()=>{active=false;clearInterval(timer);change.remove();blur.remove();};
 },[w.deviceId,context.pointer.verifierId,session.expiresAtSec,onLock]);
 const page=useCallback(async(query:StationCatalogBrowse,text:string):Promise<PosStationCashCatalog>=>{
  const q=text.trim().toLocaleLowerCase();
  let items=w.items.filter(i=>(!query.categoryId||i.categoryId===query.categoryId)&&(!query.favoritesOnly||i.favoritePosition!==null)&&(!query.barcode||i.barcode===query.barcode)&&(!q||[i.name,i.sku,i.barcode].some(v=>v?.toLocaleLowerCase().includes(q))));
  if(query.favoritesOnly)items=[...items].sort((a,b)=>(a.favoritePosition??999)-(b.favoritePosition??999));
  const total=items.length,offset=query.offset;
  return {ok:true,organizationId:w.organizationId,storeId:w.storeId,registerId:w.registerId,operatorSessionId:w.operatorSessionId,currencyCode:w.currencyCode,items:items.slice(offset,offset+12),cashPaymentMethods:w.cashPaymentMethods,browse:{...query,search:text.trim(),total,nextOffset:offset+12<total?offset+12:null,categories:w.categories,unsupportedCount:w.unsupportedCount}};
 },[w]);
 const [initial,setInitial]=useState<PosStationCashCatalog|null>(null);
 useEffect(()=>{void page(initialStationCatalogBrowse(),"").then(setInitial);},[page]);
 const update=async(items:OfflineStationCartItem[])=>{
  if(busy||pending)return;const release=gate.tryAcquire();if(!release)return;setBusy(true);setError("");touch();
  try{await saveOfflineCart(w,items);setCart(items);setDiscard(false);}catch(e){setError(e instanceof Error?e.message:"The cart could not be saved.");}finally{release();setBusy(false);}
 };
 const act=async(kind:"accept"|"retry"|"ack")=>{
  const release=gate.tryAcquire();if(!release)return;setBusy(true);setError("");touch();
  try{
   if(kind==="ack"&&pending){await acknowledgeOfflineCheckout(context,pending);setPending(null);setReceipt(null);setCart([]);setTendered("");setPane("products");return;}
   const saved=kind==="retry"?pending:await prepareOfflineCheckout(context,cart,cash??-1);
   if(!saved)throw Error("No saved offline request was found.");setPending(saved);
   const event=await acceptPreparedOfflineCheckout(context,saved);setPending({...saved,state:"ACCEPTED"});setReceipt(event);setCart([]);
  }catch(e){setError(e instanceof Error?e.message:"The offline sale was not confirmed.");await load();}finally{release();setBusy(false);}
 };
 const button={minHeight:48,minWidth:48,padding:12,justifyContent:"center" as const,borderRadius:8};
 return <SafeAreaView style={{flex:1,backgroundColor:tindioTheme.color.surface.app}}>
  <View style={{paddingHorizontal:16,paddingVertical:8,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{fontWeight:"700",fontSize:20,color:tindioTheme.color.brand.primary}}>TINDIO · Offline cash</Text><Pressable accessibilityRole="button" style={button} onPress={()=>onLock()}><Text>Lock POS</Text></Pressable></View>
  <ScrollView contentContainerStyle={{padding:16,gap:12}} keyboardShouldPersistTaps="handled" onTouchStart={touch}>
   <Text>Cash only · {session.displayName}</Text><Text>Sales are saved on this device and need synchronization. Check receipts before taking another payment.</Text>
   <Pressable accessibilityRole="button" style={button} disabled={busy} onPress={onReconnect}><Text>Check connection</Text></Pressable>
   {error?<Text accessibilityRole="alert" style={{color:"#A32D2D"}}>{error}</Text>:null}
   {pending?<View style={{gap:12}}>
    <Text accessibilityRole="header">Saved offline sale</Text>
    <Text>{pending.state==="ACCEPTED"?"Saved on device · awaiting synchronization":"This request is saved. Its result is not yet confirmed."}</Text>
    <Text>{receipt?.localReference??"Original request retained"} · Total {money(pending.payload.totalMinor)} · Cash {money(pending.payload.tenderedMinor)}</Text>
    {pending.state==="ACCEPTED"?<><Text>Change {money(pending.payload.tenderedMinor-pending.payload.totalMinor)}</Text><Pressable accessibilityRole="button" disabled={busy} style={button} onPress={()=>void act("ack")}><Text>Acknowledge local receipt and start next sale</Text></Pressable></>:
     <><Pressable accessibilityRole="button" disabled={busy} style={button} onPress={()=>void act("retry")}><Text>Check and retry the same saved request</Text></Pressable><Text>If this cannot finish, connect and recover the original sale. Do not create a replacement sale.</Text></>}
   </View>:<>
    <View style={{flexDirection:"row",gap:12}}><Pressable accessibilityRole="button" style={button} onPress={()=>setPane("products")}><Text>Products</Text></Pressable><Pressable accessibilityRole="button" style={button} onPress={()=>setPane("cart")}><Text>{"Cart ("+cart.reduce((s,i)=>s+i.quantity,0)+")"}</Text></Pressable></View>
    <View style={{display:pane==="products"?"flex":"none"}}>{initial?<StationProductBrowser initialCatalog={initial} disabled={busy} onActivity={touch} fetchPage={page} onAdd={i=>{
     const old=cart.find(x=>x.productId===i.productId&&x.variantId===i.variantId);
     if(old&&old.quantity>=9999)return;
     const next=old?cart.map(x=>x===old?{...x,quantity:x.quantity+1}:x):[...cart,{productId:i.productId,variantId:i.variantId,name:i.name,sku:i.sku,unit:i.unit,priceMinor:i.priceMinor,quantity:1}];
     if(next.length<=100)void update(next);
    }}/>:<Text>Reading prepared items…</Text>}</View>
    <View style={{display:pane==="cart"?"flex":"none",gap:12}}>
     {cart.map(i=><View key={i.productId+":"+i.variantId} style={{gap:6}}><Text>{i.name+" · "+i.quantity+" · "+money(i.priceMinor*i.quantity)}</Text><View style={{flexDirection:"row",gap:12}}><Pressable accessibilityRole="button" disabled={busy} style={button} onPress={()=>void update(cart.flatMap(x=>x===i?x.quantity>1?[{...x,quantity:x.quantity-1}]:[]:[x]))}><Text>{"Decrease "+i.name}</Text></Pressable><Pressable accessibilityRole="button" disabled={busy||i.quantity>=9999} style={button} onPress={()=>void update(cart.map(x=>x===i?{...x,quantity:x.quantity+1}:x))}><Text>{"Increase "+i.name}</Text></Pressable></View></View>)}
     <Text style={{fontSize:20,fontWeight:"700"}}>{"Total "+money(total)}</Text>
     <TextInput accessibilityLabel="Cash received" inputMode="decimal" value={tendered} onChangeText={v=>{setTendered(v);touch();}} placeholder="Cash received" style={[button,{borderWidth:1}]} />
     <Pressable accessibilityRole="button" disabled={busy||!cart.length||cash===null||cash<total||cash>9_999_999_999_999||total>9_999_999_999_999||!Number.isSafeInteger(total)} style={[button,{backgroundColor:tindioTheme.color.status.success.surface}]} onPress={()=>void act("accept")}><Text>Record cash sale offline</Text></Pressable>
     {cart.length?<Pressable accessibilityRole="button" disabled={busy} style={button} onPress={()=>setDiscard(true)}><Text>Discard unsent cart</Text></Pressable>:null}
     {discard?<><Text>Discard this unsent cart? A saved payment request cannot be discarded here.</Text><Pressable accessibilityRole="button" disabled={busy} style={button} onPress={()=>void update([])}><Text>Confirm discard unsent cart</Text></Pressable></>:null}
    </View>
   </>}
  </ScrollView>
  {!pending&&cart.length&&pane==="products"?<Pressable accessibilityRole="button" style={[button,{backgroundColor:tindioTheme.color.brand.primary,margin:12}]} onPress={()=>setPane("cart")}><Text style={{color:"white"}}>{cart.reduce((s,i)=>s+i.quantity,0)+" items · "+money(total)+" · Review cart"}</Text></Pressable>:null}
 </SafeAreaView>;
}
