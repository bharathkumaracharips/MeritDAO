import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { WalletButton } from "@/components/WalletButton";
import { NavLinks } from "@/components/NavLinks";

export const metadata: Metadata = {
  title: "MeritDAO — Editorial Governance Protocol",
  description:
    "Non-transferable contribution-anchored governance protocol powered by EAS and EVM",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const currentYear = new Date().getFullYear();

  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col text-stone-900">
        <Providers>
          {/* Floating Glassmorphic Header */}
          <div className="sticky top-0 z-50 px-4 sm:px-6 pt-4">
            <header className="max-w-6xl mx-auto rounded-2xl border border-stone-200/80 bg-white/80 backdrop-blur-xl shadow-sm ring-1 ring-black/[0.02]">
              <div className="px-5 h-16 flex items-center justify-between gap-4">
                <Link href="/" className="flex items-center gap-2.5 shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-800 ring-4 ring-indigo-100" />
                  <span className="font-editorial text-xl font-bold tracking-tight text-stone-900">
                    MeritDAO
                  </span>
                </Link>

                <div className="hidden md:block min-w-0">
                  <NavLinks />
                </div>

                <WalletButton />
              </div>
              <div className="md:hidden px-4 pb-3 flex justify-center border-t border-stone-100 pt-2">
                <NavLinks />
              </div>
            </header>
          </div>

          <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 sm:py-16">
            {children}
          </main>

          <footer className="border-t border-stone-200/70 bg-white/40 py-10">
            <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-stone-500">
              <span className="font-editorial text-sm text-stone-700">
                MeritDAO &copy; {currentYear}
              </span>
              <span>
                Soulbound ERC-5192 &middot; EAS Attestations &middot; Timelocked Governance
              </span>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
