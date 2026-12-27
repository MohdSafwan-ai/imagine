import { Header } from "@/components/layout/Header";
import { Hero } from "@/components/landing/Hero";
import { Features } from "@/components/landing/Features";

export default function HomePage() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#07090F] text-white">
      {/* Static compositor-cheap radial-gradient backdrop behind obsidian liquid glass surfaces */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(620px circle at 12% 8%, rgba(56, 189, 248, 0.11), transparent 68%)",
            "radial-gradient(680px circle at 88% 34%, rgba(148, 163, 184, 0.095), transparent 68%)",
            "radial-gradient(720px circle at 48% 92%, rgba(255, 255, 255, 0.045), transparent 70%)",
          ].join(", "),
        }}
      />

      <Header />
      <main className="relative z-10 flex-1">
        <Hero />
        <Features />
      </main>
      <footer className="relative z-10 border-t border-white/[0.08] bg-[#07090F]/90 px-4 py-6 pb-safe sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-center text-center text-xs text-[#A1A1AA]">
          <p>
            <span className="font-semibold text-white">Imaginé</span> — Made with the love of{" "}
            <span className="font-medium text-white">Kalpana</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
