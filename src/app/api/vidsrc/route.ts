import { connection, NextResponse } from "next/server";
import {
  buildCinemaEmbedUrl,
  extractNumericTmdbId,
  parseVidSrcInput,
  type VidSrcMediaKind,
  type VidSrcSearchItem,
  type VidSrcSeasonInfo,
} from "@/lib/vidsrc";

const VIDSRC_BASE = "https://vidsrc.sh";
const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; ImagineWatch/1.0)",
  Accept: "application/json",
};

interface VidSrcLatestItem {
  imdb_id?: string | null;
  tmdb_id?: string | null;
  title?: string;
  embed_url?: string;
  quality?: string;
}

interface VidSrcInfoResponse {
  status_code?: number;
  type?: "movie" | "tv";
  imdb_id?: string | null;
  tmdb_id?: string | null;
  title?: string;
  year?: number;
  quality?: string;
  poster?: string;
  seasons?: VidSrcSeasonInfo[];
}

interface CinemetaMetaResponse {
  meta?: {
    imdb_id?: string;
    moviedb_id?: number | string;
    name?: string;
    year?: string | number;
    poster?: string;
    videos?: Array<{ season?: number; episode?: number }>;
  };
}

interface ImdbSuggestionItem {
  id?: string;
  l?: string;
  qid?: string;
  y?: number;
  s?: string;
  i?: { imageUrl?: string };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<{
  ok: boolean;
  status: number;
  data: T | null;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: controller.signal,
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as T | null;
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 502, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveCinemetaInfo(
  kind: VidSrcMediaKind,
  imdbId: string
): Promise<{
  tmdbId?: string;
  imdbId?: string;
  title?: string;
  year?: number;
  poster?: string;
  seasons: VidSrcSeasonInfo[];
} | null> {
  if (!/^tt\d{5,12}$/i.test(imdbId)) return null;
  const mediaSegment = kind === "tv" ? "series" : "movie";
  const res = await fetchJsonWithTimeout<CinemetaMetaResponse>(
    `${CINEMETA_BASE}/meta/${mediaSegment}/${encodeURIComponent(imdbId)}.json`,
    5000
  );
  const meta = res.data?.meta;
  if (!res.ok || !meta) return null;

  const tmdbId = extractNumericTmdbId(
    meta.moviedb_id !== undefined ? String(meta.moviedb_id) : undefined
  );
  const seasonMap = new Map<number, { minEp: number; maxEp: number; count: number }>();
  if (Array.isArray(meta.videos)) {
    for (const v of meta.videos) {
      const s = Number(v.season);
      const e = Number(v.episode);
      if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(e) || e <= 0) continue;
      const existing = seasonMap.get(s);
      if (existing) {
        existing.minEp = Math.min(existing.minEp, e);
        existing.maxEp = Math.max(existing.maxEp, e);
        existing.count += 1;
      } else {
        seasonMap.set(s, { minEp: e, maxEp: e, count: 1 });
      }
    }
  }
  const seasons: VidSrcSeasonInfo[] = Array.from(seasonMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([season, stats]) => ({
      season,
      episodes: stats.count,
      first_episode: stats.minEp,
      last_episode: stats.maxEp,
    }));

  return {
    tmdbId,
    imdbId: meta.imdb_id || imdbId,
    title: meta.name,
    year: Number(meta.year) || undefined,
    poster: meta.poster,
    seasons,
  };
}

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") || "latest";

