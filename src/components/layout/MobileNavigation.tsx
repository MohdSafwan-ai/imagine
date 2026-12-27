"use client";

import { Clapperboard, Users, Settings, MoreHorizontal } from "lucide-react";
import type { MobileTab } from "@/types";
import { cn } from "@/lib/utils";

interface MobileNavigationProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
  participantCount: number;
}

const NAV_ITEMS: Array<{
  id: MobileTab;
  label: string;
  icon: typeof Clapperboard;
}> = [
  { id: "room", label: "Room", icon: Clapperboard },
  { id: "participants", label: "Participants", icon: Users },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "more", label: "More", icon: MoreHorizontal },
];

export function MobileNavigation({
  activeTab,
  onSelectTab,
  participantCount,
}: MobileNavigationProps) {
  return (
    <nav
      aria-label="Room navigation"
      className="liquid-glass-bar fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] pb-safe px-safe lg:hidden"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-2 py-1.5">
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
                "liquid-press relative flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-1.5 text-[10px] xs:text-[11px] font-medium tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                isActive
                  ? "liquid-glass-pill text-white"
                  : "text-[#A1A1AA] hover:text-white active:bg-white/[0.04]"
              )}
            >
              <span className="relative flex items-center justify-center">
                <Icon
                  className={cn(
                    "h-5 w-5 transition-colors",
                    isActive ? "text-white" : "text-[#A1A1AA]"
                  )}
                  aria-hidden="true"
                />
                {item.id === "participants" && (
                  <span className="liquid-btn-primary absolute -right-3 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-4">
                    {participantCount}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
