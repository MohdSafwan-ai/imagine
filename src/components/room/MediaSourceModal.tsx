"use client";

import { useEffect, useState } from "react";
import { upload as uploadToVercelBlob } from "@vercel/blob/client";
import {
  AlertCircle,
  ArrowLeft,
  Clapperboard,
  CloudUpload,
  Film,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  PlaySquare,
  Search,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import type { CinemaProvider, DemoMovie, VideoSourceType } from "@/types";
import { DEMO_MOVIES } from "@/lib/demo-data";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  buildCinemaEmbedUrl,
  extractNumericTmdbId,
  parseVidSrcInput,
  type VidSrcSearchItem,
  type VidSrcShowInfo,
} from "@/lib/vidsrc";
import { extractYouTubeVideoId } from "@/lib/youtube";
import { cn, formatDuration } from "@/lib/utils";

const MAX_SUPABASE_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_VERCEL_BLOB_BYTES = 1024 * 1024 * 1024;
const MAX_CLOUD_S3_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024;

interface CloudLibraryItem {
  key: string;
  title: string;
  sizeBytes: number;
  lastModified: string;
  expiresAt?: string;
  streamUrl: string;
}

function formatExpiryLabel(expiresAt?: string): string {
  if (!expiresAt) return "Auto-deletes in 7d";
  const remainingMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return "Expiring soon";
  }
  const remainingHours = Math.max(1, Math.ceil(remainingMs / (1000 * 60 * 60)));
  if (remainingHours < 24) {
    return `${remainingHours}h left`;
  }
  const remainingDays = Math.min(7, Math.ceil(remainingHours / 24));
  return `${remainingDays}d left`;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function uploadFileWithProgress(params: {
  url: string;
  file: File;
  contentType: string;
  onProgress: (percent: number) => void;
}): Promise<void> {
  const { url, file, contentType, onProgress } = params;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Cloud server responded with HTTP ${xhr.status}.`));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          "Upload blocked before completion (check bucket CORS allows PUT and Content-Type)."
        )
      );
    };

    xhr.send(file);
  });
}

interface MediaSourceModalProps {
  isOpen: boolean;
  roomCode: string;
  currentMovie: DemoMovie;
  onClose: () => void;
  onSelectMovie: (movie: DemoMovie) => void;
}

export function MediaSourceModal({
  isOpen,
  roomCode,
  currentMovie,
  onClose,
  onSelectMovie,
}: MediaSourceModalProps) {
  const [tab, setTab] = useState<VideoSourceType>("catalog");
  const [customUrl, setCustomUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [urlError, setUrlError] = useState("");
  const [ytInput, setYtInput] = useState("");
  const [ytTitle, setYtTitle] = useState("");
  const [ytError, setYtError] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [iosFormatWarning, setIosFormatWarning] = useState("");
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [cloudProvider, setCloudProvider] = useState<string | null>(null);
  const [cloudItems, setCloudItems] = useState<CloudLibraryItem[]>([]);
  const [cloudCanDelete, setCloudCanDelete] = useState(false);
  const [cloudUsedBytes, setCloudUsedBytes] = useState(0);
  const [cloudLimitBytes, setCloudLimitBytes] = useState<number | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [cloudListLoading, setCloudListLoading] = useState(false);

  // VidSrc search, latest catalog, and TV episode picker state
  const [vidsrcQuery, setVidsrcQuery] = useState("");
  const [vidsrcMode, setVidsrcMode] = useState<"movie" | "tv" | "search">("movie");
  const [vidsrcItems, setVidsrcItems] = useState<VidSrcSearchItem[]>([]);
  const [vidsrcLoadedMode, setVidsrcLoadedMode] = useState<string | null>(null);
  const [vidsrcSearching, setVidsrcSearching] = useState(false);
  const [vidsrcError, setVidsrcError] = useState("");
  const [selectedTvShow, setSelectedTvShow] = useState<VidSrcSearchItem | null>(null);
  const [tvShowInfo, setTvShowInfo] = useState<VidSrcShowInfo | null>(null);
  const [tvSeason, setTvSeason] = useState<number>(1);
  const [tvEpisode, setTvEpisode] = useState<number>(1);
  const [tvInfoLoading, setTvInfoLoading] = useState(false);
  const [cinemaProvider, setCinemaProvider] = useState<CinemaProvider>("cinesrc");
  const [resolvingMovieId, setResolvingMovieId] = useState<string | null>(null);

  const vidsrcLoading =
    vidsrcSearching ||
    (isOpen && tab === "vidsrc" && vidsrcMode !== "search" && vidsrcLoadedMode !== vidsrcMode);

  useEffect(() => {
    if (!isOpen || tab !== "vidsrc" || vidsrcMode === "search") return;
    let cancelled = false;

    void fetch(`/api/vidsrc?mode=latest&type=${vidsrcMode}&page=1`, {
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((data: { items?: VidSrcSearchItem[]; error?: string }) => {
        if (cancelled) return;
        setVidsrcError(data.error || "");
        if (Array.isArray(data.items) && data.items.length > 0) {
          setVidsrcItems(data.items);
        } else {
          setVidsrcItems([]);
        }
      })
      .catch(() => {
        if (!cancelled) setVidsrcError("Could not load latest VidSrc titles.");
      })
      .finally(() => {
        if (!cancelled) setVidsrcLoadedMode(vidsrcMode);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, tab, vidsrcMode]);

  useEffect(() => {
    if (!isOpen || tab !== "upload") return;
    let cancelled = false;

    void fetch("/api/storage/list")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            configured?: boolean;
            provider?: string | null;
            canDelete?: boolean;
            totalSizeBytes?: number;
            storageLimitBytes?: number | null;
            items?: CloudLibraryItem[];
          } | null
        ) => {
          if (cancelled || !data) return;
          setCloudConfigured(Boolean(data.configured));
          setCloudProvider(data.provider ?? null);
          setCloudCanDelete(Boolean(data.canDelete));
          setCloudUsedBytes(Number(data.totalSizeBytes) || 0);
          setCloudLimitBytes(
            typeof data.storageLimitBytes === "number"
              ? data.storageLimitBytes
              : null
          );
          setCloudItems(Array.isArray(data.items) ? data.items : []);
        }
      )
      .catch(() => {
        // Ignore transient network errors when checking optional external bucket
      })
      .finally(() => {
        if (!cancelled) setCloudListLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const handleLoadYouTube = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const videoId = extractYouTubeVideoId(ytInput);
    if (!videoId) {
      setYtError("Paste a valid YouTube video URL or 11-character video ID.");
      return;
    }

    onSelectMovie({
      id: `yt-${videoId}`,
      title: ytTitle.trim() || `YouTube (${videoId})`,
      subtitle: "YouTube Synced Stream",
      genre: "YouTube",
      year: new Date().getFullYear(),
      durationSeconds: 0,
      posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
      accentColor: "#EF4444",
      synopsis: "Official YouTube IFrame Player playback.",
      sourceType: "youtube",
      streamUrl: `https://www.youtube.com/watch?v=${videoId}`,
      youtubeId: videoId,
    });
    setYtError("");
  };

  const handleVidSrcSearch = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const q = vidsrcQuery.trim();
    if (!q) {
      setVidsrcError("Enter a movie/TV title, IMDb ID (e.g. tt1300854), or VidSrc URL.");
      return;
    }

    setVidsrcError("");
    setSelectedTvShow(null);
    setTvShowInfo(null);
    setVidsrcSearching(true);
    setVidsrcMode("search");

    // If caller pasted a full TV episode URL, resolve ID & launch on the selected server
    const direct = parseVidSrcInput(q);
    if (direct && direct.mediaType === "tv" && direct.season && direct.episode) {
      let resolvedTmdb = extractNumericTmdbId(direct.id);
      let resolvedImdb = resolvedTmdb ? undefined : direct.id;
      if (!resolvedTmdb) {
        try {
          const infoRes = await fetch(
            `/api/vidsrc?mode=info&type=tv&id=${encodeURIComponent(direct.id)}`,
            { cache: "no-store" }
          );
          if (infoRes.ok) {
            const infoData = (await infoRes.json()) as VidSrcShowInfo;
            resolvedTmdb = extractNumericTmdbId(infoData.tmdbId, infoData.id);
            resolvedImdb = infoData.imdbId || resolvedImdb;
          }
        } catch {
          // Fallback cleanly to VidSrc if lookup fails
        }
      }

      const built = buildCinemaEmbedUrl({
        provider: cinemaProvider,
        mediaType: "tv",
        id: direct.id,
        tmdbId: resolvedTmdb,
        imdbId: resolvedImdb,
        season: direct.season,
        episode: direct.episode,
      });
      setVidsrcSearching(false);
      onSelectMovie({
        id: `cinema-tv-${built.tmdbId || direct.id}-s${direct.season}e${direct.episode}`,
        title: `Series ${direct.id} • S${direct.season}E${direct.episode}`,
        subtitle: `${built.provider === "cinesrc" ? "CineSrc" : built.provider === "embedwave" ? "EmbedWave" : "VidSrc"} TV • S${direct.season} E${direct.episode}`,
        genre: "Cinema TV",
        year: new Date().getFullYear(),
        durationSeconds: 0,
        posterGradient: "from-[#1E1B4B] via-[#0F172A] to-[#090B10]",
        accentColor: "#A855F7",
        synopsis: "Ad-blocked Cinema TV episode stream.",
        sourceType: "vidsrc",
        streamUrl: built.embedUrl,
        vidsrcMeta: {
          mediaType: "tv",
          id: built.tmdbId || resolvedImdb || direct.id,
          tmdbId: built.tmdbId,
          imdbId: resolvedImdb,
          provider: built.provider,
          season: direct.season,
          episode: direct.episode,
        },
      });
      return;
    }

    try {
      const res = await fetch(`/api/vidsrc?mode=search&q=${encodeURIComponent(q)}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { items?: VidSrcSearchItem[]; error?: string };
      if (!res.ok) {
        setVidsrcError(data.error || "Search failed. Try an IMDb ID like tt1300854.");
        setVidsrcItems([]);
      } else {
        const list = Array.isArray(data.items) ? data.items : [];
        setVidsrcItems(list);
        if (list.length === 0) {
          setVidsrcError("No matching titles found. Try another title or paste an IMDb/TMDB ID.");
        }
      }
    } catch {
      setVidsrcError("Network error searching VidSrc.");
    } finally {
      setVidsrcSearching(false);
    }
  };

  const handleChooseVidSrcItem = async (item: VidSrcSearchItem) => {
    if (item.mediaType === "movie") {
      let tmdbId = extractNumericTmdbId(item.tmdbId, item.id);
      let imdbId = item.imdbId;
      const lookupId = item.imdbId || item.tmdbId || item.id;

      // Keyword results only carry an IMDb ID initially; resolve TMDB ID cleanly for ad-free CineSrc/EmbedWave
      if (!tmdbId && cinemaProvider !== "vidsrc") {
        setResolvingMovieId(item.id);
        try {
          const infoRes = await fetch(
            `/api/vidsrc?mode=info&type=movie&id=${encodeURIComponent(lookupId)}`,
            { cache: "no-store" }
          );
          if (infoRes.ok) {
            const info = (await infoRes.json()) as VidSrcShowInfo;
            tmdbId = extractNumericTmdbId(info.tmdbId, info.id);
            imdbId = info.imdbId || imdbId;
          }
        } catch {
          // Falls back seamlessly to VidSrc if TMDB lookup fails
        } finally {
          setResolvingMovieId(null);
        }
      }

      const built = buildCinemaEmbedUrl({
        provider: cinemaProvider,
        mediaType: "movie",
        id: lookupId,
        tmdbId,
        imdbId,
      });
      const providerLabel =
        built.provider === "cinesrc"
          ? "CineSrc"
          : built.provider === "embedwave"
            ? "EmbedWave"
            : "VidSrc";

      onSelectMovie({
        id: `cinema-movie-${built.tmdbId || imdbId || lookupId}`,
        title: item.title,
        subtitle: `${providerLabel} • ${item.quality || "HD"}${item.year ? ` • ${item.year}` : ""}`,
        genre: "Cinema Movie",
        year: Number(item.year) || new Date().getFullYear(),
        durationSeconds: 0,
        posterGradient: "from-[#1E1B4B] via-[#0F172A] to-[#090B10]",
        accentColor: "#A855F7",
        synopsis: item.cast ? `Starring ${item.cast}` : "Ad-blocked Cinema movie stream.",
        sourceType: "vidsrc",
        streamUrl: built.embedUrl,
        vidsrcMeta: {
          mediaType: "movie",
          id: built.tmdbId || imdbId || lookupId,
          tmdbId: built.tmdbId,
          imdbId,
          provider: built.provider,
        },
      });
      return;
    }

    // TV show: inspect available seasons & episodes cleanly
    setSelectedTvShow(item);
    setTvShowInfo(null);
    setTvSeason(1);
    setTvEpisode(1);
    setTvInfoLoading(true);
    setVidsrcError("");

    const lookupId = item.imdbId || item.tmdbId || item.id;
    try {
      const res = await fetch(
        `/api/vidsrc?mode=info&type=tv&id=${encodeURIComponent(lookupId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const info = (await res.json()) as VidSrcShowInfo;
        setTvShowInfo(info);
        if (info.seasons?.length > 0) {
          setTvSeason(info.seasons[0].season || 1);
          setTvEpisode(info.seasons[0].first_episode || 1);
        }
      }
    } catch {
      // Allow manual season/episode launch even if info lookup times out
    } finally {
      setTvInfoLoading(false);
    }
  };

  const handleLaunchTvEpisode = () => {
    if (!selectedTvShow) return;
    const tmdbId = extractNumericTmdbId(
      tvShowInfo?.tmdbId,
      selectedTvShow.tmdbId,
      selectedTvShow.id
    );
    const imdbId = tvShowInfo?.imdbId || selectedTvShow.imdbId;
    const fallbackId = imdbId || tmdbId || selectedTvShow.id;
    const safeSeason = Math.max(1, tvSeason || 1);
    const safeEpisode = Math.max(1, tvEpisode || 1);

    const built = buildCinemaEmbedUrl({
      provider: cinemaProvider,
      mediaType: "tv",
      id: fallbackId,
      tmdbId,
      imdbId,
      season: safeSeason,
      episode: safeEpisode,
    });
    const providerLabel =
      built.provider === "cinesrc"
        ? "CineSrc"
        : built.provider === "embedwave"
          ? "EmbedWave"
          : "VidSrc";

    onSelectMovie({
      id: `cinema-tv-${built.tmdbId || fallbackId}-s${safeSeason}e${safeEpisode}`,
      title: `${selectedTvShow.title} • S${safeSeason}E${safeEpisode}`,
      subtitle: `${providerLabel} TV • Season ${safeSeason}, Ep ${safeEpisode}`,
      genre: "Cinema Series",
      year: Number(selectedTvShow.year) || new Date().getFullYear(),
      durationSeconds: 0,
      posterGradient: "from-[#1E1B4B] via-[#0F172A] to-[#090B10]",
      accentColor: "#A855F7",
      synopsis: "Ad-blocked Cinema TV episode stream.",
      sourceType: "vidsrc",
      streamUrl: built.embedUrl,
      vidsrcMeta: {
        mediaType: "tv",
        id: built.tmdbId || fallbackId,
        tmdbId: built.tmdbId,
        imdbId,
        provider: built.provider,
        season: safeSeason,
        episode: safeEpisode,
      },
    });
  };

  const handleLoadUrl = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = customUrl.trim();
    if (!trimmed) {
      setUrlError("Paste a direct MP4 or WebM video URL.");
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        setUrlError("URL must start with http:// or https://");
        return;
      }
    } catch {
      setUrlError("Enter a valid video URL.");
      return;
    }

    const fallbackName =
      trimmed.split("/").pop()?.split("?")[0] || "Custom Stream";
    onSelectMovie({
      id: `url-${Date.now()}`,
      title: customTitle.trim() || fallbackName,
      subtitle: "Direct HTML5 Stream URL",
      genre: "Custom URL",
      year: new Date().getFullYear(),
      durationSeconds: 0,
      posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
      accentColor: "#38BDF8",
      synopsis: "User-supplied direct video stream.",
      sourceType: "url",
      streamUrl: trimmed,
    });
    setUrlError("");
  };

  const handleUploadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadError("");
    setIosFormatWarning("");
    setUploadProgress(null);

    const cleanName = file.name.replace(/\.[^/.]+$/, "") || "Shared Video";
    const sizeLabel = formatFileSize(file.size);
    const ext = (file.name.split(".").pop() || "").toLowerCase();

    if (ext === "mkv" || ext === "avi" || ext === "flv") {
      setIosFormatWarning(
        `".${ext}" files usually do not play on iPhone Safari. Convert to MP4 (H.264/AAC) or MOV for iPhone playback.`
      );
    }

    setIsUploading(true);
    setUploadStatus(`Preparing ${cleanName} (${sizeLabel})...`);

    try {
      const presignRes = await fetch("/api/storage/presign-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode,
          fileName: file.name,
          contentType: file.type,
          fileSize: file.size,
        }),
      });

      const presignData = (await presignRes.json()) as {
        configured?: boolean;
        uploadMode?: "s3-presign" | "vercel-blob" | "supabase";
        provider?: string;
        key?: string;
        contentType?: string;
        uploadUrl?: string;
        streamUrl?: string;
        handleUploadUrl?: string;
        error?: string;
      };

      if (!presignRes.ok) {
        setUploadError(presignData.error || "Could not prepare cloud upload.");
        return;
      }

      if (
        presignData.configured &&
        presignData.uploadMode === "vercel-blob" &&
        presignData.key &&
        presignData.handleUploadUrl
      ) {
        if (file.size > MAX_VERCEL_BLOB_BYTES) {
          setUploadError(
            `This file is ${sizeLabel}. Vercel Blob free storage supports up to 1 GB total.`
          );
          return;
        }

        setUploadStatus(`Uploading ${cleanName} (${sizeLabel}) to Vercel Blob...`);
        setUploadProgress(0);

        const blob = await uploadToVercelBlob(presignData.key, file, {
          access: "public",
          handleUploadUrl: presignData.handleUploadUrl,
          contentType: file.type || (ext === "mov" ? "video/quicktime" : "video/mp4"),
          multipart: file.size > 8 * 1024 * 1024,
          onUploadProgress: ({ percentage }) => {
            setUploadProgress(Math.min(100, Math.round(percentage)));
          },
        });

        onSelectMovie({
          id: `upload-${Date.now()}`,
          title: cleanName,
          subtitle: `Vercel Blob • ${sizeLabel}`,
          genre: "Cloud Movie",
          year: new Date().getFullYear(),
          durationSeconds: 0,
          posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
          accentColor: "#38BDF8",
          synopsis: "Streamed from Vercel Blob for iPhone, Android, and desktop.",
          sourceType: "upload",
          streamUrl: blob.url,
        });
        return;
      }

      if (presignData.configured && presignData.uploadUrl && presignData.streamUrl) {
        if (file.size > MAX_CLOUD_S3_UPLOAD_BYTES) {
          setUploadError(
            `This file is ${sizeLabel}. Direct cloud bucket uploads support up to 5 GB per video.`
          );
          return;
        }

        const providerName = presignData.provider || "Cloud Storage";
        setUploadStatus(`Uploading ${cleanName} (${sizeLabel}) to ${providerName}...`);
        setUploadProgress(0);

        await uploadFileWithProgress({
          url: presignData.uploadUrl,
          file,
          contentType: presignData.contentType || "video/mp4",
          onProgress: (percent) => setUploadProgress(percent),
        });

        onSelectMovie({
          id: `upload-${Date.now()}`,
          title: cleanName,
          subtitle: `${providerName} • ${sizeLabel}`,
          genre: "Cloud Movie",
          year: new Date().getFullYear(),
          durationSeconds: 0,
          posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
          accentColor: "#38BDF8",
          synopsis: "Streamed from cloud storage for iPhone, Android, and desktop.",
          sourceType: "upload",
          streamUrl: presignData.streamUrl,
        });
        return;
      }

      // Fallback to built-in Supabase Storage (up to 50 MB) when R2/B2 is not configured
      if (file.size > MAX_SUPABASE_UPLOAD_BYTES) {
        setUploadError(
          `This file is ${sizeLabel}. Built-in free storage supports up to 50 MB per video — connect Cloudflare R2 or Backblaze B2 (10 GB free, up to 5 GB/file) in environment variables for full-size movies.`
        );
        return;
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        setUploadError("Cloud storage is not configured. Playing locally only.");
        const objectUrl = URL.createObjectURL(file);
        onSelectMovie({
          id: `local-${Date.now()}`,
          title: cleanName,
          subtitle: `Local File • ${sizeLabel}`,
          genre: "Device File",
          year: new Date().getFullYear(),
          durationSeconds: 0,
          posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
          accentColor: "#38BDF8",
          synopsis: "Loaded locally from your device.",
          sourceType: "local",
          streamUrl: objectUrl,
        });
        return;
      }

      const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_") || "video.mp4";
      const objectPath = `${roomCode}/${Date.now()}-${safeFileName}`;
      const resolvedContentType =
        file.type || (ext === "mov" ? "video/quicktime" : "video/mp4");

      setUploadStatus(`Uploading ${cleanName} (${sizeLabel}) for everyone in the room...`);

      const { error } = await supabase.storage
        .from("room-videos")
        .upload(objectPath, file, {
          cacheControl: "3600",
          contentType: resolvedContentType,
          upsert: false,
        });

      if (error) {
        setUploadError(`Upload failed: ${error.message}`);
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("room-videos").getPublicUrl(objectPath);

      onSelectMovie({
        id: `upload-${Date.now()}`,
        title: cleanName,
        subtitle: `Shared Cloud Video • ${sizeLabel}`,
        genre: "Shared Upload",
        year: new Date().getFullYear(),
        durationSeconds: 0,
        posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
        accentColor: "#38BDF8",
        synopsis: "Uploaded for synchronized playback across iPhone, Android, and desktop.",
        sourceType: "upload",
        streamUrl: publicUrl,
      });
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : "Network error during upload. Please try again."
      );
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
      setUploadStatus("");
    }
  };

  const handleDeleteCloudItem = async (item: CloudLibraryItem) => {
    setDeletingKey(item.key);
    setUploadError("");
    try {
      const res = await fetch("/api/storage/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: item.key, streamUrl: item.streamUrl }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setUploadError(data.error || "Could not delete cloud video.");
        return;
      }
      setCloudItems((prev) => prev.filter((x) => x.key !== item.key));
      setCloudUsedBytes((prev) => Math.max(0, prev - item.sizeBytes));
    } catch {
      setUploadError("Network error while deleting video.");
    } finally {
      setDeletingKey(null);
    }
  };

  const handleLocalOnlyChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    const cleanName = file.name.replace(/\.[^/.]+$/, "");
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);

    onSelectMovie({
      id: `local-${Date.now()}`,
      title: cleanName || "Local Video",
      subtitle: `Local File • ${sizeMb} MB`,
      genre: "Device File",
      year: new Date().getFullYear(),
      durationSeconds: 0,
      posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
      accentColor: "#38BDF8",
      synopsis: "Loaded locally from your device.",
      sourceType: "local",
      streamUrl: objectUrl,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="movie-picker-title"
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-elevated animate-sheet-in w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-[28px] p-5 pb-8 sm:rounded-[28px] sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="movie-picker-title" className="text-lg font-semibold text-white">
              Choose Video Source
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Stream from Library, Cinema, YouTube, URL, or Upload Video.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video source picker"
            className="liquid-glass-pill liquid-press flex h-10 w-10 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Source tabs */}
        <div className="liquid-glass-well mt-4 grid grid-cols-5 gap-1 rounded-2xl p-1">
          {[
            { id: "catalog" as const, label: "Library", icon: Film },
            { id: "vidsrc" as const, label: "Cinema", icon: Clapperboard },
            { id: "youtube" as const, label: "YouTube", icon: PlaySquare },
            { id: "url" as const, label: "URL", icon: Link2 },
            { id: "upload" as const, label: "Upload", icon: CloudUpload },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  if (item.id === "upload") {
                    setCloudListLoading(true);
                  }
                }}
                className={cn(
                  "liquid-press flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold sm:min-h-[40px] sm:flex-row sm:gap-1 sm:text-[11px]",
                  active
                    ? "liquid-btn-primary text-[#07090F]"
                    : "text-[#A1A1AA] hover:text-white"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === "vidsrc" && (
          <div className="mt-4 space-y-3">
            {/* Stream Server Selector (CineSrc default blocks popup spam & avoids VidSrc sandbox blocks) */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#A1A1AA]">Stream Server</span>
              <div className="liquid-glass-well inline-flex rounded-full p-0.5">
                {[
                  { id: "cinesrc" as const, label: "CineSrc (Synced)" },
                  { id: "vidsrc" as const, label: "VidSrc (Synced)" },
                  { id: "embedwave" as const, label: "Wave (No Seek)" },
                ].map((srv) => (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => setCinemaProvider(srv.id)}
                    className={cn(
                      "liquid-press rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors",
                      cinemaProvider === srv.id
                        ? "liquid-btn-primary text-[#07090F]"
                        : "text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    {srv.label}
                  </button>
                ))}
              </div>
            </div>

            {selectedTvShow ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setSelectedTvShow(null)}
                  className="liquid-glass-pill liquid-press inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back to results
                </button>

                <div className="liquid-glass rounded-2xl p-3.5">
                  <div className="flex items-center gap-3">
                    {selectedTvShow.poster ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={selectedTvShow.poster}
                        alt={selectedTvShow.title}
                        className="h-16 w-12 shrink-0 rounded-xl object-cover ring-1 ring-white/15"
                      />
                    ) : (
                      <div className="liquid-glass-slot flex h-14 w-11 shrink-0 items-center justify-center rounded-xl text-purple-300">
                        <Tv className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {selectedTvShow.title}
                      </p>
                      <p className="text-xs text-[#A1A1AA]">
                        ID: {selectedTvShow.imdbId || selectedTvShow.tmdbId || selectedTvShow.id}
                        {tvShowInfo?.quality ? ` • ${tvShowInfo.quality}` : ""}
                      </p>
                    </div>
                  </div>

                  {tvInfoLoading ? (
                    <div className="mt-3 flex items-center gap-2 text-xs text-[#A1A1AA]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" aria-hidden="true" />
                      Loading seasons &amp; episodes...
                    </div>
                  ) : tvShowInfo && tvShowInfo.seasons.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {tvShowInfo.seasons.slice(0, 12).map((s) => (
                          <button
                            key={s.season}
                            type="button"
                            onClick={() => {
                              setTvSeason(s.season);
                              setTvEpisode(s.first_episode || 1);
                            }}
                            className={cn(
                              "liquid-press rounded-full px-3 py-1 text-xs font-semibold",
                              tvSeason === s.season
                                ? "liquid-btn-primary"
                                : "liquid-glass-well text-[#D4D4D8] hover:text-white"
                            )}
                          >
                            S{s.season} ({s.episodes} ep)
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="vidsrc-season" className="block text-[11px] text-[#A1A1AA]">
                        Season
                      </label>
                      <input
                        id="vidsrc-season"
                        type="number"
                        min={1}
                        max={99}
                        value={tvSeason}
                        onChange={(e) => setTvSeason(Math.max(1, Number(e.target.value) || 1))}
                        className="liquid-glass-well mt-1 min-h-[40px] w-full rounded-xl px-3 text-sm text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="vidsrc-episode" className="block text-[11px] text-[#A1A1AA]">
                        Episode
                      </label>
                      <input
                        id="vidsrc-episode"
                        type="number"
                        min={1}
                        max={999}
                        value={tvEpisode}
                        onChange={(e) => setTvEpisode(Math.max(1, Number(e.target.value) || 1))}
                        className="liquid-glass-well mt-1 min-h-[40px] w-full rounded-xl px-3 text-sm text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleLaunchTvEpisode}
                    className="liquid-btn-primary liquid-press mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-full text-sm font-semibold"
                  >
                    Stream S{tvSeason} E{tvEpisode} Together
                  </button>
                </div>
              </div>
            ) : (
              <>
                <form onSubmit={handleVidSrcSearch} className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={vidsrcQuery}
                      onChange={(e) => setVidsrcQuery(e.target.value)}
                      placeholder="Search title, tt1300854, or vidsrc URL"
                      className="liquid-glass-well min-h-[42px] w-full rounded-2xl pl-9 pr-3 text-sm text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={vidsrcLoading}
                    className="liquid-btn-primary liquid-press min-h-[42px] shrink-0 rounded-full px-4 text-xs font-semibold"
                  >
                    Find
                  </button>
                </form>

                <div className="liquid-glass-well grid grid-cols-2 gap-1 rounded-2xl p-1">
                  <button
                    type="button"
                    onClick={() => setVidsrcMode("movie")}
                    className={cn(
                      "liquid-press min-h-[34px] rounded-xl text-xs font-semibold",
                      vidsrcMode === "movie"
                        ? "liquid-glass-pill text-white"
                        : "text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    Latest Movies
                  </button>
                  <button
                    type="button"
                    onClick={() => setVidsrcMode("tv")}
                    className={cn(
                      "liquid-press min-h-[34px] rounded-xl text-xs font-semibold",
                      vidsrcMode === "tv"
                        ? "liquid-glass-pill text-white"
                        : "text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    Latest TV Shows
                  </button>
                </div>

                {vidsrcError && (
                  <p className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
                    {vidsrcError}
                  </p>
                )}

                {vidsrcLoading ? (
                  <div className="flex h-44 items-center justify-center text-xs text-[#A1A1AA]">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                    Loading VidSrc catalog...
                  </div>
                ) : (
                  <div className="max-h-[250px] space-y-2 overflow-y-auto pr-0.5">
                    {vidsrcItems.map((item) => (
                      <button
                        key={`${item.mediaType}-${item.id}`}
                        type="button"
                        onClick={() => void handleChooseVidSrcItem(item)}
                        className="liquid-glass-well liquid-press flex w-full items-center justify-between gap-2.5 rounded-2xl border border-white/[0.08] p-2.5 text-left hover:border-white/30"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {item.poster ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.poster}
                              alt={item.title}
                              className="h-12 w-9 shrink-0 rounded-lg object-cover ring-1 ring-white/15"
                            />
                          ) : (
                            <div className="liquid-glass-slot flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-purple-300">
                              {item.mediaType === "tv" ? (
                                <Tv className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Clapperboard className="h-4 w-4" aria-hidden="true" />
                              )}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-white sm:text-sm">
                              {item.title}
                            </p>
                            <p className="truncate text-[11px] text-[#A1A1AA]">
                              {item.mediaType === "tv" ? "TV Series" : "Movie"}
                              {item.year ? ` • ${item.year}` : ""}
                              {item.quality ? ` • ${item.quality}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className="liquid-glass-pill shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold text-sky-300">
                          {resolvingMovieId === item.id
                            ? "Loading..."
                            : item.mediaType === "tv"
                              ? "Episodes"
                              : "Play"}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
                  CineSrc &amp; EmbedWave run inside an ad-blocking sandbox with no popup tabs or 5s loop. Switch servers anytime in the player.
                </p>
              </>
            )}
          </div>
        )}

        {tab === "catalog" && (
          <div className="mt-4 space-y-2.5 max-h-[340px] overflow-y-auto pr-0.5">
            {DEMO_MOVIES.map((movie) => {
              const selected = movie.id === currentMovie.id;
              return (
                <button
                  key={movie.id}
                  type="button"
                  onClick={() => onSelectMovie(movie)}
                  className={cn(
                    "liquid-press flex w-full items-start justify-between gap-3 rounded-2xl border p-3.5 text-left",
                    selected
                      ? "liquid-glass-pill border-white/40"
                      : "liquid-glass-well hover:border-white/25"
                  )}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="liquid-glass-slot mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white">
                      <Film className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {movie.title}
                      </p>
                      <p className="text-xs text-[#A1A1AA]">
                        {movie.genre} • {formatDuration(movie.durationSeconds)}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs text-[#A1A1AA]/85">
                        {movie.synopsis}
                      </p>
                    </div>
                  </div>
                  {selected && (
                    <span className="liquid-btn-primary shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                      Active
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {tab === "youtube" && (
          <form onSubmit={handleLoadYouTube} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="youtube-url-input"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                YouTube Video Link or ID
              </label>
              <input
                id="youtube-url-input"
                type="text"
                value={ytInput}
                onChange={(e) => {
                  setYtInput(e.target.value);
                  if (ytError) setYtError("");
                }}
                placeholder="https://www.youtube.com/watch?v=..."
                className="liquid-glass-well mt-1.5 w-full min-h-[44px] rounded-2xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none focus:ring-1 focus:ring-white/30 sm:text-sm"
              />
              {ytError && (
                <p className="mt-1.5 text-xs text-rose-400" role="alert">
                  {ytError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="youtube-title-input"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Display Title (optional)
              </label>
              <input
                id="youtube-title-input"
                type="text"
                maxLength={60}
                value={ytTitle}
                onChange={(e) => setYtTitle(e.target.value)}
                placeholder="Sci-Fi Ambience"
                className="liquid-glass-well mt-1.5 w-full min-h-[44px] rounded-2xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none focus:ring-1 focus:ring-white/30 sm:text-sm"
              />
            </div>

            <button
              type="submit"
              className="liquid-btn-primary liquid-press inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
            >
              Load YouTube Video
            </button>
          </form>
        )}

        {tab === "url" && (
          <form onSubmit={handleLoadUrl} className="mt-4 space-y-3.5">
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="direct-video-url"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Direct Video URL (.mp4, .webm)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setCustomUrl("https://media.w3.org/2010/05/sintel/trailer.mp4");
                    setCustomTitle("Sintel Trailer");
                    setUrlError("");
                  }}
                  className="text-xs font-medium text-sky-400 hover:underline"
                >
                  Fill W3C sample
                </button>
              </div>
              <input
                id="direct-video-url"
                type="url"
                value={customUrl}
                onChange={(e) => {
                  setCustomUrl(e.target.value);
                  if (urlError) setUrlError("");
                }}
                placeholder="https://example.com/movie.mp4"
                className="liquid-glass-well mt-1.5 w-full min-h-[44px] rounded-2xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none focus:ring-1 focus:ring-white/30 sm:text-sm"
              />
              {urlError && (
                <p className="mt-1.5 text-xs text-rose-400" role="alert">
                  {urlError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="direct-video-title"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Display Title (optional)
              </label>
              <input
                id="direct-video-title"
                type="text"
                maxLength={60}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Our Movie Night"
                className="liquid-glass-well mt-1.5 w-full min-h-[44px] rounded-2xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none focus:ring-1 focus:ring-white/30 sm:text-sm"
              />
            </div>

            <button
              type="submit"
              className="liquid-btn-primary liquid-press inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
            >
              Load Stream URL
            </button>
          </form>
        )}

        {tab === "upload" && (
          <div className="mt-4 space-y-3">
            <label
              className={cn(
                "liquid-glass liquid-press flex flex-col items-center justify-center rounded-[22px] border border-dashed px-4 py-6 text-center",
                isUploading
                  ? "cursor-wait border-white/25 opacity-90"
                  : "cursor-pointer border-white/25 hover:border-white/45"
              )}
            >
              <div className="liquid-glass-slot flex h-12 w-12 items-center justify-center rounded-2xl text-white">
                {isUploading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
                ) : (
                  <CloudUpload className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <p className="mt-3 text-sm font-semibold text-white">
                {isUploading
                  ? uploadProgress !== null
                    ? `Uploading... ${uploadProgress}%`
                    : "Uploading for everyone..."
                  : cloudConfigured
                    ? `Upload to ${cloudProvider || "Cloud Storage"}`
                    : "Upload video to watch together"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#A1A1AA]">
                {uploadStatus ||
                  (cloudConfigured
                    ? `Select an MP4 (H.264) or MOV video (${cloudLimitBytes ? `up to ${formatFileSize(cloudLimitBytes)} free store` : "up to 5 GB"}). Uploads auto-delete after 7 days.`
                    : "Select an MP4 (H.264) or MOV file (up to 50 MB on built-in storage, or up to 5 GB with R2/B2 connected).")}
              </p>
              {isUploading && uploadProgress !== null && (
                <div className="mt-3 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-white transition-[width] duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              )}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/x-m4v,video/*"
                disabled={isUploading}
                onChange={handleUploadFile}
                className="sr-only"
              />
            </label>

            {iosFormatWarning && (
              <p className="flex items-start gap-2 rounded-2xl border border-amber-500/35 bg-amber-950/75 px-3 py-2 text-xs text-amber-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{iosFormatWarning}</span>
              </p>
            )}

            {uploadError && (
              <p className="rounded-2xl border border-rose-500/35 bg-rose-950/75 px-3 py-2 text-xs text-rose-200" role="alert">
                {uploadError}
              </p>
            )}

            {cloudConfigured && (cloudListLoading || cloudItems.length > 0 || cloudLimitBytes !== null) && (
              <div className="liquid-glass-well rounded-2xl p-3">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                  <span className="inline-flex items-center gap-1.5">
                    <HardDrive className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    {cloudProvider || "Cloud"} Storage
                  </span>
                  <div className="flex items-center gap-2">
                    {cloudLimitBytes !== null && (
                      <span className="text-[11px] font-normal text-[#A1A1AA]">
                        {formatFileSize(cloudUsedBytes)} / {formatFileSize(cloudLimitBytes)}
                      </span>
                    )}
                    {cloudListLoading && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#A1A1AA]" aria-hidden="true" />
                    )}
                  </div>
                </div>

                {cloudItems.length > 0 && (
                  <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                    {cloudItems.map((item) => (
                      <div
                        key={item.key}
                        className="liquid-glass flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs transition-colors hover:border-white/30"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onSelectMovie({
                              id: `cloud-${item.key}`,
                              title: item.title,
                              subtitle: `${cloudProvider || "Cloud"} • ${formatFileSize(item.sizeBytes)}`,
                              genre: "Cloud Movie",
                              year: new Date().getFullYear(),
                              durationSeconds: 0,
                              posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                              accentColor: "#38BDF8",
                              synopsis: "Streamed from cloud storage.",
                              sourceType: "upload",
                              streamUrl: item.streamUrl,
                            })
                          }
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 py-0.5 text-left"
                        >
                          <span className="truncate font-medium text-white">
                            {item.title}
                          </span>
                          <span className="shrink-0 text-[11px] text-[#A1A1AA]">
                            {formatFileSize(item.sizeBytes)} • {formatExpiryLabel(item.expiresAt)}
                          </span>
                        </button>
                        {cloudCanDelete && (
                          <button
                            type="button"
                            disabled={deletingKey === item.key}
                            onClick={() => void handleDeleteCloudItem(item)}
                            aria-label={`Delete ${item.title}`}
                            title="Delete to free space"
                            className="liquid-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-rose-500/18 hover:text-rose-300 disabled:opacity-50"
                          >
                            {deletingKey === item.key ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <label className="liquid-glass-pill liquid-press flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-xs font-medium text-[#A1A1AA] hover:text-white">
              <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Or play a local file on this device only (no upload)</span>
              <input
                type="file"
                accept="video/*"
                disabled={isUploading}
                onChange={handleLocalOnlyChange}
                className="sr-only"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