  if (mode === "info") {
    const type: VidSrcMediaKind = searchParams.get("type") === "tv" ? "tv" : "movie";
    const id = (searchParams.get("id") || "").trim();
    if (!id || !/^[a-zA-Z0-9_-]{2,24}$/.test(id)) {
      return NextResponse.json({ error: "Invalid title ID." }, { status: 400 });
    }

    const { ok, data } = await fetchJsonWithTimeout<VidSrcInfoResponse>(
      `${VIDSRC_BASE}/info/${type}/${encodeURIComponent(id)}.json`,
      5500
    );

    const hasVidSrcData = Boolean(ok && data && data.status_code !== 404);
    let imdbId = hasVidSrcData ? data?.imdb_id || undefined : /^tt\d+/i.test(id) ? id : undefined;
    let tmdbId = extractNumericTmdbId(hasVidSrcData ? data?.tmdb_id : undefined, id);
    let seasons = hasVidSrcData && Array.isArray(data?.seasons) ? data.seasons : [];

    // Resolve missing TMDB ID cleanly via Cinemeta when an IMDb ID is provided
    let cmFallback: Awaited<ReturnType<typeof resolveCinemetaInfo>> = null;
    if ((!tmdbId || !hasVidSrcData) && imdbId) {
      cmFallback = await resolveCinemetaInfo(type, imdbId);
      if (cmFallback?.tmdbId) tmdbId = cmFallback.tmdbId;
      if (!imdbId && cmFallback?.imdbId) imdbId = cmFallback.imdbId;
      if (seasons.length === 0 && cmFallback?.seasons.length) {
        seasons = cmFallback.seasons;
      }
    }

    if (!hasVidSrcData && !cmFallback) {
      return NextResponse.json(
        { available: false, id, seasons: [] },
        { status: 404 }
      );
    }

    return NextResponse.json({
      available: true,
      id: tmdbId || imdbId || id,
      imdbId,
      tmdbId,
      title: (hasVidSrcData ? data?.title : undefined) || cmFallback?.title,
      year: (hasVidSrcData ? data?.year : undefined) || cmFallback?.year,
      quality: hasVidSrcData ? data?.quality : undefined,
      poster: (hasVidSrcData ? data?.poster : undefined) || cmFallback?.poster,
      seasons,
    });
  }

  if (mode === "search") {
    const rawQuery = (searchParams.get("q") || "").trim();
    if (!rawQuery) {
      return NextResponse.json({ items: [] });
    }

    // 1. Check if caller pasted an exact ID, IMDb/TMDB link, or embed URL
    const parsedTarget = parseVidSrcInput(rawQuery);
    const isNumericTmdb = /^\d{1,10}$/.test(rawQuery);

    if (parsedTarget || isNumericTmdb) {
      const targetId = parsedTarget?.id || rawQuery;
      const tryTypes: VidSrcMediaKind[] = parsedTarget
        ? [parsedTarget.mediaType, parsedTarget.mediaType === "movie" ? "tv" : "movie"]
        : ["movie", "tv"];

      for (const kind of tryTypes) {
        const res = await fetchJsonWithTimeout<VidSrcInfoResponse>(
          `${VIDSRC_BASE}/info/${kind}/${encodeURIComponent(targetId)}.json`,
          5500
        );
        if (res.ok && res.data && res.data.status_code === 200) {
          const d = res.data;
          const tmdbId = extractNumericTmdbId(d.tmdb_id, targetId);
          const imdbId = d.imdb_id || (/^tt\d+/i.test(targetId) ? targetId : undefined);
          const resolvedId = imdbId || tmdbId || targetId;
          const built = buildCinemaEmbedUrl({
            mediaType: kind,
            id: resolvedId,
            tmdbId,
            imdbId,
            season: parsedTarget?.season,
            episode: parsedTarget?.episode,
          });
          const item: VidSrcSearchItem = {
            id: resolvedId,
            imdbId,
            tmdbId,
            title: d.title || `Title (${resolvedId})`,
            year: d.year,
            mediaType: kind,
            quality: d.quality,
            poster: d.poster,
            embedUrl: built.embedUrl,
          };
          return NextResponse.json({ items: [item], direct: true });
        }
      }

      if (/^tt\d{5,12}$/i.test(targetId)) {
        const cm =
          (await resolveCinemetaInfo("movie", targetId)) ||
          (await resolveCinemetaInfo("tv", targetId));
        if (cm) {
          const built = buildCinemaEmbedUrl({
            mediaType: cm.seasons.length > 0 ? "tv" : "movie",
            id: cm.imdbId || targetId,
            tmdbId: cm.tmdbId,
            imdbId: cm.imdbId,
            season: parsedTarget?.season,
            episode: parsedTarget?.episode,
          });
          return NextResponse.json({
            items: [
              {
                id: cm.imdbId || targetId,
                imdbId: cm.imdbId,
                tmdbId: cm.tmdbId,
                title: cm.title || `Title (${targetId})`,
                year: cm.year,
                mediaType: cm.seasons.length > 0 ? "tv" : "movie",
                poster: cm.poster,
                embedUrl: built.embedUrl,
              } satisfies VidSrcSearchItem,
            ],
            direct: true,
          });
        }
      }

      if (parsedTarget) {
        const numericTmdb = extractNumericTmdbId(parsedTarget.id);
        const built = buildCinemaEmbedUrl({
          mediaType: parsedTarget.mediaType,
          id: parsedTarget.id,
          tmdbId: numericTmdb,
          imdbId: numericTmdb ? undefined : parsedTarget.id,
          season: parsedTarget.season,
          episode: parsedTarget.episode,
        });
        return NextResponse.json({
          items: [
            {
              id: parsedTarget.id,
              tmdbId: numericTmdb,
              imdbId: numericTmdb ? undefined : parsedTarget.id,
              title: `Cinema (${parsedTarget.id})`,
              mediaType: parsedTarget.mediaType,
              embedUrl: built.embedUrl,
            } satisfies VidSrcSearchItem,
          ],
          direct: true,
        });
      }
    }

    // 2. Title keyword search via keyless IMDb public suggestions -> maps to IMDb & TMDB IDs
    const slug = rawQuery.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    const firstChar = slug[0] && /[a-z0-9]/.test(slug[0]) ? slug[0] : "x";
    const suggestUrl = `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(
      slug || rawQuery
    )}.json`;

    const suggestRes = await fetchJsonWithTimeout<{ d?: ImdbSuggestionItem[] }>(suggestUrl);
    const rawList = Array.isArray(suggestRes.data?.d) ? suggestRes.data!.d : [];

    const items: VidSrcSearchItem[] = rawList
      .filter(
        (entry) =>
          Boolean(entry.id?.startsWith("tt")) &&
          Boolean(entry.l) &&
          (entry.qid === "movie" ||
            entry.qid === "tvSeries" ||
            entry.qid === "tvMiniSeries")
      )
      .slice(0, 12)
      .map((entry) => {
        const mediaType: VidSrcMediaKind =
          entry.qid === "tvSeries" || entry.qid === "tvMiniSeries" ? "tv" : "movie";
        const id = entry.id as string;
        const built = buildCinemaEmbedUrl({
          mediaType,
          id,
          imdbId: id,
        });
        return {
          id,
          imdbId: id,
          title: entry.l as string,
          year: entry.y,
          mediaType,
          poster: entry.i?.imageUrl,
          cast: entry.s,
          embedUrl: built.embedUrl,
        };
      });

    return NextResponse.json({ items });
  }

