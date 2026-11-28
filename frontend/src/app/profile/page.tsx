"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useBalance, useConnect, useDisconnect } from "wagmi";
import { formatEther } from "viem";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { fetchMemberFullProfile } from "@/lib/api";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";

function shortenHex(value: string): string {
  if (!value || value.length <= 14) return value || "—";
  return `${value.slice(0, 8)}...${value.slice(-6)}`;
}

export default function ProfilePage() {
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { address: liveWalletAddress, isConnected: isWalletConnected } = useAccount();
  const { connectAsync, connectors, isPending: isConnectingWallet } = useConnect();
  const { disconnect } = useDisconnect();

  const { address, isConnected, isAdmin, isReviewer, isArbitrator, reputationBalance } =
    useProtocolRoles();
  const {
    session,
    socialSession,
    isAuthenticated,
    openAuthModal,
    signInWithSocial,
    recoverWithCurrentWallet,
    signOut,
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
    setActionError(null);
    setActionSuccess(null);
    try {
      await signInWithSocial("google", credential);
      setActionSuccess("Google session verified. Connect your new wallet below to update.");
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  async function handleUpdateWallet() {
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await recoverWithCurrentWallet();
      if (updated) {
        setActionSuccess(`Wallet updated to ${shortenHex(updated.address)}.`);
        queryClient.invalidateQueries({ queryKey: ["member-full-profile"] });
      }
    } catch (err) {
      setActionError((err as Error).message);
    }
  }

  if (!isAuthenticated || !isConnected || !address) {
    return (
      <div className="rounded-3xl bg-white border border-stone-200/80 p-12 text-center shadow-editorial space-y-5 max-w-xl mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-900 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h1 className="font-editorial text-3xl font-bold text-stone-900">
          Sign in to MeritDAO
        </h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          Sign in with Google and link your MetaMask wallet to manage your connected accounts, balances, and settings.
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

  const injectedConnector = connectors[0];
  const isDifferentLiveWallet =
    Boolean(liveWalletAddress) &&
    liveWalletAddress!.toLowerCase() !== address.toLowerCase();

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Header: Identity Summary */}
      <section className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 sm:p-8 shadow-editorial">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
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

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-indigo-900 text-white">
                  {roleBadge}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                  {member?.status || "Active"}
                </span>
                {member?.registered_at && (
                  <span className="text-[11px] font-mono text-stone-400">
                    Joined {new Date(member.registered_at).toLocaleDateString()}
                  </span>
                )}
              </div>

              <h1 className="font-editorial text-2xl font-bold text-stone-900 truncate">
                {displayHandle || shortenHex(address)}
              </h1>

              <div className="flex items-center gap-1.5 text-xs font-mono text-stone-500">
                <span className="truncate">{address}</span>
                <button
                  type="button"
                  onClick={copyAddress}
                  title="Copy wallet address"
                  className="p-1 rounded-md hover:bg-stone-100 text-stone-500 transition shrink-0"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-medium transition"
            >
              <span>Projects</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => {
                signOut();
                if (isWalletConnected) disconnect();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-stone-900 hover:bg-rose-700 text-white text-xs font-medium transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </section>

      {/* Balances */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="rounded-3xl bg-white border border-stone-200/80 p-6 shadow-editorial">
          <div className="text-xs text-stone-500">Wallet ETH Balance</div>
          <div className="font-editorial text-3xl font-bold text-stone-900 mt-1.5 tabular-nums">
            {ethBalanceQuery.data
              ? `${Number(formatEther(ethBalanceQuery.data.value)).toFixed(4)} ETH`
              : "—"}
          </div>
          <div className="text-[11px] font-mono text-stone-400 mt-1">
            {shortenHex(address)}
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200/80 p-6 shadow-editorial">
          <div className="text-xs text-stone-500">Bounties Earned</div>
          <div className="font-editorial text-3xl font-bold text-emerald-800 mt-1.5 tabular-nums">
            {totalEthEarned} ETH
          </div>
          <div className="text-[11px] font-mono text-stone-400 mt-1">
            {(data?.assigned_features ?? []).filter((f) => f.status === "completed").length} completed features
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-stone-200/80 p-6 shadow-editorial">
          <div className="text-xs text-stone-500">Reputation (REP)</div>
          <div className="font-editorial text-3xl font-bold text-indigo-950 mt-1.5 tabular-nums">
            {decayedRep.toLocaleString()} REP
          </div>
          <div className="text-[11px] font-mono text-stone-400 mt-1">
            On-chain: {Number(formatEther(reputationBalance)).toLocaleString()} · {retentionPct}% retained
          </div>
        </div>
      </section>

      {/* Connected Accounts & Update Wallet */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Connected Accounts */}
        <div className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-5">
          <div>
            <h2 className="font-editorial text-xl font-bold text-stone-900">
              Connected Accounts
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Sign in with either your verified Google account or your linked wallet.
            </p>
          </div>

          <div className="space-y-3">
            {/* Google Row */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f7f6f2] border border-stone-200/80 px-4 py-3.5">
              <div className="min-w-0">
                <div className="text-[11px] font-medium uppercase tracking-wider text-stone-400">
                  Google Account
                </div>
                <div className="text-xs font-mono font-semibold text-stone-900 truncate mt-0.5">
                  {displayHandle || "Not linked"}
                </div>
              </div>
              {displayHandle ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/80 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified
                </span>
              ) : (
                <span className="text-[11px] text-amber-700 font-medium">Unlinked</span>
              )}
            </div>

            {/* Wallet Row */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f7f6f2] border border-stone-200/80 px-4 py-3.5">
              <div className="min-w-0">
                <div className="text-[11px] font-medium uppercase tracking-wider text-stone-400">
                  Bound Wallet
                </div>
                <div className="text-xs font-mono font-semibold text-stone-900 truncate mt-0.5">
                  {shortenHex(address)}
                </div>
              </div>
              {isWalletConnected ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-900 border border-indigo-200/80 shrink-0">
                  <Wallet className="w-3.5 h-3.5" />
                  Connected
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isConnectingWallet || !injectedConnector}
                  onClick={() =>
                    injectedConnector && void connectAsync({ connector: injectedConnector })
                  }
                  className="px-3 py-1 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-[11px] font-medium transition shrink-0"
                >
                  {isConnectingWallet ? "Connecting..." : "Connect MetaMask"}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Update / Recover Wallet */}
        <div className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-5">
          <div>
            <h2 className="font-editorial text-xl font-bold text-stone-900">
              Update Connected Wallet
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Switch or recover to a new MetaMask address while keeping your Google identity and REP.
            </p>
          </div>

          <div className="space-y-4">
            {!socialSession ? (
              <div className="space-y-2.5">
                <div className="text-xs text-stone-600">
                  Step 1: Re-verify your Google account to authorize a wallet change.
                </div>
                <GoogleSignInButton
                  onCredential={handleGoogleCredential}
                  onError={(msg) => setActionError(msg)}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-2xl bg-emerald-50/70 border border-emerald-200/70 px-4 py-2.5 text-xs">
                  <span className="font-mono text-emerald-950 truncate">
                    Google ready: {socialSession.social_handle}
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                </div>

                {!isWalletConnected ? (
                  <button
                    type="button"
                    disabled={isConnectingWallet || !injectedConnector}
                    onClick={() =>
                      injectedConnector && void connectAsync({ connector: injectedConnector })
                    }
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium py-2.5 px-4 transition"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Connect New MetaMask Wallet</span>
                  </button>
                ) : isDifferentLiveWallet ? (
                  <div className="space-y-2.5">
                    <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/70 px-4 py-2.5 text-xs font-mono text-indigo-950 flex items-center justify-between">
                      <span>New MetaMask:</span>
                      <span className="font-semibold">{shortenHex(liveWalletAddress!)}</span>
                    </div>
                    <button
                      type="button"
                      disabled={isSigningIn}
                      onClick={handleUpdateWallet}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-medium py-2.5 px-4 transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSigningIn ? "animate-spin" : ""}`} />
                      <span>{isSigningIn ? "Updating wallet..." : "Update to New Wallet"}</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 px-4 py-3 text-xs text-stone-600 flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-stone-400 shrink-0" />
                    <span>
                      Switch to your new account in MetaMask, then click Update to migrate your profile.
                    </span>
                  </div>
                )}
              </div>
            )}

            {(actionError || authError) && (
              <div className="rounded-xl bg-rose-50 border border-rose-200/70 p-3 text-xs text-rose-700">
                {actionError || authError}
              </div>
            )}
            {actionSuccess && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200/70 p-3 text-xs text-emerald-800">
                {actionSuccess}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Account Settings */}
      <section className="rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-5">
        <div className="flex items-center gap-2">
          <Settings className="w-4 h-4 text-indigo-800" />
          <h2 className="font-editorial text-xl font-bold text-stone-900">
            Account Settings
          </h2>
        </div>

        <div className="divide-y divide-stone-100">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium text-stone-900">Governance Delegation</div>
              <div className="text-xs font-mono text-stone-500 mt-0.5">
                Current delegate:{" "}
                {member?.delegated_to ? shortenHex(member.delegated_to) : "Self-delegated"}
              </div>
            </div>
            <Link
              href="/members"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-800 hover:text-indigo-950"
            >
              <span>Manage in Directory</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {(data?.recovery_logs ?? []).length > 0 && (
            <div className="py-3.5 space-y-2">
              <div className="text-sm font-medium text-stone-900">Wallet Change History</div>
              <div className="space-y-1.5">
                {(data?.recovery_logs ?? []).map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stone-600 bg-[#f7f6f2] rounded-xl px-3 py-2"
                  >
                    <span>
                      {shortenHex(log.old_wallet)} &rarr; {shortenHex(log.new_wallet)}
                    </span>
                    <span className="text-stone-400">
                      {new Date(log.recovered_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
