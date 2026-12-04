import {
  jsonResponse,
  mapSpotifyTrack,
  spotifyErrorResponse,
  spotifyFetchJson,
  withPublicCache,
  type SpotifyEnv,
} from "../../utils/spotify";

interface CurrentlyPlayingResponse {
  is_playing?: boolean;
  progress_ms?: number;
  item?: unknown;
}

export const onRequestGet: PagesFunction<SpotifyEnv> = async ({
  request,
  env,
}) =>
  withPublicCache(request, 30, async () => {
    try {
      const { response, data } =
        await spotifyFetchJson<CurrentlyPlayingResponse>(
          env,
          "/v1/me/player/currently-playing"
        );

      if (response.status === 204 || !data) {
        return jsonResponse({ status: "not-playing", track: null });
      }

      const track = mapSpotifyTrack(data.item);
      if (!track) {
        return jsonResponse({ status: "not-playing", track: null });
      }

      const progressMs =
        typeof data.progress_ms === "number" && data.progress_ms >= 0
          ? data.progress_ms
          : null;

      return jsonResponse({
        status: data.is_playing ? "playing" : "paused",
        track: {
          ...track,
          progressMs,
        },
      });
    } catch (error) {
      return spotifyErrorResponse(error);
    }
  });
