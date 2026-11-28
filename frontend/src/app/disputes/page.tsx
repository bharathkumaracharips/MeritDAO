"use client";

import { useState, type FormEvent } from "react";
import {
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatEther, isHex, keccak256, parseAbi, parseEther, toHex } from "viem";
import { ArrowRight, Scale, Search, ShieldCheck } from "lucide-react";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";

const disputeManagerAbi = parseAbi([
  "function createDispute(bytes32 contributionId, bytes32 evidenceHash, string metadataURI) external payable returns (bytes32)",
  "function castDisputeVote(bytes32 disputeId, bool uphold) external",
  "function resolveDispute(bytes32 disputeId) external",
  "function getDispute(bytes32 disputeId) external view returns ((bytes32 disputeId, bytes32 contributionId, address challenger, uint256 stakeAmount, bytes32 evidenceHash, string metadataURI, uint8 status, uint256 createdAt, uint256 votingDeadline, uint256 votesUpheld, uint256 votesDismissed))",
]);

const DISPUTE_STATUS_LABELS = ["None", "Active", "Upheld", "Dismissed", "Expired"];

function toBytes32(input: string): `0x${string}` {
  const trimmed = input.trim();
  if (isHex(trimmed) && trimmed.length === 66) return trimmed;
  return keccak256(toHex(trimmed));
}

