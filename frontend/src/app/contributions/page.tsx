"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatEther, isHex, keccak256, parseAbi, parseEther, toHex, zeroHash } from "viem";
import { Search, ArrowRight, Hash, ShieldCheck, XCircle, Check, GitPullRequest } from "lucide-react";
import {
  createContributionRecord,
  fetchContributions,
  fetchMemberProfile,
  fetchProjectPulls,
  fetchProjects,
  reviewContributionRecord,
  type ContributionStatus,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";

const contributionRegistryAbi = parseAbi([
  "function submitContribution(bytes32 categoryId, bytes32 evidenceHash, string metadataURI) external returns (bytes32)",
  "function getCategory(bytes32 categoryId) external view returns ((bytes32 id, string name, uint256 baseReward, uint256 minQualityBps, uint256 maxQualityBps, uint256 minImpactBps, uint256 maxImpactBps, uint256 maxRewardCap, bool isActive))",
  "function registerCategory(bytes32 categoryId, string name, uint256 baseReward, uint256 minQualityBps, uint256 maxQualityBps, uint256 minImpactBps, uint256 maxImpactBps, uint256 maxRewardCap) external",
]);

const contributionVerifierAbi = parseAbi([
  "function verifyAndApprove(bytes32 contributionId, uint256 qualityBps, uint256 impactBps, bytes32 easUID) external",
  "function finalizeAndMint(bytes32 contributionId) external",
]);

const STATUS_FILTERS: Array<{ value: "all" | ContributionStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "finalized", label: "Finalized" },
];

function toBytes32Id(input: string): `0x${string}` {
  const trimmed = input.trim();
  if (isHex(trimmed) && trimmed.length === 66) return trimmed;
  return keccak256(toHex(trimmed));
}

