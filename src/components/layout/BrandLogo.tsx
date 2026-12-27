import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  href?: string;
  compact?: boolean;
  className?: string;
}

export function BrandLogo({ href = "/", compact = false, className }: BrandLogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2 xs:gap-2.5 min-w-0 group", className)}>
      <Image
        src="/imagine-logo.png"
        alt=""
        aria-hidden="true"
        width={36}
        height={36}
        priority
        className="h-8 w-8 xs:h-9 xs:w-9 shrink-0 rounded-xl object-cover ring-1 ring-white/15 shadow-[0_6px_18px_rgba(168,85,247,0.22)] transition-transform duration-300 group-hover:scale-105"
      />
      <span
        className={cn(
          "font-semibold tracking-tight text-white whitespace-nowrap",
          compact ? "text-[15px] xs:text-base" : "text-[15px] xs:text-lg"
        )}
      >
        Imaginé
      </span>
    </span>
  );

  if (!href) {
    return content;
  }

  return (
    <Link
      href={href}
      className="inline-flex items-center min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
    >
      {content}
    </Link>
  );
}