function shortenHex(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

export default function DisputesPage() {
  const [lookupId, setLookupId] = useState("");
  const [contributionId, setContributionId] = useState("");
  const [evidenceInput, setEvidenceInput] = useState("");
  const [metadataUri, setMetadataUri] = useState("");
  const [stakeEth, setStakeEth] = useState("0.01");
  const [formError, setFormError] = useState<string | null>(null);

  const { isConnected, isArbitrator } = useProtocolRoles();
  const disputeAddress = protocolConfig.contracts.disputeManager;

  const validLookup =
    isHex(lookupId.trim()) && lookupId.trim().length === 66
      ? (lookupId.trim() as `0x${string}`)
      : undefined;

  const disputeQuery = useReadContract({
    address: disputeAddress,
    abi: disputeManagerAbi,
    functionName: "getDispute",
    args: validLookup ? [validLookup] : undefined,
    query: { enabled: Boolean(disputeAddress && validLookup) },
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

  function handleCreateDispute(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!isHex(contributionId.trim()) || contributionId.trim().length !== 66) {
      setFormError("Contribution ID must be a 66-character bytes32 hex string.");
      return;
    }
    if (!evidenceInput.trim() || !metadataUri.trim()) {
      setFormError("Evidence and Metadata URI are required.");
      return;
    }
    if (!isConnected) {
      setFormError("Connect your wallet to submit a dispute.");
      return;
    }
    if (!disputeAddress) {
      setFormError("DisputeManager address is not configured.");
      return;
    }

    writeContract({
      address: disputeAddress,
      abi: disputeManagerAbi,
      functionName: "createDispute",
      args: [
        contributionId.trim() as `0x${string}`,
        toBytes32(evidenceInput),
        metadataUri.trim(),
      ],
      value: parseEther(stakeEth || "0.01"),
    });
  }

  function handleArbitratorVote(disputeId: `0x${string}`, uphold: boolean) {
    if (!disputeAddress) return;
    writeContract({
      address: disputeAddress,
      abi: disputeManagerAbi,
      functionName: "castDisputeVote",
      args: [disputeId, uphold],
    });
  }

  function handleResolveDispute(disputeId: `0x${string}`) {
    if (!disputeAddress) return;
    writeContract({
      address: disputeAddress,
      abi: disputeManagerAbi,
      functionName: "resolveDispute",
      args: [disputeId],
    });
  }

  return (
    <div className="space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Disputes
          </h1>
          <p className="text-base text-stone-600">
            Challenge approved contributions during the 48-hour dispute window with a minimum 0.01 ETH stake.
          </p>
        </div>

        {isArbitrator && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-900 border border-indigo-200/70 self-start sm:self-auto">
            <ShieldCheck className="w-3.5 h-3.5" />
            Arbitrator Mode
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: On-chain Dispute Lookup & Arbitrator Controls */}
        <div className="lg:col-span-7 space-y-6">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="Inspect on-chain disputeId (0x... bytes32)"
              className="w-full bg-white border border-stone-200/90 rounded-full pl-10 pr-4 py-2.5 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-indigo-800 shadow-sm"
            />
          </div>

          {!validLookup ? (
            <div className="rounded-3xl bg-white border border-stone-200/80 p-8 shadow-editorial space-y-4">
              <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-900 flex items-center justify-center">
                <Scale className="w-5 h-5" />
              </div>
              <h2 className="font-editorial text-2xl font-bold text-stone-900">
                Dispute Resolution Mechanics
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                Any member may challenge an <code className="font-mono">Approved</code> contribution by staking at least <strong className="text-stone-900">0.01 ETH</strong>. Arbitrators with <code className="font-mono">ARBITRATOR_ROLE</code> vote over a 3-day window to uphold (slash contributor) or dismiss (slash challenger).
              </p>
              <div className="pt-2 text-xs font-mono text-stone-400">
                DisputeManager: {disputeAddress || "Not configured"}
              </div>
            </div>
          ) : disputeQuery.isLoading ? (
            <div className="py-10 text-center text-sm text-stone-400">
              Reading DisputeManager...
            </div>
          ) : disputeQuery.data ? (
            <div className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-stone-500">
                  Dispute {shortenHex(disputeQuery.data.disputeId)}
                </span>
                <span className="px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-900">
                  {DISPUTE_STATUS_LABELS[disputeQuery.data.status] ?? "Unknown"}
                </span>
              </div>
              <div className="text-xs font-mono text-stone-600 space-y-1.5">
                <div>Contribution: {disputeQuery.data.contributionId}</div>
                <div>Challenger: {disputeQuery.data.challenger}</div>
                <div>Stake: {formatEther(disputeQuery.data.stakeAmount)} ETH</div>
                <div>
                  Votes: Upheld {disputeQuery.data.votesUpheld.toString()} / Dismissed{" "}
                  {disputeQuery.data.votesDismissed.toString()}
                </div>
              </div>

              {disputeQuery.data.status === 1 && (
                <div className="pt-4 border-t border-stone-100 flex flex-wrap gap-2">
                  {isArbitrator && (
                    <>
                      <button
                        type="button"
                        disabled={isWriting}
                        onClick={() => handleArbitratorVote(disputeQuery.data.disputeId, true)}
                        className="px-4 py-2 rounded-full bg-indigo-900 text-white text-xs font-medium"
                      >
                        Arbitrator: Uphold (Slash)
                      </button>
                      <button
                        type="button"
                        disabled={isWriting}
                        onClick={() => handleArbitratorVote(disputeQuery.data.disputeId, false)}
                        className="px-4 py-2 rounded-full border border-stone-200 bg-white text-stone-700 text-xs font-medium"
                      >
                        Arbitrator: Dismiss
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={isWriting}
                    onClick={() => handleResolveDispute(disputeQuery.data.disputeId)}
                    className="px-4 py-2 rounded-full border border-stone-200 bg-stone-50 text-stone-700 text-xs font-medium"
                  >
                    Resolve Dispute
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Right: Create Dispute Card */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              Raise Challenge
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Calls <code className="font-mono">DisputeManager.createDispute</code>.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleCreateDispute}>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Contribution ID (bytes32)
              </label>
              <input
                type="text"
                placeholder="0x..."
                value={contributionId}
                onChange={(e) => setContributionId(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Counter-Evidence URL / Hash
              </label>
              <input
                type="text"
                placeholder="https://..."
                value={evidenceInput}
                onChange={(e) => setEvidenceInput(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Metadata URI
                </label>
                <input
                  type="text"
                  placeholder="ipfs://QmDispute..."
                  value={metadataUri}
                  onChange={(e) => setMetadataUri(e.target.value)}
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Stake (ETH)
                </label>
                <input
                  type="text"
                  value={stakeEth}
                  onChange={(e) => setStakeEth(e.target.value)}
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800"
                />
              </div>
            </div>

            {(formError || writeError) && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
                {formError || writeError?.message}
              </div>
            )}

            {txHash && (
              <div className="text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded-xl p-3">
                {receiptQuery.isSuccess
                  ? `Confirmed in block #${receiptQuery.data.blockNumber.toString()}`
                  : `Tx submitted: ${shortenHex(txHash)}`}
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
                    : "Stake & Submit Challenge"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
