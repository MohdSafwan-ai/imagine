import type { CinemaProvider } from "@/types";

export type VidSrcMediaKind = "movie" | "tv";

export interface VidSrcSeasonInfo {
  season: number;
  episodes: number;
  first_episode: number;
  last_episode: number;
  quality?: string;
}

export interface VidSrcSearchItem {
  id: string; // IMDb (tt...) or TMDB numeric ID
  imdbId?: string;
  tmdbId?: string;
  title: string;
  year?: number | string;
  mediaType: VidSrcMediaKind;
  quality?: string;
  poster?: string;
  cast?: string;
  embedUrl: string;
}

export interface VidSrcShowInfo {
  available: boolean;
  id: string;
  imdbId?: string;
  tmdbId?: string;
  title?: string;
  year?: number;
  quality?: string;
  poster?: string;
  seasons: VidSrcSeasonInfo[];
}

export function extractNumericTmdbId(
  ...candidates: Array<string | undefined | null>
): string | undefined {
  for (const raw of candidates) {
    const val = (raw || "").trim();
    if (/^\d{1,10}$/.test(val)) {
      return val;
    }
  }
  return undefined;
}

export function detectCinemaProvider(streamUrl?: string): CinemaProvider {
  if (!streamUrl) return "cinesrc";
  try {
    const host = new URL(streamUrl).hostname.toLowerCase();
    if (host.includes("embedwave")) return "embedwave";
    if (host.includes("vidsrc")) return "vidsrc";
    return "cinesrc";
  } catch {
    return "cinesrc";
  }
}

