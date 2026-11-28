import type { Address } from "viem";

function parseAddress(value: string | undefined): Address | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed) ? (trimmed as Address) : undefined;
}

function parseChainId(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 31339;
}

export const protocolConfig = {
  apiUrl: (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/+$/, ""),
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8547",
  chainId: parseChainId(process.env.NEXT_PUBLIC_CHAIN_ID),
  contracts: {
    contributionRegistry: parseAddress(process.env.NEXT_PUBLIC_CONTRIBUTION_REGISTRY_ADDRESS),
    contributionVerifier: parseAddress(process.env.NEXT_PUBLIC_CONTRIBUTION_VERIFIER_ADDRESS),
    membershipRegistry: parseAddress(process.env.NEXT_PUBLIC_MEMBERSHIP_REGISTRY_ADDRESS),
    reputationToken: parseAddress(process.env.NEXT_PUBLIC_REPUTATION_TOKEN_ADDRESS),
    reputationDelegation: parseAddress(process.env.NEXT_PUBLIC_REPUTATION_DELEGATION_ADDRESS),
    reputationGovernor: parseAddress(process.env.NEXT_PUBLIC_REPUTATION_GOVERNOR_ADDRESS),
    disputeManager: parseAddress(process.env.NEXT_PUBLIC_DISPUTE_MANAGER_ADDRESS),
    daoTreasury: parseAddress(process.env.NEXT_PUBLIC_DAO_TREASURY_ADDRESS),
    projectProofTree: parseAddress(process.env.NEXT_PUBLIC_PROJECT_PROOF_TREE_ADDRESS),
  },
} as const;
