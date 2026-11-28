"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAccount, useSignMessage } from "wagmi";
import {
  bindWalletWithSocial,
  fetchAuthMe,
  fetchAuthNonce,
  recoverWalletWithSocial,
  socialLogin,
  verifyAuthSignature,
  type AuthSession,
  type SocialSession,
} from "@/lib/api";

const STORAGE_KEY = "meritdao_auth_session";
const SOCIAL_STORAGE_KEY = "meritdao_social_session";

interface AuthContextValue {
  session: AuthSession | null;
  socialSession: SocialSession | null;
  isAuthenticated: boolean;
  isSigningIn: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signInWithSocial: (provider: "github" | "google", handle: string) => Promise<SocialSession>;
  bindCurrentWallet: () => Promise<void>;
  recoverWithCurrentWallet: () => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  socialSession: null,
  isAuthenticated: false,
  isSigningIn: false,
  authError: null,
  signIn: async () => {},
  signInWithSocial: async () => {
    throw new Error("AuthProvider not mounted");
  },
  bindCurrentWallet: async () => {},
  recoverWithCurrentWallet: async () => {},
  signOut: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [socialSession, setSocialSession] = useState<SocialSession | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const attemptedForAddress = useRef<string | null>(null);

  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();

  useEffect(() => {
    const rawSocial =
      typeof window !== "undefined" ? localStorage.getItem(SOCIAL_STORAGE_KEY) : null;
    if (rawSocial) {
      try {
        setSocialSession(JSON.parse(rawSocial) as SocialSession);
      } catch {
        localStorage.removeItem(SOCIAL_STORAGE_KEY);
      }
    }

    const raw = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as AuthSession;
      if (!parsed?.token) return;
      fetchAuthMe(parsed.token)
        .then((fresh) => {
          setSession(fresh);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
        })
        .catch(() => {
          localStorage.removeItem(STORAGE_KEY);
          setSession(null);
        });
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const signIn = useCallback(async () => {
    if (!address) {
      setAuthError("Connect MetaMask first.");
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const { message } = await fetchAuthNonce(address);
      const signature = await signMessageAsync({ message });
      const verified = await verifyAuthSignature({ address, signature, message });
      setSession(verified);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verified));
    } catch (err) {
      setAuthError((err as Error).message || "Signature rejected.");
    } finally {
      setIsSigningIn(false);
    }
  }, [address, signMessageAsync]);

  const signInWithSocial = useCallback(
    async (provider: "github" | "google", handle: string) => {
      setAuthError(null);
      const res = await socialLogin(provider, handle);
      setSocialSession(res);
      localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(res));
      return res;
    },
    []
  );

  const bindCurrentWallet = useCallback(async () => {
    if (!address || !socialSession) {
      setAuthError("Sign in with a social profile and connect MetaMask first.");
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const message = `Bind wallet ${address.toLowerCase()} to MeritDAO ${socialSession.social_provider} @${socialSession.social_handle}`;
      const signature = await signMessageAsync({ message });
      const verified = await bindWalletWithSocial(
        { address, signature, message },
        socialSession.social_token
      );
      setSession(verified);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verified));
    } catch (err) {
      setAuthError((err as Error).message || "Wallet binding failed.");
    } finally {
      setIsSigningIn(false);
    }
  }, [address, socialSession, signMessageAsync]);

  const recoverWithCurrentWallet = useCallback(async () => {
    if (!address || !socialSession) {
      setAuthError("Sign in with your social profile and connect your NEW MetaMask wallet.");
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const message = `Recover MeritDAO profile @${socialSession.social_handle} to new wallet ${address.toLowerCase()}`;
      const signature = await signMessageAsync({ message });
      const verified = await recoverWalletWithSocial(
        { new_address: address, signature, message },
        socialSession.social_token
      );
      setSession(verified);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verified));
    } catch (err) {
      setAuthError((err as Error).message || "Wallet recovery failed.");
    } finally {
      setIsSigningIn(false);
    }
  }, [address, socialSession, signMessageAsync]);

  useEffect(() => {
    if (!isConnected || !address) {
      attemptedForAddress.current = null;
      if (session) {
        setSession(null);
        localStorage.removeItem(STORAGE_KEY);
      }
      return;
    }

    const lowerAddr = address.toLowerCase();
    if (session && session.address.toLowerCase() === lowerAddr) {
      return;
    }

    if (session && session.address.toLowerCase() !== lowerAddr) {
      setSession(null);
      localStorage.removeItem(STORAGE_KEY);
    }

    if (attemptedForAddress.current !== lowerAddr && !isSigningIn) {
      attemptedForAddress.current = lowerAddr;
      void signIn();
    }
  }, [address, isConnected, session, isSigningIn, signIn]);

  const signOut = useCallback(() => {
    setSession(null);
    setSocialSession(null);
    setAuthError(null);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(SOCIAL_STORAGE_KEY);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        socialSession,
        isAuthenticated: Boolean(session),
        isSigningIn,
        authError,
        signIn,
        signInWithSocial,
        bindCurrentWallet,
        recoverWithCurrentWallet,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
