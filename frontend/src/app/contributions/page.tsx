"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useWriteContract } from "wagmi";
import { keccak256, parseAbi, toHex } from "viem";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitPullRequest,
  Lock,
  ShieldCheck,
} from "lucide-react";
import {
  adminVerifyFeature,
  agreeFeatureRelease,
  challengeFeature,
  createDisputeRecord,
  fetchMemberFullProfile,
  fetchProjectFeatures,
  fetchProjects,
  resolveFeature,
  submitFeaturePr,
  type Project,
  type ProjectFeature,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";

const treasuryEscrowAbi = parseAbi([
  "function startFeatureCooldown(bytes32 featureId, address builder, uint64 cooldownSeconds) external",
  "function agreeInstantRelease(bytes32 featureId) external",
  "function settleFeatureBounty(bytes32 featureId, address recipient) external",
]);

const projectProofTreeAbi = parseAbi([
  "function verifyAndLockPRProof(bytes32 featureId, address builder, string commitSha, bytes32 prUrlHash) external",
]);

const contributionRegistryAbi = parseAbi([
  "function submitContribution(bytes32 categoryId, bytes32 evidenceHash, string metadataURI) external returns (bytes32)",
]);

type WorkspaceTab = "my_work" | "admin_verify" | "owner_review";

function shortenHex(value: string, head = 6, tail = 4): string {
  if (!value || value.length <= head + tail + 3) return value || "—";
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function formatDeadlineCountdown(dueIso?: string | null): { label: string; overdue: boolean } {
  if (!dueIso) return { label: "Timeline active", overdue: false };
  const diffMs = new Date(dueIso).getTime() - Date.now();
  if (diffMs <= 0) {
    const overdueDays = Math.ceil(Math.abs(diffMs) / (1000 * 60 * 60 * 24));
    return { label: `Overdue by ${overdueDays}d`, overdue: true };
  }
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  return { label: `${days}d ${hours}h remaining`, overdue: false };
}

function formatCooldownStatus(endsAt?: string | null): {
  label: string;
  elapsed: boolean;
} {
  if (!endsAt) return { label: "Cooldown complete", elapsed: true };
  const diffMs = new Date(endsAt).getTime() - Date.now();
  if (diffMs <= 0) return { label: "Cooldown complete", elapsed: true };
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return { label: `Cooldown: ${hours}h ${mins}m left`, elapsed: false };
}

function getFeaturePipelineBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "in_progress":
      return {
        label: "In Progress · Timeline Active",
        className: "bg-indigo-50 text-indigo-900 border-indigo-200/80",
      };
    case "submitted":
      return {
        label: "Pending Admin PR Verification",
        className: "bg-amber-50 text-amber-800 border-amber-200/80",
      };
    case "admin_verified":
      return {
        label: "Admin Verified · Awaiting Owner Review",
        className: "bg-sky-50 text-sky-900 border-sky-200/80",
      };
    case "challenged":
      return {
        label: "Challenged by Owner · Changes Requested",
        className: "bg-orange-50 text-orange-800 border-orange-200/80",
      };
    case "disputed":
      return {
        label: "In Dispute · Arbitrator Review",
        className: "bg-rose-50 text-rose-800 border-rose-200/80",
      };
    case "completed":
      return {
        label: "Completed & Settled",
        className: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
      };
    case "slashed":
      return {
        label: "Slashed",
        className: "bg-rose-50 text-rose-800 border-rose-200/80",
      };
    default:
      return {
        label: status.replaceAll("_", " "),
        className: "bg-stone-100 text-stone-700 border-stone-200",
      };
  }
}

