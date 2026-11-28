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
  needsSocialOnboarding: boolean;
  authError: string | null;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  signIn: () => Promise<AuthSession | null>;
  signInWithSocial: (provider: "github" | "google", handle: string) => Promise<SocialSession>;
  bindCurrentWallet: () => Promise<AuthSession | null>;
  recoverWithCurrentWallet: () => Promise<AuthSession | null>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  socialSession: null,
  isAuthenticated: false,
  isSigningIn: false,
  needsSocialOnboarding: false,
  authError: null,
  isAuthModalOpen: false,
  openAuthModal: () => {},
  closeAuthModal: () => {},
  signIn: async () => null,
  signInWithSocial: async () => {
    throw new Error("AuthProvider not mounted");
  },
  bindCurrentWallet: async () => null,
  recoverWithCurrentWallet: async () => null,
  signOut: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [socialSession, setSocialSession] = useState<SocialSession | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [needsSocialOnboarding, setNeedsSocialOnboarding] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const attemptedForAddress = useRef<string | null>(null);

  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();

  const openAuthModal = useCallback(() => setIsAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setIsAuthModalOpen(false), []);

  // Restore session from localStorage BEFORE checking if MetaMask needs to sign
  useEffect(() => {
    let active = true;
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
    if (!raw) {
      setIsRestoring(false);
      return;
    }

    try {
      const parsed = JSON.parse(raw) as AuthSession;
      if (!parsed?.token) {
        setIsRestoring(false);
        return;
      }
      // Optimistically set session so UI renders immediately without re-signing
      setSession(parsed);
      fetchAuthMe(parsed.token)
        .then((fresh) => {
          if (!active) return;
          setSession(fresh);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
        })
        .catch(() => {
          if (!active) return;
          localStorage.removeItem(STORAGE_KEY);
          setSession(null);
        })
        .finally(() => {
          if (active) setIsRestoring(false);
        });
    } catch {
      localStorage.removeItem(STORAGE_KEY);
      setIsRestoring(false);
    }

    return () => {
      active = false;
    };
  }, []);

  const signAuthorizedMessage = useCallback(
    async (message: string): Promise<{ signature: string; signerAddress: `0x${string}` }> => {
      let activeAddress = address;
      const eth =
        typeof window !== "undefined"
          ? (window as unknown as {
              ethereum?: { request: (args: { method: string }) => Promise<string[]> };
            }).ethereum
          : undefined;

      if (eth) {
        const accounts = await eth.request({ method: "eth_requestAccounts" });
        if (accounts?.[0]) {
          activeAddress = accounts[0] as `0x${string}`;
        }
      }

      if (!activeAddress) {
        throw new Error("Connect and authorize your MetaMask account first.");
      }

      const signature = await signMessageAsync({
        account: activeAddress,
        message,
      });
      return { signature, signerAddress: activeAddress };
    },
    [address, signMessageAsync]
  );

  const signIn = useCallback(async (): Promise<AuthSession | null> => {
    if (!address) {
      setAuthError("Connect MetaMask first.");
      return null;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const { message } = await fetchAuthNonce(address);
      const { signature, signerAddress } = await signAuthorizedMessage(message);
      const verified = await verifyAuthSignature({
        address: signerAddress,
        signature,
        message,
      });
      setSession(verified);
      setNeedsSocialOnboarding(false);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verified));
      return verified;
    } catch (err) {
      const msg = (err as Error).message || "Signature rejected.";
      if (msg.includes("(403)")) {
        setNeedsSocialOnboarding(true);
        setAuthError("First-time user: Sign in with Google first, then connect your wallet.");
        setIsAuthModalOpen(true);
      } else {
        setAuthError(msg);
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, [address, signAuthorizedMessage]);

  const signInWithSocial = useCallback(
    async (provider: "github" | "google", handle: string) => {
      setAuthError(null);
      const res = await socialLogin(provider, handle);
      setSocialSession(res);
      localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(res));
      if (res.auth_session) {
        setSession(res.auth_session);
        setNeedsSocialOnboarding(false);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(res.auth_session));
      }
      return res;
    },
    []
  );

  const bindCurrentWallet = useCallback(async (): Promise<AuthSession | null> => {
    if (!address || !socialSession) {
      setAuthError("Sign in with Google and connect MetaMask first.");
      return null;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const message = `Bind wallet ${address.toLowerCase()} to MeritDAO ${socialSession.social_provider} @${socialSession.social_handle}`;
      const { signature, signerAddress } = await signAuthorizedMessage(message);
      const verified = await bindWalletWithSocial(
        { address: signerAddress, signature, message },
        socialSession.social_token
      );
      setSession(verified);
      setNeedsSocialOnboarding(false);
      const updatedSocial: SocialSession = {
        ...socialSession,
        bound_wallet: verified.address,
        role: verified.role,
        auth_session: verified,
      };
      setSocialSession(updatedSocial);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verified));
      localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(updatedSocial));
      return verified;
    } catch (err) {
      const msg = (err as Error).message || "Wallet binding failed.";
      setAuthError(msg.includes("(409)") ? "This Google account or wallet is already linked to another profile." : msg);
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, [address, socialSession, signAuthorizedMessage]);

  const recoverWithCurrentWallet = useCallback(async (): Promise<AuthSession | null> => {
    if (!address || !socialSession) {
      setAuthError("Sign in with Google and connect your NEW MetaMask wallet.");
      return null;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const message = `Recover MeritDAO profile @${socialSession.social_handle} to new wallet ${address.toLowerCase()}`;
      const { signature, signerAddress } = await signAuthorizedMessage(message);
      const verified = await recoverWalletWithSocial(
        { new_address: signerAddress, signature, message },
        socialSession.social_token
      );
      setSession(verified);
      setNeedsSocialOnboarding(false);
      const updatedSocial: SocialSession = {
        ...socialSession,
        bound_wallet: verified.address,
        role: verified.role,
        auth_session: verified,
      };
      setSocialSession(updatedSocial);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verified));
      localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(updatedSocial));
      return verified;
    } catch (err) {
      setAuthError((err as Error).message || "Wallet recovery failed.");
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, [address, socialSession, signAuthorizedMessage]);

  // Only prompt MetaMask signature if NOT restoring and there is no valid session for this address
  useEffect(() => {
    if (isRestoring) return;

    // Keep Google-authenticated session alive even when MetaMask is disconnected
    if (!isConnected || !address) {
      attemptedForAddress.current = null;
      return;
    }

    const lowerAddr = address.toLowerCase();
    if (session && session.address.toLowerCase() === lowerAddr) {
      return;
    }

    // If user signed into Google as a first-time user (no bound_wallet yet), wait for explicit Bind click
    if (socialSession && !socialSession.bound_wallet) {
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
  }, [isRestoring, address, isConnected, session, socialSession, isSigningIn, signIn]);

  const signOut = useCallback(() => {
    setSession(null);
    setSocialSession(null);
    setNeedsSocialOnboarding(false);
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
        needsSocialOnboarding,
        authError,
        isAuthModalOpen,
        openAuthModal,
        closeAuthModal,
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
