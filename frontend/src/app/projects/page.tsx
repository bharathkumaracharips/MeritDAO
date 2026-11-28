"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useWriteContract } from "wagmi";
import { keccak256, parseAbi, parseEther, toHex } from "viem";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  ExternalLink,
  FolderGit2,
  Layers,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  createProject,
  createProjectFeature,
  deleteProject,
  fetchProjectFeatures,
  fetchProjects,
  moderateProject,
  requestProjectDeletion,
  resolveProjectDeletion,
  type Project,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";

const treasuryEscrowAbi = parseAbi([
  "function fundFeatureBounty(bytes32 featureId) external payable",
]);

const projectProofTreeAbi = parseAbi([
  "function registerProjectRoot(bytes32 projectId, address owner, bytes32[] initialFeatureIds) external",
  "function approveProjectRoot(bytes32 projectId) external",
]);

interface FeatureDraft {
  id: string;
  title: string;
  difficulty: "easy" | "medium" | "hard" | "critical";
  bounty_amount: string;
  deadline_days: number;
  requirements: string;
}

const DIFFICULTY_META: Record<
  FeatureDraft["difficulty"],
  { label: string; rep: string; repNum: number; slash: string; tone: string }
> = {
  easy: {
    label: "Easy",
    rep: "+150 REP",
    repNum: 150,
    slash: "-50 REP",
    tone: "text-emerald-800 bg-emerald-50 border-emerald-200",
  },
  medium: {
    label: "Medium",
    rep: "+400 REP",
    repNum: 400,
    slash: "-150 REP",
    tone: "text-indigo-900 bg-indigo-50 border-indigo-200",
  },
  hard: {
    label: "Hard",
    rep: "+850 REP",
    repNum: 850,
    slash: "-350 REP",
    tone: "text-amber-900 bg-amber-50 border-amber-200",
  },
  critical: {
    label: "Critical",
    rep: "+1,500 REP",
    repNum: 1500,
    slash: "-650 REP",
    tone: "text-rose-900 bg-rose-50 border-rose-200",
  },
};

function shortenAddress(address: string): string {
  if (!address || address.length <= 12) return address || "Unassigned";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "published":
    case "active":
      return {
        label: "Published",
        className: "bg-emerald-50 text-emerald-800 border-emerald-200/70",
      };
    case "pending_approval":
      return {
        label: "Pending Admin Approval",
        className: "bg-amber-50 text-amber-800 border-amber-200/70",
      };
    case "rejected":
      return {
        label: "Rejected",
        className: "bg-rose-50 text-rose-800 border-rose-200/70",
      };
    case "deletion_requested":
      return {
        label: "Deletion Requested",
        className: "bg-orange-50 text-orange-800 border-orange-200/80",
      };
    case "archived":
      return {
        label: "Archived",
        className: "bg-stone-100 text-stone-500 border-stone-200",
      };
    default:
      return {
        label: status,
        className: "bg-stone-100 text-stone-600 border-stone-200",
      };
  }
}

function getFeatureStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "open_for_applications":
      return {
        label: "Open",
        className: "bg-indigo-50 text-indigo-900 border-indigo-200/70",
      };
    case "in_progress":
      return {
        label: "In Progress",
        className: "bg-amber-50 text-amber-800 border-amber-200/70",
      };
    case "submitted":
      return {
        label: "PR Submitted",
        className: "bg-sky-50 text-sky-800 border-sky-200/70",
      };
    case "completed":
      return {
        label: "Completed",
        className: "bg-emerald-50 text-emerald-800 border-emerald-200/70",
      };
    case "slashed":
      return {
        label: "Slashed",
        className: "bg-rose-50 text-rose-800 border-rose-200/70",
      };
    default:
      return {
        label: status.replaceAll("_", " "),
        className: "bg-stone-100 text-stone-600 border-stone-200",
      };
  }
}