function shortenHex(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusPill(status: ContributionStatus): { label: string; className: string } {
  switch (status) {
    case "finalized":
    case "approved":
      return {
        label: status === "finalized" ? "Finalized" : "Approved",
        className: "bg-emerald-50 text-emerald-800 border border-emerald-200/70",
      };
    case "under_review":
      return {
        label: "Under Review",
        className: "bg-amber-50 text-amber-800 border border-amber-200/70",
      };
    case "challenged":
      return {
        label: "Challenged",
        className: "bg-orange-50 text-orange-800 border border-orange-200/70",
      };
    case "rejected":
    case "slashed":
      return {
        label: status === "slashed" ? "Slashed" : "Rejected",
        className: "bg-rose-50 text-rose-800 border border-rose-200/70",
      };
    default:
      return {
        label: "Submitted",
        className: "bg-stone-100 text-stone-700 border border-stone-200/70",
      };
  }
}

export default function ContributionsPage() {
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [categoryInput, setCategoryInput] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [metadataUri, setMetadataUri] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ContributionStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"submit" | "category">("submit");

  // Reviewer Approve / Reject state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [qualityBps, setQualityBps] = useState("10000");
  const [impactBps, setImpactBps] = useState("10000");
  const [rejectionReason, setRejectionReason] = useState("");

  // Admin register category inputs
  const [newCatId, setNewCatId] = useState("");
  const [newCatName, setNewCatName] = useState("");
  const [newCatBase, setNewCatBase] = useState("500");
  const [newCatCap, setNewCatCap] = useState("3000");

  const queryClient = useQueryClient();
  const { address, isConnected, isActiveMember, isReviewer, isAdmin } = useProtocolRoles();
  const registryAddress = protocolConfig.contracts.contributionRegistry;
  const verifierAddress = protocolConfig.contracts.contributionVerifier;

  const trimmedCategory = categoryInput.trim();
  const categoryBytes32 = trimmedCategory ? toBytes32Id(trimmedCategory) : undefined;
  const evidenceBytes32 = evidenceUrl.trim() ? toBytes32Id(evidenceUrl.trim()) : undefined;

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const projectPullsQuery = useQuery({
    queryKey: ["project-pulls", selectedProjectId],
    queryFn: () => fetchProjectPulls(selectedProjectId),
    enabled: Boolean(selectedProjectId),
  });

  const myProfileQuery = useQuery({
    queryKey: ["my-member-profile", address],
    queryFn: () => fetchMemberProfile(address!),
    enabled: Boolean(isConnected && address),
    retry: false,
  });

  const categoryQuery = useReadContract({
    address: registryAddress,
    abi: contributionRegistryAbi,
    functionName: "getCategory",
    args: categoryBytes32 ? [categoryBytes32] : undefined,
    query: { enabled: Boolean(registryAddress && categoryBytes32) },
  });

  const contributionsQuery = useQuery({
    queryKey: ["contributions"],
    queryFn: () => fetchContributions(1, 50),
  });

  const createContribMutation = useMutation({
    mutationFn: createContributionRecord,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contributions"] });
      setEvidenceUrl("");
      setMetadataUri("");
    },
  });

  const reviewMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Parameters<typeof reviewContributionRecord>[1];
    }) => reviewContributionRecord(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contributions"] });
      setReviewingId(null);
      setRejectingId(null);
      setRejectionReason("");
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!trimmedCategory) {
      setFormError("Category ID or bytes32 hash is required.");
      return;
    }
    if (!evidenceUrl.trim()) {
      setFormError("PR URL / Evidence hash is required.");
      return;
    }
    if (!metadataUri.trim()) {
      setFormError("Metadata URI (e.g. ipfs://...) is required.");
      return;
    }

    if (!address) {
      setFormError("Connect your wallet to submit a contribution.");
      return;
    }

    const evHash = toBytes32Id(evidenceUrl.trim());

    try {
      await createContribMutation.mutateAsync({
        contributor_address: address,
        category_id: trimmedCategory,
        evidence_hash: evHash,
        ipfs_metadata_uri: metadataUri.trim(),
        project_id: selectedProjectId || null,
      });

      if (isConnected && registryAddress && isActiveMember) {
        writeContract({
          address: registryAddress,
          abi: contributionRegistryAbi,
          functionName: "submitContribution",
          args: [toBytes32Id(trimmedCategory), evHash, metadataUri.trim()],
        });
      }
    } catch (err) {
      setFormError((err as Error).message);
    }
  }

  function handleApprove(id: string, onchainId: string) {
    setFormError(null);
    const q = Number(qualityBps || "10000");
    const imp = Number(impactBps || "10000");
    const calcRep = Math.round((500 * q * imp) / 100_000_000).toString();

    reviewMutation.mutate({
      id,
      payload: {
        action: "approve",
        quality_multiplier_bps: q,
        impact_multiplier_bps: imp,
        calculated_reputation: calcRep,
      },
    });

    if (isReviewer && verifierAddress && isHex(onchainId) && onchainId.length === 66) {
      writeContract({
        address: verifierAddress,
        abi: contributionVerifierAbi,
        functionName: "verifyAndApprove",
        args: [onchainId as `0x${string}`, BigInt(q), BigInt(imp), zeroHash],
      });
    }
  }

  function handleReject(id: string) {
    setFormError(null);
    reviewMutation.mutate({
      id,
      payload: {
        action: "reject",
        rejection_reason: rejectionReason.trim() || "Rejected by reviewer",
      },
    });
  }

  function handleFinalize(id: string, onchainId: string) {
    setFormError(null);
    reviewMutation.mutate({
      id,
      payload: { action: "finalize" },
    });
    if (verifierAddress && isHex(onchainId) && onchainId.length === 66) {
      writeContract({
        address: verifierAddress,
        abi: contributionVerifierAbi,
        functionName: "finalizeAndMint",
        args: [onchainId as `0x${string}`],
      });
    }
  }

  function handleRegisterCategory(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!registryAddress || !newCatId.trim() || !newCatName.trim()) {
      setFormError("Category ID and name are required.");
      return;
    }
    writeContract({
      address: registryAddress,
      abi: contributionRegistryAbi,
      functionName: "registerCategory",
      args: [
        toBytes32Id(newCatId),
        newCatName.trim(),
        parseEther(newCatBase || "100"),
        BigInt(5000),
        BigInt(20000),
        BigInt(5000),
        BigInt(30000),
        parseEther(newCatCap || "1000"),
      ],
    });
  }

  const projectMap = new Map(
    (projectsQuery.data ?? []).map((p) => [p.id, p.name])
  );

  const filteredContributions = (contributionsQuery.data ?? []).filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      item.category_id.toLowerCase().includes(q) ||
      item.contributor_address.toLowerCase().includes(q) ||
      item.ipfs_metadata_uri.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="max-w-xl space-y-2">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Contributions &amp; PRs
          </h1>
          <p className="text-base text-stone-600">
            Submit pull requests to active projects, and review, approve, or reject submissions.
          </p>
        </div>

        {isConnected && (
          <div className="flex flex-wrap items-center gap-2">
            {(isReviewer || isAdmin) && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-900 border border-indigo-200/70">
                <ShieldCheck className="w-3.5 h-3.5" />
                {isAdmin ? "Admin / Reviewer" : "Reviewer Mode"}
              </span>
            )}
            <span
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium ${
                isActiveMember
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-amber-50 text-amber-800 border border-amber-200"
              }`}
            >
              {isActiveMember ? (
                "Active Member"
              ) : (
                <Link href="/members" className="underline">
                  Register Member &rarr;
                </Link>
              )}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Interactive Timeline */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search category, address, or URI..."
                className="w-full bg-white border border-stone-200/90 rounded-full pl-10 pr-4 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-indigo-800 shadow-sm"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setStatusFilter(f.value)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition border ${
                    statusFilter === f.value
                      ? "bg-indigo-900 text-white border-indigo-900 shadow-sm"
                      : "bg-white text-stone-600 border-stone-200/80 hover:border-stone-300 hover:text-stone-900"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {contributionsQuery.isLoading && (
            <div className="py-12 text-center text-sm text-stone-400">
              Loading contributions...
            </div>
          )}

          {contributionsQuery.isError && (
            <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 text-sm text-amber-800">
              Unable to reach indexer API ({protocolConfig.apiUrl}).
            </div>
          )}

          {contributionsQuery.data && filteredContributions.length === 0 && (
            <div className="py-12 text-center text-sm text-stone-400">
              No matching contributions found.
            </div>
          )}

          {filteredContributions.length > 0 && (
            <div className="relative pl-6 border-l border-stone-200 space-y-5">
              {filteredContributions.map((item) => {
                const pill = getStatusPill(item.status);
                const projectName = item.project_id ? projectMap.get(item.project_id) : null;
                const canReview =
                  item.status === "submitted" || item.status === "under_review";
                const canFinalize = item.status === "approved";

                return (
                  <div key={item.id} className="relative">
                    <span className="absolute -left-[29px] top-4 w-2.5 h-2.5 rounded-full bg-indigo-800/60 border-2 border-[#f7f6f2]" />
                    <div className="rounded-2xl border border-stone-200/80 bg-white hover:border-indigo-900/25 hover:shadow-sm p-5 transition space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 border border-indigo-200/60 text-indigo-900">
                              {shortenHex(item.category_id, 10, 4)}
                            </span>
                            {projectName && (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-700">
                                {projectName}
                              </span>
                            )}
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${pill.className}`}
                            >
                              {pill.label}
                            </span>
                          </div>
                          <div
                            className="text-sm font-medium text-stone-900 truncate pt-1"
                            title={item.ipfs_metadata_uri}
                          >
                            {item.ipfs_metadata_uri}
                          </div>
                          {item.rejection_reason && (
                            <div className="text-xs text-rose-700 bg-rose-50/70 rounded-lg px-2.5 py-1.5 mt-1">
                              Rejection reason: {item.rejection_reason}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-editorial text-lg font-bold text-indigo-950 tabular-nums">
                            +{Number(item.calculated_reputation).toLocaleString()} REP
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400 font-mono pt-2 border-t border-stone-100">
                        <span>{shortenHex(item.contributor_address)}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="mr-1">{formatDate(item.submitted_at)}</span>
                          {canReview && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(null);
                                  setReviewingId(reviewingId === item.id ? null : item.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-900 text-white text-[11px] font-sans font-medium"
                              >
                                <Check className="w-3 h-3" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewingId(null);
                                  setRejectingId(rejectingId === item.id ? null : item.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-sans font-medium hover:bg-rose-100"
                              >
                                <XCircle className="w-3 h-3" />
                                Reject
                              </button>
                            </>
                          )}
                          {canFinalize && (
                            <button
                              type="button"
                              disabled={isWriting || reviewMutation.isPending}
                              onClick={() => handleFinalize(item.id, item.onchain_id)}
                              className="px-2.5 py-1 rounded-full border border-emerald-700/30 bg-emerald-50 text-emerald-800 text-[11px] font-sans font-medium hover:bg-emerald-100"
                            >
                              Finalize &amp; Mint
                            </button>
                          )}
                        </div>
                      </div>

                      {reviewingId === item.id && (
                        <div className="pt-3 border-t border-stone-100 flex flex-wrap items-end gap-2">
                          <div>
                            <label className="block text-[10px] text-stone-500">
                              Quality (bps)
                            </label>
                            <input
                              type="text"
                              value={qualityBps}
                              onChange={(e) => setQualityBps(e.target.value)}
                              className="w-24 bg-[#f7f6f2] border border-stone-200 rounded-lg px-2 py-1 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-stone-500">
                              Impact (bps)
                            </label>
                            <input
                              type="text"
                              value={impactBps}
                              onChange={(e) => setImpactBps(e.target.value)}
                              className="w-24 bg-[#f7f6f2] border border-stone-200 rounded-lg px-2 py-1 text-xs font-mono"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={isWriting || reviewMutation.isPending}
                            onClick={() => handleApprove(item.id, item.onchain_id)}
                            className="px-3.5 py-1.5 rounded-full bg-indigo-900 text-white text-xs font-medium"
                          >
                            Confirm Approve
                          </button>
                        </div>
                      )}

                      {rejectingId === item.id && (
                        <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Reason for rejection (e.g. duplicate PR, failing tests)..."
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            className="flex-1 min-w-[200px] bg-[#f7f6f2] border border-rose-200 rounded-lg px-3 py-1.5 text-xs text-stone-900"
                          />
                          <button
                            type="button"
                            disabled={reviewMutation.isPending}
                            onClick={() => handleReject(item.id)}
                            className="px-3.5 py-1.5 rounded-full bg-rose-700 hover:bg-rose-800 text-white text-xs font-medium"
                          >
                            Confirm Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Submission / Admin Category Card */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          {isAdmin && (
            <div className="flex items-center gap-1 bg-[#f7f6f2] border border-stone-200/80 p-1 rounded-full">
              <button
                type="button"
                onClick={() => setRightTab("submit")}
                className={`flex-1 py-1.5 rounded-full text-xs font-medium transition ${
                  rightTab === "submit"
                    ? "bg-indigo-900 text-white shadow-sm"
                    : "text-stone-600"
                }`}
              >
                New PR / Submission
              </button>
              <button
                type="button"
                onClick={() => setRightTab("category")}
                className={`flex-1 py-1.5 rounded-full text-xs font-medium transition ${
                  rightTab === "category"
                    ? "bg-indigo-900 text-white shadow-sm"
                    : "text-stone-600"
                }`}
              >
                Admin: Add Category
              </button>
            </div>
          )}

          {rightTab === "submit" ? (
            <>
              <div>
                <h2 className="font-editorial text-2xl font-bold text-stone-900">
                  Submit PR / Work
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  Link your PR to an active project and record it for review.
                </p>
              </div>

              <form className="space-y-4" onSubmit={handleSubmit}>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Project
                  </label>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedProjectId(nextId);
                      const proj = (projectsQuery.data ?? []).find((p) => p.id === nextId);
                      if (proj?.category_id) {
                        setCategoryInput(proj.category_id);
                      }
                    }}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800"
                  >
                    <option value="">General / Unassigned</option>
                    {(projectsQuery.data ?? [])
                      .filter((p) => p.status === "active")
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>

                {selectedProjectId && projectPullsQuery.data && projectPullsQuery.data.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-stone-500">
                      Pick PR from Linked GitHub Repo
                    </label>
                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                      {projectPullsQuery.data.map((pr) => {
                        const isMine =
                          myProfileQuery.data?.github_username?.toLowerCase() ===
                          pr.author_login.toLowerCase();
                        return (
                          <button
                            key={pr.number}
                            type="button"
                            onClick={() => {
                              setEvidenceUrl(pr.html_url);
                              setMetadataUri(`PR #${pr.number}: ${pr.title}`);
                            }}
                            className="w-full text-left p-2 rounded-xl bg-[#f7f6f2] hover:bg-indigo-50/60 border border-stone-200/80 transition flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex items-center gap-1.5">
                              <GitPullRequest className="w-3.5 h-3.5 text-indigo-800 shrink-0" />
                              <span className="text-xs font-mono text-stone-800 truncate">
                                #{pr.number} {pr.title}
                              </span>
                            </div>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0 ${
                                isMine
                                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  : "bg-stone-100 text-stone-500"
                              }`}
                            >
                              @{pr.author_login}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-2">
                    Category ID
                  </label>
                  <input
                    type="text"
                    placeholder="Enter category ID or bytes32..."
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value)}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
                  />
                  {registryAddress && categoryQuery.data && (
                    <div className="mt-2 px-3.5 py-2 rounded-xl bg-[#f7f6f2] border border-stone-200/80 text-xs text-stone-600 flex items-center justify-between">
                      {categoryQuery.data.isActive ? (
                        <>
                          <span className="font-medium text-stone-900">
                            {categoryQuery.data.name}
                          </span>
                          <span className="font-mono tabular-nums text-indigo-900">
                            {formatEther(categoryQuery.data.baseReward)}–
                            {formatEther(categoryQuery.data.maxRewardCap)} REP
                          </span>
                        </>
                      ) : (
                        <span className="text-amber-700">Category not active on-chain</span>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    PR URL / Commit Hash
                  </label>
                  <input
                    type="text"
                    placeholder="https://github.com/meritdao/protocol/pull/85"
                    value={evidenceUrl}
                    onChange={(e) => setEvidenceUrl(e.target.value)}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
                  />
                  {evidenceBytes32 && (
                    <div className="mt-1.5 flex items-center gap-1 text-[11px] font-mono text-stone-400">
                      <Hash className="w-3 h-3 shrink-0" />
                      <span className="truncate">{evidenceBytes32}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Summary / Metadata URI
                  </label>
                  <input
                    type="text"
                    placeholder="ipfs://Qm... or PR summary"
                    value={metadataUri}
                    onChange={(e) => setMetadataUri(e.target.value)}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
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
                      ? `Confirmed in block #${receiptQuery.data.blockNumber.toString()}`
                      : `Tx submitted: ${shortenHex(txHash)}`}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isWriting || receiptQuery.isLoading || createContribMutation.isPending}
                  className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
                >
                  <span>
                    {createContribMutation.isPending
                      ? "Saving..."
                      : isWriting
                        ? "Confirm in Wallet..."
                        : "Submit Contribution"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            <form className="space-y-4" onSubmit={handleRegisterCategory}>
              <div>
                <h2 className="font-editorial text-2xl font-bold text-stone-900">
                  Register Category
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  Admin-only action on <code className="font-mono">ContributionRegistry</code>.
                </p>
              </div>
              <input
                type="text"
                placeholder="Category Key (e.g. CAT_RESEARCH)"
                value={newCatId}
                onChange={(e) => setNewCatId(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm font-mono"
              />
              <input
                type="text"
                placeholder="Display Name (e.g. Protocol Research)"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Base REP (500)"
                  value={newCatBase}
                  onChange={(e) => setNewCatBase(e.target.value)}
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                />
                <input
                  type="text"
                  placeholder="Max Cap REP (3000)"
                  value={newCatCap}
                  onChange={(e) => setNewCatCap(e.target.value)}
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={isWriting}
                className="w-full bg-indigo-900 hover:bg-indigo-800 text-white font-medium py-3 rounded-full transition text-sm"
              >
                Register Category
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