export function buildVidSrcEmbedUrl(params: {
  mediaType: VidSrcMediaKind;
  id: string;
  season?: number;
  episode?: number;
  startAt?: number;
}): string {
  const cleanId = params.id.trim();
  const basePath =
    params.mediaType === "tv"
      ? params.season && params.episode
        ? `https://vidsrc.sh/embed/tv/${encodeURIComponent(cleanId)}/${params.season}/${params.episode}`
        : `https://vidsrc.sh/embed/tv/${encodeURIComponent(cleanId)}`
      : `https://vidsrc.sh/embed/movie/${encodeURIComponent(cleanId)}`;

  const query = new URLSearchParams();
  if (typeof params.startAt === "number" && Number.isFinite(params.startAt) && params.startAt >= 3) {
    query.set("startAt", String(Math.floor(params.startAt)));
  }
  const qs = query.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function supportsRemoteCinemaSync(provider?: CinemaProvider): boolean {
  return provider === "cinesrc" || provider === "vidsrc";
}

export function buildCinemaEmbedUrl(params: {
  provider?: CinemaProvider;
  mediaType: VidSrcMediaKind;
  id: string;
  tmdbId?: string;
  imdbId?: string;
  season?: number;
  episode?: number;
  startAt?: number;
  autoplay?: boolean;
}): { provider: CinemaProvider; embedUrl: string; tmdbId?: string } {
  const numericTmdb = extractNumericTmdbId(params.tmdbId, params.id);
  const season = Math.max(1, params.season || 1);
  const episode = Math.max(1, params.episode || 1);
  const requested = params.provider ?? (numericTmdb ? "cinesrc" : "vidsrc");
  const safeStartAt =
    typeof params.startAt === "number" && Number.isFinite(params.startAt) && params.startAt >= 3
      ? Math.floor(params.startAt)
      : 0;
  const autoplayFlag = params.autoplay === false ? "false" : "true";

  if (requested === "cinesrc" && numericTmdb) {
    const query = new URLSearchParams();
    if (params.mediaType === "tv") {
      query.set("s", String(season));
      query.set("e", String(episode));
    }
    query.set("autoplay", autoplayFlag);
    query.set("continueprompt", "false");
    if (safeStartAt > 0) {
      query.set("t", String(safeStartAt));
    }
    const base =
      params.mediaType === "tv"
        ? `https://cinesrc.st/embed/tv/${encodeURIComponent(numericTmdb)}`
        : `https://cinesrc.st/embed/movie/${encodeURIComponent(numericTmdb)}`;
    return {
      provider: "cinesrc",
      embedUrl: `${base}?${query.toString()}`,
      tmdbId: numericTmdb,
    };
  }

  if (requested === "embedwave" && numericTmdb) {
    const url =
      params.mediaType === "tv"
        ? `https://embedwave.cc/embed/tv/${encodeURIComponent(numericTmdb)}/${season}/${episode}?autoplay=1&nobrand=1`
        : `https://embedwave.cc/embed/movie/${encodeURIComponent(numericTmdb)}?autoplay=1&nobrand=1`;
    return { provider: "embedwave", embedUrl: url, tmdbId: numericTmdb };
  }

  const fallbackId = params.imdbId || numericTmdb || params.id;
  return {
    provider: "vidsrc",
    embedUrl: buildVidSrcEmbedUrl({
      mediaType: params.mediaType,
      id: fallbackId,
      season: params.mediaType === "tv" ? season : undefined,
      episode: params.mediaType === "tv" ? episode : undefined,
      startAt: params.startAt,
    }),
    tmdbId: numericTmdb,
  };
}

export interface ParsedVidSrcTarget {
  mediaType: VidSrcMediaKind;
  id: string;
  season?: number;
  episode?: number;
  embedUrl: string;
}

/**
 * Parse a pasted VidSrc URL, IMDb URL, TMDB URL, or raw IMDb ID (e.g. tt1300854).
 */
export function parseVidSrcInput(raw: string): ParsedVidSrcTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Raw IMDb ID like tt1300854
  if (/^tt\d{5,12}$/i.test(trimmed)) {
    const id = trimmed.toLowerCase();
    return {
      mediaType: "movie",
      id,
      embedUrl: buildVidSrcEmbedUrl({ mediaType: "movie", id }),
    };
  }

  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();

    // IMDb title link: https://www.imdb.com/title/tt1300854/
    if (host.includes("imdb.com")) {
      const match = url.pathname.match(/\/title\/(tt\d{5,12})/i);
      if (match?.[1]) {
        const id = match[1].toLowerCase();
        return {
          mediaType: "movie",
          id,
          embedUrl: buildVidSrcEmbedUrl({ mediaType: "movie", id }),
        };
      }
    }

    // TMDB movie/tv link: https://www.themoviedb.org/movie/68721-... or /tv/1399-...
    if (host.includes("themoviedb.org")) {
      const movieMatch = url.pathname.match(/\/movie\/(\d+)/i);
      if (movieMatch?.[1]) {
        return {
          mediaType: "movie",
          id: movieMatch[1],
          embedUrl: buildVidSrcEmbedUrl({ mediaType: "movie", id: movieMatch[1] }),
        };
      }
      const tvMatch = url.pathname.match(/\/tv\/(\d+)(?:\/season\/(\d+)\/episode\/(\d+))?/i);
      if (tvMatch?.[1]) {
        const season = tvMatch[2] ? Number(tvMatch[2]) : undefined;
        const episode = tvMatch[3] ? Number(tvMatch[3]) : undefined;
        return {
          mediaType: "tv",
          id: tvMatch[1],
          season,
          episode,
          embedUrl: buildVidSrcEmbedUrl({
            mediaType: "tv",
            id: tvMatch[1],
            season,
            episode,
          }),
        };
      }
    }

    // Direct VidSrc embed URL (/embed/movie/..., /embed/tv/..., or query ?imdb=...&tmdb=...)
    if (host.includes("vidsrc") || url.pathname.includes("/embed/")) {
      const parts = url.pathname.split("/").filter(Boolean);
      const embedIdx = parts.indexOf("embed");
      const kind = embedIdx >= 0 ? parts[embedIdx + 1] : parts[0];

      const imdbQ = url.searchParams.get("imdb");
      const tmdbQ = url.searchParams.get("tmdb");
      const qSeason = url.searchParams.get("season");
      const qEp = url.searchParams.get("episode");

      if (kind === "tv") {
        const id = parts[embedIdx + 2] || imdbQ || tmdbQ || "";
        const seRaw = parts[embedIdx + 3] || "";
        let season = qSeason ? Number(qSeason) : undefined;
        let episode = qEp ? Number(qEp) : undefined;
        if (seRaw.includes("-")) {
          const [s, e] = seRaw.split("-");
          season = Number(s) || undefined;
          episode = Number(e) || undefined;
        } else if (seRaw) {
          season = Number(seRaw) || undefined;
          episode = Number(parts[embedIdx + 4]) || undefined;
        }
        if (id) {
          return {
            mediaType: "tv",
            id,
            season,
            episode,
            embedUrl: buildVidSrcEmbedUrl({ mediaType: "tv", id, season, episode }),
          };
        }
      }

      if (kind === "movie") {
        const id = parts[embedIdx + 2] || imdbQ || tmdbQ || "";
        if (id) {
          return {
            mediaType: "movie",
            id,
            embedUrl: buildVidSrcEmbedUrl({ mediaType: "movie", id }),
          };
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}
