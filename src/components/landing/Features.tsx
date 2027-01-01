"use client";

import { useRef, useState } from "react";
import { Tv2, Mic, ShieldCheck, Smartphone } from "lucide-react";

const FEATURES = [
  {
    icon: Tv2,
    title: "Synchronized Watching",
    description:
      "Every play, pause, and rewind stays locked together so nobody reacts to spoilers three seconds early.",
  },
  {
    icon: Mic,
    title: "Real-Time Voice Chat",
    description:
      "Jump into the room voice strip with one tap, see who is speaking, and mute comfortably anytime.",
  },
  {
    icon: ShieldCheck,
    title: "Private Host Controls",
    description:
      "Invite only your circle with a room code while the host manages playback, seeking, and movie selection.",
  },
  {
    icon: Smartphone,
    title: "Crafted for Phones & iPads",
    description:
      "Designed around thumb-reach voice controls, full-bleed playback, and adaptive iPad portrait and landscape layouts.",
  },
];

export function Features() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const handleTrackScroll = () => {
    const el = trackRef.current;
    if (!el) return;
    const cards = Array.from(el.children) as HTMLElement[];
    if (cards.length === 0) return;

    const trackLeft = el.scrollLeft;
    const baseLeft = cards[0].offsetLeft;
    let closestIdx = 0;
    let smallestDist = Number.POSITIVE_INFINITY;

    cards.forEach((card, idx) => {
      const dist = Math.abs(card.offsetLeft - baseLeft - trackLeft);
      if (dist < smallestDist) {
        smallestDist = dist;
        closestIdx = idx;
      }
    });

    setActiveIndex(closestIdx);
  };

  const scrollToCard = (index: number) => {
    const el = trackRef.current;
    if (!el) return;
    const first = el.children[0] as HTMLElement | undefined;
    const target = el.children[index] as HTMLElement | undefined;
    if (!first || !target) return;
    el.scrollTo({
      left: Math.max(0, target.offsetLeft - first.offsetLeft),
      behavior: "smooth",
    });
    setActiveIndex(index);
  };

  return (
    <section
      aria-labelledby="features-heading"
      className="w-full max-w-full overflow-x-clip border-t border-white/[0.08] px-4 py-10 sm:px-5 lg:px-6 sm:py-16"
    >
      <div className="mx-auto w-full min-w-0 max-w-6xl">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0 max-w-xl animate-fade-up">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#94A3B8]">
              Built for Movie Night
            </p>
            <h2
              id="features-heading"
              className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Everything you need in one dark, distraction-free room.
            </h2>
          </div>

          <span className="shrink-0 text-[11px] font-medium text-[#A1A1AA] sm:hidden">
            Swipe →
          </span>
        </div>

        {/* Horizontally slidable snap carousel on mobile; 2/4-col grid on iPad & desktop */}
        <div className="mt-6 w-full min-w-0 max-w-full overflow-hidden sm:mt-7 sm:overflow-visible">
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            aria-label="WatchTogether features"
            className="no-scrollbar flex w-full min-w-0 max-w-full snap-x snap-mandatory gap-3.5 overflow-x-auto overscroll-x-contain pb-1 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:pb-0 lg:grid-cols-4"
          >
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  style={{ animationDelay: `${index * 70}ms` }}
                  className="liquid-glass animate-fade-up group w-[84%] max-w-[300px] shrink-0 snap-start rounded-[24px] p-5 transition-[transform,border-color] duration-300 hover:-translate-y-1 hover:border-white/[0.24] sm:w-auto sm:max-w-none"
                >
                  <div className="liquid-glass-slot flex h-11 w-11 items-center justify-center rounded-2xl text-white transition-transform duration-300 group-hover:scale-105">
                    <Icon className="h-5 w-5 text-sky-300/90" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                    {feature.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>

        {/* Mobile slide indicator pills */}
        <div
          className="mt-2 flex items-center justify-center gap-0.5 sm:hidden"
          aria-label="Feature slide controls"
        >
          {FEATURES.map((feature, idx) => {
            const active = activeIndex === idx;
            return (
              <button
                key={feature.title}
                type="button"
                onClick={() => scrollToCard(idx)}
                aria-label={`Show ${feature.title}`}
                aria-pressed={active}
                className="liquid-press flex min-h-[44px] min-w-[28px] items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    active
                      ? "w-6 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.65)]"
                      : "w-1.5 bg-white/25 hover:bg-white/45"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
