"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { encodeFunctionData, formatEther, isAddress, parseAbi, parseEther, zeroAddress } from "viem";
import { ArrowRight } from "lucide-react";
import { createProposalRecord, fetchProposals } from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";

const governorAbi = parseAbi([
  "function propose(address[] targets, uint256[] values, bytes[] calldatas, string description) external returns (uint256)",
  "function castVote(uint256 proposalId, uint8 support) external returns (uint256)",
]);

const treasuryAbi = parseAbi([
  "function executeDisbursement(address token, address recipient, uint256 amount, uint256 proposalId) external",
]);

const PROPOSAL_THRESHOLD_WEI = parseEther("500");

function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function getProposalPill(status: string): string {
  const s = status.toLowerCase();
  if (s === "active") return "bg-indigo-900 text-white";
  if (s === "executed" || s === "succeeded")
    return "bg-emerald-50 text-emerald-800 border border-emerald-200/70";
  if (s === "defeated" || s === "canceled")
    return "bg-rose-50 text-rose-800 border border-rose-200/70";
  return "bg-stone-100 text-stone-700 border border-stone-200/70";
}

export default function GovernancePage() {
  const [proposalKind, setProposalKind] = useState<"signal" | "treasury">("signal");
  const [title, setTitle] = useState("");
  const [recipient, setRecipient] = useState("");
  const [disburseEth, setDisburseEth] = useState("1");
  const [formError, setFormError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { address, isConnected, reputationBalance } = useProtocolRoles();
  const governorAddress = protocolConfig.contracts.reputationGovernor;
  const treasuryAddress = protocolConfig.contracts.daoTreasury;
  const meetsThreshold = reputationBalance >= PROPOSAL_THRESHOLD_WEI;

  const proposalsQuery = useQuery({
    queryKey: ["governance-proposals"],
    queryFn: fetchProposals,
  });

  const createProposalMutation = useMutation({
    mutationFn: createProposalRecord,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["governance-proposals"] });
      setTitle("");
      setRecipient("");
    },
  });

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

  async function handlePropose(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError("Proposal title & description is required.");
      return;
    }
    if (!isConnected || !address) {
      setFormError("Connect your wallet to submit a proposal.");
      return;
    }

    try {
      await createProposalMutation.mutateAsync({
        proposer: address,
        title: title.trim(),
      });
    } catch (err) {
      setFormError((err as Error).message);
      return;
    }

    if (!governorAddress) return;

    if (proposalKind === "treasury") {
      if (!treasuryAddress) {
        setFormError("DAOTreasury address is not configured.");
        return;
      }
      if (!isAddress(recipient.trim())) {
        setFormError("Enter a valid 0x recipient address.");
        return;
      }
      const encodedCall = encodeFunctionData({
        abi: treasuryAbi,
        functionName: "executeDisbursement",
        args: [
          zeroAddress,
          recipient.trim() as `0x${string}`,
          parseEther(disburseEth || "0"),
          BigInt(Date.now()),
        ],
      });

      writeContract({
        address: governorAddress,
        abi: governorAbi,
        functionName: "propose",
        args: [[treasuryAddress], [BigInt(0)], [encodedCall], title.trim()],
      });
      return;
    }

    writeContract({
      address: governorAddress,
      abi: governorAbi,
      functionName: "propose",
      args: [[zeroAddress], [BigInt(0)], ["0x"], title.trim()],
    });
  }

  function handleVote(proposalId: string, support: 0 | 1 | 2) {
    setFormError(null);
    if (!isConnected) {
      setFormError("Connect your wallet to cast a vote.");
      return;
    }
    if (!governorAddress) {
      setFormError("ReputationGovernor address is not configured.");
      return;
    }

    writeContract({
      address: governorAddress,
      abi: governorAbi,
      functionName: "castVote",
      args: [BigInt(proposalId), support],
    });
  }

  return (
    <div className="space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Governance
          </h1>
          <p className="text-base text-stone-600">
            Draft proposals and cast reputation-weighted votes through ReputationGovernor with a 48-hour timelock.
          </p>
        </div>

        {isConnected && (
          <div className="px-3.5 py-1.5 rounded-full text-xs font-mono bg-white border border-stone-200/80 text-stone-700 self-start sm:self-auto">
            Voting Power:{" "}
            <strong className="text-indigo-950">
              {Number(formatEther(reputationBalance)).toLocaleString()} REP
            </strong>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Proposal Docket */}
        <div className="lg:col-span-7 space-y-6">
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

          {proposalsQuery.data &&
            proposalsQuery.data.map((proposal) => {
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
                  className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6"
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
                    <h2 className="font-editorial text-2xl font-bold text-stone-900">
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

                  {proposal.status.toLowerCase() === "active" && (
                    <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-stone-500 mr-1">Cast Vote:</span>
                      <button
                        type="button"
                        disabled={isWriting}
                        onClick={() => handleVote(proposal.onchain_proposal_id, 1)}
                        className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-indigo-900 hover:bg-indigo-800 text-white transition"
                      >
                        For
                      </button>
                      <button
                        type="button"
                        disabled={isWriting}
                        onClick={() => handleVote(proposal.onchain_proposal_id, 0)}
                        className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-stone-200/90 bg-white hover:bg-stone-50 text-stone-700 transition"
                      >
                        Against
                      </button>
                      <button
                        type="button"
                        disabled={isWriting}
                        onClick={() => handleVote(proposal.onchain_proposal_id, 2)}
                        className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-stone-200/90 bg-white hover:bg-stone-50 text-stone-500 transition"
                      >
                        Abstain
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
        </div>

        {/* Right: Create Proposal Card */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl font-bold text-stone-900">
                New Proposal
              </h2>
              <p className="text-xs text-stone-500 mt-1">
                500 REP threshold on{" "}
                <code className="font-mono">ReputationGovernor</code>.
              </p>
            </div>
            {isConnected && (
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${
                  meetsThreshold
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                {meetsThreshold ? "Eligible" : "< 500 REP"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 bg-[#f7f6f2] border border-stone-200/80 p-1 rounded-full">
            <button
              type="button"
              onClick={() => setProposalKind("signal")}
              className={`flex-1 py-1.5 rounded-full text-xs font-medium transition ${
                proposalKind === "signal"
                  ? "bg-indigo-900 text-white shadow-sm"
                  : "text-stone-600"
              }`}
            >
              Signaling Proposal
            </button>
            <button
              type="button"
              onClick={() => setProposalKind("treasury")}
              className={`flex-1 py-1.5 rounded-full text-xs font-medium transition ${
                proposalKind === "treasury"
                  ? "bg-indigo-900 text-white shadow-sm"
                  : "text-stone-600"
              }`}
            >
              Treasury Grant
            </button>
          </div>

          <form className="space-y-4" onSubmit={handlePropose}>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Title &amp; Description
              </label>
              <textarea
                rows={3}
                placeholder="MIP-02: Allocate 1 ETH from DAOTreasury for protocol security audit..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
              />
            </div>

            {proposalKind === "treasury" && (
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Recipient Address
                  </label>
                  <input
                    type="text"
                    placeholder="0x..."
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3 py-2 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    ETH
                  </label>
                  <input
                    type="text"
                    value={disburseEth}
                    onChange={(e) => setDisburseEth(e.target.value)}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3 py-2 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800"
                  />
                </div>
              </div>
            )}

            {(formError || writeError) && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
                {formError || writeError?.message}
              </div>
            )}

            {txHash && (
              <div className="text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded-xl p-3">
                {receiptQuery.isSuccess
                  ? `Confirmed in block #${receiptQuery.data.blockNumber.toString()}`
                  : `Tx submitted: ${shortenAddress(txHash)}`}
              </div>
            )}

            <button
              type="submit"
              disabled={isWriting || receiptQuery.isLoading}
              className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
            >
              <span>
                {isWriting
                  ? "Confirm in Wallet..."
                  : receiptQuery.isLoading
                    ? "Waiting for Confirmation..."
                    : "Submit Proposal"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
