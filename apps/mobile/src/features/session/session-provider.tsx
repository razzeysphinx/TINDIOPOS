import {requestAccountAccess} from "./account-access-api";
import type { AuthSession } from "@tindio/contracts/auth";
import { AUTH_EMAIL_CODE_REJECTED_MESSAGE, AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE } from "@tindio/contracts/auth-email-code";
import { mobileEnvironment } from "../../lib/env";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import { AppState } from "react-native";
import {
  fetchPosV2Core,
  isClientUpgradeRequired,
} from "../../lib/tindio-api";
import { mobileAuth } from "./auth-provider";
import {
  inspectMobileAuthTransition,
  recordVerifiedMobileAuthProvider,
  type MobileAuthTransitionState,
} from "./auth-transition";
import { secureStorage } from "../../lib/secure-storage";
import { SUPABASE_MOBILE_AUTH_STORAGE_KEY } from "./auth-storage-keys";
import { NEON_MOBILE_AUTH_COOKIE_KEY } from "./auth-storage-keys";
import {
  clearOfflineAuthorizationGrant,
  offlineAuthorizationFailureMessage,
  readOfflineAuthorizationGrant,
} from "../offline/offline-authorization";
import {
  evaluateOfflineReadiness,
  evaluateOfflineScopeReadiness,
} from "../offline/offline-readiness";
import {
  evaluateOfflineAuthorizationLifecycle,
  type OfflineAuthorizationLifecycleState,
} from "../offline/cashier-readiness-policy";
import {
  canReleaseTransactionCustody,canResumeAccountPosCustody,
} from "../offline/transaction-custody";

type Result =
  | { ok: true }
  | { ok: false; message: string };

export type AccessMode =
  | "online"
  | "offline"
  | "signed-out";

type Value = {
  emailCodeSignInEnabled: boolean;
  requestEmailCode(email: string): Promise<Result>;
  signInWithEmailCode(email: string, otp: string): Promise<Result>;
  session: AuthSession | null;
  loading: boolean;
  accessMode: AccessMode;
  offlineExpiresAt: string | null;
  offlineRestrictionReason: string | null;
  offlineAuthorizationState: OfflineAuthorizationLifecycleState;
  authTransitionState: MobileAuthTransitionState;
  managerAccess: boolean;
  accountOrganizationId: string | null;
  enterAccountWorkspace(organizationId: string,options?:{resumePos:true;deviceId:string}): Promise<Result>;
  leaveManagerAccess(): void;
  signIn(
    email: string,
    password: string,
  ): Promise<Result>;
  reauthenticate(
    email: string,
    password: string,
    organizationId: string,
  ): Promise<Result>;
  signOut(): Promise<Result>;
  refreshOfflineAccess(): Promise<void>;
};

const Context = createContext<Value | null>(null);

function isUnexpired(session: AuthSession | null) {
  return Boolean(
    session
    && (
      !session.expiresAt
      || Date.parse(session.expiresAt) > Date.now()
    ),
  );
}

