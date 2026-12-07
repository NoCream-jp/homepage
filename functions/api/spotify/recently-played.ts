import {
  jsonResponse,
  mapSpotifyTrack,
  spotifyErrorResponse,
  spotifyFetchJson,
  withPublicCache,
  type SpotifyEnv,
} from "../../utils/spotify";

interface RecentlyPlayedResponse {
  items?: Array<{
    played_at?: string;
    track?: unknown;
  }>;
}

const WEEK_IN_MS = 7 * 24 * 60 * 60 * 1000;

export const onRequestGet: PagesFunction<SpotifyEnv> = async ({
  request,
  env,
}) =>
  withPublicCache(request, 10, async () => {
    try {
      const after = Date.now() - WEEK_IN_MS;
      const query = new URLSearchParams({
        limit: "10",
        after: String(after),
      });
      const { data } = await spotifyFetchJson<RecentlyPlayedResponse>(
        env,
        `/v1/me/player/recently-played?${query}`
      );

      const items = (data?.items ?? [])
        .map((item) => {
          const track = mapSpotifyTrack(item.track);
          if (!track || typeof item.played_at !== "string") return null;
          return { ...track, playedAt: item.played_at };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(0, 10);

      return jsonResponse({
        periodStart: new Date(after).toISOString(),
        items,
      });
    } catch (error) {
      return spotifyErrorResponse(error);
    }
  });
