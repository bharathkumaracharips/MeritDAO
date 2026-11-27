import type { Address } from "viem";

function parseAddress(value: string | undefined): Address | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed) ? (trimmed as Address) : undefined;
}

function parseChainId(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 31337;
}

export const protocolConfig = {
  apiUrl: (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/+$/, ""),
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8545",
  chainId: parseChainId(process.env.NEXT_PUBLIC_CHAIN_ID),
  contracts: {
    contributionRegistry: parseAddress(process.env.NEXT_PUBLIC_CONTRIBUTION_REGISTRY_ADDRESS),
    membershipRegistry: parseAddress(process.env.NEXT_PUBLIC_MEMBERSHIP_REGISTRY_ADDRESS),
    reputationToken: parseAddress(process.env.NEXT_PUBLIC_REPUTATION_TOKEN_ADDRESS),
    daoTreasury: parseAddress(process.env.NEXT_PUBLIC_DAO_TREASURY_ADDRESS),
  },
} as const;
