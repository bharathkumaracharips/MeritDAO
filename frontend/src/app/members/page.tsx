"use client";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { isAddress, parseAbi, zeroAddress } from "viem";
import {
  ArrowRight,
  CheckCircle2,
  Search,
  Shield,
  Users,
} from "lucide-react";
import { fetchLeaderboard, updateMemberRole } from "@/lib/api";
import { protocolConfig } from "@/lib/config";
import { ROLE_IDS, useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";

const membershipRegistryAbi = parseAbi([
  "function setMemberStatus(address member, uint8 newStatus) external",
  "function initiateWalletRecovery(address newAddress) external",
]);

const accessControlAbi = parseAbi([
  "function grantRole(bytes32 role, address account) external",
  "function revokeRole(bytes32 role, address account) external",
]);

const delegationAbi = parseAbi([
  "function delegate(address delegatee) external",
  "function revokeDelegation() external",
  "function getDelegate(address delegator) external view returns (address)",
]);

function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function MembersPage() {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"delegate" | "admin">("delegate");
  const [delegateeInput, setDelegateeInput] = useState("");

  // Admin RBAC state
  const [adminTargetAddr, setAdminTargetAddr] = useState("");
  const [adminRoleChoice, setAdminRoleChoice] = useState<"REVIEWER" | "ARBITRATOR" | "ADMIN">("REVIEWER");
  const [adminMemberStatus, setAdminMemberStatus] = useState("2");
  const [formError, setFormError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { address, isConnected, isActiveMember, isAdmin } = useProtocolRoles();

  const membershipAddress = protocolConfig.contracts.membershipRegistry;
  const delegationAddress = protocolConfig.contracts.reputationDelegation;
  const verifierAddress = protocolConfig.contracts.contributionVerifier;
  const disputeAddress = protocolConfig.contracts.disputeManager;

  const leaderboardQuery = useQuery({
    queryKey: ["members-leaderboard"],
    queryFn: () => fetchLeaderboard(1, 100),
  });

  const currentDelegateQuery = useReadContract({
    address: delegationAddress,
    abi: delegationAbi,
    functionName: "getDelegate",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(delegationAddress && address) },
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

  function handleDelegate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!isAddress(delegateeInput.trim())) {
      setFormError("Enter a valid 0x delegatee address.");
      return;
    }
    if (!isConnected || !delegationAddress) {
      setFormError("Connect your wallet and ensure ReputationDelegation is configured.");
      return;
    }

    writeContract({
      address: delegationAddress,
      abi: delegationAbi,
      functionName: "delegate",
      args: [delegateeInput.trim() as `0x${string}`],
    });
  }

  function handleRevokeDelegation() {
    setFormError(null);
    if (!isConnected || !delegationAddress) return;
    writeContract({
      address: delegationAddress,
      abi: delegationAbi,
      functionName: "revokeDelegation",
    });
  }

  async function handleRoleAction(action: "grant" | "revoke") {
    setFormError(null);
    if (!isAddress(adminTargetAddr.trim())) {
      setFormError("Enter a valid 0x target address.");
      return;
    }

    const nextRole =
      action === "revoke"
        ? "member"
        : adminRoleChoice === "REVIEWER"
          ? "reviewer"
          : adminRoleChoice === "ARBITRATOR"
            ? "arbitrator"
            : "admin";

    if (session?.token) {
      try {
        await updateMemberRole(adminTargetAddr.trim(), nextRole, session.token);
        queryClient.invalidateQueries({ queryKey: ["members-leaderboard"] });
      } catch (err) {
        setFormError((err as Error).message);
      }
    }

    const targetContract =
      adminRoleChoice === "REVIEWER"
        ? verifierAddress
        : adminRoleChoice === "ARBITRATOR"
          ? disputeAddress
          : membershipAddress;
    const roleBytes =
      adminRoleChoice === "REVIEWER"
        ? ROLE_IDS.REVIEWER_ROLE
        : adminRoleChoice === "ARBITRATOR"
          ? ROLE_IDS.ARBITRATOR_ROLE
          : ROLE_IDS.ADMIN_ROLE;

    if (!targetContract) return;

    writeContract({
      address: targetContract,
      abi: accessControlAbi,
      functionName: action === "grant" ? "grantRole" : "revokeRole",
      args: [roleBytes, adminTargetAddr.trim() as `0x${string}`],
    });
  }

  function handleUpdateStatus() {
    setFormError(null);
    if (!isAddress(adminTargetAddr.trim()) || !membershipAddress) {
      setFormError("Enter a valid 0x member address.");
      return;
    }
    writeContract({
      address: membershipAddress,
      abi: membershipRegistryAbi,
      functionName: "setMemberStatus",
      args: [adminTargetAddr.trim() as `0x${string}`, Number(adminMemberStatus)],
    });
  }

  const filtered = (leaderboardQuery.data ?? []).filter((member) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      member.wallet_address.toLowerCase().includes(q) ||
      member.role.toLowerCase().includes(q)
    );
  });

  const currentDelegate = currentDelegateQuery.data;
  const hasDelegate = Boolean(currentDelegate && currentDelegate !== zeroAddress);

  return (
    <div className="space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/80 pb-8">
        <div className="space-y-2">
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            Members Directory
          </h1>
          <p className="text-base text-stone-600">
            Verified contributors, soulbound reputation leaderboard, and voting delegation.
          </p>
        </div>

        {isConnected && (
          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium self-start sm:self-auto ${
              isActiveMember
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-stone-100 text-stone-700 border border-stone-200"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{isActiveMember ? "Verified Member" : "Unverified"}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Directory */}
        <div className="lg:col-span-7 space-y-5">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search wallet (0x...) or role..."
              className="w-full bg-white border border-stone-200/90 rounded-full pl-10 pr-4 py-2 text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-indigo-800 shadow-sm"
            />
          </div>

          {leaderboardQuery.isLoading && (
            <div className="py-12 text-center text-sm text-stone-400">
              Loading members...
            </div>
          )}

          {leaderboardQuery.isError && (
            <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 text-sm text-amber-800">
              Unable to reach indexer API ({protocolConfig.apiUrl}).
            </div>
          )}

          {leaderboardQuery.data && filtered.length === 0 && (
            <div className="py-12 text-center text-sm text-stone-400">
              No matching members found.
            </div>
          )}

          {filtered.length > 0 && (
            <div className="rounded-3xl bg-white border border-stone-200/80 shadow-editorial divide-y divide-stone-100 overflow-hidden">
              {filtered.map((member, idx) => {
                const raw = Number(member.raw_reputation || "0");
                const decayed = Number(member.decayed_reputation || "0");
                const retentionPct =
                  raw > 0 ? Math.min(100, Math.round((decayed / raw) * 100)) : 0;
                const avatar = member.avatar_url || member.github_avatar_url;

                return (
                  <div
                    key={member.id}
                    className="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-stone-50/60 transition"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      {avatar ? (
                        <img
                          src={avatar}
                          alt={member.wallet_address}
                          className="w-9 h-9 rounded-full border border-stone-200 object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-indigo-50 border border-indigo-200/60 text-indigo-950 text-xs font-mono flex items-center justify-center shrink-0">
                          {String(idx + 1).padStart(2, "0")}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-mono font-medium text-stone-900 truncate">
                            {member.wallet_address}
                          </span>
                          {member.social_provider && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                              Verified
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-stone-500 flex items-center gap-2 mt-0.5">
                          <span className="uppercase font-mono text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-900 border border-indigo-200/60">
                            {member.role}
                          </span>
                          <span className="capitalize">{member.status}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-5 sm:text-right shrink-0">
                      <div className="w-24 hidden sm:block">
                        <div className="text-[11px] text-stone-400 mb-1 tabular-nums">
                          {retentionPct}% retained
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                          <div
                            className="h-full bg-indigo-800 rounded-full"
                            style={{ width: `${retentionPct}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="font-editorial text-xl font-bold text-indigo-950 tabular-nums">
                          {decayed.toLocaleString()} REP
                        </div>
                        <div className="text-xs font-mono text-stone-400 tabular-nums">
                          Raw {raw.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Delegate / Admin */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 shadow-editorial space-y-6">
          {isAdmin && (
            <div className="flex items-center gap-1 bg-[#f7f6f2] border border-stone-200/80 p-1 rounded-full">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("delegate");
                  setFormError(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-medium transition ${
                  activeTab === "delegate"
                    ? "bg-indigo-900 text-white shadow-sm"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Delegate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("admin");
                  setFormError(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-medium transition ${
                  activeTab === "admin"
                    ? "bg-indigo-900 text-white shadow-sm"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            </div>
          )}

          {activeTab === "delegate" && (
            <form className="space-y-5" onSubmit={handleDelegate}>
              <div>
                <h2 className="font-editorial text-2xl font-bold text-stone-900">
                  Delegate Voting Weight
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  Non-transitive delegation via{" "}
                  <code className="font-mono">ReputationDelegation</code>.
                </p>
              </div>

              {isConnected && (
                <div className="px-3.5 py-2.5 rounded-xl bg-[#f7f6f2] border border-stone-200/80 text-xs flex items-center justify-between">
                  <span className="text-stone-500">Current Delegate</span>
                  <span className="font-mono font-medium text-stone-900">
                    {hasDelegate && currentDelegate ? shortenAddress(currentDelegate) : "Self"}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-2">
                  Delegatee Address
                </label>
                <input
                  type="text"
                  placeholder="0x..."
                  value={delegateeInput}
                  onChange={(e) => setDelegateeInput(e.target.value)}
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
                    : `Tx submitted: ${shortenAddress(txHash)}`}
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                <button
                  type="submit"
                  disabled={isWriting || receiptQuery.isLoading}
                  className="w-full inline-flex items-center justify-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.99] disabled:opacity-50 text-white font-medium py-3 rounded-full transition text-sm shadow-sm shadow-indigo-950/15"
                >
                  <span>Delegate Power</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {hasDelegate && (
                  <button
                    type="button"
                    disabled={isWriting || receiptQuery.isLoading}
                    onClick={handleRevokeDelegation}
                    className="w-full py-2.5 rounded-full border border-stone-200/90 bg-white hover:bg-stone-50 text-stone-700 text-xs font-medium transition"
                  >
                    Revoke Delegation
                  </button>
                )}
              </div>
            </form>
          )}

          {activeTab === "admin" && isAdmin && (
            <div className="space-y-5">
              <div>
                <h2 className="font-editorial text-2xl font-bold text-stone-900">
                  Admin Access Control
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  Grant/revoke protocol roles or update member status.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Target Wallet Address
                </label>
                <input
                  type="text"
                  placeholder="0x..."
                  value={adminTargetAddr}
                  onChange={(e) => setAdminTargetAddr(e.target.value)}
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs font-mono text-stone-900 focus:outline-none focus:bg-white focus:border-indigo-800"
                />
              </div>

              <div className="space-y-2.5 pt-2 border-t border-stone-100">
                <label className="block text-xs font-medium text-stone-700">
                  Role Assignment
                </label>
                <select
                  value={adminRoleChoice}
                  onChange={(e) =>
                    setAdminRoleChoice(e.target.value as "REVIEWER" | "ARBITRATOR" | "ADMIN")
                  }
                  className="w-full bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3 py-2 text-xs font-mono"
                >
                  <option value="REVIEWER">REVIEWER_ROLE</option>
                  <option value="ARBITRATOR">ARBITRATOR_ROLE</option>
                  <option value="ADMIN">ADMIN_ROLE</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isWriting}
                    onClick={() => handleRoleAction("grant")}
                    className="py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-medium transition"
                  >
                    Grant Role
                  </button>
                  <button
                    type="button"
                    disabled={isWriting}
                    onClick={() => handleRoleAction("revoke")}
                    className="py-2 rounded-full border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-medium transition"
                  >
                    Revoke Role
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-stone-100">
                <label className="block text-xs font-medium text-stone-700">
                  Member Status Override
                </label>
                <div className="flex gap-2">
                  <select
                    value={adminMemberStatus}
                    onChange={(e) => setAdminMemberStatus(e.target.value)}
                    className="flex-1 bg-[#f7f6f2] border border-stone-200/90 rounded-xl px-3 py-2 text-xs font-mono"
                  >
                    <option value="2">Active (2)</option>
                    <option value="3">Suspended (3)</option>
                    <option value="4">Revoked (4)</option>
                  </select>
                  <button
                    type="button"
                    disabled={isWriting}
                    onClick={handleUpdateStatus}
                    className="px-4 py-2 rounded-full bg-stone-900 text-white text-xs font-medium"
                  >
                    Update
                  </button>
                </div>
              </div>

              {(formError || writeError) && (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200/70 rounded-xl p-3">
                  {formError || writeError?.message}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
