export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function normalizeRoomCodeInput(raw: string): string {
  const pathMatch = raw.match(/\/room\/([a-zA-Z0-9-]+)/i);
  const candidate = pathMatch ? pathMatch[1] : raw;
  return candidate
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
}

export function isValidRoomCode(code: string): boolean {
  return /^WT-[A-Z0-9]{4,12}$/.test(code);
}

export function sanitizeRoomCode(raw: string): string {
  const cleaned = normalizeRoomCodeInput(raw);
  return cleaned || "WT-8492";
}

export function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `WT-${suffix}`;
}
