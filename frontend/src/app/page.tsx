"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useBalance } from "wagmi";
import { formatEther } from "viem";
import { ArrowRight, ArrowUpRight, ExternalLink, FolderGit2 } from "lucide-react";
import {
  fetchContributions,
  fetchHealth,
  fetchLeaderboard,
  fetchProjectFeatures,
  fetchProjects,
  fetchProposals,
} from "@/lib/api";
import { protocolConfig } from "@/lib/config";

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

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

type TimelineFilter = "all" | "contributions" | "governance";

export default function HomePage() {
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>("all");
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);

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

  const contributionsQuery = useQuery({
    queryKey: ["contributions-summary"],
    queryFn: () => fetchContributions(1, 20),
  });

  const proposalsQuery = useQuery({
    queryKey: ["proposals-summary"],
    queryFn: fetchProposals,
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

  const treasuryAddress = protocolConfig.contracts.daoTreasury;
  const treasuryBalanceQuery = useBalance({
    address: treasuryAddress,
    query: { enabled: Boolean(treasuryAddress) },
  });

  const activeMembers = leaderboardQuery.data
    ? leaderboardQuery.data
        .filter((m) => m.status.toLowerCase() === "active")
        .length.toLocaleString()
    : leaderboardQuery.isLoading
      ? "..."
      : "—";

  const totalDecayedRep = leaderboardQuery.data
    ? `${sumReputation(leaderboardQuery.data.map((m) => m.decayed_reputation))}`
    : leaderboardQuery.isLoading
      ? "..."
      : "—";

  const publishedCount = projectsQuery.data
    ? publishedProjects.length.toLocaleString()
    : projectsQuery.isLoading
      ? "..."
      : "—";

  const treasuryOrProposalsLabel = treasuryAddress
    ? "Treasury Vault"
    : "Proposals Docket";

  const treasuryOrProposalsValue = treasuryAddress
    ? treasuryBalanceQuery.data
      ? `${Number(formatEther(treasuryBalanceQuery.data.value)).toFixed(4)} ${treasuryBalanceQuery.data.symbol}`
      : treasuryBalanceQuery.isLoading
        ? "..."
        : "—"
    : proposalsQuery.data
      ? proposalsQuery.data.length.toLocaleString()
      : proposalsQuery.isLoading
        ? "..."
        : "—";

  const timelineEntries = [
    ...(contributionsQuery.data ?? []).map((c) => ({
      id: `contrib-${c.id}`,
      kind: "contributions" as const,
      date: c.submitted_at,
      tag: c.category_id,
      title: c.ipfs_metadata_uri,
      actor: c.contributor_address,
      status: c.status.replace("_", " "),
      metric: `+${Number(c.calculated_reputation).toLocaleString()} REP`,
      detail: `Evidence ${shortenAddress(c.evidence_hash)} · Quality ${(c.quality_multiplier_bps / 10000).toFixed(2)}x · Impact ${(c.impact_multiplier_bps / 10000).toFixed(2)}x`,
    })),
    ...(proposalsQuery.data ?? []).map((p) => ({
      id: `prop-${p.id}`,
      kind: "governance" as const,
      date: p.created_at,
      tag: `MIP-${p.onchain_proposal_id}`,
      title: p.title,
      actor: p.proposer,
      status: p.status,
      metric: `${Number(p.for_votes).toLocaleString()} FOR`,
      detail: `Blocks ${p.start_block} → ${p.end_block} · CID ${p.description_ipfs_cid}`,
    })),
  ]
    .filter((entry) => timelineFilter === "all" || entry.kind === timelineFilter)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 6);

  return (
    <div className="space-y-24">
      {/* Split-Screen Editorial Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center pt-2">
        <div className="lg:col-span-7 space-y-7">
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
                  : `Chain ${protocolConfig.chainId} · Indexer Offline`}
            </span>
          </div>

          <h1 className="font-editorial text-5xl sm:text-6xl font-bold tracking-tight leading-[1.05] text-stone-900">
            Where verified work becomes{" "}
            <span className="text-indigo-900 italic font-normal">voice.</span>
          </h1>

          <p className="text-lg text-stone-600 leading-relaxed max-w-xl">
            MeritDAO replaces plutocratic token voting with non-transferable reputation. Browse admin-approved projects, apply to build required features, and earn automated REP and ETH bounties.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            <Link
              href="/projects"
              className="inline-flex items-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.98] text-white text-sm font-medium px-6 py-3 rounded-full transition shadow-sm shadow-indigo-950/15"
            >
              <span>Explore Projects</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/members"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-700 hover:text-indigo-950 px-5 py-3 rounded-full border border-stone-200/90 bg-white hover:border-indigo-900/30 hover:bg-indigo-50/30 transition shadow-sm"
            >
              <span>Social KYC &amp; Wallet</span>
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Right: Floating Editorial Snapshot Card */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-8 shadow-editorial space-y-8">
            <div className="flex items-center justify-between border-b border-stone-100 pb-4">
              <span className="text-xs font-medium uppercase tracking-widest text-indigo-800">
                Protocol Pulse
              </span>
              <span className="text-xs font-mono text-stone-400">
                30d Epoch
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-8 gap-x-6">
              <div>
                <div className="text-xs text-stone-500">Published Projects</div>
                <div className="font-editorial text-3xl sm:text-4xl font-bold text-stone-900 mt-1 tabular-nums">
                  {publishedCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-stone-500">Decayed Supply</div>
                <div className="font-editorial text-3xl sm:text-4xl font-bold text-indigo-900 mt-1 tabular-nums">
                  {totalDecayedRep}
                </div>
                <div className="text-[11px] font-mono text-stone-400 mt-0.5">REP</div>
              </div>
              <div>
                <div className="text-xs text-stone-500">Active Members</div>
                <div className="font-editorial text-3xl sm:text-4xl font-bold text-stone-900 mt-1 tabular-nums">
                  {activeMembers}
                </div>
              </div>
              <div>
                <div className="text-xs text-stone-500">{treasuryOrProposalsLabel}</div>
                <div className="font-editorial text-3xl sm:text-4xl font-bold text-stone-900 mt-1 tabular-nums">
                  {treasuryOrProposalsValue}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <span>ERC-5192 Soulbound</span>
              <Link
                href="/members"
                className="font-medium text-indigo-900 hover:underline"
              >
                View Directory &rarr;
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Approved & Published Projects Showcase */}
      <section className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-6">
          <div>
            <h2 className="font-editorial text-3xl font-bold tracking-tight text-stone-900">
              Approved Projects &amp; Required Features
            </h2>
            <p className="text-sm text-stone-500 mt-1">
              Admin-approved initiatives open for builders. Inspect repo details, feature bounties, and apply in selection rounds.
            </p>
          </div>
          <Link
            href="/projects"
            className="text-xs font-mono text-indigo-900 hover:underline self-start sm:self-auto"
          >
            MANAGE / SUBMIT PROJECT &rarr;
          </Link>
        </div>

        {projectsQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-stone-400">
            Loading approved projects...
          </div>
        ) : publishedProjects.length === 0 ? (
          <div className="rounded-3xl bg-white border border-stone-200/80 p-10 text-center space-y-3 shadow-editorial">
            <p className="text-sm text-stone-500">
              No approved projects published yet.
            </p>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 text-white text-xs font-medium"
            >
              <span>Create &amp; Approve a Project</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {publishedProjects.map((project, idx) => {
              const features = featureQueries[idx]?.data ?? [];
              const openFeaturesCount = features.filter(
                (f) => f.status === "open_for_applications"
              ).length;

              return (
                <article
                  key={project.id}
                  className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial flex flex-col justify-between gap-6"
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
                          Owner: {shortenAddress(project.creator_address || project.lead_address)} &middot;
                          Bounty: {Number(project.min_bounty_eth)}–{Number(project.max_bounty_eth)} ETH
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

                    <p className="text-sm text-stone-600 leading-relaxed">
                      {project.description}
                    </p>

                    {/* Required Features Preview */}
                    <div className="pt-3 border-t border-stone-100 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                        <span>REQUIRED FEATURES ({features.length})</span>
                        <span>{openFeaturesCount} open</span>
                      </div>

                      {features.length === 0 ? (
                        <div className="text-xs text-stone-400 py-2">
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
                                <div className="text-[11px] font-mono text-stone-500 flex items-center gap-2 mt-0.5">
                                  <span className="uppercase">{feature.difficulty}</span>
                                  <span>&middot;</span>
                                  <span>{feature.deadline_days}d</span>
                                  <span>&middot;</span>
                                  <span className="capitalize">
                                    {feature.status.replace(/_/g, " ")}
                                  </span>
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
                      {features.length > 3 ? `+${features.length - 3} more features` : "Selection Round Active"}
                    </span>
                    <Link
                      href={`/projects/${project.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition"
                    >
                      <span>Open Project &amp; Apply</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Interactive Protocol Timeline */}
      <section className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-6">
          <div>
            <h2 className="font-editorial text-3xl font-bold tracking-tight text-stone-900">
              Protocol Timeline
            </h2>
            <p className="text-sm text-stone-500 mt-1">
              Click any entry to inspect attestation multipliers, evidence hashes, or block windows.
            </p>
          </div>

          <div className="flex items-center gap-1 bg-white border border-stone-200/80 p-1 rounded-full self-start sm:self-auto shadow-sm">
            {(["all", "contributions", "governance"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTimelineFilter(tab)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize transition ${
                  timelineFilter === tab
                    ? "bg-indigo-900 text-white shadow-sm"
                    : "text-stone-600 hover:text-indigo-950"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {timelineEntries.length === 0 ? (
          <div className="py-12 text-center text-sm text-stone-400">
            No indexed timeline events yet.
          </div>
        ) : (
          <div className="relative pl-6 sm:pl-8 border-l border-stone-200 space-y-4">
            {timelineEntries.map((entry) => {
              const isExpanded = selectedEntryId === entry.id;
              return (
                <div key={entry.id} className="relative group">
                  <span
                    className={`absolute -left-[29px] sm:-left-[37px] top-4 w-2.5 h-2.5 rounded-full border-2 border-[#f7f6f2] transition ${
                      isExpanded
                        ? "bg-indigo-800 scale-125"
                        : "bg-stone-300 group-hover:bg-indigo-700"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedEntryId(isExpanded ? null : entry.id)
                    }
                    className={`w-full text-left rounded-2xl p-5 transition border ${
                      isExpanded
                        ? "bg-white border-indigo-900/20 shadow-md"
                        : "bg-white/70 border-stone-200/70 hover:bg-white hover:border-stone-300/80 hover:shadow-sm"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xs font-mono text-stone-400 shrink-0">
                          {formatShortDate(entry.date)}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 text-indigo-900 border border-indigo-200/60 shrink-0">
                          {entry.tag}
                        </span>
                        <span className="text-sm font-medium text-stone-900 truncate">
                          {entry.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs capitalize text-stone-500">
                          {entry.status}
                        </span>
                        <span className="text-xs font-mono font-semibold text-indigo-900 tabular-nums">
                          {entry.metric}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-stone-500 font-mono">
                        <span>Actor: {shortenAddress(entry.actor)}</span>
                        <span>{entry.detail}</span>
                      </div>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Editorial Principles */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-10 pt-8 border-t border-stone-200/80">
        <div className="space-y-3">
          <div className="font-editorial text-3xl text-indigo-900/40">01</div>
          <h3 className="font-editorial text-xl font-bold text-stone-900">
            Non-Transferable Voice
          </h3>
          <p className="text-sm text-stone-600 leading-relaxed">
            Reputation cannot be bought, sold, or borrowed in flash loans. Token transfers revert unconditionally under ERC-5192.
          </p>
        </div>

        <div className="space-y-3">
          <div className="font-editorial text-3xl text-indigo-900/40">02</div>
          <h3 className="font-editorial text-xl font-bold text-stone-900">
            Deterministic Decay
          </h3>
          <p className="text-sm text-stone-600 leading-relaxed">
            Inactive governance weight decays across 30-day epochs, ensuring influence stays anchored to active contributors.
          </p>
        </div>

        <div className="space-y-3">
          <div className="font-editorial text-3xl text-indigo-900/40">03</div>
          <h3 className="font-editorial text-xl font-bold text-stone-900">
            Deadline Accountability
          </h3>
          <p className="text-sm text-stone-600 leading-relaxed">
            Selected builders commit to a fixed delivery window—on-time completion earns REP and ETH, while missed deadlines trigger automatic slashing.
          </p>
        </div>
      </section>
    </div>
  );
}
