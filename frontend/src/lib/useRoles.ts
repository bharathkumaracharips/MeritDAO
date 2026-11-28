"use client";

import { useQuery } from "@tanstack/react-query";
import { useAccount, useReadContract } from "wagmi";
import { keccak256, parseAbi, toHex } from "viem";
import { protocolConfig } from "./config";
import { fetchMemberProfile } from "./api";
import { useAuth } from "@/components/AuthProvider";

export const ROLE_IDS = {
  ADMIN_ROLE: keccak256(toHex("ADMIN_ROLE")),
  REVIEWER_ROLE: keccak256(toHex("REVIEWER_ROLE")),
  ARBITRATOR_ROLE: keccak256(toHex("ARBITRATOR_ROLE")),
} as const;

const accessControlAbi = parseAbi([
  "function hasRole(bytes32 role, address account) external view returns (bool)",
]);

const membershipAbi = parseAbi([
  "function isMemberActive(address member) external view returns (bool)",
]);

const reputationAbi = parseAbi([
  "function balanceOf(address account) external view returns (uint256)",
]);

export function useProtocolRoles() {
  const { address: walletAddress, isConnected: walletConnected } = useAccount();
  const { session, isAuthenticated } = useAuth();
  const address = walletAddress ?? (session?.address as `0x${string}` | undefined);
  const isConnected = walletConnected || Boolean(session?.address);
  const {
    membershipRegistry,
    contributionVerifier,
    disputeManager,
    reputationToken,
  } = protocolConfig.contracts;

  const memberProfileQuery = useQuery({
    queryKey: ["member-role", address],
    queryFn: () => fetchMemberProfile(address!),
    enabled: Boolean(isConnected && address),
    retry: false,
  });

  const activeMemberQuery = useReadContract({
    address: membershipRegistry,
    abi: membershipAbi,
    functionName: "isMemberActive",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(isConnected && address && membershipRegistry) },
  });

  const adminQuery = useReadContract({
    address: membershipRegistry,
    abi: accessControlAbi,
    functionName: "hasRole",
    args: address ? [ROLE_IDS.ADMIN_ROLE, address] : undefined,
    query: { enabled: Boolean(isConnected && address && membershipRegistry) },
  });

  const reviewerQuery = useReadContract({
    address: contributionVerifier,
    abi: accessControlAbi,
    functionName: "hasRole",
    args: address ? [ROLE_IDS.REVIEWER_ROLE, address] : undefined,
    query: { enabled: Boolean(isConnected && address && contributionVerifier) },
  });

  const arbitratorQuery = useReadContract({
    address: disputeManager,
    abi: accessControlAbi,
    functionName: "hasRole",
    args: address ? [ROLE_IDS.ARBITRATOR_ROLE, address] : undefined,
    query: { enabled: Boolean(isConnected && address && disputeManager) },
  });

  const repBalanceQuery = useReadContract({
    address: reputationToken,
    abi: reputationAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(isConnected && address && reputationToken) },
  });

  const detectedRole =
    session?.role?.toLowerCase() ??
    memberProfileQuery.data?.role?.toLowerCase() ??
    null;

  const isAdmin = Boolean(adminQuery.data) || detectedRole === "admin";
  const isReviewer = Boolean(reviewerQuery.data) || detectedRole === "reviewer" || isAdmin;
  const isArbitrator =
    Boolean(arbitratorQuery.data) || detectedRole === "arbitrator" || isAdmin;
  const isActiveMember =
    Boolean(activeMemberQuery.data) ||
    Boolean(session?.is_active_member) ||
    memberProfileQuery.data?.status?.toLowerCase() === "active";

  return {
    address,
    isConnected,
    isAuthenticated,
    sessionRole: detectedRole,
    isActiveMember,
    isAdmin,
    isReviewer,
    isArbitrator,
    reputationBalance: (repBalanceQuery.data as bigint | undefined) ?? BigInt(0),
    isLoading:
      activeMemberQuery.isLoading ||
      adminQuery.isLoading ||
      reviewerQuery.isLoading ||
      arbitratorQuery.isLoading,
  };
}
