import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSafeRedirectPath } from "@/lib/auth/safe-redirect";

export const metadata = { title: "Account access" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; next?: string }>;
}) {
  const { email, next } = await searchParams;
  const nextPath = getSafeRedirectPath(next, "/onboarding");

  const defaultEmail = typeof email === "string" && email.length <= 254 ? email : "";

  return <Card><CardHeader><CardTitle>Use your existing account</CardTitle></CardHeader><CardContent className="space-y-4"><p>Public account creation is unavailable. Ask your business administrator for access, then sign in to review your assignment.</p><Link className="font-semibold text-primary underline" href={`/login?next=${encodeURIComponent(nextPath)}${defaultEmail ? "&email="+encodeURIComponent(defaultEmail) : ""}`}>Sign in</Link></CardContent></Card>;
}
