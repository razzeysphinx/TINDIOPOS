import "server-only";

type NeonDataApiFetchInput = {
  supabaseUrl: string;
  neonDataApiUrl: string;
  fetchImpl?: typeof fetch;
};

export function createNeonDataApiFetch({
  supabaseUrl,
  neonDataApiUrl,
  fetchImpl = fetch,
}: NeonDataApiFetchInput):
  typeof fetch {
  const supabaseOrigin =
    new URL(
      supabaseUrl,
    ).origin;

  const supabaseRestPath =
    "/rest/v1";

  const neonRestBase =
    new URL(
      neonDataApiUrl,
    );

  return async (
    input,
    init,
  ) => {
    const request =
      new Request(
        input,
        init,
      );

    const url =
      new URL(
        request.url,
      );

    const isDatabaseRequest =
      url.origin
        === supabaseOrigin
      && (
        url.pathname
          === supabaseRestPath

        || url.pathname
          .startsWith(
            `${supabaseRestPath}/`,
          )
      );

    if (!isDatabaseRequest) {
      return fetchImpl(
        request,
      );
    }

    const suffix =
      url.pathname.slice(
        supabaseRestPath.length,
      );

    const target =
      new URL(
        neonRestBase.toString(),
      );

    target.pathname =
      `${target.pathname.replace(/\/$/, "")}${suffix}`;

    target.search =
      url.search;

    const rewritten =
      new Request(
        target,
        request,
      );

    const apiKey = rewritten.headers.get("apikey");
    const authorization = rewritten.headers.get("authorization");

    // Supabase clients use the publishable key as an anonymous Bearer token.
    // It is not a Neon credential. Preserve a real user/device Bearer token,
    // but remove the SDK's publishable-key fallback at the Data API boundary.
    if (apiKey && authorization === `Bearer ${apiKey}`) {
      rewritten.headers.delete("authorization");
    }

    // The Supabase publishable API key is not a Neon credential.
    // It is unnecessary at the Neon Data API boundary.
    rewritten.headers.delete(
      "apikey",
    );

    return fetchImpl(
      rewritten,
    );
  };
}
