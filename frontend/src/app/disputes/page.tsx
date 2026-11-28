"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useReadContract, useWriteContract } from "wagmi";
import { formatEther, isHex, keccak256, parseAbi, toHex } from "viem";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  GitPullRequest,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  fetchDisputes,
  fetchProjectFeatures,
  fetchProjects,
  resolveDisputeRecord,
  respondToDispute,
  type Project,
  type ProjectFeature,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";

const disputeManagerAbi = parseAbi([
  "function getDispute(bytes32 disputeId) external view returns ((bytes32 disputeId, bytes32 contributionId, address challenger, uint256 stakeAmount, bytes32 evidenceHash, string metadataURI, uint8 status, uint256 createdAt, uint256 votingDeadline, uint256 votesUpheld, uint256 votesDismissed))",
]);

const treasuryEscrowAbi = parseAbi([
  "function settleFeatureBounty(bytes32 featureId, address recipient) external",
  "function refundFeatureBounty(bytes32 featureId) external",
]);

const DISPUTE_STATUS_LABELS = ["None", "Active", "Upheld", "Dismissed", "Expired"];

function shortenHex(value: string, head = 6, tail = 4): string {
  if (!value || value.length <= head + tail + 3) return value || "—";
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function getResolutionBadge(resolution?: string | null): { label: string; className: string } {
  switch (resolution) {
    case "builder_won":
      return {
        label: "Ruled for Builder · Settled",
        className: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
      };
    case "owner_won":
      return {
        label: "Ruled for Owner · Slashed",
        className: "bg-rose-50 text-rose-800 border-rose-200/80",
      };
    case "revision_ordered":
      return {
        label: "Revision Ordered · Reopened 3d",
        className: "bg-amber-50 text-amber-800 border-amber-200/80",
      };
    default:
      return {
        label: "Active Dispute",
        className: "bg-orange-50 text-orange-800 border-orange-200/80",
      };
  }
}

export default function DisputesPage() {
  const [filter, setFilter] = useState<"active" | "resolved" | "all">("active");
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [lookupId, setLookupId] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { address, isConnected, isArbitrator, isAdmin } = useProtocolRoles();
  const disputeAddress = protocolConfig.contracts.disputeManager;
  const treasuryAddress = protocolConfig.contracts.daoTreasury;
  const canArbitrate = isArbitrator || isAdmin;

  const disputesQuery = useQuery({
    queryKey: ["disputes"],
    queryFn: fetchDisputes,
  });

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });
  const allProjects = projectsQuery.data ?? [];
  const projectMap = new Map<string, Project>(allProjects.map((p) => [p.id, p]));

  const featureQueries = useQueries({
    queries: allProjects.map((p) => ({
      queryKey: ["project-features", p.id],
      queryFn: () => fetchProjectFeatures(p.id),
    })),
  });
  const allFeatures: ProjectFeature[] = featureQueries.flatMap((q) => q.data ?? []);
  const featureMap = new Map<string, ProjectFeature>(allFeatures.map((f) => [f.id, f]));

  const { writeContractAsync, isPending: isWritingTx } = useWriteContract();

  const respondMutation = useMutation({
    mutationFn: ({ disputeId, response }: { disputeId: string; response: string }) => {
      if (!session?.token) throw new Error("Sign in first.");
      return respondToDispute(disputeId, response, session.token);
    },
    onSuccess: () => {
      setActionError(null);
      setActionSuccess("Counter-response recorded on the dispute.");
      queryClient.invalidateQueries({ queryKey: ["disputes"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const resolveMutation = useMutation({
    mutationFn: async ({
      disputeId,
      feature,
      resolution,
      note,
    }: {
      disputeId: string;
      feature?: ProjectFeature;
      resolution: "builder_won" | "owner_won" | "revision_ordered";
      note?: string;
    }) => {
      if (!session?.token) throw new Error("Sign in as Admin or Arbitrator first.");
      let settlementTx: string | undefined;

      if (feature?.escrow_funded && treasuryAddress && isConnected) {
        const featureKey = keccak256(toHex(feature.id));
        if (resolution === "builder_won" && feature.assigned_address) {
          settlementTx = await writeContractAsync({
            address: treasuryAddress,
            abi: treasuryEscrowAbi,
            functionName: "settleFeatureBounty",
            args: [featureKey, feature.assigned_address as `0x${string}`],
          });
        } else if (resolution === "owner_won") {
          settlementTx = await writeContractAsync({
            address: treasuryAddress,
            abi: treasuryEscrowAbi,
            functionName: "refundFeatureBounty",
            args: [featureKey],
          });
        }
      }

      return resolveDisputeRecord(
        disputeId,
        {
          resolution,
          notes: note,
          settlement_tx_hash: settlementTx,
        },
        session.token
      );
    },
    onSuccess: (updated) => {
      setActionError(null);
      setActionSuccess(`Dispute resolved (${updated.resolution}).`);
      queryClient.invalidateQueries({ queryKey: ["disputes"] });
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
      queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const validLookup =
    isHex(lookupId.trim()) && lookupId.trim().length === 66
      ? (lookupId.trim() as `0x${string}`)
      : undefined;

  const onchainDisputeQuery = useReadContract({
    address: disputeAddress,
    abi: disputeManagerAbi,
    functionName: "getDispute",
    args: validLookup ? [validLookup] : undefined,
    query: { enabled: Boolean(disputeAddress && validLookup) },
  });

  const allDisputes = disputesQuery.data ?? [];
  const filteredDisputes = allDisputes.filter((d) => {
    const isResolved = d.status.toLowerCase() === "resolved";
    if (filter === "active") return !isResolved;
    if (filter === "resolved") return isResolved;
    return true;
  });

  function handleRespondSubmit(e: FormEvent, disputeId: string) {
    e.preventDefault();
    const text = (responses[disputeId] || "").trim();
    if (!text) return;
    respondMutation.mutate({ disputeId, response: text });
  }

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Disputes &amp; Arbitration
          </h1>
          <p className="text-base text-stone-600">
            Neutral resolution for challenged features and escrow conflicts using locked commit proofs and on-chain evidence.
          </p>
        </div>

        {canArbitrate && (
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-900 border border-indigo-200/70 self-start sm:self-auto">
            <ShieldCheck className="w-3.5 h-3.5" />
            Arbitrator Mode Active
          </span>
        )}
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(["active", "resolved", "all"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-4 py-2 rounded-full text-xs font-medium capitalize transition ${
              filter === tab
                ? "bg-indigo-900 text-white shadow-sm"
                : "bg-white border border-stone-200 text-stone-600 hover:text-stone-900"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {actionError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200/80 px-4 py-3 text-xs text-rose-700">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Disputes Queue */}
      <section className="space-y-5">
        {disputesQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-stone-400">
            Loading disputes...
          </div>
        ) : filteredDisputes.length === 0 ? (
          <div className="rounded-3xl bg-white border border-dashed border-stone-200 p-12 text-center space-y-2">
            <Scale className="w-8 h-8 text-stone-300 mx-auto" />
            <p className="text-sm text-stone-500">
              No {filter === "all" ? "" : filter} feature disputes right now.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredDisputes.map((dispute) => {
              const feature = dispute.feature_id
                ? featureMap.get(dispute.feature_id)
                : undefined;
              const project = dispute.project_id
                ? projectMap.get(dispute.project_id)
                : undefined;
              const badge = getResolutionBadge(dispute.resolution);
              const isResolved = dispute.status.toLowerCase() === "resolved";
              const isInvolvedParty =
                Boolean(address) &&
                (dispute.builder_address?.toLowerCase() === address!.toLowerCase() ||
                  dispute.owner_address?.toLowerCase() === address!.toLowerCase() ||
                  canArbitrate);

              return (
                <div
                  key={dispute.id}
                  className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-5"
                >
                  {/* Top Row */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-indigo-900">
                          {project?.name || "Project"}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-stone-100 text-stone-700">
                          Opened by {dispute.opened_by_role.toUpperCase()}
                        </span>
                      </div>
                      <h2 className="font-editorial text-2xl font-bold text-stone-900">
                        {feature?.title || dispute.contribution_onchain_id}
                      </h2>
                      {feature && (
                        <p className="text-xs text-stone-600">{feature.requirements}</p>
                      )}
                    </div>

                    {feature && (
                      <div className="sm:text-right font-mono text-xs shrink-0 space-y-0.5">
                        <div className="font-editorial text-xl font-bold text-indigo-950">
                          {Number(feature.bounty_amount)} ETH
                        </div>
                        <div className="text-emerald-800">+{feature.auto_reputation} REP</div>
                        <div className="text-rose-700">-{feature.slash_penalty} REP slash</div>
                      </div>
                    )}
                  </div>

                  {/* Evidence Bar */}
                  {feature && (
                    <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                      <div className="flex flex-wrap items-center gap-4">
                        <span>Builder: {shortenHex(feature.assigned_address || "")}</span>
                        <span>Owner: {shortenHex(dispute.owner_address || "")}</span>
                        {feature.pr_commit_sha && (
                          <span>Commit: {shortenHex(feature.pr_commit_sha, 7, 0)}</span>
                        )}
                        {feature.onchain_proof_tx && (
                          <span className="text-emerald-800">
                            Proof: {shortenHex(feature.onchain_proof_tx)}
                          </span>
                        )}
                      </div>
                      {feature.pr_url && (
                        <a
                          href={feature.pr_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-900 hover:underline"
                        >
                          <GitPullRequest className="w-3.5 h-3.5" />
                          <span>Inspect PR</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Side-by-side Arguments */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-2xl bg-rose-50/60 border border-rose-200/70 p-4 space-y-1">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-rose-800 font-semibold">
                        Dispute Claim ({dispute.opened_by_role})
                      </div>
                      <p className="text-xs text-stone-800 leading-relaxed">{dispute.reason}</p>
                    </div>

                    <div className="rounded-2xl bg-indigo-50/50 border border-indigo-200/70 p-4 space-y-1">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-indigo-900 font-semibold">
                        Counter-Response
                      </div>
                      {dispute.counter_response ? (
                        <p className="text-xs text-stone-800 leading-relaxed">
                          {dispute.counter_response}
                        </p>
                      ) : (
                        <p className="text-xs text-stone-400 italic">
                          No counter-response submitted yet.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Counter-Response Input */}
                  {!isResolved && isInvolvedParty && (
                    <form
                      onSubmit={(e) => handleRespondSubmit(e, dispute.id)}
                      className="flex flex-col sm:flex-row gap-2.5"
                    >
                      <input
                        type="text"
                        placeholder="Submit defense / evidence response..."
                        value={responses[dispute.id] ?? ""}
                        onChange={(e) =>
                          setResponses((prev) => ({ ...prev, [dispute.id]: e.target.value }))
                        }
                        className="flex-1 bg-[#f7f6f2] border border-stone-200/90 rounded-full px-4 py-2 text-xs text-stone-900"
                      />
                      <button
                        type="submit"
                        disabled={respondMutation.isPending}
                        className="px-4 py-2 rounded-full bg-stone-900 hover:bg-indigo-900 text-white text-xs font-medium transition"
                      >
                        Submit Response
                      </button>
                    </form>
                  )}

                  {/* Arbitrator Ruling Controls */}
                  {!isResolved && canArbitrate && (
                    <div className="pt-3 border-t border-stone-100 space-y-3">
                      <input
                        type="text"
                        placeholder="Arbitrator ruling notes (optional)..."
                        value={notes[dispute.id] ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [dispute.id]: e.target.value }))
                        }
                        className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-full px-4 py-2 text-xs text-stone-900"
                      />
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          disabled={resolveMutation.isPending || isWritingTx}
                          onClick={() =>
                            resolveMutation.mutate({
                              disputeId: dispute.id,
                              feature,
                              resolution: "builder_won",
                              note: notes[dispute.id],
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Rule for Builder (Settle + Mint REP)</span>
                        </button>

                        <button
                          type="button"
                          disabled={resolveMutation.isPending || isWritingTx}
                          onClick={() =>
                            resolveMutation.mutate({
                              disputeId: dispute.id,
                              feature,
                              resolution: "owner_won",
                              note: notes[dispute.id],
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-medium transition"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Rule for Owner (Refund + Slash)</span>
                        </button>

                        <button
                          type="button"
                          disabled={resolveMutation.isPending || isWritingTx}
                          onClick={() =>
                            resolveMutation.mutate({
                              disputeId: dispute.id,
                              feature,
                              resolution: "revision_ordered",
                              note: notes[dispute.id],
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Order Revision (+3d)</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {isResolved && dispute.resolution_notes && (
                    <div className="rounded-xl bg-stone-50 border border-stone-200/70 px-4 py-2.5 text-xs text-stone-700">
                      <strong>Arbitrator Notes:</strong> {dispute.resolution_notes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Secondary: On-chain DisputeManager Inspector */}
      <section className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-xl font-bold text-stone-900">
              On-Chain DisputeManager Inspector
            </h2>
            <p className="text-xs text-stone-500">
              Inspect raw on-chain dispute state in <code className="font-mono">DisputeManager</code>.
            </p>
          </div>
          <span className="text-[11px] font-mono text-stone-400">
            {disputeAddress ? shortenHex(disputeAddress) : "Not configured"}
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Inspect on-chain disputeId (0x... bytes32)"
            className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-full pl-10 pr-4 py-2.5 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-indigo-800"
          />
        </div>

        {onchainDisputeQuery.data && (
          <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 p-4 text-xs font-mono space-y-1.5">
            <div>
              Status:{" "}
              <strong>
                {DISPUTE_STATUS_LABELS[Number(onchainDisputeQuery.data.status)] ?? "Unknown"}
              </strong>
            </div>
            <div>Challenger: {shortenHex(onchainDisputeQuery.data.challenger)}</div>
            <div>Stake: {formatEther(onchainDisputeQuery.data.stakeAmount)} ETH</div>
          </div>
        )}
      </section>
    </div>
  );
}
