export default function HomePage() {
  return (
    <div className="space-y-10">
      {/* Hero section */}
      <div className="border border-slate-800 rounded-2xl bg-gradient-to-b from-indigo-950/20 to-slate-900/50 p-8 md:p-12">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            Meritocratic Soulbound Governance
          </div>
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-white leading-tight">
            Governance earned through <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-cyan-400">verifiable contributions</span>, not token wealth.
          </h1>
          <p className="text-slate-400 text-base md:text-lg">
            Say goodbye to plutocratic flash-loan attacks and passive token whales. Voting power in Reputation DAO is strictly non-transferable, decays over inactivity, and is cryptographically backed by EAS attestations.
          </p>
          <div className="flex flex-wrap gap-4 pt-2">
            <a
              href="/contributions"
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-medium px-5 py-2.5 rounded-lg transition shadow-lg shadow-indigo-600/25"
            >
              Submit Contribution
            </a>
            <a
              href="/governance"
              className="border border-slate-700 hover:bg-slate-800 text-slate-300 font-medium px-5 py-2.5 rounded-lg transition"
            >
              View Active Proposals
            </a>
          </div>
        </div>
      </div>

      {/* Protocol Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="border border-slate-800/80 bg-slate-900/40 p-6 rounded-xl">
          <div className="text-xs font-medium text-slate-400 uppercase tracking-wider">Active Members</div>
          <div className="text-3xl font-bold text-white mt-2">1,248</div>
          <div className="text-xs text-emerald-400 mt-1">+14% this epoch</div>
        </div>
        <div className="border border-slate-800/80 bg-slate-900/40 p-6 rounded-xl">
          <div className="text-xs font-medium text-slate-400 uppercase tracking-wider">Decayed Reputation Supply</div>
          <div className="text-3xl font-bold text-white mt-2">842,500 REP</div>
          <div className="text-xs text-slate-400 mt-1">2% monthly decay rate</div>
        </div>
        <div className="border border-slate-800/80 bg-slate-900/40 p-6 rounded-xl">
          <div className="text-xs font-medium text-slate-400 uppercase tracking-wider">Verified Contributions</div>
          <div className="text-3xl font-bold text-white mt-2">3,892</div>
          <div className="text-xs text-indigo-400 mt-1">EAS Cryptographically Attested</div>
        </div>
        <div className="border border-slate-800/80 bg-slate-900/40 p-6 rounded-xl">
          <div className="text-xs font-medium text-slate-400 uppercase tracking-wider">Treasury Balance</div>
          <div className="text-3xl font-bold text-white mt-2">$2,450,000</div>
          <div className="text-xs text-emerald-400 mt-1">Timelock Enforced</div>
        </div>
      </div>

      {/* Main Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
        <div className="border border-slate-800 bg-slate-900/30 p-6 rounded-xl space-y-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center font-bold">
            🛡️
          </div>
          <h3 className="text-lg font-semibold text-white">Soulbound Non-Transferable</h3>
          <p className="text-sm text-slate-400">
            Reputation cannot be bought, transferred, or borrowed in flash loans. Transfer functions revert unconditionally per ERC-5192.
          </p>
        </div>
        <div className="border border-slate-800 bg-slate-900/30 p-6 rounded-xl space-y-3">
          <div className="w-10 h-10 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center font-bold">
            ⏳
          </div>
          <h3 className="text-lg font-semibold text-white">Dynamic Decay Engine</h3>
          <p className="text-sm text-slate-400">
            Early contributors cannot maintain permanent governance hegemony. Idle voting weight decays deterministically across 30-day epochs.
          </p>
        </div>
        <div className="border border-slate-800 bg-slate-900/30 p-6 rounded-xl space-y-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold">
            ⚖️
          </div>
          <h3 className="text-lg font-semibold text-white">Decentralized Disputes</h3>
          <p className="text-sm text-slate-400">
            Every approved contribution enters a 48-hour challenge window with slashing penalties for fraudulent evidence or malicious reviews.
          </p>
        </div>
      </div>
    </div>
  );
}