function ProjectListCard({
  project,
  isAdmin,
  currentAddress,
  token,
  onDelete,
  onChanged,
}: {
  project: Project;
  isAdmin: boolean;
  currentAddress?: string;
  token?: string;
  onDelete: (id: string) => void;
  onChanged: () => void;
}) {
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cardError, setCardError] = useState<string | null>(null);
  const [isRequestingCancel, setIsRequestingCancel] = useState(false);

  const badge = getStatusBadge(project.status);
  const featuresQuery = useQuery({
    queryKey: ["project-features", project.id],
    queryFn: () => fetchProjectFeatures(project.id),
  });
  const features = featuresQuery.data ?? [];
  const hasActiveWork = features.some((f) =>
    ["in_progress", "submitted", "admin_verified", "challenged", "disputed"].includes(
      f.status
    )
  );
  const isOwner = Boolean(
    currentAddress &&
      (project.creator_address.toLowerCase() === currentAddress.toLowerCase() ||
        project.lead_address.toLowerCase() === currentAddress.toLowerCase())
  );
  const canManage = isAdmin || isOwner;

  async function handleRequestDeletion() {
    if (!token || !cancelReason.trim()) return;
    setCardError(null);
    setIsRequestingCancel(true);
    try {
      await requestProjectDeletion(project.id, cancelReason.trim(), token);
      setShowCancelForm(false);
      setCancelReason("");
      onChanged();
    } catch (err) {
      setCardError((err as Error).message);
    } finally {
      setIsRequestingCancel(false);
    }
  }

  return (
    <div className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial hover:-translate-y-0.5 hover:shadow-md transition space-y-5 flex flex-col justify-between">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-indigo-800 shrink-0" />
              <h3 className="font-editorial text-2xl font-bold text-stone-900">
                {project.name}
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>
            <div className="text-xs font-mono text-stone-400">
              Creator: {shortenAddress(project.creator_address || project.lead_address)}
            </div>
          </div>

          {canManage && project.status !== "deletion_requested" && project.status !== "archived" && (
            <button
              type="button"
              title={
                hasActiveWork
                  ? "Builders are active — request Admin-moderated deletion"
                  : "Delete project"
              }
              onClick={() => {
                if (hasActiveWork) {
                  setShowCancelForm((v) => !v);
                } else {
                  onDelete(project.id);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-stone-200/80 bg-white hover:bg-rose-50 hover:text-rose-700 text-stone-500 text-[11px] font-medium transition shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{hasActiveWork ? "Request Cancel" : "Delete"}</span>
            </button>
          )}
        </div>

        <p className="text-sm text-stone-600 leading-relaxed">{project.description}</p>

        {project.deletion_reason && (
          <div className="text-xs text-orange-900 bg-orange-50 border border-orange-200/80 rounded-xl px-3.5 py-2.5">
            <strong>Deletion Requested:</strong> {project.deletion_reason} (Admin is settling active builders before closing)
          </div>
        )}

        {showCancelForm && (
          <div className="rounded-2xl bg-orange-50/70 border border-orange-200/80 p-3.5 space-y-2">
            <div className="text-xs text-orange-950 font-medium">
              Builders are active on this project. Direct deletion is locked — submit a cancellation request so Admin can settle builders fairly.
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Reason for requesting cancellation..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="flex-1 bg-white border border-orange-200 rounded-full px-3.5 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={isRequestingCancel || !cancelReason.trim()}
                onClick={handleRequestDeletion}
                className="px-4 py-1.5 rounded-full bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-medium"
              >
                {isRequestingCancel ? "Sending..." : "Request"}
              </button>
            </div>
            {cardError && <div className="text-xs text-rose-700">{cardError}</div>}
          </div>
        )}

        {project.rejection_reason && (
          <div className="text-xs text-rose-700 bg-rose-50 rounded-xl px-3 py-2">
            Rejection reason: {project.rejection_reason}
          </div>
        )}

        {/* Required Features & Statuses */}
        <div className="space-y-2 pt-2 border-t border-stone-100">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-stone-400">
            <span>Required Features ({features.length})</span>
            <span>Status &amp; Bounty</span>
          </div>

          {featuresQuery.isLoading ? (
            <div className="text-xs text-stone-400 py-2">Loading features...</div>
          ) : features.length === 0 ? (
            <div className="text-xs text-stone-400 py-2">No features added yet.</div>
          ) : (
            <div className="space-y-2">
              {features.map((feat) => {
                const featBadge = getFeatureStatusBadge(feat.status);
                return (
                  <div
                    key={feat.id}
                    className="rounded-2xl bg-[#f7f6f2] border border-stone-200/70 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900 truncate">
                        {feat.title}
                      </div>
                      <div className="text-[11px] font-mono text-stone-500">
                        {feat.difficulty.toUpperCase()} &middot; {feat.deadline_days}d &middot; +
                        {feat.auto_reputation} REP
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono font-bold text-indigo-950">
                        {Number(feat.bounty_amount)} ETH
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${featBadge.className}`}
                      >
                        {featBadge.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-100">
        <div className="flex items-center gap-4 text-xs font-mono text-stone-600">
          <span>
            Range:{" "}
            <strong className="text-stone-900">
              {Number(project.min_bounty_eth)}–{Number(project.max_bounty_eth)} ETH
            </strong>
          </span>
          {project.repo_url && (
            <a
              href={project.repo_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-indigo-900 hover:underline"
            >
              <span>Repo</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <Link
          href={`/projects/${project.id}`}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition"
        >
          <span>Features &amp; Selection</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

function createEmptyFeature(defaultBounty = "0.1"): FeatureDraft {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: "",
    difficulty: "medium",
    bounty_amount: defaultBounty,
    deadline_days: 7,
    requirements: "",
  };
}

export default function ProjectsPage() {
  // Wizard state: 0 = Project, 1..N = Features, N+1 = Review & Submit
  const [step, setStep] = useState(0);
  const [showWizard, setShowWizard] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [minBountyEth, setMinBountyEth] = useState("0.05");
  const [maxBountyEth, setMaxBountyEth] = useState("1.0");
  const [features, setFeatures] = useState<FeatureDraft[]>([
    createEmptyFeature("0.1"),
  ]);

  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [isSubmittingAll, setIsSubmittingAll] = useState(false);

  const queryClient = useQueryClient();
  const { session, openAuthModal } = useAuth();
  const { address: liveWalletAddress, isConnected: isWalletConnected } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const treasuryAddress = protocolConfig.contracts.daoTreasury;
  const proofTreeAddress = protocolConfig.contracts.projectProofTree;
  const { address, isConnected, isAdmin } = useProtocolRoles();

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const moderateMutation = useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: "approve" | "reject";
      reason?: string;
    }) => moderateProject(id, { action, rejection_reason: reason }, session?.token || ""),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setRejectingId(null);
      setRejectReason("");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProject(id, session?.token || ""),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err) => {
      setFormError(
        (err as Error).message.includes("(409)")
          ? "Cannot delete while builders are active. Use Request Cancel instead."
          : (err as Error).message
      );
    },
  });

  const resolveDeletionMutation = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: string;
      action: "approve_archive" | "reject_request";
    }) => resolveProjectDeletion(id, action, session?.token || ""),
    onSuccess: () => {
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err) => {
      setFormError(
        (err as Error).message.includes("(409)")
          ? "Settle or refund all active features inside the project before archiving it."
          : (err as Error).message
      );
    },
  });

  const reviewStepIndex = features.length + 1;
  const totalSteps = features.length + 2;

  function validateProjectStep(): boolean {
    setFormError(null);
    if (!name.trim() || !description.trim()) {
      setFormError("Project name and requirements are required.");
      return false;
    }
    const minVal = Number(minBountyEth);
    const maxVal = Number(maxBountyEth);
    if (Number.isNaN(minVal) || Number.isNaN(maxVal) || minVal <= 0 || minVal > maxVal) {
      setFormError("Enter a valid Min/Max ETH bounty range (Min ≤ Max).");
      return false;
    }
    return true;
  }

  function validateFeatureStep(index: number): boolean {
    setFormError(null);
    const feat = features[index];
    if (!feat) return false;
    if (!feat.title.trim() || !feat.requirements.trim()) {
      setFormError(`Feature #${index + 1} needs a title and requirements.`);
      return false;
    }
    const bounty = Number(feat.bounty_amount);
    const minVal = Number(minBountyEth);
    const maxVal = Number(maxBountyEth);
    if (Number.isNaN(bounty) || bounty < minVal || bounty > maxVal) {
      setFormError(
        `Feature #${index + 1} bounty must be between ${minBountyEth} and ${maxBountyEth} ETH.`
      );
      return false;
    }
    return true;
  }

  function handleNextFromProject() {
    if (!validateProjectStep()) return;
    setStep(1);
  }

  function handleAddFeature(currentFeatureIdx: number) {
    if (!validateFeatureStep(currentFeatureIdx)) return;
    const defaultBounty = minBountyEth.trim() || "0.1";
    const nextFeatures = [...features, createEmptyFeature(defaultBounty)];
    setFeatures(nextFeatures);
    setStep(nextFeatures.length);
  }

  function handleNextToReview(currentFeatureIdx: number) {
    if (!validateFeatureStep(currentFeatureIdx)) return;
    setStep(reviewStepIndex);
  }

  function handleRemoveFeature(index: number) {
    if (features.length <= 1) return;
    const updated = features.filter((_, i) => i !== index);
    setFeatures(updated);
    if (step > updated.length) {
      setStep(updated.length);
    }
  }

  function updateFeatureField<K extends keyof FeatureDraft>(
    index: number,
    key: K,
    value: FeatureDraft[K]
  ) {
    setFeatures((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [key]: value } : item))
    );
  }

  async function handleFinalSubmit() {
    setFormError(null);
    setSubmitSuccess(null);

    if (!isConnected || !address) {
      openAuthModal();
      setFormError("Sign in with Google and link your wallet before submitting.");
      return;
    }
    if (!isWalletConnected || !liveWalletAddress) {
      setFormError("Connect MetaMask to deposit the feature bounty ETH into Treasury escrow.");
      return;
    }
    if (!treasuryAddress) {
      setFormError("DAOTreasury contract address is not configured.");
      return;
    }
    if (!validateProjectStep()) {
      setStep(0);
      return;
    }
    for (let i = 0; i < features.length; i++) {
      if (!validateFeatureStep(i)) {
        setStep(i + 1);
        return;
      }
    }

    setIsSubmittingAll(true);
    try {
      // Step 1: Deposit every feature's ETH bounty into DAOTreasury BEFORE creating the project
      const fundedFeatures: Array<{
        draft: FeatureDraft;
        featureId: string;
        txHash: string;
      }> = [];

      for (const feat of features) {
        const featureId = crypto.randomUUID();
        const featureKey = keccak256(toHex(featureId));
        const txHash = await writeContractAsync({
          address: treasuryAddress,
          abi: treasuryEscrowAbi,
          functionName: "fundFeatureBounty",
          args: [featureKey],
          value: parseEther(feat.bounty_amount.trim()),
        });
        fundedFeatures.push({ draft: feat, featureId, txHash });
      }

      // Step 2: Register Project Root & Feature Leaves on ProjectProofTree
      const projectId = crypto.randomUUID();
      let onchainTreeTx: string | undefined;
      if (proofTreeAddress) {
        onchainTreeTx = await writeContractAsync({
          address: proofTreeAddress,
          abi: projectProofTreeAbi,
          functionName: "registerProjectRoot",
          args: [
            keccak256(toHex(projectId)),
            liveWalletAddress,
            fundedFeatures.map((f) => keccak256(toHex(f.featureId))),
          ],
        });
      }

      // Step 3: Persist project & funded features in backend
      const slug = slugify(name);
      const created = await createProject({
        id: projectId,
        slug,
        name: name.trim(),
        description: description.trim(),
        repo_url: repoUrl.trim(),
        lead_address: address,
        creator_address: address,
        min_bounty_eth: minBountyEth.trim() || "0.05",
        max_bounty_eth: maxBountyEth.trim() || "1.0",
        onchain_tree_tx: onchainTreeTx,
        category_id: slug.toUpperCase(),
      });

      for (const item of fundedFeatures) {
        await createProjectFeature(created.id, {
          id: item.featureId,
          title: item.draft.title.trim(),
          requirements: item.draft.requirements.trim(),
          difficulty: item.draft.difficulty,
          bounty_amount: item.draft.bounty_amount.trim(),
          deadline_days: Number(item.draft.deadline_days) || 7,
          escrow_funded: true,
          escrow_tx_hash: item.txHash,
        });
      }

      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
      setSubmitSuccess(
        `Deposited ${totalBountyEth.toFixed(4)} ETH into Treasury & submitted "${created.name}" (${fundedFeatures.length} funded feature(s)) for Admin approval.`
      );
      setName("");
      setDescription("");
      setRepoUrl("");
      setFeatures([createEmptyFeature(minBountyEth.trim() || "0.1")]);
      setStep(0);
      setShowWizard(false);
    } catch (err) {
      setFormError(
        (err as Error).message || "Treasury deposit or project submission failed."
      );
    } finally {
      setIsSubmittingAll(false);
    }
  }

  const allProjects = projectsQuery.data ?? [];
  const pendingProjects = allProjects.filter((p) => p.status === "pending_approval");
  const deletionRequests = allProjects.filter((p) => p.status === "deletion_requested");
  const visibleProjects = allProjects.filter((p) => {
    if (p.status === "published" || p.status === "active" || p.status === "deletion_requested")
      return true;
    if (isAdmin) return true;
    return address && p.creator_address.toLowerCase() === address.toLowerCase();
  });

  const totalBountyEth = features.reduce(
    (sum, f) => sum + (Number(f.bounty_amount) || 0),
    0
  );
  const totalAutoRep = features.reduce(
    (sum, f) => sum + DIFFICULTY_META[f.difficulty].repNum,
    0
  );

  const stepperItems = [
    { index: 0, label: "Project" },
    ...features.map((f, idx) => ({
      index: idx + 1,
      label: `Feature ${idx + 1}`,
      id: f.id,
    })),
    { index: reviewStepIndex, label: "Approval" },
  ];

  return (
    <div className="space-y-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Projects
          </h1>
          <p className="text-base text-stone-600">
            Define project requirements, add feature bounties step-by-step, and request Admin approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {isAdmin && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-900 border border-indigo-200/70">
              <ShieldCheck className="w-3.5 h-3.5" />
              {pendingProjects.length} pending
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowWizard((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition shadow-sm"
          >
            {showWizard ? (
              <>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Projects</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Project</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Admin Approval Queue */}
      {isAdmin && pendingProjects.length > 0 && (
        <section className="rounded-3xl bg-amber-50/70 border border-amber-200/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-xl font-bold text-stone-900">
              Admin Approval Queue
            </h2>
            <span className="text-xs font-mono text-amber-800">
              {pendingProjects.length} awaiting review
            </span>
          </div>
          <div className="space-y-3">
            {pendingProjects.map((project) => (
              <div
                key={project.id}
                className="rounded-2xl bg-white border border-amber-200/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold text-sm text-stone-900">{project.name}</div>
                  <div className="text-xs text-stone-600 line-clamp-1">{project.description}</div>
                  <div className="text-[11px] font-mono text-stone-400">
                    Creator: {shortenAddress(project.creator_address || project.lead_address)} &middot;
                    Bounty: {project.min_bounty_eth}–{project.max_bounty_eth} ETH
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={moderateMutation.isPending}
                    onClick={() =>
                      moderateMutation.mutate({ id: project.id, action: "approve" })
                    }
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-indigo-900 text-white text-xs font-medium hover:bg-indigo-800"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve &amp; Publish
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRejectingId(rejectingId === project.id ? null : project.id)
                    }
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
                {rejectingId === project.id && (
                  <div className="w-full flex gap-2 pt-2 border-t border-stone-100">
                    <input
                      type="text"
                      placeholder="Rejection reason..."
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      className="flex-1 bg-[#f7f6f2] border border-stone-200 rounded-lg px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        moderateMutation.mutate({
                          id: project.id,
                          action: "reject",
                          reason: rejectReason.trim() || "Rejected by Admin",
                        })
                      }
                      className="px-3.5 py-1.5 rounded-full bg-rose-700 text-white text-xs font-medium"
                    >
                      Confirm Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {submitSuccess && (
        <div className="max-w-2xl mx-auto rounded-2xl bg-emerald-50 border border-emerald-200/80 px-5 py-3.5 text-xs text-emerald-900 flex items-center justify-center gap-2 shadow-sm">
          <Check className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{submitSuccess}</span>
        </div>
      )}

      {/* Admin Deletion Requests Queue */}
      {isAdmin && deletionRequests.length > 0 && (
        <section className="rounded-3xl bg-orange-50/70 border border-orange-200/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-xl font-bold text-stone-900">
              Admin Deletion Requests
            </h2>
            <span className="text-xs font-mono text-orange-800">
              {deletionRequests.length} pending settlement
            </span>
          </div>
          {formError && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
              {formError}
            </div>
          )}
          <div className="space-y-3">
            {deletionRequests.map((project) => (
              <div
                key={project.id}
                className="rounded-2xl bg-white border border-orange-200/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold text-sm text-stone-900">{project.name}</div>
                  <div className="text-xs text-orange-900">
                    Reason: {project.deletion_reason || "Requested by owner"}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/projects/${project.id}`}
                    className="px-3.5 py-1.5 rounded-full border border-indigo-200 bg-indigo-50 text-indigo-900 text-xs font-medium hover:bg-indigo-100"
                  >
                    Settle Features &rarr;
                  </Link>
                  <button
                    type="button"
                    disabled={resolveDeletionMutation.isPending}
                    onClick={() =>
                      resolveDeletionMutation.mutate({
                        id: project.id,
                        action: "approve_archive",
                      })
                    }
                    className="px-3.5 py-1.5 rounded-full bg-stone-900 text-white text-xs font-medium hover:bg-rose-800"
                  >
                    Archive Project
                  </button>
                  <button
                    type="button"
                    disabled={resolveDeletionMutation.isPending}
                    onClick={() =>
                      resolveDeletionMutation.mutate({
                        id: project.id,
                        action: "reject_request",
                      })
                    }
                    className="px-3.5 py-1.5 rounded-full border border-stone-200 bg-white text-stone-700 text-xs font-medium"
                  >
                    Keep Published
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Centered Horizontal Multi-Step Project & Feature Wizard */}
      {showWizard && (
        <section className="max-w-2xl mx-auto space-y-5">
          {/* Connected Progress Stepper */}
          <div className="rounded-2xl bg-white/80 backdrop-blur-sm border border-stone-200/80 px-4 py-3 shadow-sm flex items-center justify-between gap-3">
            <div className="flex items-center flex-wrap gap-1.5">
              {stepperItems.map((item, i) => {
                const isActive = step === item.index;
                const isCompleted = step > item.index;
                return (
                  <div key={`${item.index}-${item.label}`} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.index > 0 && !validateProjectStep()) return;
                        setStep(item.index);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition ${
                        isActive
                          ? "bg-indigo-900 text-white shadow-sm ring-4 ring-indigo-900/10"
                          : isCompleted
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200/80 hover:bg-emerald-100/70"
                            : "bg-[#f7f6f2] text-stone-500 hover:text-stone-900"
                      }`}
                    >
                      {isCompleted ? (
                        <Check className="w-3 h-3 text-emerald-700" />
                      ) : (
                        <span className="font-mono text-[10px] opacity-80">
                          {item.index + 1}
                        </span>
                      )}
                      <span>{item.label}</span>
                    </button>
                    {i < stepperItems.length - 1 && (
                      <span className="w-3 h-[1px] bg-stone-300 hidden sm:inline-block" />
                    )}
                  </div>
                );
              })}
            </div>
            <span className="text-[11px] font-mono text-stone-400 shrink-0">
              {step + 1}/{totalSteps}
            </span>
          </div>

          {/* Horizontal Sliding Carousel */}
          <div className="overflow-hidden rounded-3xl">
            <div
              className="flex transition-transform duration-500 ease-out"
              style={{ transform: `translateX(-${step * 100}%)` }}
            >
              {/* Card 0: Project Info */}
              <div className="w-full shrink-0 px-0.5">
                <div className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-8 shadow-editorial space-y-6">
                  <div className="flex items-start justify-between gap-4 pb-5 border-b border-stone-100">
                    <div className="space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-900 text-[10px] font-mono font-semibold uppercase tracking-wider">
                        Step 01 &middot; Project Brief
                      </span>
                      <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900">
                        Submit New Project
                      </h2>
                      <p className="text-xs text-stone-500">
                        Set your project details and ETH bounty bounds, then move to feature creation.
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-900 flex items-center justify-center shrink-0">
                      <FolderGit2 className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1.5">
                        Project Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. GrantFlow Protocol"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl px-4 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1.5">
                        GitHub Repository URL
                      </label>
                      <input
                        type="text"
                        placeholder="https://github.com/org/repo"
                        value={repoUrl}
                        onChange={(e) => setRepoUrl(e.target.value)}
                        className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl px-4 py-3 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1.5">
                          Min Bounty
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value={minBountyEth}
                            onChange={(e) => setMinBountyEth(e.target.value)}
                            className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl pl-4 pr-12 py-3 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                          />
                          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                            ETH
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1.5">
                          Max Bounty
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value={maxBountyEth}
                            onChange={(e) => setMaxBountyEth(e.target.value)}
                            className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl pl-4 pr-12 py-3 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                          />
                          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                            ETH
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1.5">
                        Project Requirements &amp; Scope
                      </label>
                      <textarea
                        rows={4}
                        placeholder="Outline the architecture, deliverables, and acceptance criteria..."
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl px-4 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                      />
                    </div>

                    {formError && step === 0 && (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-2xl p-3.5">
                        {formError}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleNextFromProject}
                      className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] text-white font-medium py-3.5 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
                    >
                      <span>Next: Add Features</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Cards 1..N: Feature Forms */}
              {features.map((feat, idx) => {
                const preview = DIFFICULTY_META[feat.difficulty];
                const currentCardStep = idx + 1;

                return (
                  <div key={feat.id} className="w-full shrink-0 px-0.5">
                    <div className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-8 shadow-editorial space-y-6">
                      <div className="flex items-start justify-between gap-4 pb-5 border-b border-stone-100">
                        <div className="space-y-1.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-900 text-[10px] font-mono font-semibold uppercase tracking-wider">
                            Feature #{idx + 1} &middot; {name || "Project"}
                          </span>
                          <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900">
                            Define Feature Bounty
                          </h2>
                          <p className="text-xs text-stone-500">
                            Reputation and late-delivery slashing are assigned automatically by difficulty.
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {features.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveFeature(idx)}
                              className="p-2.5 rounded-2xl border border-stone-200 text-stone-500 hover:text-rose-700 hover:bg-rose-50 transition"
                              title="Remove feature"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-900 flex items-center justify-center">
                            <Layers className="w-5 h-5" />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-5">
                        <div>
                          <label className="block text-xs font-medium text-stone-700 mb-1.5">
                            Feature Title
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Implement OAuth2 Wallet Recovery"
                            value={feat.title}
                            onChange={(e) => updateFeatureField(idx, "title", e.target.value)}
                            className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl px-4 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                          />
                        </div>

                        {/* Interactive Difficulty Selector */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-medium text-stone-700">
                              Difficulty &amp; Auto Reputation
                            </label>
                            <span className="text-[11px] font-mono text-stone-500">
                              {preview.rep} &middot; {preview.slash} if late
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {(["easy", "medium", "hard", "critical"] as const).map((level) => {
                              const meta = DIFFICULTY_META[level];
                              const selected = feat.difficulty === level;
                              return (
                                <button
                                  key={level}
                                  type="button"
                                  onClick={() => updateFeatureField(idx, "difficulty", level)}
                                  className={`py-2.5 px-2 rounded-2xl border text-center transition ${
                                    selected
                                      ? "bg-indigo-900 text-white border-indigo-900 shadow-sm"
                                      : "bg-[#f7f6f2] text-stone-700 border-stone-200/80 hover:bg-stone-100"
                                  }`}
                                >
                                  <div className="text-xs font-semibold">{meta.label}</div>
                                  <div
                                    className={`text-[10px] font-mono mt-0.5 ${
                                      selected ? "text-indigo-200" : "text-stone-400"
                                    }`}
                                  >
                                    {meta.rep}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3.5">
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="text-xs font-medium text-stone-700">
                                Bounty Amount
                              </label>
                              <span className="text-[10px] font-mono text-stone-400">
                                {minBountyEth}–{maxBountyEth}
                              </span>
                            </div>
                            <div className="relative">
                              <input
                                type="text"
                                value={feat.bounty_amount}
                                onChange={(e) =>
                                  updateFeatureField(idx, "bounty_amount", e.target.value)
                                }
                                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl pl-4 pr-12 py-3 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                              />
                              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                                ETH
                              </span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-stone-700 mb-1.5">
                              Timeline
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={1}
                                value={feat.deadline_days}
                                onChange={(e) =>
                                  updateFeatureField(
                                    idx,
                                    "deadline_days",
                                    Number(e.target.value) || 1
                                  )
                                }
                                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl pl-4 pr-14 py-3 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                              />
                              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-mono text-stone-400">
                                <Clock className="w-3 h-3" />
                                days
                              </span>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-stone-700 mb-1.5">
                            Acceptance Criteria &amp; Requirements
                          </label>
                          <textarea
                            rows={3}
                            placeholder="Define exact deliverables and tests required..."
                            value={feat.requirements}
                            onChange={(e) =>
                              updateFeatureField(idx, "requirements", e.target.value)
                            }
                            className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-2xl px-4 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800 focus:ring-2 focus:ring-indigo-900/10 transition"
                          />
                        </div>

                        {formError && step === currentCardStep && (
                          <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-2xl p-3.5">
                            {formError}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => setStep(idx)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-medium transition"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Back</span>
                          </button>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleAddFeature(idx)}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-indigo-900/25 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-950 text-xs font-medium transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Feature</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleNextToReview(idx)}
                              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] text-white text-xs font-medium transition shadow-sm"
                            >
                              <span>Next: Review &amp; Submit</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Final Card: Review & Request Approval */}
              <div className="w-full shrink-0 px-0.5">
                <div className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-8 shadow-editorial space-y-6">
                  <div className="flex items-start justify-between gap-4 pb-5 border-b border-stone-100">
                    <div className="space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-mono font-semibold uppercase tracking-wider">
                        Final Step &middot; Request Approval
                      </span>
                      <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900">
                        Review &amp; Submit Project
                      </h2>
                      <p className="text-xs text-stone-500">
                        Click any item below to edit before sending to Admin moderation.
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Summary Tiles */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="text-left rounded-2xl bg-[#f7f6f2] hover:bg-stone-100/80 border border-stone-200/80 p-4 space-y-1.5 transition"
                    >
                      <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                        Project Brief
                      </div>
                      <div className="font-semibold text-sm text-stone-900 truncate">
                        {name || "Untitled Project"}
                      </div>
                      <div className="text-xs font-mono text-indigo-900">
                        Bounds: {minBountyEth}–{maxBountyEth} ETH
                      </div>
                    </button>

                    <div className="rounded-2xl bg-indigo-50/60 border border-indigo-200/70 p-4 space-y-1.5">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-indigo-700">
                        Total Package
                      </div>
                      <div className="font-editorial text-xl font-bold text-indigo-950 tabular-nums">
                        {totalBountyEth.toFixed(4)} ETH
                      </div>
                      <div className="text-xs font-mono text-indigo-800">
                        {features.length} feature(s) &middot; +{totalAutoRep.toLocaleString()} REP
                      </div>
                    </div>
                  </div>

                  {/* Clickable Feature List */}
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {features.map((feat, idx) => {
                      const meta = DIFFICULTY_META[feat.difficulty];
                      return (
                        <button
                          key={feat.id}
                          type="button"
                          onClick={() => setStep(idx + 1)}
                          className="w-full text-left rounded-2xl border border-stone-200/80 bg-white hover:border-indigo-300 hover:bg-indigo-50/20 px-4 py-3 flex items-center justify-between gap-3 transition"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-stone-900 truncate">
                                #{idx + 1} {feat.title || "Untitled Feature"}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${meta.tone}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-stone-500">
                              {feat.deadline_days} days &middot; {meta.rep}
                            </div>
                          </div>
                          <span className="text-xs font-mono font-bold text-indigo-950 shrink-0">
                            {feat.bounty_amount} ETH
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {formError && step === reviewStepIndex && (
                    <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-2xl p-3.5">
                      {formError}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setStep(features.length)}
                      className="inline-flex items-center gap-1.5 px-4 py-3 rounded-full border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-medium transition"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSubmittingAll}
                      onClick={handleFinalSubmit}
                      className="flex-1 inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3.5 px-6 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
                    >
                      <span>
                        {isSubmittingAll
                          ? "Depositing Bounty & Submitting..."
                          : `Deposit ${totalBountyEth.toFixed(4)} ETH & Request Approval`}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Published & User Projects List (shown when wizard is closed) */}
      {!showWizard && (
      <section className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-editorial text-2xl font-bold text-stone-900">
            Published &amp; Submitted Projects
          </h2>
          <span className="text-xs font-mono text-stone-400">
            {visibleProjects.length} project(s)
          </span>
        </div>

        {projectsQuery.isLoading && (
          <div className="py-10 text-center text-sm text-stone-400">
            Loading projects...
          </div>
        )}

        {projectsQuery.isError && (
          <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 text-sm text-amber-800">
            Unable to reach indexer API ({protocolConfig.apiUrl}).
          </div>
        )}

        {projectsQuery.data && visibleProjects.length === 0 && (
          <div className="rounded-3xl bg-white border border-dashed border-stone-200 py-14 px-6 text-center space-y-4">
            <p className="text-sm text-stone-500">
              No projects yet. Create one to define requirements and feature bounties.
            </p>
            <button
              type="button"
              onClick={() => setShowWizard(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Project</span>
            </button>
          </div>
        )}

        {visibleProjects.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {visibleProjects.map((project) => (
              <ProjectListCard
                key={project.id}
                project={project}
                isAdmin={isAdmin}
                currentAddress={address}
                token={session?.token}
                onDelete={(id) => deleteMutation.mutate(id)}
                onChanged={() => {
                  queryClient.invalidateQueries({ queryKey: ["projects"] });
                  queryClient.invalidateQueries({ queryKey: ["project-features"] });
                }}
              />
            ))}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
