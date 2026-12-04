import Link from "next/link";
import {connection} from "next/server";
import {redirect} from "next/navigation";
import {requireUser} from "@/lib/auth/dal";
import {runAccountAccess} from "@/lib/auth/account-access";
import {AccountAccessPanel} from "@/features/auth/account-access-panel";
import {AccountTransitionGuard} from "@/features/auth/account-transition-guard";
import {signOutAction} from "@/features/auth/actions";
import {Button} from "@/components/ui/button";
export const metadata={title:"Your TINDIO access"};
export default async function AccountPage(){
  await connection();if(process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED!=="true")redirect("/workspace");
  await requireUser();
  let access;try{access=await runAccountAccess({action:"review"});}catch{return <main className="mx-auto max-w-xl space-y-4 p-6"><h1 className="text-2xl font-semibold">Account access unavailable</h1><p>Retry online. Your saved work has not been cleared.</p><Link className="underline" href="/account">Retry account access</Link><Link className="block underline" href="/pos/station">Open prepared POS</Link></main>;}
  return <main className="mx-auto min-h-svh max-w-2xl space-y-5 p-5"><p className="font-semibold text-primary">TINDIO POS</p><h1 className="text-2xl font-semibold">Your TINDIO access</h1><AccountAccessPanel initial={access} /><AccountTransitionGuard><form action={signOutAction}><Button variant="outline">Sign out</Button></form></AccountTransitionGuard><nav aria-label="Help" className="flex gap-4 text-sm"><Link href="/support">Support</Link><Link href="/privacy">Privacy</Link></nav></main>;
}
