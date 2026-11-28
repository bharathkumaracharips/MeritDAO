"use client";

import { useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useWriteContract } from "wagmi";
import { keccak256, parseAbi, parseEther, toHex } from "viem";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Landmark,
  UserCheck,
} from "lucide-react";
import {
  applyForFeature,
  createProjectFeature,
  fetchFeatureApplications,
  fetchProjectById,
  fetchProjectFeatures,
  resolveFeature,
  selectFeatureBuilder,
  submitFeaturePr,
  type ProjectFeature,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";

const treasuryEscrowAbi = parseAbi([
  "function fundFeatureBounty(bytes32 featureId) external payable",
  "function settleFeatureBounty(bytes32 featureId, address recipient) external",
  "function refundFeatureBounty(bytes32 featureId) external",
]);

const DIFFICULTY_REP: Record<string, { rep: string; slash: string; label: string }> = {
  easy: { rep: "150", slash: "50", label: "Easy" },
  medium: { rep: "400", slash: "150", label: "Medium" },
  hard: { rep: "850", slash: "350", label: "Hard" },
  critical: { rep: "1,500", slash: "650", label: "Critical" },
};

function shortenAddress(address: string): string {
  if (!address || address.length <= 12) return address || "—";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatEth(value: string): string {
  const num = Number(value);
  return Number.isNaN(num) ? value : String(num);
}

function FeatureCard({
  feature,
  projectStatus,
  isOwner,
  isAdmin,
  myAddress,
  isConnected,
}: {
  feature: ProjectFeature;
  projectStatus: string;
  isOwner: boolean;
  isAdmin: boolean;
  myAddress?: string;
  isConnected: boolean;
}) {
  const [pitch, setPitch] = useState("");
  const [prUrl, setPrUrl] = useState("");
  const [showApplicants, setShowApplicants] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { writeContractAsync, isPending: isSettling } = useWriteContract();
  const treasuryAddress = protocolConfig.contracts.daoTreasury;

  const applicationsQuery = useQuery({
    queryKey: ["feature-applications", feature.id],
    queryFn: () => fetchFeatureApplications(feature.id),
    enabled: showApplicants || feature.status === "open_for_applications",
  });

  const applyMutation = useMutation({
    mutationFn: (payload: { applicant_address: string; pitch: string }) =>
      applyForFeature(feature.id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feature-applications", feature.id] });
      setPitch("");
    },
  });

  const selectMutation = useMutation({
    mutationFn: (applicationId: string) => selectFeatureBuilder(feature.id, applicationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-features", feature.project_id] });
      queryClient.invalidateQueries({ queryKey: ["feature-applications", feature.id] });
    },
  });

  const submitPrMutation = useMutation({
    mutationFn: (url: string) => submitFeaturePr(feature.id, url),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-features", feature.project_id] });
      setPrUrl("");
    },
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      action,
      settlementTxHash,
    }: {
      action: "complete" | "slash" | "cancel_compensate" | "cancel_refund";
      settlementTxHash?: string;
    }) => resolveFeature(feature.id, action, settlementTxHash),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-features", feature.project_id] });
    },
  });

  async function handleSettleOrSlash(
    action: "complete" | "slash" | "cancel_compensate" | "cancel_refund"
  ) {
    setActionError(null);
    let txHash: string | undefined;

    if (feature.escrow_funded && treasuryAddress) {
      try {
        const featureKey = keccak256(toHex(feature.id));
        if (
          (action === "complete" || action === "cancel_compensate") &&
          feature.assigned_address
        ) {
          txHash = await writeContractAsync({
            address: treasuryAddress,
            abi: treasuryEscrowAbi,
            functionName: "settleFeatureBounty",
            args: [featureKey, feature.assigned_address as `0x${string}`],
          });
        } else if (action === "slash" || action === "cancel_refund") {
          txHash = await writeContractAsync({
            address: treasuryAddress,
            abi: treasuryEscrowAbi,
            functionName: "refundFeatureBounty",
            args: [featureKey],
          });
        }
      } catch (err) {
        setActionError((err as Error).message);
        return;
      }
    }

    resolveMutation.mutate({ action, settlementTxHash: txHash });
  }

  const isAssignedToMe =
    Boolean(myAddress && feature.assigned_address) &&
    myAddress!.toLowerCase() === feature.assigned_address!.toLowerCase();

  const alreadyApplied = (applicationsQuery.data ?? []).some(
    (a) => myAddress && a.applicant_address.toLowerCase() === myAddress.toLowerCase()
  );

  const diffInfo = DIFFICULTY_REP[feature.difficulty] ?? DIFFICULTY_REP.medium;

  return (
    <div className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase bg-indigo-50 text-indigo-900 border border-indigo-200/60">
              {diffInfo.label}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-700 capitalize">
              {feature.status.replace(/_/g, " ")}
            </span>
            {feature.escrow_funded && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                <Landmark className="w-3 h-3" />
                {feature.settlement_tx_hash ? "Instant Settled" : "Escrow in Treasury"}
              </span>
            )}
          </div>
          <h3 className="font-editorial text-2xl font-bold text-stone-900">
            {feature.title}
          </h3>
        </div>

        <div className="text-left sm:text-right shrink-0">
          <div className="font-editorial text-xl font-bold text-indigo-950 tabular-nums">
            {formatEth(feature.bounty_amount)} ETH
          </div>
          <div className="text-xs font-mono text-emerald-800">
            +{feature.auto_reputation} REP (auto)
          </div>
          <div className="text-[11px] font-mono text-rose-700">
            -{feature.slash_penalty} REP slash if late
          </div>
        </div>
      </div>

      <p className="text-sm text-stone-600 leading-relaxed">{feature.requirements}</p>

      <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-stone-500 pt-2 border-t border-stone-100">
        <span className="inline-flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" />
          Timeline: {feature.deadline_days} days
        </span>
        {feature.due_at && (
          <span>Due: {new Date(feature.due_at).toLocaleString()}</span>
        )}
        {feature.assigned_address && (
          <span>Builder: {shortenAddress(feature.assigned_address)}</span>
        )}
      </div>

      {/* Selection Round */}
      {feature.status === "open_for_applications" && (
        <div className="space-y-4 pt-3 border-t border-stone-100">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-stone-700">
              Selection Round ({applicationsQuery.data?.length ?? 0} applicants)
            </span>
            <button
              type="button"
              onClick={() => setShowApplicants(!showApplicants)}
              className="text-xs font-mono text-indigo-900 hover:underline"
            >
              {showApplicants ? "Hide Applicants" : "View Applicants"}
            </button>
          </div>

          {!isOwner && isConnected && myAddress && !alreadyApplied && (
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Pitch your approach & timeline..."
                value={pitch}
                onChange={(e) => setPitch(e.target.value)}
                className="flex-1 bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2 text-xs text-stone-900"
              />
              <button
                type="button"
                disabled={applyMutation.isPending || !pitch.trim()}
                onClick={() =>
                  applyMutation.mutate({ applicant_address: myAddress, pitch: pitch.trim() })
                }
                className="px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-medium shrink-0"
              >
                {applyMutation.isPending ? "Applying..." : "Apply to Build"}
              </button>
            </div>
          )}

          {alreadyApplied && (
            <div className="text-xs text-emerald-800 bg-emerald-50 rounded-xl px-3 py-2">
              You have applied for this feature. Awaiting project owner selection.
            </div>
          )}

          {(showApplicants || isOwner) &&
            applicationsQuery.data &&
            applicationsQuery.data.length > 0 && (
              <div className="space-y-2">
                {applicationsQuery.data.map((app) => (
                  <div
                    key={app.id}
                    className="p-3 rounded-2xl bg-[#f7f6f2] border border-stone-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="font-semibold text-stone-900">
                          {shortenAddress(app.applicant_address)}
                        </span>
                        {app.applicant_social_handle && (
                          <span className="text-stone-500">
                            @{app.applicant_social_handle}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-900">
                          {app.applicant_rep_snapshot} REP
                        </span>
                      </div>
                      <p className="text-xs text-stone-600">{app.pitch}</p>
                    </div>
                    {isOwner && (
                      <button
                        type="button"
                        disabled={selectMutation.isPending}
                        onClick={() => selectMutation.mutate(app.id)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium shrink-0"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Select Builder
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
        </div>
      )}

      {/* In Progress: Builder PR Submission */}
      {feature.status === "in_progress" && (
        <div className="space-y-3 pt-3 border-t border-stone-100">
          {isAssignedToMe && (
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Paste PR URL (https://github.com/.../pull/12)"
                value={prUrl}
                onChange={(e) => setPrUrl(e.target.value)}
                className="flex-1 bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2 text-xs font-mono text-stone-900"
              />
              <button
                type="button"
                disabled={submitPrMutation.isPending || !prUrl.trim()}
                onClick={() => submitPrMutation.mutate(prUrl.trim())}
                className="px-4 py-2 rounded-full bg-indigo-900 text-white text-xs font-medium shrink-0"
              >
                Submit Deliverable PR
              </button>
            </div>
          )}

          {projectStatus === "deletion_requested" &&
            isAdmin &&
            ["in_progress", "submitted", "admin_verified", "challenged", "disputed"].includes(
              feature.status
            ) && (
              <div className="rounded-2xl bg-orange-50 border border-orange-200/80 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-orange-950">
                  Admin Cancellation Settlement (Builder REP is protected)
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={resolveMutation.isPending || isSettling}
                    onClick={() => handleSettleOrSlash("cancel_compensate")}
                    className="px-3.5 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
                  >
                    Pay Builder &amp; Mint REP (No Slash)
                  </button>
                  <button
                    type="button"
                    disabled={resolveMutation.isPending || isSettling}
                    onClick={() => handleSettleOrSlash("cancel_refund")}
                    className="px-3.5 py-1.5 rounded-full border border-orange-300 bg-white hover:bg-orange-100 text-orange-900 text-xs font-medium"
                  >
                    Refund Owner (No Slash)
                  </button>
                </div>
              </div>
            )}

          {(isOwner || isAdmin) && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={resolveMutation.isPending || isSettling}
                onClick={() => handleSettleOrSlash("slash")}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium hover:bg-rose-100"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Slash Missed Deadline (-{feature.slash_penalty} REP)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Submitted PR: Owner / Admin Verification & Payout or Slash */}
      {feature.status === "submitted" && (
        <div className="space-y-3 pt-3 border-t border-stone-100">
          {feature.pr_url && (
            <a
              href={feature.pr_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-indigo-900 hover:underline"
            >
              <span>Submitted PR: {feature.pr_url}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {projectStatus === "deletion_requested" &&
            isAdmin &&
            ["in_progress", "submitted", "admin_verified", "challenged", "disputed"].includes(
              feature.status
            ) && (
              <div className="rounded-2xl bg-orange-50 border border-orange-200/80 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-orange-950">
                  Admin Cancellation Settlement (Builder REP is protected)
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={resolveMutation.isPending || isSettling}
                    onClick={() => handleSettleOrSlash("cancel_compensate")}
                    className="px-3.5 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
                  >
                    Pay Builder &amp; Mint REP (No Slash)
                  </button>
                  <button
                    type="button"
                    disabled={resolveMutation.isPending || isSettling}
                    onClick={() => handleSettleOrSlash("cancel_refund")}
                    className="px-3.5 py-1.5 rounded-full border border-orange-300 bg-white hover:bg-orange-100 text-orange-900 text-xs font-medium"
                  >
                    Refund Owner (No Slash)
                  </button>
                </div>
              </div>
            )}

          {(isOwner || isAdmin) && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={resolveMutation.isPending || isSettling}
                onClick={() => handleSettleOrSlash("complete")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isSettling
                  ? "Settling in MetaMask..."
                  : `Approve & Instant Settle (${formatEth(feature.bounty_amount)} ETH + ${feature.auto_reputation} REP)`}
              </button>
              <button
                type="button"
                disabled={resolveMutation.isPending || isSettling}
                onClick={() => handleSettleOrSlash("slash")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Reject &amp; Slash (-{feature.slash_penalty} REP)
              </button>
            </div>
          )}
          {actionError && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
              {actionError}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;

  const [title, setTitle] = useState("");
  const [requirements, setRequirements] = useState("");
  const [difficulty, setDifficulty] = useState("medium");
  const [bountyAmount, setBountyAmount] = useState("0.1");
  const [deadlineDays, setDeadlineDays] = useState("7");
  const [formError, setFormError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { address, isConnected, isAdmin } = useProtocolRoles();
  const { writeContractAsync, isPending: isFundingEscrow } = useWriteContract();
  const treasuryAddress = protocolConfig.contracts.daoTreasury;

  const projectQuery = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => fetchProjectById(projectId),
    enabled: Boolean(projectId),
  });

  const featuresQuery = useQuery({
    queryKey: ["project-features", projectId],
    queryFn: () => fetchProjectFeatures(projectId),
    enabled: Boolean(projectId),
  });

  const createFeatureMutation = useMutation({
    mutationFn: (payload: Parameters<typeof createProjectFeature>[1]) =>
      createProjectFeature(projectId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-features", projectId] });
      setTitle("");
      setRequirements("");
    },
  });

  const project = projectQuery.data;
  const isOwner = Boolean(
    address &&
      project &&
      (project.creator_address.toLowerCase() === address.toLowerCase() ||
        project.lead_address.toLowerCase() === address.toLowerCase())
  );

  async function handleAddFeature(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!project) return;
    if (!title.trim() || !requirements.trim()) {
      setFormError("Feature title and requirements are required.");
      return;
    }

    const val = Number(bountyAmount);
    const minB = Number(project.min_bounty_eth);
    const maxB = Number(project.max_bounty_eth);
    if (Number.isNaN(val) || val < minB || val > maxB) {
      setFormError(`Bounty must be between ${minB} and ${maxB} ETH.`);
      return;
    }

    if (!treasuryAddress) {
      setFormError("DAOTreasury address is not configured.");
      return;
    }

    const newFeatureId = crypto.randomUUID();
    const featureKey = keccak256(toHex(newFeatureId));

    let escrowTxHash: string;
    try {
      escrowTxHash = await writeContractAsync({
        address: treasuryAddress,
        abi: treasuryEscrowAbi,
        functionName: "fundFeatureBounty",
        args: [featureKey],
        value: parseEther(bountyAmount.trim()),
      });
    } catch (err) {
      setFormError((err as Error).message);
      return;
    }

    createFeatureMutation.mutate({
      id: newFeatureId,
      title: title.trim(),
      requirements: requirements.trim(),
      difficulty,
      bounty_amount: bountyAmount.trim(),
      deadline_days: Math.max(1, Number(deadlineDays) || 7),
      escrow_funded: true,
      escrow_tx_hash: escrowTxHash,
    });
  }

  const preview = DIFFICULTY_REP[difficulty] ?? DIFFICULTY_REP.medium;

  return (
    <div className="space-y-10">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-xs font-mono text-stone-500 hover:text-indigo-900"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Projects
      </Link>

      {projectQuery.isLoading ? (
        <div className="py-12 text-center text-sm text-stone-400">Loading project...</div>
      ) : !project ? (
        <div className="py-12 text-center text-sm text-rose-700">Project not found.</div>
      ) : (
        <>
          <div className="border-b border-stone-200/80 pb-8 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
                {project.name}
              </h1>
              <span className="px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                {project.status}
              </span>
            </div>
            <p className="text-base text-stone-600 max-w-3xl">{project.description}</p>
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-stone-500">
              <span>
                Bounty Bounds: {formatEth(project.min_bounty_eth)}–{formatEth(project.max_bounty_eth)} ETH
              </span>
              <span>Owner: {shortenAddress(project.creator_address || project.lead_address)}</span>
              {project.repo_url && (
                <a
                  href={project.repo_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-900 hover:underline"
                >
                  {project.repo_url}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          {project.status === "deletion_requested" && (
            <div className="rounded-2xl bg-orange-50 border border-orange-200/80 p-5 space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-orange-900">
                Project Deletion Requested
              </div>
              <p className="text-sm text-orange-950">
                {project.deletion_reason || "Owner requested cancellation."} Active builders must be settled or refunded by Admin (without slashing builder REP) before this project can be archived.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            {/* Left: Features List */}
            <div className={`${isOwner || isAdmin ? "lg:col-span-7" : "lg:col-span-12"} space-y-6`}>
              <h2 className="font-editorial text-2xl font-bold text-stone-900">
                Features &amp; Selection Rounds
              </h2>
              {featuresQuery.isLoading ? (
                <div className="text-sm text-stone-400">Loading features...</div>
              ) : (featuresQuery.data ?? []).length === 0 ? (
                <div className="rounded-2xl bg-white border border-stone-200/80 p-8 text-center text-sm text-stone-500">
                  No features listed yet. {isOwner ? "Add a feature requirement on the right." : ""}
                </div>
              ) : (
                <div className="space-y-5">
                  {(featuresQuery.data ?? []).map((f) => (
                    <FeatureCard
                      key={f.id}
                      feature={f}
                      projectStatus={project.status}
                      isOwner={isOwner}
                      isAdmin={isAdmin}
                      myAddress={address}
                      isConnected={isConnected}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Right: Add Feature Card (strictly Project Owner / Admin only) */}
          {(isOwner || isAdmin) && (
            <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-5">
              <div>
                <h2 className="font-editorial text-2xl font-bold text-stone-900">
                  Add Feature Requirement
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  Reputation and slash penalties are calculated automatically by MeritDAO based on difficulty.
                </p>
              </div>

              <form className="space-y-4" onSubmit={handleAddFeature}>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Feature Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Implement OAuth2 Wallet Recovery"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1.5">
                      Difficulty
                    </label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value)}
                      className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-2.5 py-2 text-xs font-mono"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1.5">
                      Bounty (ETH)
                    </label>
                    <input
                      type="text"
                      value={bountyAmount}
                      onChange={(e) => setBountyAmount(e.target.value)}
                      className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1.5">
                      Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={deadlineDays}
                      onChange={(e) => setDeadlineDays(e.target.value)}
                      className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                {/* Read-only Software-Calculated REP Preview */}
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200/70 flex items-center justify-between text-xs font-mono">
                  <span className="text-indigo-950">
                    Auto REP: <strong>+{preview.rep} REP</strong>
                  </span>
                  <span className="text-rose-700">
                    Late Slash: <strong>-{preview.slash} REP</strong>
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Acceptance Criteria &amp; Requirements
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Define exact deliverables and tests required..."
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900"
                  />
                </div>

                {(formError || createFeatureMutation.error) && (
                  <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
                    {formError || (createFeatureMutation.error as Error)?.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={createFeatureMutation.isPending || isFundingEscrow}
                  className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm"
                >
                  <span>
                    {isFundingEscrow
                      ? `Depositing ${bountyAmount} ETH to Treasury...`
                      : createFeatureMutation.isPending
                        ? "Publishing Feature..."
                        : `Pay ${bountyAmount} ETH Escrow & List Feature`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
