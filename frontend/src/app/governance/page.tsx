"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchProposals } from "@/lib/api";
import { protocolConfig } from "@/lib/config";

function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function getProposalPill(status: string): string {
  const s = status.toLowerCase();
  if (s === "active") return "bg-indigo-900 text-white";
  if (s === "executed" || s === "succeeded") return "bg-emerald-50 text-emerald-800 border border-emerald-200/70";
  if (s === "defeated" || s === "canceled") return "bg-rose-50 text-rose-800 border border-rose-200/70";
  return "bg-stone-100 text-stone-700 border border-stone-200/70";
}

export default function GovernancePage() {
  const proposalsQuery = useQuery({
    queryKey: ["governance-proposals"],
    queryFn: fetchProposals,
  });

  return (
    <div className="space-y-10">
      <div className="border-b border-stone-200/80 pb-8 space-y-2 max-w-2xl">
        <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
          Governance
        </h1>
        <p className="text-base text-stone-600">
          Proposals executed through ReputationGovernor with voting caps and a 48-hour timelock.
        </p>
      </div>

      {proposalsQuery.isLoading && (
        <div className="py-12 text-center text-sm text-stone-400">
          Loading proposals...
        </div>
      )}

      {proposalsQuery.isError && (
        <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 text-sm text-amber-800">
          Unable to reach indexer API ({protocolConfig.apiUrl}).
        </div>
      )}

      {proposalsQuery.data && proposalsQuery.data.length === 0 && (
        <div className="py-12 text-center text-sm text-stone-400">
          No governance proposals indexed yet.
        </div>
      )}

      {proposalsQuery.data && proposalsQuery.data.length > 0 && (
        <div className="grid grid-cols-1 gap-8">
          {proposalsQuery.data.map((proposal) => {
            const forVotes = Number(proposal.for_votes || "0");
            const againstVotes = Number(proposal.against_votes || "0");
            const abstainVotes = Number(proposal.abstain_votes || "0");
            const totalVotes = forVotes + againstVotes + abstainVotes;
            const forPct = totalVotes > 0 ? Math.round((forVotes / totalVotes) * 100) : 0;
            const againstPct =
              totalVotes > 0 ? Math.round((againstVotes / totalVotes) * 100) : 0;

            return (
              <article
                key={proposal.id}
                className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-8 shadow-editorial space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium ${getProposalPill(
                        proposal.status
                      )}`}
                    >
                      {proposal.status}
                    </span>
                    <span className="text-xs font-mono text-stone-400">
                      Proposal #{proposal.onchain_proposal_id}
                    </span>
                  </div>
                  <span className="text-xs font-mono text-stone-400">
                    Blocks {proposal.start_block} &rarr; {proposal.end_block}
                  </span>
                </div>

                <div className="space-y-2">
                  <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900">
                    {proposal.title}
                  </h2>
                  <div className="text-xs font-mono text-stone-500">
                    Proposed by {shortenAddress(proposal.proposer)} &middot;{" "}
                    {proposal.description_ipfs_cid}
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-stone-100">
                  <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden flex">
                    {forPct > 0 && (
                      <div
                        className="bg-indigo-800 h-full"
                        style={{ width: `${forPct}%` }}
                      />
                    )}
                    {againstPct > 0 && (
                      <div
                        className="bg-stone-400 h-full"
                        style={{ width: `${againstPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 tabular-nums">
                    <span>
                      For{" "}
                      <strong className="text-indigo-950 font-mono">
                        {forVotes.toLocaleString()} REP
                      </strong>{" "}
                      ({forPct}%)
                    </span>
                    <span>
                      Against{" "}
                      <strong className="text-stone-700 font-mono">
                        {againstVotes.toLocaleString()} REP
                      </strong>{" "}
                      ({againstPct}%)
                    </span>
                    <span>
                      Abstain{" "}
                      <strong className="text-stone-900 font-mono">
                        {abstainVotes.toLocaleString()} REP
                      </strong>
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
