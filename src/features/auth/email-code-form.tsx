"use client";

import { useEffect, useRef, useState } from "react";
import { AUTH_EMAIL_CODE_RESEND_MS, AUTH_EMAIL_CODE_SENT_MESSAGE, authEmailCodeRequestSchema,
  authEmailCodeVerifySchema } from "@tindio/contracts/auth-email-code";
import { requestSignInEmailCode, verifySignInEmailCode } from "./email-code-actions";
import { AuthForm } from "./auth-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function EmailCodeForm({ defaultEmail = "", lockEmail = false, nextPath }: {
  defaultEmail?: string; lockEmail?: boolean; nextPath?: string;
}) {
  const [email, setEmail] = useState(defaultEmail), [sentTo, setSentTo] = useState<string | null>(null);
  const [otp, setOtp] = useState(""), [message, setMessage] = useState("");
  const [pending, setPending] = useState(false), [passwordMode, setPasswordMode] = useState(false);
  const [retryAt, setRetryAt] = useState(0), [canResend, setCanResend] = useState(true);
  const inFlight = useRef(false), retryAtRef = useRef(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => setCanResend(true), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);
  async function requestCode() {
    const parsed = authEmailCodeRequestSchema.safeParse({ email });
    if (!parsed.success) { setMessage("Enter a valid email address."); return; }
    if (inFlight.current || Date.now() < retryAtRef.current) return;
    inFlight.current = true; setPending(true); setMessage("");
    retryAtRef.current = Date.now() + AUTH_EMAIL_CODE_RESEND_MS;
    setRetryAt(retryAtRef.current); setCanResend(false);
    try {
      const result = await requestSignInEmailCode(parsed.data);
      setMessage(result.message);
      if (result.ok) { setSentTo(parsed.data.email); setOtp(""); }
    } catch { setMessage("The code request could not be confirmed. Try again later."); }
    finally { inFlight.current = false; setPending(false); }
  }
  async function verifyCode() {
    const parsed = authEmailCodeVerifySchema.safeParse({ email: sentTo, otp });
    if (inFlight.current || !parsed.success) return;
    inFlight.current = true; setPending(true); setMessage("");
    try {
      const result = await verifySignInEmailCode(parsed.data, nextPath);
      setMessage(result.message);
      if (result.ok && result.redirectTo) { setOtp(""); window.location.assign(result.redirectTo); }
    } catch { setMessage("Sign-in could not be confirmed. Try again."); }
    finally { inFlight.current = false; setPending(false); }
  }
  if (passwordMode) return <div className="space-y-4"><AuthForm defaultEmail={email} lockEmail={lockEmail} mode="login" nextPath={nextPath} />
    <Button type="button" variant="outline" onClick={() => setPasswordMode(false)}>Use an email code</Button></div>;
  return <form className="space-y-4" onSubmit={event => { event.preventDefault(); void (sentTo ? verifyCode() : requestCode()); }}>
    <Label htmlFor="email-code-address">Email</Label>
    <Input id="email-code-address" type="email" autoComplete="email" value={email} readOnly={lockEmail || !!sentTo}
      disabled={pending} onChange={event => setEmail(event.target.value)} required />
    {sentTo ? <>
      <p className="text-sm">{AUTH_EMAIL_CODE_SENT_MESSAGE}</p>
      <Label htmlFor="email-sign-in-code">Sign-in code</Label>
      <Input id="email-sign-in-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        value={otp} disabled={pending} onChange={event => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} />
      <Button type="submit" disabled={pending || !/^\d{6}$/.test(otp)}>Verify code and sign in</Button>
      <Button type="button" variant="outline" disabled={pending || !canResend} onClick={() => { void requestCode(); }}>Resend code</Button>
      {!lockEmail ? <Button type="button" variant="outline" disabled={pending} onClick={() => { setSentTo(null); setOtp(""); setMessage(""); }}>Change email</Button> : null}
    </> : <Button type="submit" disabled={pending || !canResend}>Send sign-in code</Button>}
    {!canResend ? <p className="text-sm">Wait a moment before requesting another code.</p> : null}
    {message ? <p role="status" aria-live="polite">{message}</p> : null}
    <Button type="button" variant="outline" disabled={pending} onClick={() => { setPasswordMode(true); setOtp(""); }}>Use password instead</Button>
  </form>;
}