export function SessionProvider({
  children,
}: PropsWithChildren) {
  const [session, setSession] =
    useState<AuthSession | null>(null);
  const [loading, setLoading] =
    useState(true);
  const [accessMode, setAccessMode] =
    useState<AccessMode>("signed-out");
  const [offlineExpiresAt, setOfflineExpiresAt] =
    useState<string | null>(null);
  const [offlineRestrictionReason, setOfflineRestrictionReason] =
    useState<string | null>(null);
  const [offlineAuthorizationState, setOfflineAuthorizationState] =
    useState<OfflineAuthorizationLifecycleState>("PREPARATION_REQUIRED");
  const [authTransitionState, setAuthTransitionState] =
    useState<MobileAuthTransitionState>("SIGN_IN_REQUIRED");
  const [managerAccess, setManagerAccess] = useState(false);
  const [accountOrganizationId, setAccountOrganizationId] = useState<string | null>(null);
  const leaveManagerAccess = useCallback(() => setManagerAccess(false), []);

  const refreshAuthTransition = useCallback(async () => {
    const snapshot = await inspectMobileAuthTransition({
      neonStorageKey: NEON_MOBILE_AUTH_COOKIE_KEY,
      storage: secureStorage,
      supabaseStorageKey: SUPABASE_MOBILE_AUTH_STORAGE_KEY,
      targetProvider: mobileAuth.provider,
    });
    setAuthTransitionState(snapshot.state);
  }, []);

  const applyOfflineReadiness =
    useCallback(async () => {
      const readiness =
        await evaluateOfflineReadiness();

      if (readiness.ok) {
        setAccessMode("offline");
        setOfflineExpiresAt(
          readiness.grant.expiresAt,
        );
        setOfflineRestrictionReason(null);
        setOfflineAuthorizationState(evaluateOfflineAuthorizationLifecycle({
          prepared: true,
          expiresAt: readiness.grant.expiresAt,
          restrictionReason: null,
          now: Date.now(),
        }));
        return;
      }

      const grant = await readOfflineAuthorizationGrant();
      const restricted = grant
        ? await evaluateOfflineScopeReadiness(grant)
        : null;
      const restrictionMessage = offlineAuthorizationFailureMessage(readiness.reason);

      if (grant && restricted?.ok) {
        setAccessMode("offline");
        setOfflineExpiresAt(grant.expiresAt);
        setOfflineRestrictionReason(restrictionMessage);
        setOfflineAuthorizationState("EXPIRED_RECONNECT_REQUIRED");
        return;
      }

      setAccessMode("signed-out");
      setOfflineExpiresAt(null);
      setOfflineRestrictionReason(restrictionMessage);
      setOfflineAuthorizationState("PREPARATION_REQUIRED");
    }, []);

  const refreshOfflineAccess =
    useCallback(async () => {
      await applyOfflineReadiness();
    }, [applyOfflineReadiness]);

  useEffect(() => {
    let active = true;

    const recoverSessionOnForeground = async () => {
      const current = await mobileAuth.getSession();
      let next = current.ok ? current.value : null;

      if (!isUnexpired(next)) {
        const refreshed = await mobileAuth.refreshSession();
        next = refreshed.ok ? refreshed.value : null;
      }

      if (!active) return;
      setSession(next);
      if (isUnexpired(next)) {
        setAccessMode("online");
        setOfflineExpiresAt(null);
        setOfflineRestrictionReason(null);
        setOfflineAuthorizationState("PREPARATION_REQUIRED");
      } else {
        await applyOfflineReadiness();
      }
    };

    const start = async () => {
      await refreshAuthTransition();
      const result =
        await mobileAuth.getSession();

      const next = result.ok
        ? result.value
        : null;

      if (!active) return;

      setSession(next);

      if (isUnexpired(next)) {
        setAccessMode("online");
        setOfflineExpiresAt(null);
        setOfflineRestrictionReason(null);
        setOfflineAuthorizationState("PREPARATION_REQUIRED");
      } else {
        await applyOfflineReadiness();
      }

      if (active) setLoading(false);
    };

    const timer = setTimeout(
      () => void start(),
      0,
    );

    const unsubscribe =
      mobileAuth.onAuthStateChange(
        (event, next) => {
          if (event === "SIGNED_IN" || event === "SIGNED_OUT") setAccountOrganizationId(null);
          setSession(next);

          if (isUnexpired(next)) {
            setAccessMode("online");
            setOfflineExpiresAt(null);
            setOfflineRestrictionReason(null);
            setOfflineAuthorizationState("PREPARATION_REQUIRED");
          } else {
            void applyOfflineReadiness();
          }

          void refreshAuthTransition();

          setLoading(false);
        },
      );

    const app = AppState.addEventListener(
      "change",
      (state) => {
        if (state === "active") {
          mobileAuth.startAutoRefresh();
          void recoverSessionOnForeground();
        } else {
          mobileAuth.stopAutoRefresh();
        }
      },
    );

    mobileAuth.startAutoRefresh();

    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
      app.remove();
      mobileAuth.stopAutoRefresh();
    };
  }, [applyOfflineReadiness, refreshAuthTransition]);

  const signIn = useCallback(
    async (
      email: string,
      password: string,
      emailCode?: string,
    ): Promise<Result> => {
      if (mobileEnvironment.accountOnboardingEnabled || emailCode !== undefined) {
        const custody = await canReleaseTransactionCustody();
        if (!custody.ok) return { ok: false, message: custody.message };
      }
      if (emailCode !== undefined) {
        if (!mobileEnvironment.emailCodeSignInEnabled || !mobileAuth.signInWithEmailCode) {
          return { ok: false, message: AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE };
        }
      }
      const result =
        emailCode !== undefined ? await mobileAuth.signInWithEmailCode!({ email: email.trim(), otp: emailCode })
        : await mobileAuth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (!result.ok) {
        return {
          ok: false,
          message:
            emailCode !== undefined ? AUTH_EMAIL_CODE_REJECTED_MESSAGE : "Email or password is incorrect.",
        };
      }

      try {
        if (mobileEnvironment.accountOnboardingEnabled) await requestAccountAccess(result.value.identity.subject);
        else await fetchPosV2Core();
        setAccountOrganizationId(null);
        await recordVerifiedMobileAuthProvider({
          provider: mobileAuth.provider,
          storage: secureStorage,
        });
        await refreshAuthTransition();
        setSession(result.value);
        setAccessMode("online");
        setOfflineExpiresAt(null);
        setOfflineRestrictionReason(null);
        setOfflineAuthorizationState("PREPARATION_REQUIRED");
        setManagerAccess(true);
        return { ok: true };
      } catch (error) {
        if (isClientUpgradeRequired(error)) {
          setSession(result.value);
          await applyOfflineReadiness();
          return { ok: false, message: error.message };
        }

        await mobileAuth.signOut();

        return {
          ok: false,
          message:
            "This account could not open TINDIO POS.",
        };
      }
    },
    [applyOfflineReadiness, refreshAuthTransition],
  );

  const requestEmailCode = useCallback(async (email: string): Promise<Result> => {
    if (!mobileEnvironment.emailCodeSignInEnabled || !mobileAuth.requestEmailCode) {
      return { ok: false, message: AUTH_EMAIL_CODE_UNAVAILABLE_MESSAGE };
    }
    const result = await mobileAuth.requestEmailCode(email);
    return result.ok ? { ok: true } : { ok: false, message: result.error.message };
  }, []);
  const signInWithEmailCode = useCallback((email: string, otp: string) => signIn(email, "", otp), [signIn]);

  const signOut =
    useCallback(async (): Promise<Result> => {
      const custody =
        await canReleaseTransactionCustody();

      if (!custody.ok) {
        return {
          ok: false,
          message: custody.message,
        };
      }

      await clearOfflineAuthorizationGrant();
      await mobileAuth.signOut();
      await refreshAuthTransition();

      setSession(null);
      setAccessMode("signed-out");
      setOfflineExpiresAt(null);
      setOfflineRestrictionReason(null);
      setOfflineAuthorizationState("PREPARATION_REQUIRED");
      setManagerAccess(false);
      setAccountOrganizationId(null);

      return { ok: true };
    }, [refreshAuthTransition]);

  const reauthenticate = useCallback(
    async (
      email: string,
      password: string,
      organizationId: string,
    ): Promise<Result> => {
      const result = await mobileAuth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (!result.ok) {
        return { ok: false, message: "Email or password is incorrect." };
      }

      try {
        const core = await fetchPosV2Core(organizationId);
        if (core.core.organization.id !== organizationId) {
          throw new Error("ORGANIZATION_MISMATCH");
        }
        await recordVerifiedMobileAuthProvider({
          provider: mobileAuth.provider,
          storage: secureStorage,
        });
        await refreshAuthTransition();
        setSession(result.value);
        setAccessMode("online");
        setOfflineExpiresAt(null);
        setOfflineRestrictionReason(null);
        setOfflineAuthorizationState("PREPARATION_REQUIRED");
        return { ok: true };
      } catch (error) {
        if (isClientUpgradeRequired(error)) {
          setSession(result.value);
          await applyOfflineReadiness();
          return { ok: false, message: error.message };
        }

        await mobileAuth.signOut();
        await applyOfflineReadiness();
        return {
          ok: false,
          message: "This account is not authorized for the protected business. Local transactions remain saved.",
        };
      }
    },
    [applyOfflineReadiness, refreshAuthTransition],
  );

  const enterAccountWorkspace = useCallback(async (organizationId: string,options?:{resumePos:true;deviceId:string}): Promise<Result> => {
    if(!options?.resumePos){const custody = await canReleaseTransactionCustody();
    if (!custody.ok) return { ok: false, message: custody.message };}
    if (!session || accessMode !== "online") return { ok: false, message: "Sign in online before choosing a business." };
    try {
      const access = await requestAccountAccess(session.identity.subject);
      if (!access.memberships.some(item => item.organizationId === organizationId && item.status === "active" && item.canUsePos)) {
        return { ok: false, message: "This account does not have current POS access to that business." };
      }
      const next = await fetchPosV2Core(organizationId);
      if (next.core.organization.id !== organizationId) throw new Error("Scope changed");
      if(options?.resumePos){const custody=await canResumeAccountPosCustody(organizationId,next.core.employee.id,options.deviceId);if(!custody.ok)return custody;}
      setAccountOrganizationId(organizationId); setManagerAccess(true);
      return { ok: true };
    } catch { return { ok: false, message: "Business access could not be verified. Retry online. Saved work is retained." }; }
  }, [session, accessMode]);

  const value = useMemo(
    () => ({
      emailCodeSignInEnabled: mobileEnvironment.emailCodeSignInEnabled,
      requestEmailCode,
      signInWithEmailCode,
      session,
      loading,
      accessMode,
      offlineExpiresAt,
      offlineRestrictionReason,
      offlineAuthorizationState,
      authTransitionState,
      managerAccess,
      accountOrganizationId,
      enterAccountWorkspace,
      leaveManagerAccess,
      signIn,
      reauthenticate,
      signOut,
      refreshOfflineAccess,
    }),
    [
      requestEmailCode,
      signInWithEmailCode,
      session,
      loading,
      accessMode,
      offlineExpiresAt,
      offlineRestrictionReason,
      offlineAuthorizationState,
      authTransitionState,
      managerAccess,
      accountOrganizationId,
      enterAccountWorkspace,
      leaveManagerAccess,
      signIn,
      reauthenticate,
      signOut,
      refreshOfflineAccess,
    ],
  );

  return (
    <Context.Provider value={value}>
      {children}
    </Context.Provider>
  );
}

export function useSession() {
  const value = useContext(Context);

  if (!value) {
    throw new Error(
      "useSession must be used inside SessionProvider.",
    );
  }

  return value;
}
