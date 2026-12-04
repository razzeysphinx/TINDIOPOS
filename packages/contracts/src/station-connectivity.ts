/** Station connectivity is a hint. Only verified server/native authority permits selling. */
export const STATION_CONNECTION_COPY = {
  reconnect: "Reconnect to open POS. Saved carts and unfinished payments stay on this device.",
  changed: "POS access changed. Reconnect and enter your PIN again. Saved work is kept for its original operator.",
  retry: "Check connection",
  offline: "Offline selling is unavailable on this station. Connect to TINDIO before taking a payment.",
  browser: "This browser needs a connection to unlock and sell. Saved work stays in this browser.",
} as const;

export const STATION_OFFLINE_CAPABILITIES = {
  web: { offlineUnlock: false, offlineSales: false, recovery: "ONLINE_ORIGINAL_OPERATOR" },
  android: { offlineUnlock: false, offlineSales: false, recovery: "ONLINE_ORIGINAL_OPERATOR", gate: "CERTIFIED_TRUSTED_TIME_PROVIDER_REQUIRED" },
  ios: { offlineUnlock: false, offlineSales: false, recovery: "PLATFORM_IMPLEMENTATION_REQUIRED" },
} as const;

export class StationRequestError extends Error {
  readonly reason: "NETWORK_UNAVAILABLE" | "RESPONSE_INVALID";
  constructor(reason: "NETWORK_UNAVAILABLE" | "RESPONSE_INVALID") {
    super(reason);
    this.reason=reason;
    this.name = "StationRequestError";
  }
}

/** Bound the entire exchange, including response-body reading; never retry a write here. */
export async function readStationResponse(
  fetchImplementation: typeof fetch, input: Parameters<typeof fetch>[0], init: RequestInit, timeoutMs = 15_000,
): Promise<{ response: Response; body: unknown }> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new RangeError("Invalid request deadline");
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) throw new StationRequestError("NETWORK_UNAVAILABLE");
  else init.signal?.addEventListener("abort", abort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelled: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    cancelled = () => reject(new StationRequestError("NETWORK_UNAVAILABLE"));
    controller.signal.addEventListener("abort", cancelled, { once: true });
    if (controller.signal.aborted) cancelled();
  });
  try {
    timer = setTimeout(abort, timeoutMs);
    const exchange = (async () => {
      let response: Response;
      try { response = await fetchImplementation(input, { ...init, signal: controller.signal }); }
      catch { throw new StationRequestError("NETWORK_UNAVAILABLE"); }
      let body: unknown;
      try { body = await response.json(); }
      catch { throw new StationRequestError("RESPONSE_INVALID"); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new StationRequestError("RESPONSE_INVALID");
      return { response, body };
    })();
    return await Promise.race([exchange, aborted]);
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", abort);
    if (cancelled) controller.signal.removeEventListener("abort", cancelled);
  }
}

const accessDenials = new Set([
  "STATION_REVOKED", "STATION_NOT_ENROLLED", "STATION_BINDING_INVALID",
  "CLIENT_UPGRADE_REQUIRED", "ACCESS_MODE_MISMATCH", "OPERATOR_UNAUTHORIZED",
  "GRANT_REVOKED", "POLICY_CHANGED", "PERMISSION_CHANGED",
]);
export const isStationAccessDenial = (reason: unknown): boolean =>
  typeof reason === "string" && accessDenials.has(reason);

export function stationReplayDisposition(status: number | undefined): "RETRY" | "REVIEW" {
  return status !== undefined && status >= 400 && status < 500
    && ![408, 425, 429].includes(status) ? "REVIEW" : "RETRY";
}

export type StationConnectionLoss = {
  organizationId: string; deviceId: string; kind: "CONNECTION_LOST" | "ACCESS_CHANGED";
};
export function createStationConnectionMonitor() {
  const listeners = new Set<(event: StationConnectionLoss) => void>();
  return {
    subscribe(listener: (event: StationConnectionLoss) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    report(event: StationConnectionLoss) {
      for (const listener of listeners) {
        try { listener(event); } catch { /* A view cannot change request custody. */ }
      }
    },
  };
}

