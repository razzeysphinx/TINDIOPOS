import { createBackendClaimsVerifier, type BackendAuthEnvironment } from "../auth/provider.js";
import { NeonPostgrestClient, fetchWithToken } from "@neondatabase/postgrest-js";
import { POS_FAVORITE_TILE_RPC } from "@tindio/contracts/favorite-tile";

import type { OwnedFavoriteTileDependencies } from "./favorite-tile-owned.js";

export type FavoriteTileEnvironment = BackendAuthEnvironment & {
  NEON_DATA_API_URL?: string;
};

type RuntimeOptions = {
  environment: FavoriteTileEnvironment;
  fetchImpl?: typeof fetch;
};

function requiredHttpUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);

  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol)
    || url.username
    || url.password
  ) throw new Error(`${name} must be an HTTP(S) URL without credentials`);

  return url.toString();
}

export function createOwnedFavoriteTileDependencies({
  environment,
  fetchImpl = fetch,
}: RuntimeOptions): OwnedFavoriteTileDependencies {
  const neonDataApiUrl = requiredHttpUrl(
    "NEON_DATA_API_URL",
    environment.NEON_DATA_API_URL,
  );

  const verifyClaims = createBackendClaimsVerifier({ environment, fetchImpl });
  const createDatabaseClient = (token: string) => new NeonPostgrestClient({ dataApiUrl: neonDataApiUrl, options: {
      global: { fetch: fetchWithToken(async () => token, fetchImpl) },
    } });

  return {
    verifyClaims,
    loadCore: async (token, organizationId) =>
      createDatabaseClient(token).rpc(
        "get_pos_bootstrap_core_v2",
        organizationId ? { target_organization_id: organizationId } : {},
      ),
    updateFavorite: async (token, organizationId, update) =>
      createDatabaseClient(token).rpc(POS_FAVORITE_TILE_RPC, {
        target_organization_id: organizationId,
        target_store_id: update.storeId,
        target_product_id: update.productId,
        target_variant_id: update.variantId,
        target_is_favorite: update.isFavorite,
      }),
  };
}
