export interface BuiltInSticker {
  id: string;
  label: string;
  imageUrl: string;
}

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

function makeStickerSvg(params: {
  bgStart: string;
  bgEnd: string;
  ring: string;
  emoji: string;
  caption: string;
}): string {
  return svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${params.bgStart}" />
          <stop offset="100%" stop-color="${params.bgEnd}" />
        </linearGradient>
      </defs>
      <rect x="8" y="8" width="164" height="164" rx="40" fill="url(#g)" stroke="${params.ring}" stroke-width="4" />
      <rect x="14" y="14" width="152" height="58" rx="30" fill="rgba(255,255,255,0.10)" />
      <text x="90" y="96" font-size="68" text-anchor="middle" dominant-baseline="central">${params.emoji}</text>
      <text x="90" y="148" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="#F8FAFC" text-anchor="middle">${params.caption}</text>
    </svg>
  `);
}

export const BUILT_IN_STICKERS: BuiltInSticker[] = [
  {
    id: "cinema-action",
    label: "Action",
    imageUrl: makeStickerSvg({
      bgStart: "#182436",
      bgEnd: "#0E1624",
      ring: "rgba(255,255,255,0.34)",
      emoji: "🎬",
      caption: "ACTION",
    }),
  },
  {
    id: "voice-chill",
    label: "Chill Voice",
    imageUrl: makeStickerSvg({
      bgStart: "#1B2538",
      bgEnd: "#0B111E",
      ring: "rgba(148,163,184,0.45)",
      emoji: "🎧",
      caption: "CHILL",
    }),
  },
  {
    id: "fire-scene",
    label: "Fire Scene",
    imageUrl: makeStickerSvg({
      bgStart: "#162A2C",
      bgEnd: "#0B171A",
      ring: "rgba(52,211,153,0.42)",
      emoji: "🔥",
      caption: "EPIC",
    }),
  },
  {
    id: "cozy-theater",
    label: "Cozy Theater",
    imageUrl: makeStickerSvg({
      bgStart: "#142922",
      bgEnd: "#0A1412",
      ring: "rgba(74,222,128,0.4)",
      emoji: "🌙",
      caption: "OUR SKY",
    }),
  },
  {
    id: "pure-love",
    label: "Kalpana",
    imageUrl: makeStickerSvg({
      bgStart: "#2A1624",
      bgEnd: "#140B14",
      ring: "rgba(251,113,133,0.45)",
      emoji: "🤍",
      caption: "ALWAYS",
    }),
  },
  {
    id: "cinema-popcorn",
    label: "Movie Time",
    imageUrl: makeStickerSvg({
      bgStart: "#17253B",
      bgEnd: "#0C1322",
      ring: "rgba(56,189,248,0.45)",
      emoji: "🍿",
      caption: "PLAY",
    }),
  },
  {
    id: "happy-hug",
    label: "Warm Hug",
    imageUrl: makeStickerSvg({
      bgStart: "#252036",
      bgEnd: "#11101E",
      ring: "rgba(226,232,240,0.38)",
      emoji: "🫂",
      caption: "CLOSE",
    }),
  },
  {
    id: "night-stars",
    label: "Quiet Night",
    imageUrl: makeStickerSvg({
      bgStart: "#162033",
      bgEnd: "#090D18",
      ring: "rgba(186,230,253,0.4)",
      emoji: "✨",
      caption: "IMAGINÉ",
    }),
  },
];

/**
 * Resize large gallery photos down to <= 384px WebP/PNG stickers so phone uploads
 * stay fast, crisp, and lightweight while keeping animated GIFs intact.
 */
export async function prepareGalleryStickerFile(file: File): Promise<File> {
  if (typeof window === "undefined" || file.type === "image/gif") {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const maxSide = 384;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(64, Math.round(img.width * scale));
        const height = Math.max(64, Math.round(img.height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        // Preserve transparency for PNG/WebP and softly round corners into a WhatsApp-like sticker
        const radius = Math.round(Math.min(width, height) * 0.14);
        ctx.beginPath();
        ctx.moveTo(radius, 0);
        ctx.lineTo(width - radius, 0);
        ctx.quadraticCurveTo(width, 0, width, radius);
        ctx.lineTo(width, height - radius);
        ctx.quadraticCurveTo(width, height, width - radius, height);
        ctx.lineTo(radius, height);
        ctx.quadraticCurveTo(0, height, 0, height - radius);
        ctx.lineTo(0, radius);
        ctx.quadraticCurveTo(0, 0, radius, 0);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, 0, 0, width, height);

        const targetMime = file.type === "image/png" ? "image/png" : "image/webp";
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^/.]+$/, "") || "sticker";
            const ext = targetMime === "image/png" ? "png" : "webp";
            resolve(new File([blob], `${baseName}.${ext}`, { type: targetMime }));
          },
          targetMime,
          0.9
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}
