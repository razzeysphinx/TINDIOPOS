import { useFocusEffect } from "expo-router";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

// The keyed workspace drops selections and results whenever its authority changes.
export function supportingRouteKey(business: {
  data: { core: { organization: { id: string }; employee: { id: string }; storeIds: string[]; permissions: string[]; features: Record<string, boolean> } } | null;
  mode: string;
}, terminal: { identity: { organizationId: string; binding: unknown; credential: { deviceId: string } } | null }) {
  const core = business.data?.core;
  return JSON.stringify([core?.organization.id, core?.employee.id, core?.storeIds, core?.permissions, core?.features,
    business.mode, terminal.identity?.organizationId, terminal.identity?.binding, terminal.identity?.credential.deviceId]);
}

export function useSupportingRouteGuard() {
  const state = useRef({ active: false, epoch: 0, load: 0, mutation: false });
  const invalidate = useCallback(() => { state.current.active = false; state.current.epoch++; }, []);
  useLayoutEffect(() => invalidate, [invalidate]);
  useFocusEffect(useCallback(() => {
    state.current.active = true;
    state.current.epoch++;
    return invalidate;
  }, [invalidate]));
  return useMemo(() => ({
    busy: () => state.current.mutation,
    load() {
      if (!state.current.active) return null;
      const epoch = state.current.epoch, sequence = ++state.current.load;
      return () => state.current.active && state.current.epoch === epoch && state.current.load === sequence;
    },
    mutation() {
      if (!state.current.active || state.current.mutation) return null;
      state.current.mutation = true;
      state.current.load++;
      const epoch = state.current.epoch;
      return {
        current: () => state.current.active && state.current.epoch === epoch,
        finish: () => { state.current.mutation = false; },
      };
    },
  }), []);
}
