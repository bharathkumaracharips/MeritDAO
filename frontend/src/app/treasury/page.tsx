"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  useAccount,
  useBalance,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatEther, parseAbi, parseEther } from "viem";
import { ArrowRight, CheckCircle2, Landmark, Lock } from "lucide-react";
import {
  fetchProjectFeatures,
  fetchProjects,
  type Project,
  type ProjectFeature,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";

const treasuryAbi = parseAbi([
  "function depositETH() external payable",
]);

function shortenHex(value: string): string {
  if (!value || value.length <= 14) return value || "—";
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

export default function TreasuryPage() {
  const [amountEth, setAmountEth] = useState("0.1");
  const [formError, setFormError] = useState<string | null>(null);

  const { isConnected } = useAccount();
  const treasuryAddress = protocolConfig.contracts.daoTreasury;

  const balanceQuery = useBalance({
    address: treasuryAddress,
    query: {
      enabled: Boolean(treasuryAddress),
      refetchInterval: 8000,
    },
  });

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });
  const allProjects = projectsQuery.data ?? [];

  const featureQueries = useQueries({
    queries: allProjects.map((p) => ({
      queryKey: ["project-features", p.id],
      queryFn: () => fetchProjectFeatures(p.id),
    })),
  });

  const allFeatures: Array<ProjectFeature & { project?: Project }> = featureQueries.flatMap(
    (q, idx) =>
      (q.data ?? []).map((f) => ({
        ...f,
        project: allProjects[idx],
      }))
  );

  const fundedFeatures = allFeatures.filter((f) => f.escrow_funded);
  const unfundedFeatures = allFeatures.filter((f) => !f.escrow_funded);

  const lockedEscrowEth = fundedFeatures
    .filter((f) => f.status !== "completed" && f.status !== "slashed")
    .reduce((sum, f) => sum + (Number(f.bounty_amount) || 0), 0);
  const settledEscrowEth = fundedFeatures
    .filter((f) => f.status === "completed")
    .reduce((sum, f) => sum + (Number(f.bounty_amount) || 0), 0);

  const {
    data: txHash,
    writeContract,
    isPending: isWriting,
    error: writeError,
  } = useWriteContract();

  const receiptQuery = useWaitForTransactionReceipt({
    hash: txHash,
    query: { enabled: Boolean(txHash) },
  });

  useEffect(() => {
    if (receiptQuery.isSuccess) {
      void balanceQuery.refetch();
    }
  }, [receiptQuery.isSuccess, balanceQuery]);

  function handleDeposit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!amountEth.trim() || Number(amountEth) <= 0) {
      setFormError("Enter an ETH amount greater than 0.");
      return;
    }
    if (!isConnected) {
      setFormError("Connect your wallet to deposit ETH.");
      return;
    }
    if (!treasuryAddress) {
      setFormError("DAOTreasury address is not configured.");
      return;
    }

    writeContract({
      address: treasuryAddress,
      abi: treasuryAbi,
      functionName: "depositETH",
      value: parseEther(amountEth.trim()),
    });
  }

  return (
    <div className="space-y-12">
      <div className="border-b border-stone-200/80 pb-8 space-y-2 max-w-2xl">
        <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
          Treasury
        </h1>
        <p className="text-base text-stone-600">
          On-chain vault holding pre-funded project feature escrows and protocol reserves.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Vault Telemetry */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-3xl bg-white border border-stone-200/80 p-8 shadow-editorial space-y-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-widest text-indigo-800">
                On-Chain Vault Balance
              </span>
              <Landmark className="w-5 h-5 text-stone-400" />
            </div>

            <div className="font-editorial text-4xl sm:text-5xl font-bold text-stone-900 tabular-nums">
              {balanceQuery.data
                ? `${Number(formatEther(balanceQuery.data.value)).toFixed(4)} ${balanceQuery.data.symbol}`
                : balanceQuery.isLoading
                  ? "..."
                  : "—"}
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-stone-100">
              <div>
                <div className="text-xs text-stone-500">Active Feature Escrows</div>
                <div className="font-editorial text-2xl font-bold text-indigo-950 mt-0.5 tabular-nums">
                  {lockedEscrowEth.toFixed(4)} ETH
                </div>
              </div>
              <div>
                <div className="text-xs text-stone-500">Settled Bounties</div>
                <div className="font-editorial text-2xl font-bold text-emerald-800 mt-0.5 tabular-nums">
                  {settledEscrowEth.toFixed(4)} ETH
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100 space-y-1.5 text-xs font-mono text-stone-500">
              <div>Contract: {treasuryAddress || "Not configured"}</div>
              <div>Settlement: Instant Escrow Release on Approval / Cooldown</div>
            </div>
          </div>

          {/* Funded & Pending Feature Escrows */}
          <div className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold text-stone-900">
                Feature Escrows ({fundedFeatures.length} funded)
              </h2>
              <span className="text-xs font-mono text-stone-400">
                {unfundedFeatures.length} awaiting deposit
              </span>
            </div>

            {allFeatures.length === 0 ? (
              <p className="text-xs text-stone-400 py-4">
                No project feature bounties recorded yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {allFeatures.map((feat) => (
                  <div
                    key={feat.id}
                    className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900 truncate">
                        {feat.project?.name || "Project"} &middot; {feat.title}
                      </div>
                      <div className="text-[11px] font-mono text-stone-500">
                        {feat.escrow_tx_hash
                          ? `Deposit Tx: ${shortenHex(feat.escrow_tx_hash)}`
                          : "No escrow deposit yet"}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs font-mono font-bold text-indigo-950">
                        {Number(feat.bounty_amount)} ETH
                      </span>
                      {feat.escrow_funded ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/80">
                          {feat.status === "completed" ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              Settled
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              In Escrow
                            </>
                          )}
                        </span>
                      ) : (
                        <Link
                          href={`/projects/${feat.project_id}`}
                          className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100"
                        >
                          Fund on Project &rarr;
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Deposit Card */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              Deposit General Reserve ETH
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Fund the MeritDAO treasury reserve via <code className="font-mono">DAOTreasury.depositETH</code>. Feature bounties are deposited automatically when creating projects.
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleDeposit}>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-2">
                Amount (ETH)
              </label>
              <input
                type="text"
                value={amountEth}
                onChange={(e) => setAmountEth(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800"
              />
            </div>

            {(formError || writeError) && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
                {formError || writeError?.message}
              </div>
            )}

            {txHash && (
              <div className="text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded-xl p-3">
                {receiptQuery.isSuccess
                  ? `Deposited in block #${receiptQuery.data.blockNumber.toString()}`
                  : `Tx submitted: ${shortenHex(txHash)}`}
              </div>
            )}

            <button
              type="submit"
              disabled={isWriting || receiptQuery.isLoading}
              className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
            >
              <span>Deposit to Treasury</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
