import {
  jsonResponse,
  mapSpotifyTrack,
  spotifyErrorResponse,
  spotifyFetchJson,
  withPublicCache,
  type SpotifyEnv,
} from "../../utils/spotify";

interface RecentlyPlayedItem {
  played_at?: string;
  track?: unknown;
}

interface RecentlyPlayedResponse {
  items?: RecentlyPlayedItem[];
  cursors?: {
    after?: string;
  };
}

const WEEK_IN_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_HISTORY_PAGES = 20;

async function fetchWeeklyHistory(env: SpotifyEnv, after: number) {
  const items: RecentlyPlayedItem[] = [];
  const seenCursors = new Set<string>();
  let cursor = String(after);

  for (let page = 0; page < MAX_HISTORY_PAGES; page += 1) {
    if (seenCursors.has(cursor)) break;
    seenCursors.add(cursor);

    const query = new URLSearchParams({
      limit: "50",
      after: cursor,
    });
    const { data } = await spotifyFetchJson<RecentlyPlayedResponse>(
      env,
      `/v1/me/player/recently-played?${query}`
    );
    const pageItems = data?.items ?? [];
    items.push(...pageItems);

    const nextCursor = data?.cursors?.after;
    if (!nextCursor || nextCursor === cursor || pageItems.length === 0) break;
    cursor = nextCursor;
  }

  return items;
}

export const onRequestGet: PagesFunction<SpotifyEnv> = async ({
  request,
  env,
}) =>
  withPublicCache(request, 60, async () => {
    try {
      const periodStartMs = Date.now() - WEEK_IN_MS;
      const history = await fetchWeeklyHistory(env, periodStartMs);
      const counts = new Map<
        string,
        {
          track: NonNullable<ReturnType<typeof mapSpotifyTrack>>;
          playCount: number;
          latestPlayedAt: number;
        }
      >();

      history.forEach((item) => {
        if (typeof item.played_at !== "string") return;

        const playedAt = Date.parse(item.played_at);
        if (!Number.isFinite(playedAt) || playedAt < periodStartMs) return;

        const track = mapSpotifyTrack(item.track);
        if (!track) return;

        const key =
          track.id ?? `${track.name}\u0000${track.artists.join("\u0000")}`;
        const current = counts.get(key);
        if (current) {
          current.playCount += 1;
          current.latestPlayedAt = Math.max(current.latestPlayedAt, playedAt);
          return;
        }

        counts.set(key, {
          track,
          playCount: 1,
          latestPlayedAt: playedAt,
        });
      });

      const items = [...counts.values()]
        .sort(
          (a, b) =>
            b.playCount - a.playCount || b.latestPlayedAt - a.latestPlayedAt
        )
        .slice(0, 5)
        .map(({ track, playCount }, index) => ({
          rank: index + 1,
          playCount,
          ...track,
        }));

      return jsonResponse({
        periodStart: new Date(periodStartMs).toISOString(),
        timeRange: "7_days",
        items,
      });
    } catch (error) {
      return spotifyErrorResponse(error);
    }
  });
