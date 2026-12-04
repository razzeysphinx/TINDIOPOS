"use client";
import {useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {accountAccessStage,type AccountAccess,type AccountAccessCommand} from "@tindio/contracts/account-access";
import {Button} from "@/components/ui/button";
import {OnboardingForm} from "@/features/onboarding/onboarding-form";
import {accountAccessAction,enterAccountOrganizationAction} from "./account-access-actions";
import {assertAccountTransitionAllowed} from "./account-transition-custody";
export function AccountAccessPanel({initial}:{initial:AccountAccess}){
  const router=useRouter(),inFlight=useRef(false);
  const [access,setAccess]=useState(initial),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const [uncertain,setUncertain]=useState(false),[showBusiness,setShowBusiness]=useState(false),[review,setReview]=useState<string|null>(null);
  const stage=accountAccessStage(access);
  const command=async(payload:AccountAccessCommand)=>{
    if(inFlight.current||(uncertain&&payload.action!=="review"))return null;
    inFlight.current=true;setBusy(true);setMessage("");
    try{
      if(payload.action!=="review")await assertAccountTransitionAllowed();
      const result=await accountAccessAction(payload);
      if(!result.ok)throw new Error(result.message);
      setAccess(result.access);setUncertain(false);setReview(null);setShowBusiness(false);return result.access;
    }catch(cause){if(payload.action!=="review")setUncertain(true);setMessage(cause instanceof Error?cause.message:"Account access is unavailable.");return null;}
    finally{inFlight.current=false;setBusy(false);}
  };
  const enter=async(id:string)=>{
    if(inFlight.current)return;inFlight.current=true;setBusy(true);setMessage("");
    try{await assertAccountTransitionAllowed();const result=await enterAccountOrganizationAction(id);if(!result.ok)throw new Error(result.message);router.replace("/workspace");}
    catch(cause){setMessage(cause instanceof Error?cause.message:"Could not open this business.");}
    finally{inFlight.current=false;setBusy(false);}
  };
  return <div className="space-y-4" aria-busy={busy}>
    <p className="break-words text-sm text-muted-foreground">{access.email??"Existing account"}</p>
    <p>Account sign-in opens setup and team access. A prepared POS uses its own employee PIN.</p>
    {message?<p role="alert" className="rounded-lg border p-3">{message}</p>:null}
    {stage==="IDENTITY_REVIEW"?<p>Business identity needs review. Ask your administrator or support. No business or owner access has been created.</p>:null}
    {stage==="ACCESS_PAUSED"?<p>No active business assignment. Ask your administrator to restore access.</p>:null}
    {access.memberships.map(item=><article key={item.organizationId} className="space-y-2 rounded-xl border p-4"><h2 className="font-semibold">{item.name}</h2>
      <p>{item.status==="active"?item.canUsePos?"POS access is available. Station enrollment requires device-management permission.":"Open the workspace allowed by your assigned permissions.":"Business access is paused. Contact an authorized administrator."}</p>
      {item.status==="active"?<Button disabled={busy||uncertain} onClick={()=>void enter(item.organizationId)}>Open {item.name}</Button>:null}
    </article>)}
    {stage==="INVITATION_REVIEW"?<p>Review a team invitation. Your manager selects the role and store; acceptance does not make you an owner.</p>:null}
    {access.invitations.map(item=><article key={item.id} className="space-y-2 rounded-xl border p-4"><h2 className="font-semibold">{item.organizationName}</h2><p>{item.roleName} · {item.storeName}</p><p>Expires {new Date(item.expiresAt).toLocaleString()}</p>
      {review===item.id?<><p>Accept this role and store assignment for your account?</p><Button disabled={busy||uncertain} onClick={()=>void command({action:"accept-invitation",invitationId:item.id})}>Confirm invitation</Button><Button variant="outline" disabled={busy} onClick={()=>setReview(null)}>Keep reviewing</Button></>:<Button disabled={busy||uncertain} onClick={()=>setReview(item.id)}>Review invitation to {item.organizationName}</Button>}
    </article>)}
    {stage==="NO_BUSINESS"?<article className="space-y-3 rounded-xl border p-4"><h2 className="font-semibold">No business access yet</h2><p>If joining a team, ask its administrator to invite this exact email. Start a business only if you are its owner.</p>
      {access.canCreateBusiness&&!showBusiness?<Button disabled={busy||uncertain} onClick={()=>setShowBusiness(true)}>Set up my business</Button>:null}
      {showBusiness&&access.canCreateBusiness?<fieldset disabled={busy||uncertain} className="space-y-3"><p>This explicitly creates your first business, store and register using PHP and Asia/Manila. Device enrollment is separate.</p><OnboardingForm createAction={async business=>{
        const next=await command({action:"create-business",business});return next?{ok:true,redirectTo:"/account"}:{ok:false,message:"Setup could not be confirmed. Refresh account access before retrying."};
      }} /></fieldset>:null}
    </article>:null}
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>void command({action:"review"})}>Refresh account access</Button><Link className="inline-flex min-h-12 items-center underline" href="/pos/station">Open prepared POS</Link></div>
  </div>;
}
