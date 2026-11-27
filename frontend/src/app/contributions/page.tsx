"use client";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useAccount,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatEther, isHex, keccak256, parseAbi, toHex } from "viem";
import { Search, ArrowRight, Hash } from "lucide-react";
import { fetchContributions, type ContributionStatus } from "@/lib/api";
import { protocolConfig } from "@/lib/config";

const contributionRegistryAbi = parseAbi([
  "function submitContribution(bytes32 categoryId, bytes32 evidenceHash, string metadataURI) external returns (bytes32)",
  "function getCategory(bytes32 categoryId) external view returns ((bytes32 id, string name, uint256 baseReward, uint256 minQualityBps, uint256 maxQualityBps, uint256 minImpactBps, uint256 maxImpactBps, uint256 maxRewardCap, bool isActive))",
]);

const membershipRegistryAbi = parseAbi([
  "function isMemberActive(address account) external view returns (bool)",
]);

const QUICK_CATEGORIES = ["CAT_DEV", "CAT_SEC", "CAT_GOV", "CAT_DOC", "CAT_COMM"];
const STATUS_FILTERS: Array<{ value: "all" | ContributionStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "challenged", label: "Challenged" },
  { value: "rejected", label: "Rejected" },
];

function toBytes32Id(input: string): `0x${string}` {
  const trimmed = input.trim();
  if (isHex(trimmed) && trimmed.length === 66) {
    return trimmed;
  }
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
  const [categoryInput, setCategoryInput] = useState("CAT_DEV");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [metadataUri, setMetadataUri] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ContributionStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const { address, isConnected } = useAccount();
  const registryAddress = protocolConfig.contracts.contributionRegistry;
  const membershipAddress = protocolConfig.contracts.membershipRegistry;

  const trimmedCategory = categoryInput.trim();
  const categoryBytes32 = trimmedCategory ? toBytes32Id(trimmedCategory) : undefined;
  const evidenceBytes32 = evidenceUrl.trim() ? toBytes32Id(evidenceUrl.trim()) : undefined;

  const categoryQuery = useReadContract({
    address: registryAddress,
    abi: contributionRegistryAbi,
    functionName: "getCategory",
    args: categoryBytes32 ? [categoryBytes32] : undefined,
    query: { enabled: Boolean(registryAddress && categoryBytes32) },
  });

  const memberActiveQuery = useReadContract({
    address: membershipAddress,
    abi: membershipRegistryAbi,
    functionName: "isMemberActive",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(membershipAddress && address) },
  });

  const contributionsQuery = useQuery({
    queryKey: ["contributions"],
    queryFn: () => fetchContributions(1, 50),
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

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!trimmedCategory) {
      setFormError("Category ID or bytes32 hash is required.");
      return;
    }
    if (!evidenceUrl.trim()) {
      setFormError("Evidence URL or commit hash is required.");
      return;
    }
    if (!metadataUri.trim()) {
      setFormError("Metadata URI (e.g. ipfs://...) is required.");
      return;
    }
    if (!isConnected) {
      setFormError("Connect your wallet to submit on-chain.");
      return;
    }
    if (!registryAddress) {
      setFormError(
        "ContributionRegistry address is not configured. Set NEXT_PUBLIC_CONTRIBUTION_REGISTRY_ADDRESS."
      );
      return;
    }

    writeContract({
      address: registryAddress,
      abi: contributionRegistryAbi,
      functionName: "submitContribution",
      args: [toBytes32Id(trimmedCategory), toBytes32Id(evidenceUrl.trim()), metadataUri.trim()],
    });
  }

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
            Contributions
          </h1>
          <p className="text-base text-stone-600">
            Publish verifiable proof of work to the registry and follow each attestation through its 48-hour challenge window.
          </p>
        </div>

        {isConnected && membershipAddress && (
          <div
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium self-start sm:self-auto ${
              memberActiveQuery.data
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-amber-50 text-amber-800 border border-amber-200"
            }`}
          >
            {memberActiveQuery.data
              ? "Active Member"
              : "Wallet Not Registered"}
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
              Unable to reach indexer API ({protocolConfig.apiUrl}). Start{" "}
              <code className="font-mono">reputation-api</code> to view indexed contributions.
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
                return (
                  <div key={item.id} className="relative">
                    <span className="absolute -left-[29px] top-4 w-2.5 h-2.5 rounded-full bg-indigo-800/60 border-2 border-[#f7f6f2]" />
                    <div className="rounded-2xl border border-stone-200/80 bg-white hover:border-indigo-900/25 hover:shadow-sm p-5 transition space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 border border-indigo-200/60 text-indigo-900">
                              {shortenHex(item.category_id, 10, 4)}
                            </span>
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
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-editorial text-lg font-bold text-indigo-950 tabular-nums">
                            +{Number(item.calculated_reputation).toLocaleString()} REP
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-stone-400 font-mono pt-2 border-t border-stone-100">
                        <span>{shortenHex(item.contributor_address)}</span>
                        <span>{formatDate(item.submitted_at)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Floating Editorial Submission Card */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              New Submission
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Sign and record a contribution on{" "}
              <code className="font-mono">ContributionRegistry</code>.
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-2">
                Category
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {QUICK_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryInput(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-mono transition border ${
                      trimmedCategory === cat
                        ? "bg-indigo-900 text-white border-indigo-900 shadow-sm"
                        : "bg-stone-50 text-stone-700 border-stone-200/80 hover:border-stone-300"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <input
                type="text"
                placeholder="e.g. CAT_DEV or 0x..."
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
              <label className="block text-xs font-medium text-stone-700 mb-2">
                Evidence URL / Commit Hash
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
              <label className="block text-xs font-medium text-stone-700 mb-2">
                Metadata URI
              </label>
              <input
                type="text"
                placeholder="ipfs://Qm..."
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
              disabled={isWriting || receiptQuery.isLoading}
              className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
            >
              <span>
                {isWriting
                  ? "Confirm in Wallet..."
                  : receiptQuery.isLoading
                    ? "Waiting for Confirmation..."
                    : "Sign & Submit"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
