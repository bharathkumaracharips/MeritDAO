"use client";

import { useAccount, useConnect, useDisconnect } from "wagmi";
import { LogOut, RefreshCw } from "lucide-react";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function WalletButton() {
  const { address, isConnected } = useAccount();
  const { connect, connectors, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const { isAuthenticated, isSigningIn, authError, signIn, signOut } = useAuth();
  const { isAdmin, isReviewer, isArbitrator, isActiveMember, sessionRole } =
    useProtocolRoles();

  if (isConnected && address) {
    const roleLabel = isAdmin
      ? "ADMIN"
      : sessionRole === "reviewer" || isReviewer
        ? "REVIEWER"
        : sessionRole === "arbitrator" || isArbitrator
          ? "ARBITRATOR"
          : isActiveMember
            ? "MEMBER"
            : null;

    return (
      <div className="flex flex-col items-end">
        <div className="flex items-center gap-2">
          {roleLabel && (
            <span className="hidden md:inline-flex px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold bg-indigo-900 text-white">
              {roleLabel}
            </span>
          )}

          {!isAuthenticated && (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={signIn}
              title="Retry MetaMask signature verification"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition"
            >
              <RefreshCw className={`w-3 h-3 ${isSigningIn ? "animate-spin" : ""}`} />
              <span>{isSigningIn ? "Signing..." : "Verify"}</span>
            </button>
          )}

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50/80 border border-indigo-200/70 text-xs font-mono text-indigo-950 shadow-sm">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isAuthenticated ? "bg-emerald-600" : "bg-amber-500"
              }`}
            />
            <span>{shortenAddress(address)}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              signOut();
              disconnect();
            }}
            title="Disconnect wallet"
            className="p-2 rounded-full border border-stone-200/80 bg-white text-stone-500 hover:text-stone-900 hover:border-stone-300 transition shadow-sm"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
        {authError && (
          <span className="text-[11px] text-rose-600 mt-1 max-w-[240px] truncate">
            {authError}
          </span>
        )}
      </div>
    );
  }

  const injectedConnector = connectors[0];

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        disabled={isPending || !injectedConnector}
        onClick={() => injectedConnector && connect({ connector: injectedConnector })}
        className="bg-indigo-900 hover:bg-indigo-800 active:scale-[0.98] disabled:opacity-50 text-white text-xs font-medium px-4 py-2 rounded-full transition shadow-sm shadow-indigo-950/15"
      >
        {isPending ? "Connecting..." : "Connect MetaMask"}
      </button>
      {error && (
        <span
          className="text-[11px] text-rose-600 mt-1 max-w-[200px] truncate"
          title={error.message}
        >
          {error.message}
        </span>
      )}
    </div>
  );
}
