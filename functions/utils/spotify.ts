export interface SpotifyEnv {
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SPOTIFY_REFRESH_TOKEN?: string;
}

export interface SpotifyTrackSummary {
  id: string | null;
  name: string;
  artists: string[];
  albumName: string | null;
  imageUrl: string | null;
  spotifyUrl: string | null;
  durationMs: number | null;
}

interface SpotifyRecord {
  [key: string]: unknown;
}

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

type SpotifyErrorCode =
  | "configuration"
  | "authentication"
  | "rate_limited"
  | "upstream";

const SPOTIFY_API_URL = "https://api.spotify.com";
const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

let tokenCache: TokenCache | undefined;
let activeRefreshToken: string | undefined;
let tokenRefreshPromise: Promise<string> | undefined;

export class SpotifyServiceError extends Error {
  readonly code: SpotifyErrorCode;
  readonly status: number;
  readonly retryAfter?: number;

  constructor(code: SpotifyErrorCode, status: number, retryAfter?: number) {
    super(code);
    this.name = "SpotifyServiceError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function isRecord(value: unknown): value is SpotifyRecord {
  return typeof value === "object" && value !== null;
}

function requiredConfig(env: SpotifyEnv) {
  const clientId = env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = env.SPOTIFY_CLIENT_SECRET?.trim();
  const refreshToken = activeRefreshToken ?? env.SPOTIFY_REFRESH_TOKEN?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new SpotifyServiceError("configuration", 503);
  }

  return { clientId, clientSecret, refreshToken };
}

function retryAfterSeconds(response: Response): number | undefined {
  const value = Number(response.headers.get("Retry-After"));
  if (!Number.isFinite(value) || value < 0) return undefined;
  return Math.min(Math.ceil(value), 3600);
}

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

async function refreshAccessToken(env: SpotifyEnv): Promise<string> {
  const { clientId, clientSecret, refreshToken } = requiredConfig(env);
  const credentials = btoa(`${clientId}:${clientSecret}`);

  let response: Response;
  try {
    response = await fetch(SPOTIFY_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });
  } catch {
    throw new SpotifyServiceError("upstream", 503);
  }

  const payload = await parseJson(response);
  if (!response.ok || !isRecord(payload)) {
    throw new SpotifyServiceError(
      response.status === 401 ? "authentication" : "upstream",
      503
    );
  }

  const accessToken = payload.access_token;
  const expiresIn = payload.expires_in;
  if (
    typeof accessToken !== "string" ||
    typeof expiresIn !== "number" ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new SpotifyServiceError("upstream", 503);
  }

  const rotatedRefreshToken = payload.refresh_token;
  if (typeof rotatedRefreshToken === "string" && rotatedRefreshToken) {
    // Spotify may rotate the refresh token. Keep it for this isolate; the
    // Cloudflare secret must be updated manually if the isolate is replaced.
    activeRefreshToken = rotatedRefreshToken;
  }

  tokenCache = {
    accessToken,
    expiresAt: Date.now() + expiresIn * 1000,
  };

  return accessToken;
}

export async function getSpotifyAccessToken(env: SpotifyEnv) {
  if (
    tokenCache &&
    tokenCache.expiresAt - TOKEN_EXPIRY_MARGIN_MS > Date.now()
  ) {
    return tokenCache.accessToken;
  }

  if (!tokenRefreshPromise) {
    tokenRefreshPromise = refreshAccessToken(env).finally(() => {
      tokenRefreshPromise = undefined;
    });
  }

  return tokenRefreshPromise;
}

export function invalidateSpotifyAccessToken() {
  tokenCache = undefined;
}

export async function spotifyFetchJson<T>(
  env: SpotifyEnv,
  path: string
): Promise<{ response: Response; data: T | null }> {
  if (!path.startsWith("/")) {
    throw new SpotifyServiceError("upstream", 500);
  }

  const request = async (accessToken: string) =>
    fetch(`${SPOTIFY_API_URL}${path}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });

  let response: Response;
  try {
    response = await request(await getSpotifyAccessToken(env));

    if (response.status === 401) {
      invalidateSpotifyAccessToken();
      response = await request(await getSpotifyAccessToken(env));
    }
  } catch (error) {
    if (error instanceof SpotifyServiceError) throw error;
    throw new SpotifyServiceError("upstream", 503);
  }

  if (response.status === 401) {
    throw new SpotifyServiceError("authentication", 503);
  }

  if (response.status === 429) {
    throw new SpotifyServiceError(
      "rate_limited",
      429,
      retryAfterSeconds(response)
    );
  }

  if (response.status === 204) {
    return { response, data: null };
  }

  const payload = await parseJson(response);
  if (!response.ok) {
    throw new SpotifyServiceError("upstream", 502);
  }

  return { response, data: payload as T };
}

export function mapSpotifyTrack(value: unknown): SpotifyTrackSummary | null {
  if (
    !isRecord(value) ||
    typeof value.name !== "string" ||
    !value.name ||
    (typeof value.type === "string" && value.type !== "track")
  ) {
    return null;
  }

  const artists = Array.isArray(value.artists)
    ? value.artists
        .filter(isRecord)
        .map((artist) => artist.name)
        .filter((name): name is string => typeof name === "string" && !!name)
    : [];
  const album = isRecord(value.album) ? value.album : undefined;
  const images = album && Array.isArray(album.images) ? album.images : [];
  const imageUrl =
    images
      .map((image) =>
        isRecord(image) && typeof image.url === "string" && image.url
          ? image.url
          : null
      )
      .find((url): url is string => url !== null) ?? null;
  const externalUrls = isRecord(value.external_urls)
    ? value.external_urls
    : undefined;

  return {
    id: typeof value.id === "string" && value.id ? value.id : null,
    name: value.name,
    artists,
    albumName: album && typeof album.name === "string" ? album.name : null,
    imageUrl,
    spotifyUrl:
      externalUrls && typeof externalUrls.spotify === "string"
        ? externalUrls.spotify
        : null,
    durationMs:
      typeof value.duration_ms === "number" && value.duration_ms > 0
        ? value.duration_ms
        : null,
  };
}

export function jsonResponse(
  payload: unknown,
  init: ResponseInit = {}
): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("X-Content-Type-Options", "nosniff");

  return new Response(JSON.stringify(payload), {
    ...init,
    headers,
  });
}

export function spotifyErrorResponse(error: unknown): Response {
  if (error instanceof SpotifyServiceError) {
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (error.retryAfter !== undefined) {
      headers.set("Retry-After", String(error.retryAfter));
    }

    return jsonResponse(
      {
        error: error.code === "rate_limited" ? "rate_limited" : "unavailable",
      },
      { status: error.status, headers }
    );
  }

  return jsonResponse(
    { error: "unavailable" },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}

export async function withPublicCache(
  request: Request,
  maxAgeSeconds: number,
  load: () => Promise<Response>
): Promise<Response> {
  if (request.method !== "GET") return load();

  const cacheStorage = globalThis.caches as
    | (CacheStorage & { default?: Cache })
    | undefined;
  const cache = cacheStorage?.default;
  const cacheKey = new Request(new URL(request.url).toString(), {
    method: "GET",
  });

  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
    } catch {
      // Cache failures must not make the public API unavailable.
    }
  }

  const response = await load();
  if (!cache || !response.ok) return response;

  const headers = new Headers(response.headers);
  headers.set(
    "Cache-Control",
    `public, max-age=0, s-maxage=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds}`
  );
  const cacheable = new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });

  try {
    await cache.put(cacheKey, cacheable.clone());
  } catch {
    // The response is still usable when the edge cache is unavailable.
  }
  return cacheable;
}
