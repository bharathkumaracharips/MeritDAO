"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBalance } from "wagmi";
import { formatEther } from "viem";
import {
  ArrowRight,
  Award,
  Check,
  Copy,
  ExternalLink,
  FolderGit2,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { fetchMemberFullProfile } from "@/lib/api";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";

type ProfileTab =
  | "features"
  | "applications"
  | "projects"
  | "contributions"
  | "ledger";

function shortenHex(value: string): string {
  if (!value || value.length <= 14) return value || "—";
  return `${value.slice(0, 8)}...${value.slice(-6)}`;
}

export default function ProfilePage() {
  const [activeTab, setActiveTab] = useState<ProfileTab>("features");
  const [copied, setCopied] = useState(false);
  const [socialError, setSocialError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { address, isConnected, isAdmin, isReviewer, isArbitrator, reputationBalance } =
    useProtocolRoles();
  const {
    session,
    socialSession,
    isAuthenticated,
    openAuthModal,
    signInWithSocial,
    bindCurrentWallet,
    recoverWithCurrentWallet,
    isSigningIn,
    authError,
  } = useAuth();

  const ethBalanceQuery = useBalance({
    address,
    query: { enabled: Boolean(isConnected && address) },
  });

  const profileQuery = useQuery({
    queryKey: ["member-full-profile", address],
    queryFn: () => fetchMemberFullProfile(address!),
    enabled: Boolean(isConnected && address),
    retry: false,
  });

  function copyAddress() {
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function handleGoogleCredential(credential: string) {
    setSocialError(null);
    try {
      await signInWithSocial("google", credential);
    } catch (err) {
      setSocialError((err as Error).message);
    }
  }

  async function handleBindOrRecover(mode: "bind" | "recover") {
    setSocialError(null);
    try {
      if (mode === "bind") {
        await bindCurrentWallet();
      } else {
        await recoverWithCurrentWallet();
      }
      queryClient.invalidateQueries({ queryKey: ["member-full-profile", address] });
    } catch (err) {
      setSocialError((err as Error).message);
    }
  }

  if (!isAuthenticated || !isConnected || !address) {
    return (
      <div className="rounded-3xl bg-white border border-stone-200/80 p-12 text-center shadow-editorial space-y-5 max-w-xl mx-auto">
        <h1 className="font-editorial text-3xl font-bold text-stone-900">
          Sign in to MeritDAO
        </h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          First-time users sign in with Google and link their MetaMask wallet. Returning members can sign in with either Google or Wallet Connect.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-sm font-medium transition shadow-sm"
        >
          <span>Continue with Google or Wallet</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const data = profileQuery.data;
  const member = data?.member;
  const rawRep = Number(member?.raw_reputation || "0");
  const decayedRep = Number(member?.decayed_reputation || "0");
  const retentionPct = rawRep > 0 ? Math.min(100, Math.round((decayedRep / rawRep) * 100)) : 100;

  const totalEthEarned = (data?.assigned_features ?? [])
    .filter((f) => f.status === "completed")
    .reduce((acc, f) => acc + (Number(f.bounty_amount) || 0), 0);

  const displayHandle =
    member?.social_handle || member?.github_username || session?.social_handle;
  const avatar =
    member?.avatar_url || member?.github_avatar_url || session?.avatar_url;

  const roleBadge = isAdmin
    ? "ADMIN"
    : isReviewer
      ? "REVIEWER"
      : isArbitrator
        ? "ARBITRATOR"
        : member?.role?.toUpperCase() || "MEMBER";

  return (
    <div className="space-y-10">
      {/* Profile Identity Header */}
      <section className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-8 shadow-editorial">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-5">
            {avatar ? (
              <img
                src={avatar}
                alt={displayHandle || address}
                className="w-16 h-16 rounded-full border border-stone-200 object-cover shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-indigo-900 text-white font-editorial text-2xl font-bold flex items-center justify-center shrink-0">
                {address.slice(2, 4).toUpperCase()}
              </div>
            )}

            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-indigo-900 text-white">
                  {roleBadge}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                  {member?.status || "Active"}
                </span>
                {displayHandle && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-stone-100 text-stone-800">
                    {member?.social_provider || "github"}: @{displayHandle}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <h1 className="font-mono text-sm sm:text-base font-semibold text-stone-900 truncate">
                  {address}
                </h1>
                <button
                  type="button"
                  onClick={copyAddress}
                  title="Copy wallet address"
                  className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-500 transition"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="text-xs font-mono text-stone-400">
                Delegation: {member?.delegated_to ? shortenHex(member.delegated_to) : "Self-delegated"}
                {member?.registered_at &&
                  ` · Joined ${new Date(member.registered_at).toLocaleDateString()}`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition"
            >
              <span>Browse Projects</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Profile Telemetry Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mt-8 pt-6 border-t border-stone-100">
          <div>
            <div className="text-xs text-stone-500">Decayed Reputation</div>
            <div className="font-editorial text-3xl font-bold text-indigo-950 mt-1 tabular-nums">
              {decayedRep.toLocaleString()} REP
            </div>
            <div className="text-[11px] font-mono text-stone-400 mt-0.5">
              Raw: {rawRep.toLocaleString()} ({retentionPct}% retained)
            </div>
          </div>

          <div>
            <div className="text-xs text-stone-500">On-Chain REP Token</div>
            <div className="font-editorial text-3xl font-bold text-stone-900 mt-1 tabular-nums">
              {Number(formatEther(reputationBalance)).toLocaleString()}
            </div>
            <div className="text-[11px] font-mono text-stone-400 mt-0.5">
              ERC-5192 Soulbound
            </div>
          </div>

          <div>
            <div className="text-xs text-stone-500">Bounties Earned</div>
            <div className="font-editorial text-3xl font-bold text-emerald-800 mt-1 tabular-nums">
              {totalEthEarned} ETH
            </div>
            <div className="text-[11px] font-mono text-stone-400 mt-0.5">
              {(data?.assigned_features ?? []).filter((f) => f.status === "completed").length} completed features
            </div>
          </div>

          <div>
            <div className="text-xs text-stone-500">Wallet ETH Balance</div>
            <div className="font-editorial text-3xl font-bold text-stone-900 mt-1 tabular-nums">
              {ethBalanceQuery.data
                ? `${Number(formatEther(ethBalanceQuery.data.value)).toFixed(4)}`
                : "—"}
            </div>
            <div className="text-[11px] font-mono text-stone-400 mt-0.5">
              {ethBalanceQuery.data?.symbol || "ETH"}
            </div>
          </div>
        </div>
      </section>

      {/* Google Auth & Wallet Recovery Card */}
      <section className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-stone-900">
              Google Identity &amp; Wallet Recovery
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Your Google account anchors your MeritDAO reputation. Lost your wallet? Sign in with Google, connect a new MetaMask wallet, and recover your profile.
            </p>
          </div>
          {displayHandle && (
            <span className="px-3 py-1 rounded-full text-xs font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
              Google Verified: {displayHandle}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          <div className="flex justify-start">
            <GoogleSignInButton
              onCredential={handleGoogleCredential}
              onError={(msg) => setSocialError(msg)}
            />
          </div>

          {socialSession && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200/70">
              <span className="text-xs font-mono font-semibold text-indigo-950">
                Google: {socialSession.social_handle}
              </span>
              <div className="flex flex-wrap gap-2">
                {!socialSession.bound_wallet && (
                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={() => handleBindOrRecover("bind")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Bind Wallet
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => handleBindOrRecover("recover")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-indigo-900/25 bg-white hover:bg-indigo-50 text-indigo-950 text-xs font-medium"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Recover to New Wallet
                </button>
              </div>
            </div>
          )}
        </div>

        {(socialError || authError) && (
          <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
            {socialError || authError}
          </div>
        )}
      </section>

      {/* Activity Tabs */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-stone-200/80 p-1.5 rounded-full w-fit shadow-sm">
          {(
            [
              { id: "features", label: `Assigned Features (${data?.assigned_features.length ?? 0})` },
              { id: "applications", label: `Applications (${data?.applications.length ?? 0})` },
              { id: "projects", label: `My Projects (${data?.created_projects.length ?? 0})` },
              { id: "contributions", label: `PRs (${data?.contributions.length ?? 0})` },
              { id: "ledger", label: `REP & Recovery Ledger (${(data?.reputation_logs.length ?? 0) + (data?.recovery_logs.length ?? 0)})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                activeTab === tab.id
                  ? "bg-indigo-900 text-white shadow-sm"
                  : "text-stone-600 hover:text-indigo-950"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {profileQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-stone-400">
            Loading profile activity...
          </div>
        ) : profileQuery.isError ? (
          <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 text-sm text-amber-800">
            Profile record not found yet. Verify your social identity on{" "}
            <Link href="/members" className="underline font-medium">
              Members
            </Link>{" "}
            to initialize your profile.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Assigned Features */}
            {activeTab === "features" &&
              ((data?.assigned_features.length ?? 0) === 0 ? (
                <div className="rounded-2xl bg-white border border-stone-200/80 p-8 text-center text-sm text-stone-500">
                  No features assigned yet. Apply for open features on{" "}
                  <Link href="/projects" className="text-indigo-900 underline">
                    Projects
                  </Link>
                  .
                </div>
              ) : (
                data!.assigned_features.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-2xl bg-white border border-stone-200/80 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase bg-indigo-50 text-indigo-900">
                          {f.difficulty}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-700 capitalize">
                          {f.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <div className="font-editorial text-xl font-bold text-stone-900">
                        {f.title}
                      </div>
                      <div className="text-xs font-mono text-stone-500">
                        {f.due_at ? `Due: ${new Date(f.due_at).toLocaleString()}` : `${f.deadline_days}d timeline`}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right font-mono text-xs">
                        <div className="font-semibold text-indigo-950">
                          {Number(f.bounty_amount)} ETH
                        </div>
                        <div className="text-emerald-800">+{f.auto_reputation} REP</div>
                      </div>
                      <Link
                        href={`/projects/${f.project_id}`}
                        className="px-3.5 py-1.5 rounded-full bg-indigo-900 text-white text-xs font-medium"
                      >
                        Open &rarr;
                      </Link>
                    </div>
                  </div>
                ))
              ))}

            {/* Applications */}
            {activeTab === "applications" &&
              ((data?.applications.length ?? 0) === 0 ? (
                <div className="rounded-2xl bg-white border border-stone-200/80 p-8 text-center text-sm text-stone-500">
                  No selection round applications yet.
                </div>
              ) : (
                data!.applications.map((app) => (
                  <div
                    key={app.id}
                    className="rounded-2xl bg-white border border-stone-200/80 p-5 shadow-sm flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-stone-400">
                        Feature ID: {shortenHex(app.feature_id)} &middot; Snapshot:{" "}
                        {app.applicant_rep_snapshot} REP
                      </div>
                      <div className="text-sm text-stone-900">{app.pitch}</div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium capitalize shrink-0 ${
                        app.status === "selected"
                          ? "bg-emerald-50 text-emerald-800"
                          : app.status === "not_selected"
                            ? "bg-stone-100 text-stone-500"
                            : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {app.status.replace("_", " ")}
                    </span>
                  </div>
                ))
              ))}

            {/* Created Projects */}
            {activeTab === "projects" &&
              ((data?.created_projects.length ?? 0) === 0 ? (
                <div className="rounded-2xl bg-white border border-stone-200/80 p-8 text-center text-sm text-stone-500">
                  You haven&apos;t created any projects yet.
                </div>
              ) : (
                data!.created_projects.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-white border border-stone-200/80 p-6 shadow-sm flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <FolderGit2 className="w-4 h-4 text-indigo-800" />
                        <span className="font-editorial text-xl font-bold text-stone-900">
                          {p.name}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-700">
                          {p.status}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-stone-500">
                        Bounty Bounds: {Number(p.min_bounty_eth)}–{Number(p.max_bounty_eth)} ETH
                      </div>
                    </div>
                    <Link
                      href={`/projects/${p.id}`}
                      className="px-3.5 py-1.5 rounded-full bg-indigo-900 text-white text-xs font-medium shrink-0"
                    >
                      Manage &rarr;
                    </Link>
                  </div>
                ))
              ))}

            {/* Contributions */}
            {activeTab === "contributions" &&
              ((data?.contributions.length ?? 0) === 0 ? (
                <div className="rounded-2xl bg-white border border-stone-200/80 p-8 text-center text-sm text-stone-500">
                  No direct PR contributions submitted yet.
                </div>
              ) : (
                data!.contributions.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl bg-white border border-stone-200/80 p-5 shadow-sm flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 text-indigo-900">
                          {c.category_id}
                        </span>
                        <span className="text-xs capitalize text-stone-500">
                          {c.status.replace("_", " ")}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-stone-900 truncate">
                        {c.ipfs_metadata_uri}
                      </div>
                    </div>
                    <div className="font-editorial text-lg font-bold text-indigo-950 shrink-0">
                      +{c.calculated_reputation} REP
                    </div>
                  </div>
                ))
              ))}

            {/* REP & Recovery Ledger */}
            {activeTab === "ledger" && (
              <div className="space-y-4">
                {(data?.reputation_logs.length ?? 0) === 0 &&
                (data?.recovery_logs.length ?? 0) === 0 ? (
                  <div className="rounded-2xl bg-white border border-stone-200/80 p-8 text-center text-sm text-stone-500">
                    No reputation mints, slashes, or wallet recovery events recorded yet.
                  </div>
                ) : (
                  <>
                    {(data?.reputation_logs ?? []).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-2xl bg-white border border-stone-200/80 p-5 shadow-sm flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <Award
                            className={`w-4 h-4 ${
                              log.is_mint ? "text-emerald-700" : "text-rose-700"
                            }`}
                          />
                          <div>
                            <div className="text-sm font-medium text-stone-900">
                              {log.reason}
                            </div>
                            <div className="text-xs font-mono text-stone-400">
                              {new Date(log.created_at).toLocaleString()}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`font-mono text-sm font-semibold ${
                            log.is_mint ? "text-emerald-800" : "text-rose-700"
                          }`}
                        >
                          {log.is_mint ? "+" : "-"}
                          {log.amount_delta} REP
                        </span>
                      </div>
                    ))}

                    {(data?.recovery_logs ?? []).map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-2xl bg-indigo-50/60 border border-indigo-200/70 p-5 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <KeyRound className="w-4 h-4 text-indigo-900" />
                          <div>
                            <div className="text-sm font-medium text-stone-900">
                              Wallet Recovered via Social KYC
                            </div>
                            <div className="text-xs font-mono text-stone-500">
                              {shortenHex(rec.old_wallet)} &rarr; {shortenHex(rec.new_wallet)}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-mono text-stone-500">
                          {new Date(rec.recovered_at).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
