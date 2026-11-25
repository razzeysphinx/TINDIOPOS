"use client";

import type {
  PosBootstrapV2CoreResponse,
  PosCatalogV2Query,
  PosCatalogV2Response,
  PosLiveV2Response,
  PosModifiersV2Response,
  PosReferenceV2Response,
} from "@/contracts/pos";
import type {
  PosFavoriteTileActionResult,
  PosFavoriteTileUpdate,
} from "@tindio/contracts/favorite-tile";
import {
  POS_OPEN_TICKET_CANCEL_PATH,
  type CancelOpenTicketValues,
  type OpenTicketCancelResult,
} from "@tindio/contracts/open-ticket-cancel";
import {
  POS_OPEN_TICKET_MOVE_LINES_PATH,
  type MoveOpenTicketLinesValues,
  type OpenTicketMoveLinesResult,
} from "@tindio/contracts/open-ticket-move-lines";
import {
  POS_OPEN_TICKET_SPLIT_PATH,
  type OpenTicketSplitResult,
  type SplitOpenTicketValues,
} from "@tindio/contracts/open-ticket-split";
import {
  POS_OPEN_TICKET_MERGE_PATH,
  type MergeOpenTicketsValues,
  type OpenTicketMergeResult,
} from "@tindio/contracts/open-ticket-merge";
import {
  POS_CUSTOMER_CREATION_PATH,
  type CreateCustomerValues,
  type PosCustomerCreationResult,
} from "@tindio/contracts/customer-creation";
import {
  POS_OPEN_TICKET_SAVE_PATH,
  type OpenTicketSaveResult,
  type SaveOpenTicketValues,
} from "@tindio/contracts/open-ticket-save";
import {
  getRealtimeClient,
} from "@/lib/supabase/realtime-client";

const ORGANIZATION_HEADER =
  "x-tindio-organization-id";

const STORE_HEADER =
  "x-tindio-store-id";

const REGISTER_HEADER =
  "x-tindio-register-id";

let browserClient:
  ReturnType<typeof getRealtimeClient>
  | null = null;

function getBrowserClient() {
  browserClient ??= getRealtimeClient();

  return browserClient;
}

export class PosV2ApiError
  extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: string,
    readonly requestId: string | null,
  ) {
    super(message);
    this.name = "PosV2ApiError";
  }
}

async function accessToken(
  refresh = false,
) {
  const neonCutover =
    process.env.NEXT_PUBLIC_TINDIO_AUTH_PROVIDER === "neon"
    && process.env.NEXT_PUBLIC_TINDIO_AUTH_CUTOVER_MODE === "enabled";

  if (neonCutover) {
    const response = await fetch("/api/auth/token", {
      cache: "no-store",
      credentials: "same-origin",
    });
    const payload = await response.json().catch(() => null) as {
      accessToken?: unknown;
    } | null;

    if (!response.ok || typeof payload?.accessToken !== "string") {
      throw new PosV2ApiError("Sign in is required.", 401, "AUTH_REQUIRED", null);
    }

    return payload.accessToken;
  }

  const client =
    getBrowserClient();
  const result =
    refresh
      ? await client.auth.refreshSession()
      : await client.auth.getSession();

  if (
    result.error
    || !result.data.session
  ) {
    throw new PosV2ApiError(
      "Sign in is required.",
      401,
      "AUTH_REQUIRED",
      null,
    );
  }

  return result.data.session.access_token;
}

async function parseFailure(
  response: Response,
) {
  let payload: Record<string, unknown> = {};

  try {
    const value =
      await response.json();

    if (
      value
      && typeof value === "object"
      && !Array.isArray(value)
    ) {
      payload = value as Record<string, unknown>;
    }
  } catch {
    // The status remains authoritative.
  }

  const reason =
    typeof payload.reason === "string"
      ? payload.reason
      : `HTTP_${response.status}`;
  const requestId =
    typeof payload.requestId === "string"
      ? payload.requestId
      : response.headers.get(
          "x-tindio-request-id",
        );

  return new PosV2ApiError(
    reason,
    response.status,
    reason,
    requestId,
  );
}

async function authorizedFetch(
  input: string,
  {
    organizationId,
    requestHeaders,
    requestInit = {},
    retryAuth = true,
  }: {
    organizationId?: string;
    requestHeaders?: Headers;
    requestInit?: RequestInit;
    retryAuth?: boolean;
  } = {},
) {
  const token =
    await accessToken();
  const headers =
    new Headers({
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    });

  requestHeaders?.forEach(
    (value, name) => headers.set(name, value),
  );

  if (organizationId) {
    headers.set(
      ORGANIZATION_HEADER,
      organizationId,
    );
  }

  const request =
    () => fetch(input, {
      ...requestInit,
      cache: "no-store",
      headers,
    });

  let response =
    await request();

  if (
    response.status === 401
    && retryAuth
  ) {
    const refreshedToken =
      await accessToken(true);

    headers.set(
      "Authorization",
      `Bearer ${refreshedToken}`,
    );

    response =
      await request();
  }

  if (!response.ok) {
    throw await parseFailure(response);
  }

  return response;
}

