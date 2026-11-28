"use client";

import Link from "next/link";
import { useAccount, useDisconnect } from "wagmi";
import { LogIn, LogOut, User } from "lucide-react";
import { useProtocolRoles } from "@/lib/useRoles";
import { useAuth } from "@/components/AuthProvider";

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function WalletButton() {
  const { isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { session, isAuthenticated, needsSocialOnboarding, openAuthModal, signOut } =
    useAuth();
  const { address, isAdmin, isReviewer, isArbitrator, isActiveMember, sessionRole } =
    useProtocolRoles();

  if (isAuthenticated && address) {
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
      <div className="flex items-center gap-2">
        {roleLabel && (
          <span className="hidden md:inline-flex px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold bg-indigo-900 text-white">
            {roleLabel}
          </span>
        )}

        <Link
          href="/profile"
          title={session?.social_handle ? `${session.social_handle} (${address})` : address}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50/80 hover:bg-indigo-100/90 border border-indigo-200/70 text-xs font-mono text-indigo-950 shadow-sm transition"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
          {session?.social_handle && (
            <span className="hidden lg:inline font-sans font-medium text-stone-700 max-w-[140px] truncate">
              {session.social_handle}
            </span>
          )}
          <span>{shortenAddress(address)}</span>
          <User className="w-3 h-3 text-indigo-700" />
        </Link>

        <button
          type="button"
          onClick={() => {
            signOut();
            if (isConnected) disconnect();
          }}
          title="Sign out"
          className="p-2 rounded-full border border-stone-200/80 bg-white text-stone-500 hover:text-stone-900 hover:border-stone-300 transition shadow-sm"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (isConnected && address) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={openAuthModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 transition"
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>{needsSocialOnboarding ? "Link Google" : "Complete Sign In"}</span>
        </button>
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
    );
  }

  return (
    <button
      type="button"
      onClick={openAuthModal}
      className="inline-flex items-center gap-2 bg-indigo-900 hover:bg-indigo-800 active:scale-[0.98] text-white text-xs font-medium px-4 py-2 rounded-full transition shadow-sm shadow-indigo-950/15"
    >
      <LogIn className="w-3.5 h-3.5" />
      <span>Sign In</span>
    </button>
  );
}
