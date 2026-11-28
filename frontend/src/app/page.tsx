"use client";

import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useBalance } from "wagmi";
import { formatEther } from "viem";
import {
  ArrowRight,
  ExternalLink,
  FolderGit2,
  Landmark,
  Lock,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  fetchHealth,
  fetchLeaderboard,
  fetchProjectFeatures,
  fetchProjects,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { useAuth } from "@/components/AuthProvider";

function sumReputation(values: string[]): string {
  const total = values.reduce((acc, val) => {
    try {
      return acc + BigInt(val || "0");
    } catch {
      return acc;
    }
  }, BigInt(0));
  return total.toLocaleString();
}

function shortenAddress(address: string): string {
  if (!address || address.length <= 12) return address || "—";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function HomePage() {
  const { isAuthenticated, openAuthModal } = useAuth();

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
  });

  const leaderboardQuery = useQuery({
    queryKey: ["leaderboard-summary"],
    queryFn: () => fetchLeaderboard(1, 100),
  });

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const publishedProjects = (projectsQuery.data ?? []).filter(
    (p) => p.status === "published" || p.status === "active"
  );

  const featureQueries = useQueries({
    queries: publishedProjects.map((project) => ({
      queryKey: ["project-features", project.id],
      queryFn: () => fetchProjectFeatures(project.id),
    })),
  });

  const allPublishedFeatures = featureQueries.flatMap((q) => q.data ?? []);
  const openFeaturesCount = allPublishedFeatures.filter(
    (f) => f.status === "open_for_applications"
  ).length;

  const treasuryAddress = protocolConfig.contracts.daoTreasury;
  const treasuryBalanceQuery = useBalance({
    address: treasuryAddress,
    query: { enabled: Boolean(treasuryAddress), refetchInterval: 10000 },
  });

  const activeMembers = leaderboardQuery.data
    ? leaderboardQuery.data
        .filter((m) => m.status.toLowerCase() === "active")
        .length.toLocaleString()
    : leaderboardQuery.isLoading
      ? "..."
      : "0";

  const totalDecayedRep = leaderboardQuery.data
    ? sumReputation(leaderboardQuery.data.map((m) => m.decayed_reputation))
    : leaderboardQuery.isLoading
      ? "..."
      : "0";

  const publishedCount = projectsQuery.data
    ? publishedProjects.length.toLocaleString()
    : projectsQuery.isLoading
      ? "..."
      : "0";

  const treasuryValue = treasuryBalanceQuery.data
    ? `${Number(formatEther(treasuryBalanceQuery.data.value)).toFixed(4)} ${treasuryBalanceQuery.data.symbol}`
    : treasuryBalanceQuery.isLoading
      ? "..."
      : "0.0000 ETH";

  return (
    <div className="space-y-20">
      {/* Split-Screen Editorial Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center pt-2">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-stone-200/80 shadow-xs text-xs text-stone-600">
            <span
              className={`w-2 h-2 rounded-full ${
                healthQuery.isSuccess
                  ? "bg-emerald-600"
                  : healthQuery.isLoading
                    ? "bg-stone-300"
                    : "bg-amber-500"
              }`}
            />
            <span>
              {healthQuery.isSuccess
                ? `Live on Chain ${protocolConfig.chainId}`
                : healthQuery.isLoading
                  ? "Connecting to protocol..."
                  : `Chain ${protocolConfig.chainId} · API Offline`}
            </span>
          </div>

          <h1 className="font-editorial text-5xl sm:text-6xl font-bold tracking-tight leading-[1.05] text-stone-900">
            Ship verified work.{" "}
            <span className="text-indigo-900 italic font-normal">Earn merit.</span>
          </h1>

          <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-xl">
            MeritDAO pairs Google-verified builders with pre-funded ETH bounties. Apply to build approved features, lock commit proofs with Admin verification, and settle rewards with cooldown protection.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/projects"
              className="inline-flex items-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.98] text-white text-sm font-medium px-6 py-3 rounded-full transition shadow-sm shadow-indigo-950/15"
            >
              <span>Explore Projects</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            {isAuthenticated ? (
              <Link
                href="/contributions"
                className="inline-flex items-center gap-2 text-sm font-medium text-stone-700 hover:text-indigo-950 px-5 py-3 rounded-full border border-stone-200/90 bg-white hover:border-indigo-900/30 hover:bg-indigo-50/30 transition shadow-sm"
              >
                <span>My Contributions</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-2 text-sm font-medium text-stone-700 hover:text-indigo-950 px-5 py-3 rounded-full border border-stone-200/90 bg-white hover:border-indigo-900/30 hover:bg-indigo-50/30 transition shadow-sm"
              >
                <span>Sign In with Google</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Right: Protocol Pulse Snapshot */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 sm:p-8 shadow-editorial space-y-7">
            <div className="flex items-center justify-between border-b border-stone-100 pb-4">
              <span className="text-xs font-medium uppercase tracking-widest text-indigo-800">
                Protocol Pulse
              </span>
              <span className="text-xs font-mono text-stone-400">
                {totalDecayedRep} REP Supply
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-7 gap-x-6">
              <div>
                <div className="text-xs text-stone-500">Published Projects</div>
                <div className="font-editorial text-3xl sm:text-4xl font-bold text-stone-900 mt-1 tabular-nums">
                  {publishedCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-stone-500">Open Bounties</div>
                <div className="font-editorial text-3xl sm:text-4xl font-bold text-indigo-900 mt-1 tabular-nums">
                  {openFeaturesCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-stone-500">Active Members</div>
                <div className="font-editorial text-3xl sm:text-4xl font-bold text-stone-900 mt-1 tabular-nums">
                  {activeMembers}
                </div>
              </div>
              <div>
                <div className="text-xs text-stone-500">Treasury Escrow</div>
                <div className="font-editorial text-2xl sm:text-3xl font-bold text-emerald-800 mt-1 tabular-nums">
                  {treasuryValue}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <span>ERC-5192 Soulbound REP</span>
              <Link
                href="/members"
                className="inline-flex items-center gap-1 font-medium text-indigo-900 hover:underline"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Directory</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Approved & Published Projects */}
      <section className="space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-5">
          <div>
            <h2 className="font-editorial text-3xl font-bold tracking-tight text-stone-900">
              Approved Projects
            </h2>
            <p className="text-sm text-stone-500 mt-1">
              Pre-funded initiatives open for builder applications.
            </p>
          </div>
          <Link
            href="/projects"
            className="text-xs font-mono text-indigo-900 hover:underline self-start sm:self-auto"
          >
            VIEW ALL / CREATE PROJECT &rarr;
          </Link>
        </div>

        {projectsQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-stone-400">
            Loading approved projects...
          </div>
        ) : publishedProjects.length === 0 ? (
          <div className="rounded-3xl bg-white border border-dashed border-stone-200 p-12 text-center space-y-4">
            <p className="text-sm text-stone-500">
              No approved projects published yet.
            </p>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition"
            >
              <span>Create a Project</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
            {publishedProjects.map((project, idx) => {
              const features = featureQueries[idx]?.data ?? [];
              const openCount = features.filter(
                (f) => f.status === "open_for_applications"
              ).length;

              return (
                <article
                  key={project.id}
                  className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial flex flex-col justify-between gap-6 hover:-translate-y-0.5 hover:shadow-md transition"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <FolderGit2 className="w-4 h-4 text-indigo-800" />
                          <h3 className="font-editorial text-2xl font-bold text-stone-900">
                            {project.name}
                          </h3>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                            Published
                          </span>
                        </div>
                        <div className="text-xs font-mono text-stone-400">
                          Owner: {shortenAddress(project.creator_address || project.lead_address)} &middot;{" "}
                          {Number(project.min_bounty_eth)}–{Number(project.max_bounty_eth)} ETH
                        </div>
                      </div>
                      {project.repo_url && (
                        <a
                          href={project.repo_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-stone-200 text-[11px] font-mono text-indigo-900 hover:bg-indigo-50 shrink-0"
                        >
                          <span>Repo</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <p className="text-sm text-stone-600 leading-relaxed line-clamp-2">
                      {project.description}
                    </p>

                    <div className="pt-3 border-t border-stone-100 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-mono text-stone-400 uppercase tracking-wider">
                        <span>Features ({features.length})</span>
                        <span>{openCount} open</span>
                      </div>

                      {features.length === 0 ? (
                        <div className="text-xs text-stone-400 py-1">
                          No features listed yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {features.slice(0, 3).map((feature) => (
                            <div
                              key={feature.id}
                              className="p-3 rounded-2xl bg-[#f7f6f2] border border-stone-200/70 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-stone-900 truncate">
                                  {feature.title}
                                </div>
                                <div className="text-[11px] font-mono text-stone-500 mt-0.5">
                                  {feature.difficulty.toUpperCase()} &middot; {feature.deadline_days}d &middot;{" "}
                                  {feature.status.replace(/_/g, " ")}
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono text-[11px]">
                                <div className="font-semibold text-indigo-950">
                                  {Number(feature.bounty_amount)} ETH
                                </div>
                                <div className="text-emerald-800">
                                  +{feature.auto_reputation} REP
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-stone-100 flex items-center justify-between">
                    <span className="text-xs font-mono text-stone-400">
                      {features.length > 3
                        ? `+${features.length - 3} more features`
                        : "Selection Active"}
                    </span>
                    <Link
                      href={`/projects/${project.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition"
                    >
                      <span>Open Project</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* How MeritDAO Works */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
        <div className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-3">
          <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-900 flex items-center justify-center">
            <Landmark className="w-4 h-4" />
          </div>
          <h3 className="font-editorial text-xl font-bold text-stone-900">
            1. Pre-Funded Escrows
          </h3>
          <p className="text-sm text-stone-600 leading-relaxed">
            Owners deposit feature bounties into <code className="font-mono text-xs">DAOTreasury</code> at creation time—builders never work on unfunded promises.
          </p>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-3">
          <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <h3 className="font-editorial text-xl font-bold text-stone-900">
            2. Admin PR Proofs
          </h3>
          <p className="text-sm text-stone-600 leading-relaxed">
            Submitted PRs are verified by Admins first, locking the commit SHA and on-chain proof before Project Owner review.
          </p>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200/80 p-7 shadow-editorial space-y-3">
          <div className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-800 flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <h3 className="font-editorial text-xl font-bold text-stone-900">
            3. Cooldown &amp; Disputes
          </h3>
          <p className="text-sm text-stone-600 leading-relaxed">
            A 48h cooldown protects both sides—mutual agreement unlocks instant settlement, or Arbitrators resolve disputes fairly.
          </p>
        </div>
      </section>
    </div>
  );
}
