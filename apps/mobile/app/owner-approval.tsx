import { useCallback,useEffect,useRef,useState } from "react";
import { router,useFocusEffect } from "expo-router";
import { AppState,Pressable,ScrollView,Text,TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OWNER_ACCESS_FAILURE,ownerOperationLabels,type OwnerAccessResult } from "@tindio/contracts/owner-access";
import { formatStationCashMinor } from "@tindio/contracts/station-checkout-outcome";
import { ownerAccess } from "../src/features/session/owner-access-api";
import { loadActiveMobileDeviceIdentity } from "../src/features/device/device-store";
import { mobileEnvironment } from "../src/lib/env";
type Success=Extract<OwnerAccessResult,{ok:true}>;
const touch={minHeight:48,padding:12,justifyContent:"center" as const};
export default function OwnerApprovalScreen(){
 const [organization,setOrganization]=useState<string|null>(null),[requests,setRequests]=useState<NonNullable<Success["requests"]>>([]);
 const [challenge,setChallenge]=useState<Success["challenge"]>(),[pin,setPin]=useState("");
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");const active=useRef(false);
 const revision=useRef(0),mounted=useRef(false),foreground=useRef(AppState.currentState==="active");
 const focused=useRef(false);
 const isCurrent=useCallback((startedAt:number)=>mounted.current&&focused.current&&foreground.current&&startedAt===revision.current,[]);
 const refresh=useCallback(async()=>{
  if(active.current||!focused.current||!foreground.current||!mobileEnvironment.ownerAccessEnabled)return;
  const startedAt=revision.current;active.current=true;setBusy(true);setOrganization(null);setRequests([]);
  try{const device=await loadActiveMobileDeviceIdentity();if(!isCurrent(startedAt))return;
   if(!device){setMessage("Enroll a station before reviewing owner approvals.");return;}
   setOrganization(device.organizationId);const result=await ownerAccess(device.organizationId,{ownerAction:"pending"});
   if(!isCurrent(startedAt))return;
   if(result.ok){setRequests(result.requests??[]);setMessage("Review one pending action. Approval does not execute it.");}
   else setMessage(OWNER_ACCESS_FAILURE);
  }catch{if(isCurrent(startedAt))setMessage(OWNER_ACCESS_FAILURE);}
  finally{active.current=false;if(mounted.current)setBusy(false);}
 },[isCurrent]);
 useEffect(()=>{const timer=setTimeout(()=>{void refresh();},0);return()=>clearTimeout(timer);},[refresh]);
 useFocusEffect(useCallback(()=>{
  focused.current=true;
  return()=>{focused.current=false;revision.current+=1;setPin("");setChallenge(undefined);};
 },[]));
 useEffect(()=>{
  mounted.current=true;
  const hide=()=>{foreground.current=false;revision.current+=1;setPin("");setChallenge(undefined);};
  const listener=AppState.addEventListener("change",state=>{if(state!=="active")hide();else foreground.current=true;});
  const blur=AppState.addEventListener("blur",hide);
  const focus=AppState.addEventListener("focus",()=>{foreground.current=AppState.currentState==="active";});
  return()=>{mounted.current=false;revision.current+=1;listener.remove();blur.remove();focus.remove();};
 },[]);
 async function submit(requestId:string){
  if(active.current||!focused.current||!foreground.current||!organization)return;
  const startedAt=revision.current;
  const input=challenge?{ownerAction:"approve" as const,approvalRequestId:challenge.requestId,
    challengeId:challenge.id,digest:challenge.digest,pin}:{ownerAction:"challenge" as const,approvalRequestId:requestId};
  active.current=true;setBusy(true);setMessage("");setPin("");
  try{const result=await ownerAccess(organization,input);
   if(!isCurrent(startedAt))return;
   if(!result.ok){setChallenge(undefined);setMessage(OWNER_ACCESS_FAILURE);}
   else if(result.challenge)setChallenge(result.challenge);
   else{setChallenge(undefined);setRequests(current=>current.filter(item=>item.id!==requestId));setMessage("Owner approval recorded. Return to the original operation to complete it.");}
  }catch{if(isCurrent(startedAt)){setChallenge(undefined);setMessage(OWNER_ACCESS_FAILURE);}}
  finally{active.current=false;if(mounted.current)setBusy(false);}
 }
 return <SafeAreaView style={{flex:1}}><ScrollView contentContainerStyle={{padding:24,gap:16}} keyboardShouldPersistTaps="handled">
  <Text accessibilityRole="header" style={{fontSize:26,fontWeight:"700"}}>Owner action approval</Text>
  {!mobileEnvironment.ownerAccessEnabled?<Text>Owner action approval is not enabled on this app.</Text>:<>
   <Text>Use a fresh owner PIN to approve one of your pending actions. Existing staff approval rules still apply.</Text>
   {challenge?<><Text>Confirm {ownerOperationLabels[challenge.operation]}. {challenge.reason}</Text>
    {challenge.amountMinor!==null?<Text>{formatStationCashMinor(challenge.amountMinor,challenge.currencyCode)}</Text>:null}
    <TextInput accessibilityLabel="Fresh owner PIN" secureTextEntry autoComplete="off" keyboardType="number-pad" maxLength={12}
     value={pin} editable={!busy} onChangeText={value=>setPin(value.replace(/\D/g,"").slice(0,12))} style={touch}/>
    <Pressable accessibilityRole="button" disabled={busy||!/^\d{6,12}$/.test(pin)} onPress={()=>{void submit(challenge.requestId);}} style={touch}><Text>Approve this action with owner PIN</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setChallenge(undefined);setPin("");}} style={touch}><Text>Cancel approval</Text></Pressable>
   </>:requests.map(item=><Pressable key={item.id} accessibilityRole="button" disabled={busy} onPress={()=>{void submit(item.id);}} style={touch}><Text>Review {ownerOperationLabels[item.operation]}: {item.reason}</Text></Pressable>)}
   <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setChallenge(undefined);setPin("");void refresh();}} style={touch}><Text>Refresh pending actions</Text></Pressable>
  </>}
  {message?<Text accessibilityLiveRegion="polite">{message}</Text>:null}
  <Pressable accessibilityRole="button" disabled={busy} onPress={()=>router.back()} style={touch}><Text>Back</Text></Pressable>
 </ScrollView></SafeAreaView>;
}
