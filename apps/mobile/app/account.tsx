import {stationPlatformEnabled} from "../src/features/station/station-platform-policy";
import { Redirect, router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { businessTypes, businessTypeLabels } from "@tindio/contracts";
import { accountAccessStage, onboardingSchema, type AccountAccess, type AccountAccessCommand, type OnboardingValues } from "@tindio/contracts/account-access";
import { requestAccountAccess } from "../src/features/session/account-access-api";
import { useSession } from "../src/features/session/session-provider";
import { mobileEnvironment } from "../src/lib/env";
import { canReleaseTransactionCustody } from "../src/features/offline/transaction-custody";
import { loadActiveMobileDeviceIdentity } from "../src/features/device/device-store";
import { TindioScreen } from "../src/ui/tindio-screen";
import { TindioButton } from "../src/ui/tindio-button";
import { TindioCard } from "../src/ui/tindio-card";
import { TindioFeedback } from "../src/ui/tindio-feedback";
import { tindioTheme } from "../src/ui/theme";
import { PublicPolicyLinks } from "../src/features/support/public-policy-links";

export default function AccountScreen() {
  const {session,loading,accessMode}=useSession();
  if(!mobileEnvironment.accountOnboardingEnabled)return <Redirect href="/" />;
  if(loading)return <TindioFeedback kind="loading" title="Checking sign-in" description="Opening account access." />;
  if(!session||accessMode!=="online")return <Redirect href="/sign-in" />;
  return <AccountWorkspace key={session.identity.subject} subject={session.identity.subject} />;
}
function AccountWorkspace({subject}:{subject:string}) {
  const {signOut,enterAccountWorkspace}=useSession();
  const [access,setAccess]=useState<AccountAccess|null>(null);
  const [busy,setBusy]=useState(true),[message,setMessage]=useState("");
  const [uncertain,setUncertain]=useState(false),[showBusiness,setShowBusiness]=useState(false);
  const [review,setReview]=useState<AccountAccessCommand|null>(null);
  const [business,setBusiness]=useState<OnboardingValues>({organizationName:"",storeName:"Main Store",registerName:"Register 1",businessType:"retail"});
  const generation=useRef(0),inFlight=useRef(false);
  const invalidate=useCallback(()=>{generation.current++;},[]);
  const refresh=useCallback(async()=>{
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);const request=++generation.current;
    try{const result=await requestAccountAccess(subject);if(request===generation.current){setAccess(result);setUncertain(false);setReview(null);setMessage("");}}
    catch(cause){if(request===generation.current)setMessage(cause instanceof Error?cause.message:"Account access is unavailable. Retry online.");}
    finally{inFlight.current=false;if(request===generation.current)setBusy(false);}
  },[subject]);
  useEffect(()=>{const timer=setTimeout(()=>void refresh(),0);return()=>{clearTimeout(timer);invalidate();};},[refresh,invalidate]);
  const act=async(command:AccountAccessCommand)=>{
    if(inFlight.current||uncertain)return;
    inFlight.current=true;setBusy(true);setMessage("");
    const request=++generation.current;
    try{
      const custody=await canReleaseTransactionCustody();if(!custody.ok)throw new Error(custody.message);
      const result=await requestAccountAccess(subject,command);
      if(request===generation.current){setAccess(result);setReview(null);setShowBusiness(false);}
    }catch(cause){if(request===generation.current){setUncertain(true);setReview(null);setMessage((cause instanceof Error?cause.message:"Setup could not be confirmed.")+" Refresh access before trying another setup action.");}}
    finally{inFlight.current=false;if(request===generation.current)setBusy(false);}
  };
  const enter=async(organizationId:string)=>{
    if(inFlight.current)return;inFlight.current=true;setBusy(true);
    try{const result=await enterAccountWorkspace(organizationId);if(!result.ok)setMessage(result.message);else router.replace("/(app)/pos");}
    finally{inFlight.current=false;setBusy(false);}
  };
  const returnToStation=async()=>{
    try{const identity=await loadActiveMobileDeviceIdentity();if(identity&&stationPlatformEnabled(Platform.OS,mobileEnvironment.stationAccessEnabled,mobileEnvironment.iosStationAccessEnabled))router.replace("/station" as never);else setMessage("This device has no supported prepared station. An authorized device manager must enroll it after business access is verified.");}
    catch{setMessage("Saved station could not be read. Retry; do not clear this device’s saved work.");}
  };
  const stage=access?accountAccessStage(access):null;
  return <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1}}>
    <TindioScreen scroll contentContainerStyle={{width:"100%",maxWidth:640,alignSelf:"center",gap:16}} testID="account-access-screen">
      <Text accessibilityRole="header" style={tindioTheme.typography.role.title}>Your TINDIO access</Text>
      <Text>{access?.email ?? "Checking your existing account"}</Text>
      <Text>Account sign-in opens setup and team access. A prepared register uses its own employee PIN.</Text>
      {busy?<TindioFeedback kind="loading" title="Checking access" description="Please wait for this account action to finish." />:null}
      {message?<TindioFeedback kind="restriction" title={uncertain?"Review setup outcome":"Access needs attention"} description={message} />:null}
      {stage==="IDENTITY_REVIEW"?<TindioCard title="Business identity needs review" description="Your account is signed in, but its business identity has not been linked. Ask your administrator or support. No business or owner access has been created.">{null}</TindioCard>:null}
      {stage==="ACCESS_PAUSED"?<TindioCard title="No active business assignment" description="Ask your business administrator to restore access. This account cannot create another business through this setup journey.">{null}</TindioCard>:null}
      {access?.memberships.map(item=><TindioCard key={item.organizationId} title={item.name} description={item.status==="active"?item.canUsePos?"Your account can use POS. Device enrollment still requires device-management permission.":"This assignment has no POS selling permission. Use your authorized Back Office workspace.":"Business access is paused. Ask an authorized business administrator."}>
        {item.status==="active"&&item.canUsePos?<TindioButton disabled={busy||uncertain} onPress={()=>void enter(item.organizationId)}>{"Open POS for "+item.name}</TindioButton>:null}
      </TindioCard>)}
      {stage==="INVITATION_REVIEW"?<Text>Review a team invitation. Your manager chooses the role and store; accepting does not make you an owner.</Text>:null}
      {access?.invitations.map(item=><TindioCard key={item.id} title={item.organizationName} description={item.roleName+" · "+item.storeName+" · Expires "+new Date(item.expiresAt).toLocaleString()}>
        <TindioButton disabled={busy||uncertain} onPress={()=>setReview({action:"accept-invitation",invitationId:item.id})}>{"Review invitation to "+item.organizationName}</TindioButton>
      </TindioCard>)}
      {stage==="NO_BUSINESS"?<TindioCard title="No business access yet" description="If you are joining a team, ask its administrator to invite this exact account email. Start a business only if you are its owner.">
        {access?.canCreateBusiness&&!showBusiness?<TindioButton disabled={busy||uncertain} onPress={()=>setShowBusiness(true)}>Set up my business</TindioButton>:null}
      </TindioCard>:null}
      {showBusiness&&access?.canCreateBusiness?<TindioCard title="Your first business" description="This explicitly creates a business, first store and register using PHP and Asia/Manila. This phone is enrolled separately.">
        {([['organizationName','Business name'],['storeName','First store'],['registerName','First register']] as const).map(([key,label])=><View key={key} style={{gap:6}}><Text>{label}</Text><TextInput accessibilityLabel={label} value={business[key]} maxLength={160} editable={!busy&&!uncertain} onChangeText={value=>{setBusiness(previous=>({...previous,[key]:value}));setReview(null);}} style={{minHeight:48,padding:12,borderWidth:1,borderColor:tindioTheme.color.border.default,borderRadius:8}} /></View>)}
        <Text>Business type</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{businessTypes.map(type=><Pressable key={type} accessibilityRole="radio" accessibilityState={{selected:business.businessType===type}} disabled={busy||uncertain} onPress={()=>{setBusiness(previous=>({...previous,businessType:type}));setReview(null);}} style={{minHeight:48,padding:10,justifyContent:"center",borderWidth:1,borderRadius:8,borderColor:tindioTheme.color.border.default}}><Text>{business.businessType===type?"● ":"○ "}{businessTypeLabels[type]}</Text></Pressable>)}</View>
        <TindioButton disabled={busy||uncertain} onPress={()=>{const parsed=onboardingSchema.safeParse(business);if(!parsed.success)setMessage(parsed.error.issues[0]?.message??"Check the business details.");else setReview({action:"create-business",business:parsed.data});}}>Review business setup</TindioButton>
      </TindioCard>:null}
      {review?<TindioCard title={review.action==="create-business"?"Confirm owner setup":"Confirm team assignment"} description={review.action==="create-business"?"Create "+review.business.organizationName+" and become its owner? This is separate from phone enrollment.":"Accept the selected role and store assignment for this account?"}>
        <TindioButton disabled={busy||uncertain} onPress={()=>void act(review)}>{"Confirm "+(review.action==="create-business"?"business setup":"invitation")}</TindioButton>
        <TindioButton disabled={busy} variant="ghost" onPress={()=>setReview(null)}>Keep reviewing</TindioButton>
      </TindioCard>:null}
      <TindioButton disabled={busy} onPress={()=>void refresh()} variant="secondary">Refresh account access</TindioButton>
      <TindioButton disabled={busy} onPress={()=>void returnToStation()} variant="ghost">Open prepared station</TindioButton>
      <TindioButton disabled={busy} variant="ghost" onPress={()=>void signOut().then(result=>{if(result.ok)router.replace("/sign-in");else setMessage(result.message);})}>Sign out</TindioButton>
      <PublicPolicyLinks />
    </TindioScreen>
  </KeyboardAvoidingView>;
}
