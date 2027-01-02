"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Compass,
  Film,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { buildCinemaEmbedUrl, type VidSrcSearchItem } from "@/lib/vidsrc";
import { cn } from "@/lib/utils";
import { showToast } from "@/lib/toast";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";

type MediaFilter = "all" | "movie" | "tv";

interface DiscoverViewProps {
  trending: VidSrcSearchItem[];
  trendingLoading: boolean;
  onWatchItem: (item: VidSrcSearchItem) => void;
  onRetryTrending?: () => void;
}

interface LocalMoment {
  id: string;
  quote: string;
  mood: string;
  createdAt: string;
  movie?: VidSrcSearchItem;
}

const MOMENTS_STORAGE_KEY = "imagine_web_moments_v1";
const MOMENT_MOODS = ["Cozy", "Premiere", "Late Night", "Rewatch"] as const;
const EMPTY_MOMENTS: LocalMoment[] = [];

const momentListeners = new Set<() => void>();
let cachedMomentsRaw: string | null | undefined;
let cachedMomentsParsed: LocalMoment[] = EMPTY_MOMENTS;
let momentsStorageListenerAttached = false;

function readMomentsFromStorage(): LocalMoment[] {
  if (typeof window === "undefined") return EMPTY_MOMENTS;
  try {
    const raw = window.localStorage.getItem(MOMENTS_STORAGE_KEY);
    if (raw === cachedMomentsRaw) {
      return cachedMomentsParsed;
    }
    cachedMomentsRaw = raw;
    if (!raw) {
      cachedMomentsParsed = EMPTY_MOMENTS;
      return EMPTY_MOMENTS;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      cachedMomentsParsed = EMPTY_MOMENTS;
      return EMPTY_MOMENTS;
    }
    cachedMomentsParsed = parsed
      .filter(
        (m): m is LocalMoment =>
          Boolean(m) &&
          typeof (m as LocalMoment).id === "string" &&
          typeof (m as LocalMoment).quote === "string" &&
          typeof (m as LocalMoment).createdAt === "string"
      )
      .slice(0, 24);
    return cachedMomentsParsed;
  } catch {
    return EMPTY_MOMENTS;
  }
}

function writeMomentsToStorage(next: LocalMoment[]) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(next.slice(0, 24));
  try {
    window.localStorage.setItem(MOMENTS_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }
  cachedMomentsRaw = serialized;
  cachedMomentsParsed = next.slice(0, 24);
  momentListeners.forEach((listener) => listener());
}

function handleMomentsStorageEvent(event: StorageEvent) {
  if (event.key !== null && event.key !== MOMENTS_STORAGE_KEY) return;
  cachedMomentsRaw = undefined;
  momentListeners.forEach((listener) => listener());
}

function subscribeMoments(listener: () => void): () => void {
  momentListeners.add(listener);
  if (typeof window !== "undefined" && !momentsStorageListenerAttached) {
    window.addEventListener("storage", handleMomentsStorageEvent);
    momentsStorageListenerAttached = true;
  }
  return () => {
    momentListeners.delete(listener);
    if (
      momentListeners.size === 0 &&
      typeof window !== "undefined" &&
      momentsStorageListenerAttached
    ) {
      window.removeEventListener("storage", handleMomentsStorageEvent);
      momentsStorageListenerAttached = false;
    }
  };
}

