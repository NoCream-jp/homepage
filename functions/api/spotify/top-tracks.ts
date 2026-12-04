import {
  jsonResponse,
  mapSpotifyTrack,
  spotifyErrorResponse,
  spotifyFetchJson,
  withPublicCache,
  type SpotifyEnv,
} from "../../utils/spotify";

interface TopTracksResponse {
  items?: unknown[];
}

export const onRequestGet: PagesFunction<SpotifyEnv> = async ({
  request,
  env,
}) =>
  withPublicCache(request, 3600, async () => {
    try {
      const query = new URLSearchParams({
        limit: "5",
        time_range: "short_term",
      });
      const { data } = await spotifyFetchJson<TopTracksResponse>(
        env,
        `/v1/me/top/tracks?${query}`
      );

      const items = (data?.items ?? [])
        .map((item, index) => {
          const track = mapSpotifyTrack(item);
          return track ? { rank: index + 1, ...track } : null;
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      return jsonResponse({
        timeRange: "short_term",
        items,
      });
    } catch (error) {
      return spotifyErrorResponse(error);
    }
  });
