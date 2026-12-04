import {canReleaseTransactionCustody} from "../offline/transaction-custody";
import {Platform} from "react-native";
import type { PosBootstrapV2CoreResponse } from "@tindio/contracts";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { TindioProgressIndicator } from "../../ui/tindio-progress-indicator";

import {
  enrollPosV2Device,
  validatePosV2Device,
} from "../../lib/tindio-api";
import { mobileEnvironment } from "../../lib/env";
import {
  createMobileDeviceCredential,
  activateMobileDeviceIdentity,
  loadMobileDeviceIdentity,
  saveMobileDeviceIdentity,
  type MobileDeviceIdentity,
} from "./device-store";

export function DeviceSetup({
  core,
  onEnrolled,
}: {
  core: PosBootstrapV2CoreResponse["core"];
  onEnrolled?: () => void | Promise<void>;
}) {
  const organizationId = core.organization.id;
  const canManage = core.permissions.includes("devices.manage");

  const [identity, setIdentity] = useState<MobileDeviceIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("TINDIO Android POS");
  const [storeId, setStoreId] = useState(core.stores[0]?.id ?? "");
  const [registerId, setRegisterId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [verificationBlocked, setVerificationBlocked] = useState(false);

  const registers = useMemo(
    () => core.registers.filter((register) => register.storeId === storeId),
    [core.registers, storeId],
  );

  const selectedRegisterId =
    registers.some((register) => register.id === registerId)
      ? registerId
      : (registers[0]?.id ?? "");

  useEffect(() => {
    let active = true;

    const timer = setTimeout(() => {
      void (async () => {
        if (!active) {
          return;
        }

        setLoading(true);
        setIdentity(null);
        setError(null); setVerificationBlocked(false);

        const stored = await loadMobileDeviceIdentity(organizationId);

        if (!active) {
          return;
        }

        if (!stored) {
          setLoading(false);
          return;
        }

        setVerificationBlocked(true);
        try {
          const result = await validatePosV2Device(
            organizationId,
            stored.credential,
          );

          if (!active) {
            return;
          }

          if (result.ok) {
            const next: MobileDeviceIdentity = {
              ...stored,
              binding: result.device,
              lastVerifiedAt: new Date().toISOString(),
            };

            await saveMobileDeviceIdentity(next);

            if (active) {
              setIdentity(next); setVerificationBlocked(false);
            }
          } else {
            setError(result.message);
          }
        } catch {
          if (active) {
            setError("TINDIO could not verify this device.");
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      })().catch(() => { if (active) { setError("Saved device access could not be read. Retry without clearing this device."); setVerificationBlocked(true); setLoading(false); } });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [organizationId, loadAttempt]);

  const enroll = async () => {
    if (enrolling) return;
    if (
      !storeId ||
      !selectedRegisterId ||
      name.trim().length < 2
    ) {
      return;
    }

    setEnrolling(true);
    setError(null);
    try {
      const custody = await canReleaseTransactionCustody();
      if (!custody.ok) { setError(custody.message); return; }
      const credential = await createMobileDeviceCredential();
      const result = await enrollPosV2Device(organizationId, {
        ...credential,
        storeId,
        registerId: selectedRegisterId,
        name: name.trim(),
      });

      const next: MobileDeviceIdentity = {
        organizationId,
        credential,
        binding: result.device,
        createdAt: new Date().toISOString(),
        lastVerifiedAt: new Date().toISOString(),
      };

      await activateMobileDeviceIdentity(next);
      setIdentity(next);
      setError(null);

      try {
        await onEnrolled?.();
        if (mobileEnvironment.stationAccessEnabled) router.replace("/station" as never);
      } catch {
        setError(
          "Device enrolled, but automatic offline preparation could not start. Retry the connection check.",
        );
      }
    } catch {
      setError("TINDIO could not enroll this device.");
    } finally {
      setEnrolling(false);
    }
  };

  if (Platform.OS !== "android" && mobileEnvironment.stationAccessEnabled) return <View><Text>Station enrollment is not yet available on this platform. Use an authorized supported station.</Text></View>;

  if (loading) {
    return (
      <View>
        <TindioProgressIndicator label="Checking POS device" />
      </View>
    );
  }

  if (verificationBlocked) return <View style={{ gap: 8 }}><Text accessibilityRole="header">Device verification paused</Text><Text accessibilityRole="alert">{error ?? "Reconnect and verify this saved device before another enrollment."}</Text><Pressable accessibilityRole="button" onPress={() => setLoadAttempt(value => value + 1)} style={{ minHeight: 48, justifyContent: "center" }}><Text>Retry device verification</Text></Pressable></View>;

  if (identity?.binding) {
    return (
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header">Device ready</Text>
        <Text>{identity.binding.deviceName}</Text>
        <Text>{identity.binding.appVersion}</Text>
        {mobileEnvironment.stationAccessEnabled ? <Pressable accessibilityRole="button" accessibilityLabel="Open station unlock" onPress={() => router.replace("/station" as never)} style={{ minHeight: 48, justifyContent: "center" }}><Text>Open station unlock</Text></Pressable> : null}
      </View>
    );
  }

  if (!canManage) {
    return (
      <View>
        <Text>Device enrollment required</Text>
        <Text>
          Ask an Owner or Admin with device-management access to sign in on
          this Android device and enroll it.
        </Text>
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header">Prepare this Android station</Text>
      <Text>Choose the location and register. Operators will then unlock with a PIN instead of signing in with an account.</Text>

      {error ? <Text accessibilityRole="alert">{error}</Text> : null}

      <TextInput
        accessibilityLabel="Station name"
        value={name}
        onChangeText={setName}
        placeholder="Device name"
      />

      {core.stores.map((store) => (
        <Pressable key={store.id} accessibilityRole="radio" accessibilityState={{ selected: storeId === store.id }} style={{ minHeight: 48, justifyContent: "center" }} onPress={() => setStoreId(store.id)}>
          <Text>
            {storeId === store.id ? "● " : "○ "}
            {store.name}
          </Text>
        </Pressable>
      ))}

      {registers.map((register) => (
        <Pressable
          key={register.id}
          accessibilityRole="radio"
          accessibilityState={{ selected: selectedRegisterId === register.id }}
          style={{ minHeight: 48, justifyContent: "center" }}
          onPress={() => setRegisterId(register.id)}
        >
          <Text>
            {selectedRegisterId === register.id ? "● " : "○ "}
            {register.name}
          </Text>
        </Pressable>
      ))}

      <Pressable accessibilityRole="button" accessibilityState={{ disabled: enrolling }} disabled={enrolling} style={{ minHeight: 48, justifyContent: "center" }} onPress={() => void enroll()}>
        <Text>{enrolling ? "Preparing station…" : "Enroll this device"}</Text>
      </Pressable>
    </View>
  );
}