function getMomentsServerSnapshot(): LocalMoment[] {
  return EMPTY_MOMENTS;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function PosterCard({
  item,
  onSelect,
}: {
  item: VidSrcSearchItem;
  onSelect: (item: VidSrcSearchItem) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(item.poster && !imgFailed);

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="liquid-glass liquid-press group relative flex aspect-[2/3] w-full flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0D1322] text-left transition-[transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-[#38BDF8]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/60"
    >
      {showImage ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={item.poster}
          alt={item.title}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_28%_22%,rgba(56,189,248,0.18),transparent_58%),linear-gradient(165deg,#12192B_0%,#0B101D_56%,#07090F_100%)] p-3 text-center">
          <span className="liquid-glass-slot flex h-12 w-12 items-center justify-center rounded-2xl text-[#38BDF8]">
            {item.mediaType === "tv" ? (
              <Tv className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Film className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <span className="mt-3 line-clamp-3 text-xs font-semibold leading-snug text-white/95">
            {item.title}
          </span>
          <span className="mt-1.5 font-mono text-[10px] text-[#94A3B8]">
            {item.imdbId || item.tmdbId || item.id}
          </span>
        </div>
      )}

      {/* Subtle obsidian bottom scrim for crisp legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07090F] via-[#07090F]/35 to-transparent"
      />

      {/* Top badges */}
      <div className="absolute inset-x-2 top-2 flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#07090F]/75 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#94A3B8] backdrop-blur-sm">
          {item.mediaType === "tv" ? "Series" : "Movie"}
        </span>
        {item.quality && (
          <span className="rounded-full border border-[#38BDF8]/35 bg-[#07090F]/80 px-2 py-0.5 text-[9px] font-semibold uppercase text-[#38BDF8] backdrop-blur-sm">
            {item.quality}
          </span>
        )}
      </div>

      {/* Bottom metadata */}
      <div className="absolute inset-x-0 bottom-0 p-2.5">
        <p className="line-clamp-2 text-xs font-semibold leading-tight text-white">
          {item.title}
        </p>
        <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-[#A1A1AA]">
          <span>{item.year || (item.mediaType === "tv" ? "TV Series" : "Cinema")}</span>
          <span className="inline-flex items-center gap-0.5 font-medium text-[#38BDF8] opacity-90 group-hover:opacity-100">
            <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
            Watch
          </span>
        </div>
      </div>
    </button>
  );
}

export function DiscoverView({
  trending,
  trendingLoading,
  onWatchItem,
  onRetryTrending,
}: DiscoverViewProps) {
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<VidSrcSearchItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");

  const [tvCatalog, setTvCatalog] = useState<VidSrcSearchItem[]>([]);
  const [tvLoading, setTvLoading] = useState(false);
  const tvRequestedRef = useRef(false);

  const [selectedItem, setSelectedItem] = useState<VidSrcSearchItem | null>(null);

  // Local movie-night moments (persisted only in localStorage)
  const moments = useSyncExternalStore(
    subscribeMoments,
    readMomentsFromStorage,
    getMomentsServerSnapshot
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const [momentQuote, setMomentQuote] = useState("");
  const [momentMood, setMomentMood] = useState<string>(MOMENT_MOODS[0]);
  const [attachedMovieKey, setAttachedMovieKey] = useState("");

  // Load TV series catalog lazily when user views All or Series
  useEffect(() => {
    if (tvRequestedRef.current) return;
    if (filter !== "tv" && filter !== "all") return;
    tvRequestedRef.current = true;

    const controller = new AbortController();
    let cancelled = false;

    async function loadTv() {
      setTvLoading(true);
      try {
        const res = await fetch("/api/vidsrc?mode=latest&type=tv&page=1", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: VidSrcSearchItem[] };
        if (!cancelled && Array.isArray(data.items)) {
          setTvCatalog(data.items);
        }
      } catch {
        // Ignore abort/transient errors; movies remain visible
      } finally {
        if (!cancelled) setTvLoading(false);
      }
    }

    void loadTv();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [filter]);

  // Debounced search against /api/vidsrc?mode=search&q=...
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchError("");
      try {
        const res = await fetch(
          `/api/vidsrc?mode=search&q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal, cache: "no-store" }
        );
        const data = (await res.json()) as {
          items?: VidSrcSearchItem[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setSearchError(data.error || "Could not search catalog right now.");
          setSearchResults([]);
        } else {
          setSearchResults(Array.isArray(data.items) ? data.items : []);
          setSearchedQuery(trimmed);
        }
      } catch {
        if (!cancelled && !controller.signal.aborted) {
          setSearchError("Network error while searching. Please try again.");
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleInstantSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearchLoading(true);
    setSearchError("");
    void (async () => {
      try {
        const res = await fetch(
          `/api/vidsrc?mode=search&q=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as {
          items?: VidSrcSearchItem[];
          error?: string;
        };
        if (!res.ok) {
          setSearchError(data.error || "Search failed.");
          setSearchResults([]);
        } else {
          setSearchResults(Array.isArray(data.items) ? data.items : []);
          setSearchedQuery(trimmed);
        }
      } catch {
        setSearchError("Could not reach catalog right now.");
      } finally {
        setSearchLoading(false);
      }
    })();
  };

  const isSearching = query.trim().length > 0;

  const combinedTrending = useMemo(() => {
    if (filter === "movie") return trending;
    if (filter === "tv") return tvCatalog;
    // Interleave movies and series cleanly without duplicates
    const seen = new Set<string>();
    const out: VidSrcSearchItem[] = [];
    const maxLen = Math.max(trending.length, tvCatalog.length);
    for (let i = 0; i < maxLen; i += 1) {
      const m = trending[i];
      if (m && !seen.has(`${m.mediaType}-${m.id}`)) {
        seen.add(`${m.mediaType}-${m.id}`);
        out.push(m);
      }
      const t = tvCatalog[i];
      if (t && !seen.has(`${t.mediaType}-${t.id}`)) {
        seen.add(`${t.mediaType}-${t.id}`);
        out.push(t);
      }
    }
    return out;
  }, [filter, trending, tvCatalog]);

  const displayedItems = useMemo(() => {
    if (isSearching) {
      if (filter === "all") return searchResults;
      return searchResults.filter((item) => item.mediaType === filter);
    }
    return combinedTrending;
  }, [isSearching, filter, searchResults, combinedTrending]);

  const attachableOptions = useMemo(() => {
    const source = isSearching && searchResults.length > 0 ? searchResults : combinedTrending;
    return source.slice(0, 16);
  }, [isSearching, searchResults, combinedTrending]);

  const gridLoading = isSearching
    ? searchLoading
    : filter === "tv"
      ? tvLoading
      : trendingLoading && combinedTrending.length === 0;

  const handleSaveMoment = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanQuote = momentQuote.trim();
    if (cleanQuote.length < 3) {
      showToast("Write a short movie night note first", "warning");
      return;
    }

    const movie = attachableOptions.find(
      (m) => `${m.mediaType}-${m.id}` === attachedMovieKey
    );

    const entry: LocalMoment = {
      id: `mom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      quote: cleanQuote.slice(0, 160),
      mood: momentMood,
      createdAt: new Date().toISOString(),
      movie,
    };

    writeMomentsToStorage([entry, ...moments]);
    setMomentQuote("");
    setAttachedMovieKey("");
    setComposerOpen(false);
    showToast("Moment pinned locally", "success");
  };

  const handleDeleteMoment = (id: string) => {
    writeMomentsToStorage(moments.filter((m) => m.id !== id));
    showToast("Moment removed", "info");
  };

  const selectedEmbedPreview = selectedItem
    ? buildCinemaEmbedUrl({
        provider: "cinesrc",
        mediaType: selectedItem.mediaType,
        id: selectedItem.id,
        tmdbId: selectedItem.tmdbId,
        imdbId: selectedItem.imdbId,
      })
    : null;

  return (
    <section
      aria-labelledby="discover-heading"
      className="relative w-full max-w-full overflow-x-clip px-4 pb-8 pt-5 sm:px-5 sm:pt-8 lg:px-6"
    >
      <div className="mx-auto w-full min-w-0 max-w-5xl space-y-7 animate-fade-up">
        {/* Title + subtitle */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#38BDF8]">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Discover Cinema
            </p>
            <h1
              id="discover-heading"
              className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Trending on VidSrc &amp; Cinema
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA] sm:text-sm">
              Search any movie, series, or IMDb ID (<span className="font-mono text-[#94A3B8]">tt1300854</span>) and launch a synced watch room in one tap.
            </p>
          </div>
          {onRetryTrending && (
            <button
              type="button"
              onClick={onRetryTrending}
              disabled={trendingLoading}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] self-start items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white hover:border-[#38BDF8]/40 disabled:opacity-50 sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5 text-[#38BDF8]", trendingLoading && "animate-spin")}
                aria-hidden="true"
              />
              Refresh
            </button>
          )}
        </div>

        {/* Search bar + Filter pills */}
        <div className="space-y-3">
          <form onSubmit={handleInstantSearchSubmit} className="relative">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                const next = e.target.value;
                setQuery(next);
                if (!next.trim()) {
                  setSearchResults([]);
                  setSearchedQuery("");
                  setSearchError("");
                }
              }}
              placeholder="Search any movie, series, or IMDb tt..."
              aria-label="Search movies, series, or IMDb ID"
              className="liquid-glass-well min-h-[48px] w-full rounded-2xl border border-white/[0.12] pl-11 pr-11 text-base text-white placeholder:text-[#A1A1AA]/65 focus:border-[#38BDF8]/55 focus:outline-none focus:ring-1 focus:ring-[#38BDF8]/40"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSearchResults([]);
                  setSearchedQuery("");
                  setSearchError("");
                }}
                aria-label="Clear search"
                className="liquid-press absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </form>

          <div
            role="tablist"
            aria-label="Filter cinema catalog"
            className="flex flex-wrap items-center gap-2"
          >
            {(
              [
                { id: "all", label: "All" },
                { id: "movie", label: "Movies" },
                { id: "tv", label: "Series" },
              ] as const
            ).map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(pill.id)}
                  className={cn(
                    "liquid-press inline-flex min-h-[44px] items-center rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50",
                    active
                      ? "border-[#38BDF8]/50 bg-[#38BDF8]/[0.15] text-[#38BDF8] shadow-[0_0_16px_rgba(56,189,248,0.16)]"
                      : "liquid-glass-well border-white/[0.1] text-[#A1A1AA] hover:border-white/25 hover:text-white"
                  )}
                >
                  {pill.label}
                </button>
              );
            })}
            {isSearching && searchedQuery && !searchLoading && (
              <span className="ml-auto text-[11px] text-[#94A3B8]">
                {displayedItems.length} result{displayedItems.length === 1 ? "" : "s"} for &ldquo;{searchedQuery}&rdquo;
              </span>
            )}
          </div>
        </div>

        {/* Search Error */}
        {searchError && (
          <p
            role="alert"
            className="rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
          >
            {searchError}
          </p>
        )}

        {/* Poster Grid */}
        {gridLoading ? (
          <div
            aria-label="Loading cinema titles"
            className="grid grid-cols-2 gap-3 xs:grid-cols-3 sm:grid-cols-4 sm:gap-4"
          >
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[2/3] animate-pulse rounded-2xl border border-white/[0.08] bg-[#0D1322]/90"
              />
            ))}
          </div>
        ) : displayedItems.length === 0 ? (
          <div className="liquid-glass rounded-3xl p-8 text-center">
            <Film className="mx-auto h-8 w-8 text-[#94A3B8]" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-white">
              {isSearching
                ? `No matches found for "${query.trim()}"`
                : "Catalog temporarily unreachable"}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {isSearching
                ? "Try a broader title, switch filters, or paste an IMDb ID like tt1300854."
                : "Tap Refresh above to try loading the latest Cinema releases again."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 xs:grid-cols-3 sm:grid-cols-4 sm:gap-4">
            {displayedItems.map((item) => (
              <PosterCard
                key={`${item.mediaType}-${item.id}`}
                item={item}
                onSelect={setSelectedItem}
              />
            ))}
          </div>
        )}

        {/* Local Movie Night Moments Strip (Zero cloud storage) */}
        <div className="border-t border-white/[0.08] pt-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
                <Sparkles className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                Movie Night Moments
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Post a movie-night vibe or quote locally on this device — zero cloud uploads.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen((prev) => !prev)}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white hover:border-[#38BDF8]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
            >
              {composerOpen ? (
                <>
                  <X className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
                  Cancel
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                  Post a Moment
                </>
              )}
            </button>
          </div>

          {composerOpen && (
            <form
              onSubmit={handleSaveMoment}
              className="liquid-glass mt-4 space-y-3 rounded-3xl border border-[#38BDF8]/20 p-4"
            >
              <div>
                <label
                  htmlFor="moment-quote-input"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Tonight&apos;s Vibe / Quote
                </label>
                <textarea
                  id="moment-quote-input"
                  rows={2}
                  maxLength={160}
                  value={momentQuote}
                  onChange={(e) => setMomentQuote(e.target.value)}
                  placeholder="Popcorn ready, lights low — who's picking tonight's film?"
                  className="liquid-glass-well mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/50 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {MOMENT_MOODS.map((mood) => (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => setMomentMood(mood)}
                    className={cn(
                      "liquid-press inline-flex min-h-[38px] items-center rounded-full border px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50",
                      momentMood === mood
                        ? "border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]"
                        : "liquid-glass-well border-white/[0.1] text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    {mood}
                  </button>
                ))}
              </div>

              <div>
                <label
                  htmlFor="moment-movie-select"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Attach a Movie or Series (optional)
                </label>
                <select
                  id="moment-movie-select"
                  value={attachedMovieKey}
                  onChange={(e) => setAttachedMovieKey(e.target.value)}
                  className="liquid-glass-well mt-1.5 min-h-[46px] w-full rounded-2xl bg-[#0D1322] px-3.5 text-sm text-white focus:border-[#38BDF8]/50 focus:outline-none"
                >
                  <option value="">No movie attached</option>
                  {attachableOptions.map((item) => (
                    <option
                      key={`${item.mediaType}-${item.id}`}
                      value={`${item.mediaType}-${item.id}`}
                    >
                      {item.title} {item.year ? `(${item.year})` : ""} — {item.mediaType === "tv" ? "Series" : "Movie"}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="liquid-btn-primary liquid-press inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 sm:w-auto"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Pin Moment Locally
              </button>
            </form>
          )}

          {moments.length === 0 ? (
            <div className="liquid-glass-well mt-4 rounded-2xl px-4 py-5 text-center text-xs text-[#A1A1AA]">
              No moments pinned yet. Tap <span className="font-semibold text-white">Post a Moment</span> to save a local movie-night note and quick-launch your favorite pick.
            </div>
          ) : (
            <div className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
              {moments.map((moment) => (
                <article
                  key={moment.id}
                  className="liquid-glass flex w-[86%] shrink-0 snap-start flex-col justify-between gap-3 rounded-2xl p-4 sm:w-auto"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#38BDF8]">
                        {moment.mood}
                      </span>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-[#94A3B8]">
                          {formatRelativeTime(moment.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMoment(moment.id)}
                          aria-label="Remove local moment"
                          className="liquid-press flex h-8 w-8 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/[0.08] hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-white/95">
                      &ldquo;{moment.quote}&rdquo;
                    </p>
                  </div>

                  {moment.movie && (
                    <div className="liquid-glass-well flex items-center justify-between gap-2 rounded-xl p-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-9 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#0D1322] text-[#38BDF8] ring-1 ring-white/10">
                          {moment.movie.poster ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={moment.movie.poster}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Film className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {moment.movie.title}
                          </p>
                          <p className="text-[10px] text-[#94A3B8]">
                            {moment.movie.mediaType === "tv" ? "Series" : "Movie"}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onWatchItem(moment.movie!)}
                        className="liquid-btn-primary liquid-press inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                      >
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        Launch Room
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Watch Confirmation Sheet */}
      <GlassSheetModal
        isOpen={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        labelledBy="discover-watch-title"
        maxWidthClassName="max-w-md"
      >
        {selectedItem && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-24 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.14] bg-[#0D1322] text-[#38BDF8]">
                  {selectedItem.poster ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={selectedItem.poster}
                      alt={selectedItem.title}
                      className="h-full w-full object-cover"
                    />
                  ) : selectedItem.mediaType === "tv" ? (
                    <Tv className="h-6 w-6" aria-hidden="true" />
                  ) : (
                    <Film className="h-6 w-6" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#38BDF8]">
                      {selectedItem.mediaType === "tv" ? "Series" : "Movie"}
                    </span>
                    {selectedItem.quality && (
                      <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-white">
                        {selectedItem.quality}
                      </span>
                    )}
                    {selectedItem.year && (
                      <span className="text-[11px] text-[#94A3B8]">{selectedItem.year}</span>
                    )}
                  </div>
                  <h2
                    id="discover-watch-title"
                    className="mt-1.5 text-lg font-semibold leading-snug text-white"
                  >
                    {selectedItem.title}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-[#94A3B8]">
                    ID: {selectedItem.imdbId || selectedItem.tmdbId || selectedItem.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close movie details"
                className="liquid-glass-pill liquid-press -mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {selectedItem.cast && (
              <div className="liquid-glass-well rounded-2xl px-3.5 py-2.5 text-xs text-[#D4D4D8]">
                <span className="font-semibold text-[#94A3B8]">Cast: </span>
                {selectedItem.cast}
              </div>
            )}

            <div className="liquid-glass-well rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed text-[#A1A1AA]">
              Opens a private synchronized screening room preloaded with{" "}
              <span className="font-semibold text-white">
                {selectedEmbedPreview?.provider === "cinesrc" ? "CineSrc" : "VidSrc"}
              </span>{" "}
              playback. Invite friends with your generated <span className="font-mono text-[#38BDF8]">WT-XXXX</span> code.
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  const target = selectedItem;
                  setSelectedItem(null);
                  onWatchItem(target);
                }}
                className="liquid-btn-primary liquid-press inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                {searchLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                )}
                Watch Together
              </button>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="liquid-glass-pill liquid-press inline-flex min-h-[48px] items-center justify-center rounded-full px-5 text-sm font-semibold text-white hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </GlassSheetModal>
    </section>
  );
}