export default function ContributionsPage() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("my_work");
  const [prUrls, setPrUrls] = useState<Record<string, string>>({});
  const [commitShas, setCommitShas] = useState<Record<string, string>>({});
  const [adminShas, setAdminShas] = useState<Record<string, string>>({});
  const [challengeFeatureId, setChallengeFeatureId] = useState<string | null>(null);
  const [challengeReason, setChallengeReason] = useState("");
  const [escalateFeatureId, setEscalateFeatureId] = useState<string | null>(null);
  const [escalateReason, setEscalateReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { session, isAuthenticated, openAuthModal } = useAuth();
  const { address, isConnected, isAdmin } = useProtocolRoles();
  const { writeContractAsync, isPending: isWritingTx } = useWriteContract();

  const treasuryAddress = protocolConfig.contracts.daoTreasury;
  const registryAddress = protocolConfig.contracts.contributionRegistry;
  const proofTreeAddress = protocolConfig.contracts.projectProofTree;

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

  const allFeatures: Array<ProjectFeature & { project?: Project }> = featureQueries.flatMap(
    (q, idx) =>
      (q.data ?? []).map((f) => ({
        ...f,
        project: allProjects[idx],
      }))
  );
  const featureMap = new Map(allFeatures.map((f) => [f.id, f]));

  const profileQuery = useQuery({
    queryKey: ["member-full-profile", address],
    queryFn: () => fetchMemberFullProfile(address!),
    enabled: Boolean(isConnected && address),
    retry: false,
  });

  const submitPrMutation = useMutation({
    mutationFn: ({
      featureId,
      prUrl,
      commitSha,
    }: {
      featureId: string;
      prUrl: string;
      commitSha?: string;
    }) => submitFeaturePr(featureId, prUrl, commitSha),
    onSuccess: (updated) => {
      setActionError(null);
      setActionSuccess(
        `PR submitted for "${updated.title}". It is now queued for Admin verification before reaching the Project Owner.`
      );
      queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const adminVerifyMutation = useMutation({
    mutationFn: async ({ feature }: { feature: ProjectFeature & { project?: Project } }) => {
      if (!session?.token) throw new Error("Sign in as Admin first.");
      const commitSha = (adminShas[feature.id] ?? feature.pr_commit_sha ?? "").trim();
      let proofTx: string | undefined;

      if (proofTreeAddress && isConnected && feature.assigned_address) {
        try {
          proofTx = await writeContractAsync({
            address: proofTreeAddress,
            abi: projectProofTreeAbi,
            functionName: "verifyAndLockPRProof",
            args: [
              keccak256(toHex(feature.id)),
              feature.assigned_address as `0x${string}`,
              commitSha || "verified-pr",
              keccak256(toHex(feature.pr_url || feature.id)),
            ],
          });
        } catch {
          // Continue if feature wasn't registered on-chain yet
        }
      }

      if (treasuryAddress && isConnected && feature.escrow_funded && feature.assigned_address) {
        try {
          await writeContractAsync({
            address: treasuryAddress,
            abi: treasuryEscrowAbi,
            functionName: "startFeatureCooldown",
            args: [
              keccak256(toHex(feature.id)),
              feature.assigned_address as `0x${string}`,
              BigInt((feature.cooldown_hours || 48) * 3600),
            ],
          });
        } catch {
          // Continue if escrow cooldown wasn't started on-chain
        }
      }

      if (!proofTx && registryAddress && isConnected) {
        try {
          const catId = keccak256(toHex(feature.project?.slug || "FEATURE"));
          const evidenceHash = keccak256(
            toHex(`${feature.pr_url || feature.id}:${commitSha || "verified"}`)
          );
          proofTx = await writeContractAsync({
            address: registryAddress,
            abi: contributionRegistryAbi,
            functionName: "submitContribution",
            args: [catId, evidenceHash, feature.pr_url || `feature:${feature.id}`],
          });
        } catch {
          // Allow off-chain/DB verification if wallet tx is cancelled or category isn't registered
        }
      }

      return adminVerifyFeature(
        feature.id,
        {
          pr_commit_sha: commitSha || undefined,
          onchain_proof_tx: proofTx,
        },
        session.token
      );
    },
    onSuccess: (updated) => {
      setActionError(null);
      setActionSuccess(
        `Admin verified PR for "${updated.title}" and locked proof. Sent to Project Owner for review.`
      );
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
      queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const ownerSettleMutation = useMutation({
    mutationFn: async (feature: ProjectFeature) => {
      let settlementTx: string | undefined;
      if (feature.escrow_funded && treasuryAddress && feature.assigned_address) {
        const featureKey = keccak256(toHex(feature.id));
        settlementTx = await writeContractAsync({
          address: treasuryAddress,
          abi: treasuryEscrowAbi,
          functionName: "settleFeatureBounty",
          args: [featureKey, feature.assigned_address as `0x${string}`],
        });
      }
      return resolveFeature(feature.id, "complete", settlementTx);
    },
    onSuccess: (updated) => {
      setActionError(null);
      setActionSuccess(
        `Approved "${updated.title}"! Bounty settled and +${updated.auto_reputation} REP minted.`
      );
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
      queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const challengeMutation = useMutation({
    mutationFn: ({ featureId, reason }: { featureId: string; reason: string }) => {
      if (!session?.token) throw new Error("Sign in first.");
      return challengeFeature(featureId, reason, session.token);
    },
    onSuccess: (updated) => {
      setActionError(null);
      setActionSuccess(`Challenge sent to builder for "${updated.title}".`);
      setChallengeFeatureId(null);
      setChallengeReason("");
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
      queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const agreeReleaseMutation = useMutation({
    mutationFn: (featureId: string) => {
      if (!session?.token) throw new Error("Sign in first.");
      return agreeFeatureRelease(featureId, session.token);
    },
    onSuccess: (updated) => {
      setActionError(null);
      const both = updated.owner_approved_release && updated.builder_approved_release;
      setActionSuccess(
        both
          ? `Both parties agreed on "${updated.title}"! Funds are now unlocked for instant release.`
          : `Agreement recorded for "${updated.title}". Waiting for the other party (or cooldown) to release funds.`
      );
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
      queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const escalateDisputeMutation = useMutation({
    mutationFn: ({ featureId, reason }: { featureId: string; reason: string }) => {
      if (!session?.token) throw new Error("Sign in first.");
      return createDisputeRecord({ feature_id: featureId, reason }, session.token);
    },
    onSuccess: () => {
      setActionError(null);
      setActionSuccess("Dispute opened and sent to Arbitrators on /disputes.");
      setEscalateFeatureId(null);
      setEscalateReason("");
      queryClient.invalidateQueries({ queryKey: ["project-features"] });
      queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
      queryClient.invalidateQueries({ queryKey: ["disputes"] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  function handlePrSubmit(e: FormEvent, featureId: string) {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);
    const prUrl = (prUrls[featureId] || "").trim();
    if (!prUrl) {
      setActionError("Enter your Pull Request URL before submitting.");
      return;
    }
    submitPrMutation.mutate({
      featureId,
      prUrl,
      commitSha: commitShas[featureId],
    });
  }

  const assignedFeatures = profileQuery.data?.assigned_features ?? [];
  const pendingApplications = (profileQuery.data?.applications ?? []).filter(
    (app) => app.status !== "selected"
  );

  // Admin queue: PRs submitted by builders waiting for Admin authenticity check
  const adminVerifyQueue = allFeatures.filter((f) => f.status === "submitted");

  // Owner queue: Admin-verified PRs (or challenged) belonging to projects created/led by current user
  const myOwnedProjectIds = new Set(
    allProjects
      .filter(
        (p) =>
          address &&
          (p.creator_address.toLowerCase() === address.toLowerCase() ||
            p.lead_address.toLowerCase() === address.toLowerCase())
      )
      .map((p) => p.id)
  );
  const ownerReviewQueue = allFeatures.filter(
    (f) =>
      (myOwnedProjectIds.has(f.project_id) || isAdmin) &&
      (f.status === "admin_verified" || f.status === "challenged")
  );

  if (!isAuthenticated || !isConnected || !address) {
    return (
      <div className="rounded-3xl bg-white border border-stone-200/80 p-12 text-center shadow-editorial space-y-5 max-w-xl mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-900 flex items-center justify-center mx-auto">
          <GitPullRequest className="w-6 h-6" />
        </div>
        <h1 className="font-editorial text-3xl font-bold text-stone-900">
          Sign in to View Contributions
        </h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          Track your pending feature applications, active timelines, PR submissions, Admin on-chain proofs, and Project Owner reviews.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-sm font-medium transition shadow-sm"
        >
          <span>Sign In</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Contributions &amp; Delivery
          </h1>
          <p className="text-base text-stone-600">
            Track assigned timelines, pending selections, PR submissions, Admin commit-history proofs, and Project Owner reviews.
          </p>
        </div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-medium transition self-start sm:self-auto"
        >
          <span>Browse Projects</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("my_work")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition ${
            activeTab === "my_work"
              ? "bg-indigo-900 text-white shadow-sm"
              : "bg-white border border-stone-200 text-stone-600 hover:text-stone-900"
          }`}
        >
          <span>My Work &amp; Applications</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/10">
            {assignedFeatures.length + pendingApplications.length}
          </span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab("admin_verify")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition ${
              activeTab === "admin_verify"
                ? "bg-indigo-900 text-white shadow-sm"
                : "bg-white border border-stone-200 text-stone-600 hover:text-stone-900"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin PR Verification</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/10">
              {adminVerifyQueue.length}
            </span>
          </button>
        )}

        {(myOwnedProjectIds.size > 0 || isAdmin) && (
          <button
            type="button"
            onClick={() => setActiveTab("owner_review")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition ${
              activeTab === "owner_review"
                ? "bg-indigo-900 text-white shadow-sm"
                : "bg-white border border-stone-200 text-stone-600 hover:text-stone-900"
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Owner Review &amp; Challenges</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/10">
              {ownerReviewQueue.length}
            </span>
          </button>
        )}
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

      {/* TAB 1: My Work & Pending Selections */}
      {activeTab === "my_work" && (
        <div className="space-y-10">
          {/* Assigned & Approved Features */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl font-bold text-stone-900">
                Approved &amp; Assigned Features
              </h2>
              <span className="text-xs font-mono text-stone-400">
                {assignedFeatures.length} assigned
              </span>
            </div>

            {assignedFeatures.length === 0 ? (
              <div className="rounded-3xl bg-white border border-dashed border-stone-200 p-10 text-center text-sm text-stone-500">
                You have no assigned features yet. Apply to open features on{" "}
                <Link href="/projects" className="text-indigo-900 underline">
                  Projects
                </Link>
                .
              </div>
            ) : (
              <div className="space-y-5">
                {assignedFeatures.map((feat) => {
                  const project = projectMap.get(feat.project_id);
                  const badge = getFeaturePipelineBadge(feat.status);
                  const countdown = formatDeadlineCountdown(feat.due_at);
                  const canSubmitPr =
                    feat.status === "in_progress" || feat.status === "challenged";

                  return (
                    <div
                      key={feat.id}
                      className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-mono text-indigo-900 font-semibold">
                              {project?.name || "Project"}
                            </span>
                            <span className="text-stone-300">&middot;</span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <h3 className="font-editorial text-2xl font-bold text-stone-900">
                            {feat.title}
                          </h3>
                          <p className="text-sm text-stone-600 leading-relaxed">
                            {feat.requirements}
                          </p>
                        </div>

                        <div className="sm:text-right shrink-0 space-y-1">
                          <div className="font-editorial text-2xl font-bold text-indigo-950">
                            {Number(feat.bounty_amount)} ETH
                          </div>
                          <div className="text-xs font-mono text-emerald-800">
                            +{feat.auto_reputation} REP
                          </div>
                          <div className="text-[11px] font-mono text-rose-700">
                            -{feat.slash_penalty} REP if late
                          </div>
                        </div>
                      </div>

                      {/* Timeline & Repo Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f7f6f2] border border-stone-200/80 px-4 py-3 text-xs font-mono">
                        <div className="flex flex-wrap items-center gap-4">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              countdown.overdue ? "text-rose-700" : "text-indigo-950"
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            {feat.status === "completed" ? "Delivered" : countdown.label}
                          </span>
                          {feat.assigned_at && (
                            <span className="text-stone-500">
                              Started: {new Date(feat.assigned_at).toLocaleDateString()}
                            </span>
                          )}
                          {feat.due_at && (
                            <span className="text-stone-500">
                              Due: {new Date(feat.due_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>

                        {project?.repo_url && (
                          <a
                            href={project.repo_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-900 hover:underline"
                          >
                            <span>Open Repo</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      {/* Owner Challenge Banner */}
                      {feat.owner_challenge_reason && (
                        <div className="rounded-2xl bg-orange-50 border border-orange-200/80 p-4 space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-900">
                            <AlertTriangle className="w-4 h-4" />
                            <span>Project Owner Requested Changes / Raised Complaint</span>
                          </div>
                          <p className="text-xs text-orange-800">{feat.owner_challenge_reason}</p>
                        </div>
                      )}

                      {/* Submitted PR / Admin Proof Status */}
                      {feat.pr_url && (
                        <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                          <a
                            href={feat.pr_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-indigo-900 hover:underline"
                          >
                            <GitPullRequest className="w-3.5 h-3.5" />
                            <span>Submitted PR: {feat.pr_url}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
                            {feat.pr_commit_sha && (
                              <span>Commit: {shortenHex(feat.pr_commit_sha, 7, 0)}</span>
                            )}
                            {feat.onchain_proof_tx && (
                              <span className="text-emerald-800">
                                Proof Tx: {shortenHex(feat.onchain_proof_tx)}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Cooldown & Mutual Instant Release (Builder Side) */}
                      {feat.status === "admin_verified" && (() => {
                        const cooldown = formatCooldownStatus(feat.cooldown_ends_at);
                        const mutualAgreed =
                          feat.owner_approved_release && feat.builder_approved_release;
                        return (
                          <div className="rounded-2xl bg-indigo-50/60 border border-indigo-200/70 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                              <span className="font-semibold text-indigo-950">
                                {mutualAgreed
                                  ? "Mutual Agreement Reached · Instant Release Unlocked"
                                  : cooldown.label}
                              </span>
                              <div className="flex items-center gap-3 text-[11px]">
                                <span
                                  className={
                                    feat.builder_approved_release
                                      ? "text-emerald-800 font-semibold"
                                      : "text-stone-500"
                                  }
                                >
                                  Builder: {feat.builder_approved_release ? "Agreed ✓" : "Pending"}
                                </span>
                                <span
                                  className={
                                    feat.owner_approved_release
                                      ? "text-emerald-800 font-semibold"
                                      : "text-stone-500"
                                  }
                                >
                                  Owner: {feat.owner_approved_release ? "Agreed ✓" : "Pending"}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {!feat.builder_approved_release && (
                                <button
                                  type="button"
                                  disabled={agreeReleaseMutation.isPending}
                                  onClick={() => agreeReleaseMutation.mutate(feat.id)}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Agree &amp; Request Instant Release</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setEscalateFeatureId(
                                    escalateFeatureId === feat.id ? null : feat.id
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-medium transition"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Escalate to Dispute</span>
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {feat.status === "challenged" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setEscalateFeatureId(
                                escalateFeatureId === feat.id ? null : feat.id
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-medium transition"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Disagree? Escalate to Dispute</span>
                          </button>
                        </div>
                      )}

                      {escalateFeatureId === feat.id && (
                        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                          <input
                            type="text"
                            placeholder="Explain why you are escalating to Arbitrator dispute..."
                            value={escalateReason}
                            onChange={(e) => setEscalateReason(e.target.value)}
                            className="flex-1 bg-[#f7f6f2] border border-rose-200 rounded-full px-4 py-2.5 text-xs text-stone-900"
                          />
                          <button
                            type="button"
                            disabled={escalateDisputeMutation.isPending || !escalateReason.trim()}
                            onClick={() =>
                              escalateDisputeMutation.mutate({
                                featureId: feat.id,
                                reason: escalateReason.trim(),
                              })
                            }
                            className="px-5 py-2.5 rounded-full bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-medium transition"
                          >
                            Open Dispute
                          </button>
                        </div>
                      )}

                      {/* Submit PR Form */}
                      {canSubmitPr && (
                        <form
                          onSubmit={(e) => handlePrSubmit(e, feat.id)}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-stone-100"
                        >
                          <input
                            type="url"
                            required
                            placeholder="https://github.com/org/repo/pull/12"
                            value={prUrls[feat.id] ?? ""}
                            onChange={(e) =>
                              setPrUrls((prev) => ({ ...prev, [feat.id]: e.target.value }))
                            }
                            className="sm:col-span-6 bg-[#f7f6f2] border border-stone-200/90 rounded-full px-4 py-2.5 text-xs font-mono text-stone-900"
                          />
                          <input
                            type="text"
                            placeholder="Commit SHA (optional)"
                            value={commitShas[feat.id] ?? ""}
                            onChange={(e) =>
                              setCommitShas((prev) => ({ ...prev, [feat.id]: e.target.value }))
                            }
                            className="sm:col-span-3 bg-[#f7f6f2] border border-stone-200/90 rounded-full px-4 py-2.5 text-xs font-mono text-stone-900"
                          />
                          <button
                            type="submit"
                            disabled={submitPrMutation.isPending}
                            className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-medium transition"
                          >
                            <GitPullRequest className="w-3.5 h-3.5" />
                            <span>
                              {feat.status === "challenged" ? "Resubmit PR" : "Submit PR"}
                            </span>
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Pending Owner Selection Applications */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl font-bold text-stone-900">
                Pending Owner Selection
              </h2>
              <span className="text-xs font-mono text-stone-400">
                {pendingApplications.length} application(s)
              </span>
            </div>

            {pendingApplications.length === 0 ? (
              <div className="rounded-3xl bg-white border border-dashed border-stone-200 p-8 text-center text-sm text-stone-400">
                No pending feature applications.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingApplications.map((app) => {
                  const feat = featureMap.get(app.feature_id);
                  const project = feat ? projectMap.get(feat.project_id) : undefined;
                  const isPending = app.status === "pending";
                  return (
                    <div
                      key={app.id}
                      className="rounded-3xl bg-white border border-stone-200/80 p-6 shadow-editorial space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-mono text-indigo-900 font-semibold truncate">
                            {project?.name || "Project"}
                          </div>
                          <h3 className="font-editorial text-xl font-bold text-stone-900 truncate">
                            {feat?.title || "Feature"}
                          </h3>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border shrink-0 ${
                            isPending
                              ? "bg-amber-50 text-amber-800 border-amber-200/80"
                              : "bg-stone-100 text-stone-600 border-stone-200"
                          }`}
                        >
                          {isPending ? "Awaiting Owner Selection" : "Not Selected"}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 line-clamp-2">{app.pitch}</p>
                      {feat && (
                        <div className="flex items-center justify-between text-xs font-mono text-stone-500 pt-2 border-t border-stone-100">
                          <span>
                            {Number(feat.bounty_amount)} ETH &middot; +{feat.auto_reputation} REP
                          </span>
                          <span>{feat.deadline_days}d timeline</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Admin PR Verification Queue */}
      {activeTab === "admin_verify" && isAdmin && (
        <section className="space-y-4">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              Admin PR Verification &amp; On-Chain Proof
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Verify that submitted PRs are genuine and lock commit history on-chain before forwarding to the Project Owner.
            </p>
          </div>

          {adminVerifyQueue.length === 0 ? (
            <div className="rounded-3xl bg-white border border-dashed border-stone-200 p-10 text-center text-sm text-stone-400">
              No submitted PRs awaiting Admin verification.
            </div>
          ) : (
            <div className="space-y-4">
              {adminVerifyQueue.map((feat) => (
                <div
                  key={feat.id}
                  className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-indigo-900 font-semibold">
                        {feat.project?.name || "Project"} &middot; Builder:{" "}
                        {shortenHex(feat.assigned_address || "")}
                      </div>
                      <h3 className="font-editorial text-2xl font-bold text-stone-900">
                        {feat.title}
                      </h3>
                      {feat.pr_url && (
                        <a
                          href={feat.pr_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-mono text-indigo-900 hover:underline"
                        >
                          <GitPullRequest className="w-3.5 h-3.5" />
                          <span>{feat.pr_url}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="text-right font-mono text-xs">
                      <div className="font-bold text-indigo-950">
                        {Number(feat.bounty_amount)} ETH
                      </div>
                      <div className="text-emerald-800">+{feat.auto_reputation} REP</div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-stone-100">
                    <input
                      type="text"
                      placeholder="Verified Commit SHA (e.g. a1b2c3d...)"
                      value={adminShas[feat.id] ?? feat.pr_commit_sha ?? ""}
                      onChange={(e) =>
                        setAdminShas((prev) => ({ ...prev, [feat.id]: e.target.value }))
                      }
                      className="flex-1 bg-[#f7f6f2] border border-stone-200/90 rounded-full px-4 py-2.5 text-xs font-mono text-stone-900"
                    />
                    <button
                      type="button"
                      disabled={adminVerifyMutation.isPending || isWritingTx}
                      onClick={() => adminVerifyMutation.mutate({ feature: feat })}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-medium transition"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Verify PR &amp; Record On-Chain Proof</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Project Owner Review & Challenge */}
      {activeTab === "owner_review" && (
        <section className="space-y-4">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              Owner Review, Acceptance &amp; Challenges
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              These PRs have been verified by Admin with locked commit proofs. Approve to settle bounty, or challenge if changes are needed.
            </p>
          </div>

          {ownerReviewQueue.length === 0 ? (
            <div className="rounded-3xl bg-white border border-dashed border-stone-200 p-10 text-center text-sm text-stone-400">
              No Admin-verified PRs awaiting your review.
            </div>
          ) : (
            <div className="space-y-4">
              {ownerReviewQueue.map((feat) => {
                const badge = getFeaturePipelineBadge(feat.status);
                return (
                  <div
                    key={feat.id}
                    className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono text-indigo-900 font-semibold">
                            {feat.project?.name || "Project"}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <h3 className="font-editorial text-2xl font-bold text-stone-900">
                          {feat.title}
                        </h3>
                        <p className="text-xs text-stone-600">{feat.requirements}</p>
                        {feat.pr_url && (
                          <a
                            href={feat.pr_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-mono text-indigo-900 hover:underline pt-1"
                          >
                            <GitPullRequest className="w-3.5 h-3.5" />
                            <span>{feat.pr_url}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <div className="text-right font-mono text-xs shrink-0">
                        <div className="font-bold text-indigo-950">
                          {Number(feat.bounty_amount)} ETH
                        </div>
                        <div className="text-emerald-800">+{feat.auto_reputation} REP</div>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-emerald-950">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-700" />
                        Admin Verified Proof
                      </span>
                      <div className="flex flex-wrap gap-3 text-[11px]">
                        {feat.pr_commit_sha && (
                          <span>Commit: {shortenHex(feat.pr_commit_sha, 8, 0)}</span>
                        )}
                        {feat.onchain_proof_tx && (
                          <span>On-Chain Tx: {shortenHex(feat.onchain_proof_tx)}</span>
                        )}
                      </div>
                    </div>

                    {feat.status === "admin_verified" && (() => {
                      const cooldown = formatCooldownStatus(feat.cooldown_ends_at);
                      const mutualAgreed =
                        feat.owner_approved_release && feat.builder_approved_release;
                      const canReleaseNow = mutualAgreed || cooldown.elapsed;

                      return (
                        <div className="space-y-3 pt-2 border-t border-stone-100">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono bg-[#f7f6f2] rounded-2xl px-4 py-2.5">
                            <span className="font-semibold text-indigo-950">
                              {mutualAgreed
                                ? "Both Parties Agreed · Instant Release Unlocked"
                                : cooldown.label}
                            </span>
                            <span className="text-stone-500">
                              Owner: {feat.owner_approved_release ? "Agreed ✓" : "Pending"} &middot;
                              Builder: {feat.builder_approved_release ? "Agreed ✓" : "Pending"}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            {!feat.owner_approved_release && !canReleaseNow && (
                              <button
                                type="button"
                                disabled={agreeReleaseMutation.isPending}
                                onClick={() => agreeReleaseMutation.mutate(feat.id)}
                                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-medium transition"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Agree to Instant Release</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={!canReleaseNow || ownerSettleMutation.isPending || isWritingTx}
                              onClick={() => ownerSettleMutation.mutate(feat)}
                              title={
                                canReleaseNow
                                  ? "Settle bounty & mint REP"
                                  : "Locked until cooldown finishes or both parties agree"
                              }
                              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-medium transition"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {mutualAgreed
                                  ? "Force Release Funds Now"
                                  : "Approve & Settle Bounty"}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setChallengeFeatureId(
                                  challengeFeatureId === feat.id ? null : feat.id
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 text-xs font-medium transition"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Challenge / Request Changes</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setEscalateFeatureId(
                                  escalateFeatureId === feat.id ? null : feat.id
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-medium transition"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Open Dispute</span>
                            </button>
                          </div>

                          {escalateFeatureId === feat.id && (
                            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                              <input
                                type="text"
                                placeholder="Explain why you are opening an Arbitrator dispute..."
                                value={escalateReason}
                                onChange={(e) => setEscalateReason(e.target.value)}
                                className="flex-1 bg-[#f7f6f2] border border-rose-200 rounded-full px-4 py-2.5 text-xs text-stone-900"
                              />
                              <button
                                type="button"
                                disabled={escalateDisputeMutation.isPending || !escalateReason.trim()}
                                onClick={() =>
                                  escalateDisputeMutation.mutate({
                                    featureId: feat.id,
                                    reason: escalateReason.trim(),
                                  })
                                }
                                className="px-5 py-2.5 rounded-full bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-medium transition"
                              >
                                Submit Dispute
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {challengeFeatureId === feat.id && (
                      <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                        <input
                          type="text"
                          placeholder="Describe what didn't match requirements or changes needed..."
                          value={challengeReason}
                          onChange={(e) => setChallengeReason(e.target.value)}
                          className="flex-1 bg-[#f7f6f2] border border-orange-200 rounded-full px-4 py-2.5 text-xs text-stone-900"
                        />
                        <button
                          type="button"
                          disabled={challengeMutation.isPending || !challengeReason.trim()}
                          onClick={() =>
                            challengeMutation.mutate({
                              featureId: feat.id,
                              reason: challengeReason.trim(),
                            })
                          }
                          className="px-5 py-2.5 rounded-full bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-medium transition"
                        >
                          Submit Challenge
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
