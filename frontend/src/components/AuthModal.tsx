"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAccount, useConnect } from "wagmi";
import { CheckCircle2, KeyRound, ShieldCheck, Wallet, X } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";

export function AuthModal() {
  const router = useRouter();
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmittingSocial, setIsSubmittingSocial] = useState(false);

  const { address, isConnected } = useAccount();
  const { connectAsync, connectors, isPending: isConnectingWallet } = useConnect();
  const {
    socialSession,
    isAuthModalOpen,
    closeAuthModal,
    signIn,
    signInWithSocial,
    bindCurrentWallet,
    needsSocialOnboarding,
    isSigningIn,
    authError,
  } = useAuth();

  if (!isAuthModalOpen) return null;

  const injectedConnector = connectors[0];
  const isStep2 = Boolean(socialSession && !socialSession.bound_wallet);

  async function handleGoogleCredential(credential: string) {
    setLocalError(null);
    setIsSubmittingSocial(true);
    try {
      const res = await signInWithSocial("google", credential);
      if (res.auth_session) {
        closeAuthModal();
        router.push("/profile");
      }
    } catch (err) {
      setLocalError((err as Error).message || "Google sign-in failed.");
    } finally {
      setIsSubmittingSocial(false);
    }
  }

  async function handleWalletBind() {
    setLocalError(null);
    const verified = await bindCurrentWallet();
    if (verified) {
      closeAuthModal();
      router.push("/profile");
    }
  }

  async function handleDirectWalletLogin() {
    setLocalError(null);
    try {
      if (!isConnected) {
        if (injectedConnector) {
          await connectAsync({ connector: injectedConnector });
        }
        return;
      }
      const verified = await signIn();
      if (verified) {
        closeAuthModal();
        router.push("/profile");
      }
    } catch (err) {
      setLocalError((err as Error).message || "MetaMask connection failed.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-stone-950/40 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-md rounded-3xl bg-white border border-stone-200/90 shadow-2xl p-7 space-y-6">
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign in"
          className="absolute top-5 right-5 p-2 rounded-full text-stone-400 hover:text-stone-800 hover:bg-stone-100 transition"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="space-y-1.5 pr-8">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-900 text-[11px] font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{isStep2 ? "Step 2 of 2 · Bind Wallet" : "MeritDAO Identity"}</span>
          </div>
          <h2 className="font-editorial text-2xl font-bold text-stone-900">
            {isStep2 ? "Connect & Link Your Wallet" : "Sign in to MeritDAO"}
          </h2>
          <p className="text-xs text-stone-500 leading-relaxed">
            {isStep2
              ? "Link your MetaMask wallet once. Afterward, you can sign in with either Google or your wallet."
              : "First-time users sign in with Google, then link MetaMask. Returning users can use either."}
          </p>
        </div>

        {needsSocialOnboarding && !isStep2 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200/80 p-3.5 text-xs text-amber-900">
            This wallet isn&apos;t linked to a Google account yet. Sign in with Google below first, then bind your wallet.
          </div>
        )}

        {!isStep2 ? (
          <div className="space-y-5">
            {/* Real Google OAuth Sign-In */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 text-center">
                Google Account
              </div>
              <GoogleSignInButton
                onCredential={handleGoogleCredential}
                onError={(msg) => setLocalError(msg)}
              />
              {isSubmittingSocial && (
                <p className="text-center text-xs text-indigo-800 font-medium">
                  Verifying Google session...
                </p>
              )}
            </div>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-stone-200" />
              <span className="mx-3 text-[10px] font-mono uppercase tracking-wider text-stone-400">
                Or returning user
              </span>
              <div className="flex-grow border-t border-stone-200" />
            </div>

            {/* Returning User Wallet Connect */}
            <button
              type="button"
              disabled={isConnectingWallet || isSigningIn}
              onClick={handleDirectWalletLogin}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-50 text-stone-800 text-sm font-medium py-2.5 px-5 transition"
            >
              <Wallet className="w-4 h-4 text-indigo-800" />
              <span>
                {isConnectingWallet
                  ? "Connecting MetaMask..."
                  : isSigningIn
                    ? "Verifying signature..."
                    : isConnected && address
                      ? `Sign in with ${address.slice(0, 6)}...${address.slice(-4)}`
                      : "Connect MetaMask Wallet"}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {socialSession?.avatar_url && (
                  <img
                    src={socialSession.avatar_url}
                    alt={socialSession.social_handle}
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                )}
                <span className="text-xs font-mono font-medium text-emerald-950 truncate">
                  {socialSession?.social_handle}
                </span>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            </div>

            {!isConnected || !address ? (
              <button
                type="button"
                disabled={isConnectingWallet || !injectedConnector}
                onClick={() =>
                  injectedConnector && void connectAsync({ connector: injectedConnector })
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white text-sm font-medium py-2.5 px-5 transition"
              >
                <Wallet className="w-4 h-4" />
                <span>{isConnectingWallet ? "Connecting..." : "Connect MetaMask"}</span>
              </button>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 px-4 py-3 text-xs font-mono text-stone-700 flex items-center justify-between">
                  <span className="text-stone-500">Wallet</span>
                  <span className="font-semibold text-stone-900">
                    {address.slice(0, 8)}...{address.slice(-6)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={handleWalletBind}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white text-sm font-medium py-2.5 px-5 transition shadow-sm"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{isSigningIn ? "Linking wallet..." : "Link Wallet & Enter Profile"}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {(localError || (authError && !needsSocialOnboarding)) && (
          <div className="rounded-xl bg-rose-50 border border-rose-200/70 p-3 text-xs text-rose-700">
            {localError || authError}
          </div>
        )}
      </div>
    </div>
  );
}
