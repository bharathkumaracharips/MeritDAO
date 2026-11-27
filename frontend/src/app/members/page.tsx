"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { fetchLeaderboard } from "@/lib/api";
import { protocolConfig } from "@/lib/config";

function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function MembersPage() {
  const [search, setSearch] = useState("");

  const leaderboardQuery = useQuery({
    queryKey: ["members-leaderboard"],
    queryFn: () => fetchLeaderboard(1, 100),
  });

  const filtered = (leaderboardQuery.data ?? []).filter((member) => {
    if (!search.trim()) return true;
    return member.wallet_address.toLowerCase().includes(search.trim().toLowerCase());
  });

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Members
          </h1>
          <p className="text-base text-stone-600">
            Soulbound reputation holders ranked by active decayed voting weight.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search address (0x...)"
            className="w-full bg-white border border-stone-200/90 rounded-full pl-10 pr-4 py-2 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-indigo-800 shadow-sm"
          />
        </div>
      </div>

      {leaderboardQuery.isLoading && (
        <div className="py-12 text-center text-sm text-stone-400">
          Loading members...
        </div>
      )}

      {leaderboardQuery.isError && (
        <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 text-sm text-amber-800">
          Unable to reach indexer API ({protocolConfig.apiUrl}).
        </div>
      )}

      {leaderboardQuery.data && filtered.length === 0 && (
        <div className="py-12 text-center text-sm text-stone-400">
          No matching members found.
        </div>
      )}

      {filtered.length > 0 && (
        <div className="rounded-3xl bg-white border border-stone-200/80 shadow-editorial divide-y divide-stone-100 overflow-hidden">
          {filtered.map((member, idx) => {
            const raw = Number(member.raw_reputation || "0");
            const decayed = Number(member.decayed_reputation || "0");
            const retentionPct = raw > 0 ? Math.min(100, Math.round((decayed / raw) * 100)) : 0;

            return (
              <div
                key={member.id}
                className="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-stone-50/60 transition"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-indigo-50 border border-indigo-200/60 text-indigo-950 text-xs font-mono flex items-center justify-center shrink-0">
                    {String(idx + 1).padStart(2, "0")}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-mono font-medium text-stone-900 truncate">
                      {member.wallet_address}
                    </div>
                    <div className="text-xs text-stone-500 flex items-center gap-2 mt-0.5">
                      <span className="capitalize">{member.status}</span>
                      <span>&middot;</span>
                      <span>
                        Delegated:{" "}
                        {member.delegated_to ? shortenAddress(member.delegated_to) : "Self"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-6 sm:text-right shrink-0">
                  <div className="w-28 hidden md:block">
                    <div className="text-[11px] text-stone-400 mb-1 tabular-nums">
                      {retentionPct}% retained
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                      <div
                        className="h-full bg-indigo-800 rounded-full"
                        style={{ width: `${retentionPct}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="font-editorial text-xl font-bold text-indigo-950 tabular-nums">
                      {decayed.toLocaleString()} REP
                    </div>
                    <div className="text-xs font-mono text-stone-400 tabular-nums">
                      Raw {raw.toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
