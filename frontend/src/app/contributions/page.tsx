"use client";

import { useState } from "react";

export default function ContributionsPage() {
  const [category, setCategory] = useState("CAT_DEV");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [description, setDescription] = useState("");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Contribution Registry & Verification</h1>
        <p className="text-sm text-slate-400 mt-1">
          Submit verifiable evidence of your work. Once verified via EAS and the 48h challenge window closes, reputation will be minted to your soulbound address.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Submission Form */}
        <div className="lg:col-span-1 border border-slate-800 bg-slate-900/40 p-6 rounded-xl space-y-4">
          <h2 className="text-lg font-semibold text-white">New Submission</h2>
          <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="CAT_DEV">Core Development (Base: 500 REP)</option>
                <option value="CAT_SEC">Security & Auditing (Base: 1,000 REP)</option>
                <option value="CAT_GOV">Governance & Ops (Base: 200 REP)</option>
                <option value="CAT_DOC">Documentation & Specs (Base: 250 REP)</option>
                <option value="CAT_COMM">Community Growth (Base: 100 REP)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Evidence URL / Commit Hash</label>
              <input
                type="text"
                placeholder="https://github.com/org/repo/pull/123"
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Description & Scope</label>
              <textarea
                rows={3}
                placeholder="Detailed summary of contribution, impact, and deliverables..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-2 rounded-lg transition shadow-md shadow-indigo-600/20 text-sm"
            >
              Sign & Submit to Registry
            </button>
          </form>
        </div>

        {/* Verification Queue & History */}
        <div className="lg:col-span-2 border border-slate-800 bg-slate-900/40 p-6 rounded-xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Recent Contributions Queue</h2>
            <span className="text-xs text-slate-400">Live on-chain feed</span>
          </div>

          <div className="divide-y divide-slate-800">
            <div className="py-4 flex items-center justify-between">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                    Core Development
                  </span>
                  <span className="text-xs text-slate-400">PR #84: Implemented lazy decay manager</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">Submitted by 0x71C...a49B &bull; 4 hours ago</div>
              </div>
              <div className="text-right">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  Challenge Window (32h left)
                </span>
                <div className="text-xs text-slate-400 mt-1">Reward: +750 REP</div>
              </div>
            </div>

            <div className="py-4 flex items-center justify-between">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    Security & Audit
                  </span>
                  <span className="text-xs text-slate-400">Audit report: Timelock reentrancy verification</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">Submitted by 0x3Fa...88e1 &bull; 3 days ago</div>
              </div>
              <div className="text-right">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Finalized & Minted
                </span>
                <div className="text-xs text-slate-400 mt-1">Reward: +2,500 REP</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
