import Link from "next/link";
import {TindioMark} from "@/components/brand/tindio-mark";
import {buttonVariants} from "@/components/ui/button";
export default function Home(){
  const account=process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED==="true"?"/account":"/workspace";
  const signIn="/login?next="+encodeURIComponent(account);
  const stationEnabled=process.env.TINDIO_TSO_5_WEB_ENABLED==="true";
  const stationPath=stationEnabled?"/pos/station":signIn;
  return <main className="mx-auto flex min-h-svh max-w-5xl flex-col gap-8 px-5 py-6 sm:px-8">
    <header className="flex flex-wrap items-center justify-between gap-3"><TindioMark /><Link className={buttonVariants({variant:"outline"})} href={signIn}>Sign in</Link></header>
    <section className="space-y-5 py-5 sm:py-10"><p className="font-semibold text-primary">Welcome to TINDIO</p><h1 className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Open your business, or join your team.</h1><p className="max-w-2xl leading-7 text-muted-foreground">Owners and team members use the access assigned to them. On a prepared register, open POS and unlock with your employee PIN.</p><div className="flex flex-wrap gap-3"><Link className={buttonVariants({size:"lg"})} href={stationPath}>{stationEnabled?"Open prepared POS":"Open your workspace"}</Link><Link className={buttonVariants({size:"lg",variant:"outline"})} href={signIn}>Sign in for setup or team access</Link></div></section>
    <section aria-label="Choose your journey" className="grid gap-4 md:grid-cols-3">
      <article className="space-y-3 rounded-xl border p-5"><h2 className="text-lg font-semibold">Existing business</h2><p>Use your prepared POS for everyday selling. An authorized device manager handles a new register.</p><Link className="inline-flex min-h-12 items-center font-semibold text-primary underline" href={stationPath}>Open POS</Link></article>
      <article className="space-y-3 rounded-xl border p-5"><h2 className="text-lg font-semibold">Invited to a team</h2><p>Sign in with the exact email on your invitation and review the assigned role and store. Business ownership is not required.</p><Link className="inline-flex min-h-12 items-center font-semibold text-primary underline" href={signIn}>Review team access</Link></article>
      <article className="space-y-3 rounded-xl border p-5"><h2 className="text-lg font-semibold">Starting a business</h2><p>Existing eligible accounts can review business setup after signing in. Public account creation is currently unavailable.</p><Link className="inline-flex min-h-12 items-center font-semibold text-primary underline" href={signIn}>Review business setup</Link></article>
    </section><nav aria-label="Legal and support" className="mt-auto flex flex-wrap gap-5 py-4 text-sm"><Link href="/privacy">Privacy</Link><Link href="/support">Support</Link><Link href="/account-deletion">Account deletion</Link></nav>
  </main>;
}