export async function fetchPosV2Command(
  input: string,
  {
    organizationId,
    headers,
    ...requestInit
  }: RequestInit & {
    organizationId: string;
  },
) {
  return authorizedFetch(
    input,
    {
      organizationId,
      requestHeaders:
        new Headers(headers),
      requestInit,
    },
  );
}

export async function fetchPosV2Core(
  organizationId?: string,
) {
  const response =
    await authorizedFetch(
      "/api/pos/v2/bootstrap",
      { organizationId },
    );

  return (
    await response.json()
  ) as PosBootstrapV2CoreResponse;
}

export async function fetchPosV2Reference(
  organizationId: string,
) {
  const response =
    await authorizedFetch(
      "/api/pos/v2/reference",
      { organizationId },
    );

  return (
    await response.json()
  ) as PosReferenceV2Response;
}

export async function fetchPosV2Live(
  organizationId: string,
  scope: {
    storeId?: string | null;
    registerId?: string | null;
  } = {},
) {
  const requestHeaders =
    new Headers();

  if (scope.storeId) {
    requestHeaders.set(
      STORE_HEADER,
      scope.storeId,
    );
  }

  if (scope.registerId) {
    requestHeaders.set(
      REGISTER_HEADER,
      scope.registerId,
    );
  }

  const response =
    await authorizedFetch(
      "/api/pos/v2/live",
      {
        organizationId,
        requestHeaders,
      },
    );

  return (
    await response.json()
  ) as PosLiveV2Response;
}

export async function fetchPosV2Catalog(
  organizationId: string,
  query: PosCatalogV2Query,
) {
  const params =
    new URLSearchParams({
      store: query.store,
      mode: query.mode,
      offset: String(query.offset),
      limit: String(query.limit),
    });

  if (query.query) {
    params.set("query", query.query);
  }

  if (query.category) {
    params.set("category", query.category);
  }

  const response =
    await authorizedFetch(
      `/api/pos/v2/catalog?${params.toString()}`,
      { organizationId },
    );

  return (
    await response.json()
  ) as PosCatalogV2Response;
}

export async function fetchPosV2Modifiers(
  organizationId: string,
  storeId: string,
  productId: string,
) {
  const params =
    new URLSearchParams({
      store: storeId,
      product: productId,
    });
  const response =
    await authorizedFetch(
      `/api/pos/v2/modifiers?${params.toString()}`,
      { organizationId },
    );

  return (
    await response.json()
  ) as PosModifiersV2Response;
}

export async function updatePosFavoriteTile(
  organizationId: string,
  update: PosFavoriteTileUpdate,
): Promise<PosFavoriteTileActionResult> {
  const response = await fetchPosV2Command(
    "/api/pos/v2/favorites",
    {
      organizationId,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(update),
    },
  );

  return await response.json() as PosFavoriteTileActionResult;
}

export async function createPosV2Customer(
  organizationId: string,
  input: CreateCustomerValues,
): Promise<PosCustomerCreationResult> {
  const response = await fetchPosV2Command(
    POS_CUSTOMER_CREATION_PATH,
    {
      organizationId,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  return await response.json() as PosCustomerCreationResult;
}

export async function savePosV2OpenTicket(
  organizationId: string,
  input: SaveOpenTicketValues,
): Promise<OpenTicketSaveResult> {
  const response = await fetchPosV2Command(
    POS_OPEN_TICKET_SAVE_PATH,
    {
      organizationId,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  return await response.json() as OpenTicketSaveResult;
}

export async function cancelPosV2OpenTicket(
  organizationId: string,
  input: CancelOpenTicketValues,
): Promise<OpenTicketCancelResult> {
  const response = await fetchPosV2Command(
    POS_OPEN_TICKET_CANCEL_PATH,
    {
      organizationId,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  return await response.json() as OpenTicketCancelResult;
}

export async function movePosV2OpenTicketLines(
  organizationId: string,
  input: MoveOpenTicketLinesValues,
): Promise<OpenTicketMoveLinesResult> {
  const response = await fetchPosV2Command(
    POS_OPEN_TICKET_MOVE_LINES_PATH,
    {
      organizationId,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  return await response.json() as OpenTicketMoveLinesResult;
}

export async function splitPosV2OpenTicket(
  organizationId: string,
  input: SplitOpenTicketValues,
): Promise<OpenTicketSplitResult> {
  const response = await fetchPosV2Command(
    POS_OPEN_TICKET_SPLIT_PATH,
    {
      organizationId,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  return await response.json() as OpenTicketSplitResult;
}

export async function mergePosV2OpenTickets(
  organizationId: string,
  input: MergeOpenTicketsValues,
): Promise<OpenTicketMergeResult> {
  const response = await fetchPosV2Command(
    POS_OPEN_TICKET_MERGE_PATH,
    {
      organizationId,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  return await response.json() as OpenTicketMergeResult;
}