  // Default: Latest additions (/movies/latest/page-1.json or /tvshows/latest/page-1.json)
  const kind: VidSrcMediaKind = searchParams.get("type") === "tv" ? "tv" : "movie";
  const pageNum = Math.max(1, Math.min(20, Number(searchParams.get("page") || "1") || 1));
  const endpoint =
    kind === "tv"
      ? `${VIDSRC_BASE}/tvshows/latest/page-${pageNum}.json`
      : `${VIDSRC_BASE}/movies/latest/page-${pageNum}.json`;

  const latestRes = await fetchJsonWithTimeout<{
    result?: VidSrcLatestItem[];
    pages?: number;
  }>(endpoint);

  if (!latestRes.ok || !latestRes.data || !Array.isArray(latestRes.data.result)) {
    return NextResponse.json(
      { items: [], error: "Could not reach Cinema catalog right now." },
      { status: 502 }
    );
  }

  const items: VidSrcSearchItem[] = latestRes.data.result
    .slice(0, 24)
    .map((entry) => {
      const imdbId = entry.imdb_id || undefined;
      const tmdbId = extractNumericTmdbId(entry.tmdb_id);
      const id = imdbId || tmdbId || "";
      const built = buildCinemaEmbedUrl({
        mediaType: kind,
        id,
        tmdbId,
        imdbId,
      });
      return {
        id,
        imdbId,
        tmdbId,
        title: entry.title || id,
        mediaType: kind,
        quality: entry.quality,
        embedUrl: built.embedUrl,
      };
    })
    .filter((item) => Boolean(item.id));

  return NextResponse.json({ items });
}
