import {PreparedStationReturn} from "../src/features/session/prepared-station-return";
import { mobileEnvironment } from "../src/lib/env";
import { router } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  cashierReadinessLabel,
  deriveCashierReadinessState,
} from "../src/features/offline/cashier-readiness-policy";
import { useSession } from "../src/features/session/session-provider";
import { PublicPolicyLinks } from "../src/features/support/public-policy-links";
import { TindioProgressIndicator } from "../src/ui/tindio-progress-indicator";
import { EmailCodeSignIn } from "../src/features/session/email-code-sign-in";

export default function SignInScreen() {
  const { signIn, emailCodeSignInEnabled, offlineRestrictionReason, offlineAuthorizationState } = useSession();
  const [passwordMode, setPasswordMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readinessState = deriveCashierReadinessState({
    connectionMode: "DEVICE_ISOLATED",
    authorizationState: offlineAuthorizationState,
  });

  const submit = async () => {
    if (pending || !email.trim() || !password) return;
    setPending(true);
    setError(null);
    const result = await signIn(email, password);
    setPending(false);
    if (!result.ok) return setError(result.message);
    router.replace(mobileEnvironment.accountOnboardingEnabled ? "/account" as never : "/(app)");
  };

  if (emailCodeSignInEnabled && !passwordMode) return <EmailCodeSignIn onUsePassword={() => setPasswordMode(true)} />;

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{
            flexGrow: 1,
            gap: 14,
            justifyContent: "center",
            padding: 24,
            paddingBottom: 48,
          }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          testID="sign-in-scroll"
        >
          <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "800" }}>
            TINDIO POS
          </Text>
          <Text>Sign in with an existing TINDIO account to set up a business or review your team access.</Text>
          <Text accessibilityRole={readinessState === "READY_OFFLINE" ? undefined : "alert"}>
            Terminal readiness: {cashierReadinessLabel(readinessState)}
          </Text>
          {offlineRestrictionReason ? (
            <Text accessibilityRole="alert">{offlineRestrictionReason}</Text>
          ) : null}
          <TextInput
            accessibilityLabel="Employee email"
            autoCapitalize="none"
            autoComplete="email"
            editable={!pending}
            keyboardType="email-address"
            onChangeText={setEmail}
            placeholder="Email"
            returnKeyType="next"
            style={{ minHeight: 48 }}
            value={email}
          />
          <TextInput
            accessibilityLabel="Employee password"
            autoCapitalize="none"
            editable={!pending}
            onChangeText={setPassword}
            onSubmitEditing={() => void submit()}
            placeholder="Password"
            returnKeyType="done"
            secureTextEntry
            style={{ minHeight: 48 }}
            value={password}
          />
          {error ? (
            <Text accessibilityLiveRegion="polite" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Pressable
            accessibilityLabel="Sign in"
            accessibilityRole="button"
            disabled={pending}
            onPress={() => void submit()}
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text>{pending ? "Signing in…" : "Sign in"}</Text>
            {pending ? <TindioProgressIndicator label="Signing in" /> : null}
          </Pressable>
          {emailCodeSignInEnabled ? <Pressable accessibilityRole="button" disabled={pending}
            onPress={() => setPasswordMode(false)} style={{ minHeight: 48, justifyContent: "center" }}><Text>Use an email code</Text></Pressable> : null}
          <PreparedStationReturn />
          <PublicPolicyLinks />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
