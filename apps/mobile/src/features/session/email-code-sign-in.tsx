import {PreparedStationReturn} from "./prepared-station-return";
import { mobileEnvironment } from "../../lib/env";
import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AUTH_EMAIL_CODE_RESEND_MS, AUTH_EMAIL_CODE_SENT_MESSAGE,
  authEmailCodeRequestSchema, authEmailCodeVerifySchema } from "@tindio/contracts/auth-email-code";
import { useSession } from "./session-provider";
import { PublicPolicyLinks } from "../support/public-policy-links";

const touch = { minHeight: 48, padding: 12, justifyContent: "center" as const };
export function EmailCodeSignIn({ onUsePassword }: { onUsePassword: () => void }) {
  const { requestEmailCode, signInWithEmailCode, offlineRestrictionReason } = useSession();
  const [email, setEmail] = useState(""), [sentTo, setSentTo] = useState<string | null>(null);
  const [otp, setOtp] = useState(""), [message, setMessage] = useState("");
  const [pending, setPending] = useState(false), [canResend, setCanResend] = useState(true);
  const [retryAt, setRetryAt] = useState(0);
  const inFlight = useRef(false), retryAtRef = useRef(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => setCanResend(true), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);
  const request = async () => {
    const parsed = authEmailCodeRequestSchema.safeParse({ email });
    if (!parsed.success) { setMessage("Enter a valid email address."); return; }
    if (inFlight.current || Date.now() < retryAtRef.current) return;
    inFlight.current = true; setPending(true); setMessage("");
    retryAtRef.current = Date.now() + AUTH_EMAIL_CODE_RESEND_MS;
    setRetryAt(retryAtRef.current); setCanResend(false);
    try {
      const result = await requestEmailCode(parsed.data.email);
      setMessage(result.ok ? AUTH_EMAIL_CODE_SENT_MESSAGE : result.message);
      if (result.ok) { setSentTo(parsed.data.email); setOtp(""); }
    } catch { setMessage("The code request could not be confirmed. Try again later."); }
    finally { inFlight.current = false; setPending(false); }
  };
  const verify = async () => {
    const parsed = authEmailCodeVerifySchema.safeParse({ email: sentTo, otp });
    if (inFlight.current || !parsed.success) return;
    inFlight.current = true; setPending(true); setMessage("");
    try {
      const result = await signInWithEmailCode(parsed.data.email, parsed.data.otp);
      if (!result.ok) setMessage(result.message);
      else { setOtp(""); router.replace(mobileEnvironment.accountOnboardingEnabled ? "/account" as never : "/(app)"); }
    } catch { setMessage("Sign-in could not be confirmed. Try again."); }
    finally { inFlight.current = false; setPending(false); }
  };
  return <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ flexGrow: 1, padding: 24, justifyContent: "center", gap: 16 }}>
        <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "700" }}>Sign in to TINDIO</Text>
        <Text>Use a code sent to your existing account email.</Text>
        {offlineRestrictionReason ? <Text accessibilityRole="alert">{offlineRestrictionReason}</Text> : null}
        <TextInput accessibilityLabel="Employee email" autoCapitalize="none" autoComplete="email" keyboardType="email-address"
          value={email} editable={!pending && !sentTo} onChangeText={setEmail} placeholder="Email" style={touch} />
        {sentTo ? <View style={{ gap: 12 }}>
          <Text>{AUTH_EMAIL_CODE_SENT_MESSAGE}</Text>
          <TextInput accessibilityLabel="Sign-in code" autoComplete="one-time-code" textContentType="oneTimeCode"
            keyboardType="number-pad" value={otp} editable={!pending} maxLength={6}
            onChangeText={value => setOtp(value.replace(/\D/g, "").slice(0, 6))} style={touch} />
          <Pressable accessibilityRole="button" disabled={pending || !/^\d{6}$/.test(otp)} onPress={() => void verify()} style={touch}><Text>Verify code and sign in</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={pending || !canResend} onPress={() => void request()} style={touch}><Text>Resend code</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={pending} onPress={() => { setSentTo(null); setOtp(""); setMessage(""); }} style={touch}><Text>Change email</Text></Pressable>
        </View> : <Pressable accessibilityRole="button" disabled={pending || !canResend} onPress={() => void request()} style={touch}><Text>Send sign-in code</Text></Pressable>}
        {!canResend ? <Text>Wait a moment before requesting another code.</Text> : null}
        {pending ? <Text accessibilityLiveRegion="polite">Checking sign-in…</Text> : null}
        {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
        <Pressable accessibilityRole="button" disabled={pending} onPress={onUsePassword} style={touch}><Text>Use password instead</Text></Pressable>
        <PreparedStationReturn />
          <PublicPolicyLinks />
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
