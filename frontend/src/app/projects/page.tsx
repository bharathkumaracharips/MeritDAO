"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  ExternalLink,
  FolderGit2,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  createProject,
  deleteProject,
  fetchProjects,
  moderateProject,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";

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
    default:
      return {
        label: status,
        className: "bg-stone-100 text-stone-600 border-stone-200",
      };
  }
}

export default function ProjectsPage() {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [minBountyEth, setMinBountyEth] = useState("0.05");
  const [maxBountyEth, setMaxBountyEth] = useState("1.0");
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { address, isConnected, isAdmin } = useProtocolRoles();

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const createMutation = useMutation({
    mutationFn: createProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setName("");
      setDescription("");
      setRepoUrl("");
    },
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
    mutationFn: deleteProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !description.trim()) {
      setFormError("Project name and requirements are required.");
      return;
    }
    if (!isConnected || !address) {
      setFormError("Connect your wallet and verify your social identity first.");
      return;
    }
    if (Number(minBountyEth) > Number(maxBountyEth)) {
      setFormError("Min bounty cannot exceed Max bounty.");
      return;
    }

    const slug = slugify(name);
    createMutation.mutate({
      slug,
      name: name.trim(),
      description: description.trim(),
      repo_url: repoUrl.trim(),
      lead_address: address,
      creator_address: address,
      min_bounty_eth: minBountyEth.trim() || "0.05",
      max_bounty_eth: maxBountyEth.trim() || "1.0",
      category_id: slug.toUpperCase(),
    });
  }

  const allProjects = projectsQuery.data ?? [];
  const pendingProjects = allProjects.filter((p) => p.status === "pending_approval");
  const visibleProjects = allProjects.filter((p) => {
    if (p.status === "published" || p.status === "active") return true;
    if (isAdmin) return true;
    return address && p.creator_address.toLowerCase() === address.toLowerCase();
  });

  return (
    <div className="space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Projects
          </h1>
          <p className="text-base text-stone-600">
            Creators submit project requirements with Min/Max ETH bounties. Once approved by an Admin, builders apply for features in selection rounds.
          </p>
        </div>
        {isAdmin && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-900 border border-indigo-200/70 self-start sm:self-auto">
            <ShieldCheck className="w-3.5 h-3.5" />
            Admin Moderation Active ({pendingProjects.length} pending)
          </span>
        )}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Published & User Projects */}
        <div className="lg:col-span-7 space-y-5">
          {projectsQuery.isLoading && (
            <div className="py-12 text-center text-sm text-stone-400">
              Loading projects...
            </div>
          )}

          {projectsQuery.isError && (
            <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 text-sm text-amber-800">
              Unable to reach indexer API ({protocolConfig.apiUrl}).
            </div>
          )}

          {projectsQuery.data && visibleProjects.length === 0 && (
            <div className="py-12 text-center text-sm text-stone-400">
              No published projects yet. Create one and have an Admin approve it.
            </div>
          )}

          {visibleProjects.map((project) => {
            const badge = getStatusBadge(project.status);
            return (
              <div
                key={project.id}
                className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FolderGit2 className="w-4 h-4 text-indigo-800 shrink-0" />
                      <h2 className="font-editorial text-2xl font-bold text-stone-900">
                        {project.name}
                      </h2>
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

                  {isAdmin && (
                    <button
                      type="button"
                      title="Delete project"
                      onClick={() => deleteMutation.mutate(project.id)}
                      className="p-2 rounded-full border border-stone-200/80 bg-white hover:bg-rose-50 hover:text-rose-700 text-stone-500 transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-sm text-stone-600 leading-relaxed">
                  {project.description}
                </p>

                {project.rejection_reason && (
                  <div className="text-xs text-rose-700 bg-rose-50 rounded-xl px-3 py-2">
                    Rejection reason: {project.rejection_reason}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-100">
                  <div className="flex items-center gap-4 text-xs font-mono text-stone-600">
                    <span>
                      Bounty Range:{" "}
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
          })}
        </div>

        {/* Right: Create Project (Pending Admin Approval, No Manual REP) */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              Submit New Project
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Set your project requirements and bounty caps. Reputation scores are calculated automatically by MeritDAO—projects publish after Admin approval.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleCreate}>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Project Name
              </label>
              <input
                type="text"
                placeholder="e.g. GrantFlow Protocol"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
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
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Min Bounty (ETH)
                </label>
                <input
                  type="text"
                  value={minBountyEth}
                  onChange={(e) => setMinBountyEth(e.target.value)}
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs font-mono text-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Max Bounty (ETH)
                </label>
                <input
                  type="text"
                  value={maxBountyEth}
                  onChange={(e) => setMaxBountyEth(e.target.value)}
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs font-mono text-stone-900"
                />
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
                className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-indigo-800"
              />
            </div>

            {(formError || createMutation.error) && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
                {formError || (createMutation.error as Error)?.message}
              </div>
            )}

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
            >
              <span>
                {createMutation.isPending
                  ? "Submitting for Approval..."
                  : "Submit Project for Admin Approval"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
