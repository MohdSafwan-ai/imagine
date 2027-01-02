"use client";

import { Clapperboard, Compass, Home, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

export type HomeTab = "home" | "discover" | "rooms" | "settings";

interface BottomNavProps {
  activeTab: HomeTab;
  onSelectTab: (tab: HomeTab) => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: HomeTab;
  label: string;
  icon: typeof Home;
}> = [
  { id: "home", label: "Home", icon: Home },
  { id: "discover", label: "Discover", icon: Compass },
  { id: "rooms", label: "Rooms", icon: Clapperboard },
  { id: "settings", label: "Settings", icon: Settings },
];

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary app navigation"
      className="liquid-glass-bar fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.1] pb-safe px-safe"
    >
      <div className="mx-auto grid max-w-xl grid-cols-4 gap-1 px-2 py-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "liquid-press relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-1.5 text-[10px] xs:text-[11px] font-medium tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/60",
                isActive
                  ? "border-[#38BDF8]/25 bg-[#38BDF8]/[0.11] text-[#38BDF8] shadow-[inset_0_1px_0_rgba(56,189,248,0.22),0_0_20px_rgba(56,189,248,0.12)]"
                  : "border-transparent text-[#A1A1AA] hover:bg-white/[0.04] hover:text-white"
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 top-0.5 h-[2.5px] w-7 -translate-x-1/2 rounded-full bg-[#38BDF8] shadow-[0_0_10px_rgba(56,189,248,0.85)]"
                />
              )}
              <Icon
                className={cn(
                  "h-5 w-5 transition-colors",
                  isActive
                    ? "text-[#38BDF8] drop-shadow-[0_0_8px_rgba(56,189,248,0.45)]"
                    : "text-[#A1A1AA]"
                )}
                aria-hidden="true"
              />
              <span className="max-w-full truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
