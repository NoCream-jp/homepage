import { onRequestGet as __api_spotify_now_playing_ts_onRequestGet } from "C:\\Users\\johnn\\Works\\homepage\\functions\\api\\spotify\\now-playing.ts";
import { onRequestGet as __api_spotify_recently_played_ts_onRequestGet } from "C:\\Users\\johnn\\Works\\homepage\\functions\\api\\spotify\\recently-played.ts";
import { onRequestGet as __api_spotify_top_tracks_ts_onRequestGet } from "C:\\Users\\johnn\\Works\\homepage\\functions\\api\\spotify\\top-tracks.ts";
import { onRequestGet as __api_likes__id__ts_onRequestGet } from "C:\\Users\\johnn\\Works\\homepage\\functions\\api\\likes\\[id].ts";
import { onRequestPost as __api_likes__id__ts_onRequestPost } from "C:\\Users\\johnn\\Works\\homepage\\functions\\api\\likes\\[id].ts";

export const routes = [
  {
    routePath: "/api/spotify/now-playing",
    mountPath: "/api/spotify",
    method: "GET",
    middlewares: [],
    modules: [__api_spotify_now_playing_ts_onRequestGet],
  },
  {
    routePath: "/api/spotify/recently-played",
    mountPath: "/api/spotify",
    method: "GET",
    middlewares: [],
    modules: [__api_spotify_recently_played_ts_onRequestGet],
  },
  {
    routePath: "/api/spotify/top-tracks",
    mountPath: "/api/spotify",
    method: "GET",
    middlewares: [],
    modules: [__api_spotify_top_tracks_ts_onRequestGet],
  },
  {
    routePath: "/api/likes/:id",
    mountPath: "/api/likes",
    method: "GET",
    middlewares: [],
    modules: [__api_likes__id__ts_onRequestGet],
  },
  {
    routePath: "/api/likes/:id",
    mountPath: "/api/likes",
    method: "POST",
    middlewares: [],
    modules: [__api_likes__id__ts_onRequestPost],
  },
];
