import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Reputation DAO - Meritocratic Governance Protocol",
  description: "Non-transferable contribution-anchored governance protocol powered by EAS and EVM",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[#090a0f] text-slate-100">
        <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur sticky top-0 z-50">
          <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/30">
                R
              </div>
              <span className="font-semibold text-lg tracking-tight">Reputation DAO</span>
            </div>
            <nav className="flex items-center space-x-6 text-sm font-medium text-slate-400">
              <a href="/" className="hover:text-indigo-400 transition">Overview</a>
              <a href="/members" className="hover:text-indigo-400 transition">Membership</a>
              <a href="/contributions" className="hover:text-indigo-400 transition">Contributions</a>
              <a href="/governance" className="hover:text-indigo-400 transition">Governance</a>
              <a href="/disputes" className="hover:text-indigo-400 transition">Disputes</a>
              <a href="/treasury" className="hover:text-indigo-400 transition">Treasury</a>
            </nav>
            <div>
              <button className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition shadow-md shadow-indigo-600/20">
                Connect Wallet
              </button>
            </div>
          </div>
        </header>
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-8">
          {children}
        </main>
        <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-500">
          Reputation-Based Governance Protocol &copy; 2026. Built with Foundry, EAS, Viem & Axum.
        </footer>
      </body>
    </html>
  );
}
