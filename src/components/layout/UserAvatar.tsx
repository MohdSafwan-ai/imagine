"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  avatarUrl?: string;
  initials: string;
  avatarColor: string;
  alt?: string;
  className?: string;
}

function buildRetrySrc(url: string, retryNonce: number): string {
  if (retryNonce <= 0) return url;
  if (
    url.startsWith("data:") ||
    url.startsWith("blob:") ||
    url.includes("X-Amz-Signature")
  ) {
    return url;
  }
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}retry=${retryNonce}`;
}

function AvatarImageWithRetry({
  url,
  initials,
  alt,
}: {
  url: string;
  initials: string;
  alt: string;
}) {
  const [retryNonce, setRetryNonce] = useState(0);
  const [exhausted, setExhausted] = useState(false);

  if (exhausted) {
    return <>{initials}</>;
  }

  const canRetry =
    retryNonce === 0 &&
    !url.startsWith("data:") &&
    !url.startsWith("blob:") &&
    !url.includes("X-Amz-Signature");

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={`${url}-${retryNonce}`}
      src={buildRetrySrc(url, retryNonce)}
      alt={alt}
      onError={() => {
        if (canRetry) {
          setRetryNonce(1);
        } else {
          setExhausted(true);
        }
      }}
      className="h-full w-full object-cover"
    />
  );
}

export function UserAvatar({
  avatarUrl,
  initials,
  avatarColor,
  alt = "Profile picture",
  className,
}: UserAvatarProps) {
  const cleanUrl = avatarUrl?.trim() || "";

  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br font-bold text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.28)]",
        avatarColor,
        className
      )}
    >
      {cleanUrl ? (
        <AvatarImageWithRetry
          key={cleanUrl}
          url={cleanUrl}
          initials={initials}
          alt={alt}
        />
      ) : (
        initials
      )}
    </span>
  );
}
